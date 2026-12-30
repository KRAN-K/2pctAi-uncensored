/**
 * AI Horde Provider (aihorde.net)
 *
 * AI Horde is a crowdsourced, kudos-based text/image generation API: a
 * request is queued, picked up by a volunteer's worker somewhere, and the
 * caller polls for the result. There is no streaming, no multi-turn chat
 * message format, and no native tool-calling — a request is one flat prompt
 * string in, one block of text out, often after a real wait (seconds to a
 * few minutes depending on how many workers are online for that model).
 *
 * Because that shape is nothing like the OpenAI wire protocol, this is a
 * dedicated ProviderClient rather than an entry behind CompatSlotProvider.
 *
 * API reference used to build this (2026-12-29):
 *   https://github.com/Haidra-Org/AI-Horde/blob/main/README_integration.md
 *   https://haidra-org.github.io/AI-Horde/how-to/send_text_generation_requests/
 *
 *   POST {base}/generate/text/async   headers: apikey, Client-Agent
 *     body: { prompt, models: [name], params: { max_length, max_context_length, temperature } }
 *     → 202 { id, kudos }
 *   GET  {base}/generate/text/status/{id}   (no apikey needed)
 *     → { done, faulted, generations: [{ text, model, state, ... }], ... }
 *   GET  {base}/status/models?type=text
 *     → [{ name, count, queued, eta, performance }]
 *
 * Anonymous access is allowed with apikey "0000000000" but is slow/low
 * priority; a real key (free to register) gets better queue position.
 */

import type {
  ProviderClient, ProviderModel, ProviderConfig, ChatMessage, ChatOptions,
  ChatStreamChunk, ToolCall, ToolDefinition,
} from './types'
import { ProviderError } from './types'
import { localFetch } from '../backend'

const ANONYMOUS_KEY = '0000000000'
const CLIENT_AGENT = '2percentAi:1.0.0:github.com/KRAN-K/2pctAi-uncensored'

// Poll every 3s; AI Horde asks for no more than 1/s and says 2-5s is plenty.
const POLL_INTERVAL_MS = 3000
// A queued request can sit for minutes if few workers are online; give up
// rather than hang the chat UI forever on a request nobody is serving.
const MAX_WAIT_MS = 10 * 60 * 1000

interface HordeSubmitResponse {
  id?: string
  message?: string
  kudos?: number
}

interface HordeGeneration {
  text?: string
  model?: string
  state?: string // 'ok' | 'censored' | 'csam'
  worker_name?: string
}

interface HordeStatusResponse {
  done?: boolean
  faulted?: boolean
  queue_position?: number
  wait_time?: number
  is_possible?: boolean
  generations?: HordeGeneration[]
}

interface HordeModelEntry {
  name?: string
  count?: number
  queued?: number
  eta?: number
}

export class AiHordeProvider implements ProviderClient {
  readonly id = 'aihorde' as const

  private baseUrl: string
  private apiKey: string

  constructor(config: ProviderConfig) {
    this.baseUrl = (config.baseUrl || 'https://aihorde.net/api/v2').replace(/\/+$/, '')
    this.apiKey = config.apiKey?.trim() || ANONYMOUS_KEY
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`
  }

  private headers(withKey: boolean): Record<string, string> {
    const h: Record<string, string> = {
      'Client-Agent': CLIENT_AGENT,
      'Content-Type': 'application/json',
    }
    if (withKey) h.apikey = this.apiKey
    return h
  }

  /**
   * AI Horde takes one flat prompt, not a role-tagged message array. This
   * folds the chat history into a single block the way a plain-completion
   * backend (no chat template of its own) needs, ending with "Assistant:"
   * so the model continues as the assistant.
   */
  private buildPrompt(messages: ChatMessage[]): string {
    const lines: string[] = []
    for (const m of messages) {
      if (m.role === 'system') lines.push(m.content)
      else if (m.role === 'user') lines.push(`User: ${m.content}`)
      else if (m.role === 'assistant') lines.push(`Assistant: ${m.content}`)
      // 'tool' role messages: AI Horde has no tool-calling, so there is
      // nothing meaningful to fold in; they're dropped rather than
      // confusing a plain-completion model with a format it can't use.
    }
    lines.push('Assistant:')
    return lines.join('\n\n')
  }

  private async submit(prompt: string, model: string, options?: ChatOptions): Promise<string> {
    const body = {
      prompt,
      models: [model],
      params: {
        max_length: options?.maxTokens && options.maxTokens > 0 ? options.maxTokens : 200,
        max_context_length: 2048,
        temperature: options?.temperature ?? 0.7,
      },
    }
    const res = await localFetch(this.url('/generate/text/async'), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(body),
      signal: options?.signal,
    })
    const data: HordeSubmitResponse = await res.json().catch(() => ({}))
    if (!res.ok || !data.id) {
      throw new ProviderError(
        data.message || `AI Horde rejected the request (${res.status})`,
        'aihorde', res.status === 401 ? 'auth' : 'network', res.status, model,
      )
    }
    return data.id
  }

  private async poll(id: string, signal?: AbortSignal): Promise<HordeGeneration[]> {
    const started = Date.now()
    while (true) {
      if (signal?.aborted) throw new ProviderError('Cancelled', 'aihorde', 'network')
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
      const res = await localFetch(this.url(`/generate/text/status/${id}`), {
        headers: this.headers(false),
        signal,
      })
      if (!res.ok) {
        throw new ProviderError(`AI Horde status check failed (${res.status})`, 'aihorde', 'network', res.status)
      }
      const data: HordeStatusResponse = await res.json().catch(() => ({}))
      if (data.faulted) {
        throw new ProviderError('AI Horde could not complete this request (faulted)', 'aihorde', 'network')
      }
      if (data.done) {
        return data.generations || []
      }
      if (Date.now() - started > MAX_WAIT_MS) {
        throw new ProviderError(
          `AI Horde: no worker finished this within ${Math.round(MAX_WAIT_MS / 60000)} minutes (queue position ${data.queue_position ?? '?'})`,
          'aihorde', 'network',
        )
      }
    }
  }

  private async generate(model: string, messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const prompt = this.buildPrompt(messages)
    const id = await this.submit(prompt, model, options)
    const generations = await this.poll(id, options?.signal)
    const first = generations[0]
    if (!first || first.state === 'csam') {
      throw new ProviderError('AI Horde returned no usable result', 'aihorde', 'network')
    }
    return first.text || ''
  }

  // No real streaming: AI Horde only hands back a finished block of text
  // after polling, so this yields it as one chunk once the wait is over.
  async *chatStream(
    model: string,
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncGenerator<ChatStreamChunk> {
    const content = await this.generate(model, messages, options)
    yield { content, done: true, finishReason: 'stop' }
  }

  // AI Horde has no native tool-calling; it returns plain text and no
  // tool calls, same shape other providers fall back to when a model can't
  // call tools natively.
  async chatWithTools(
    model: string,
    messages: ChatMessage[],
    _tools: ToolDefinition[],
    options?: ChatOptions,
  ): Promise<{ content: string; toolCalls: ToolCall[] }> {
    const content = await this.generate(model, messages, options)
    return { content, toolCalls: [] }
  }

  async listModels(): Promise<ProviderModel[]> {
    const res = await localFetch(this.url('/status/models?type=text'))
    if (!res.ok) {
      throw new ProviderError('Failed to fetch AI Horde models', 'aihorde', 'network', res.status)
    }
    const data: HordeModelEntry[] = await res.json().catch(() => [])
    if (!Array.isArray(data)) return []
    // Only models with at least one online worker are actually usable
    // (the how-to: "A name is usable only if its count is at least 1").
    return data
      .filter((m) => m.name && (m.count ?? 0) >= 1)
      .map((m) => ({
        id: m.name as string,
        name: m.name as string,
        provider: 'aihorde' as const,
        providerName: 'AI Horde',
        contextLength: undefined,
        supportsTools: false,
      }))
  }

  async checkConnection(): Promise<boolean> {
    try {
      const res = await localFetch(this.url('/status/models?type=text'))
      return res.ok
    } catch {
      return false
    }
  }

  async getContextLength(): Promise<number> {
    // Not reported per-model by AI Horde; max_context_length in the submit
    // body is what actually governs it, and 2048 is the default used there.
    return 2048
  }
}
