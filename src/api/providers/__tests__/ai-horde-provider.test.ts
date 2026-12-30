/**
 * AiHordeProvider: a submit/poll crowdsourced text API, nothing like the
 * OpenAI wire protocol (no streaming, no roles, no tools). Pinned here:
 *  - submit sends the right body, headers and model name
 *  - polling keeps going while done/faulted are both false, and stops on done
 *  - a faulted job throws instead of returning empty text
 *  - chatStream yields exactly one chunk, with the finished text
 *  - chatWithTools returns the text with an empty tool-call list (no native
 *    tool support)
 *  - listModels drops models with no online worker (count < 1)
 *  - checkConnection reflects whether the models endpoint answered ok
 *  - an empty apiKey falls back to the anonymous key, never an empty header
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

import { AiHordeProvider } from '../ai-horde-provider'
import type { ProviderConfig } from '../types'

function config(overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    id: 'aihorde',
    name: 'AI Horde',
    enabled: true,
    baseUrl: 'https://aihorde.net/api/v2',
    apiKey: 'my-real-key',
    isLocal: false,
    ...overrides,
  }
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body }
}

/** Advance past every pending setTimeout the poll loop is waiting on, as
 *  many times as needed, letting queued microtasks settle in between. */
async function runAllPolls(times: number) {
  for (let i = 0; i < times; i++) {
    await vi.advanceTimersByTimeAsync(3000)
  }
}

describe('AiHordeProvider.submit (via generate)', () => {
  it('sends the model, prompt and apikey header, and polls until done', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 'req-1', kudos: 10 })) // submit
      .mockResolvedValueOnce(jsonResponse({ done: false, faulted: false })) // poll 1
      .mockResolvedValueOnce(jsonResponse({ // poll 2: done
        done: true, faulted: false,
        generations: [{ text: 'Once upon a time, a locksmith...', model: 'koboldai/fairseq-dense-13B', state: 'ok' }],
      }))

    const provider = new AiHordeProvider(config())
    const resultPromise = provider.chatWithTools('koboldai/fairseq-dense-13B', [
      { role: 'user', content: 'Tell me a story' },
    ], [])

    await runAllPolls(2)
    const result = await resultPromise

    expect(result.content).toBe('Once upon a time, a locksmith...')
    expect(result.toolCalls).toEqual([])

    const submitCall = fetchMock.mock.calls[0]
    expect(submitCall[0]).toBe('https://aihorde.net/api/v2/generate/text/async')
    const submitInit = submitCall[1] as RequestInit
    expect(submitInit.method).toBe('POST')
    expect((submitInit.headers as Record<string, string>).apikey).toBe('my-real-key')
    const body = JSON.parse(submitInit.body as string)
    expect(body.models).toEqual(['koboldai/fairseq-dense-13B'])
    expect(body.prompt).toContain('Tell me a story')

    // Poll requests need no apikey header (per the how-to).
    const pollCall = fetchMock.mock.calls[1]
    expect(pollCall[0]).toBe('https://aihorde.net/api/v2/generate/text/status/req-1')
    expect((pollCall[1] as RequestInit | undefined)?.headers as Record<string, string> | undefined).not.toHaveProperty('apikey')
  })

  it('falls back to the anonymous key when none is configured', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 'req-2' }))
      .mockResolvedValueOnce(jsonResponse({ done: true, faulted: false, generations: [{ text: 'hi', state: 'ok' }] }))

    const provider = new AiHordeProvider(config({ apiKey: '' }))
    const resultPromise = provider.chatWithTools('some-model', [{ role: 'user', content: 'hi' }], [])
    await runAllPolls(1)
    await resultPromise

    const submitInit = fetchMock.mock.calls[0][1] as RequestInit
    expect((submitInit.headers as Record<string, string>).apikey).toBe('0000000000')
  })

  it('throws when the job comes back faulted', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 'req-3' }))
      .mockResolvedValueOnce(jsonResponse({ done: false, faulted: true }))

    const provider = new AiHordeProvider(config())
    const resultPromise = provider.chatWithTools('m', [{ role: 'user', content: 'hi' }], [])
    const assertion = expect(resultPromise).rejects.toThrow(/faulted/)
    await runAllPolls(1)
    await assertion
  })

  it('rejects when submit itself fails (e.g. bad key)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Invalid API key' }, false, 401))

    const provider = new AiHordeProvider(config())
    await expect(provider.chatWithTools('m', [{ role: 'user', content: 'hi' }], []))
      .rejects.toThrow('Invalid API key')
  })
})

describe('AiHordeProvider.chatStream', () => {
  it('yields exactly one chunk once the poll finishes', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 'req-4' }))
      .mockResolvedValueOnce(jsonResponse({ done: true, faulted: false, generations: [{ text: 'the answer', state: 'ok' }] }))

    const provider = new AiHordeProvider(config())
    const gen = provider.chatStream('m', [{ role: 'user', content: 'hi' }])
    const nextPromise = gen.next()
    await runAllPolls(1)
    const first = await nextPromise
    expect(first.done).toBe(false) // generator not finished
    expect(first.value).toEqual({ content: 'the answer', done: true, finishReason: 'stop' })

    const second = await gen.next()
    expect(second.done).toBe(true) // no more chunks
  })
})

describe('AiHordeProvider.listModels', () => {
  it('keeps only models with at least one online worker', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([
      { name: 'koboldai/fairseq-dense-13B', count: 3 },
      { name: 'nothing-online', count: 0 },
      { name: 'no-count-field' },
    ]))

    const provider = new AiHordeProvider(config())
    const models = await provider.listModels()

    expect(models.map(m => m.id)).toEqual(['koboldai/fairseq-dense-13B'])
    expect(models[0].provider).toBe('aihorde')
    expect(models[0].supportsTools).toBe(false)
  })
})

describe('AiHordeProvider.checkConnection', () => {
  it('is true when the models endpoint answers ok', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]))
    const provider = new AiHordeProvider(config())
    await expect(provider.checkConnection()).resolves.toBe(true)
  })

  it('is false on a network error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const provider = new AiHordeProvider(config())
    await expect(provider.checkConnection()).resolves.toBe(false)
  })

  it('is false on a non-ok response', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, false, 503))
    const provider = new AiHordeProvider(config())
    await expect(provider.checkConnection()).resolves.toBe(false)
  })
})
