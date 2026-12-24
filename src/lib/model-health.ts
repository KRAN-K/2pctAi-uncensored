// "Does this model work on THIS device?" A one-word test per model, kept on this device only.
// The test sends a tiny question and times the first word that comes back.
import type { RouteTarget } from './sync/routes'

export type HealthState = 'ok' | 'slow' | 'fail'
export interface Health { state: HealthState; ms: number; at: number; msg: string }

const KEY = '2pct-model-health'
/** Under this many seconds to the first word is green; under the limit is yellow; past it, or an error, is red. */
export const OK_MS = 20_000
export const LIMIT_MS = 120_000

export function loadHealth(): Record<string, Health> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Health> } catch { return {} }
}
function saveHealth(all: Record<string, Health>): void {
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* storage full or blocked: the dot just will not stick */ }
}
export function rememberHealth(id: string, h: Health): Record<string, Health> {
  const all = { ...loadHealth(), [id]: h }
  saveHealth(all)
  return all
}

export function healthText(h: Health): string {
  if (h.state === 'ok') return `Works here. First word in ${(h.ms / 1000).toFixed(1)} s.`
  if (h.state === 'slow') return `Works, but slow: first word in ${Math.round(h.ms / 1000)} s.`
  return h.msg || 'Did not work here.'
}

/** Ask a route one tiny question and time the first word. Never throws. */
export function checkRoute(target: RouteTarget, routeId: string, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<Health> {
  return checkModel(target, `route:${routeId}`, fetchImpl, now)
}

/** The same test for any model name the Pi gateway knows, such as an installed Ollama model. */
export async function checkModel(target: RouteTarget, model: string, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<Health> {
  const start = now()
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), LIMIT_MS)
  const done = (state: HealthState, msg = ''): Health => ({ state, ms: now() - start, at: Date.now(), msg })
  try {
    const res = await fetchImpl(`${target.serverUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${target.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: true, max_tokens: 1, messages: [{ role: 'user', content: 'Say hi.' }] }),
      signal: ctl.signal,
    })
    if (!res.ok || !res.body) return done('fail', `The Pi answered ${res.status}.`)
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    for (;;) {
      const { value, done: end } = await reader.read()
      if (end) return done('fail', 'The model sent nothing back.')
      buf += dec.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data:')) continue // ": still working" pings
        const data = line.slice(5).trim()
        if (!data || data === '[DONE]') continue
        try {
          const j = JSON.parse(data) as { error?: { message?: string } }
          if (j.error) return done('fail', j.error.message ?? 'The model reported an error.')
        } catch { /* a partial line: still a word */ }
        void reader.cancel()
        const h = done('ok')
        return h.ms <= OK_MS ? h : { ...h, state: 'slow' }
      }
    }
  } catch (e) {
    return done('fail', ctl.signal.aborted ? `No answer within ${LIMIT_MS / 1000} s.` : e instanceof Error ? e.message : 'Could not reach the Pi.')
  } finally {
    clearTimeout(timer)
  }
}
