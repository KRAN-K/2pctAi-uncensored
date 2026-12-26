// Model routes: the ordered list of models the chat can use ("Auto" goes down it), kept on the Pi.
// Keys for hosted models are typed here and live on the Pi only; the Pi never sends them back.

/** Examples for the free API plans. Limits and availability can change.
 * These values are only used when the user chooses to add a route.
 */
export const HOSTED_ROUTE_PRESETS = [
  {
    name: 'OpenRouter Free',
    base_url: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
    limit: 50,
    note: 'Free models share an account-wide daily allowance. Other apps may also use it.',
  },
  {
    name: 'Groq Qwen (free plan)',
    base_url: 'https://api.groq.com/openai/v1',
    model: 'qwen/qwen3.8-27b',
    limit: 100,
    note: 'Check your Groq plan and model limits. Token and minute limits also apply.',
  },
  {
    name: 'Inferway Qwen 35B uncensored',
    base_url: 'https://api.inferway.ai/v1',
    model: 'qwen/qwen4-35b-a3b-uncensored',
    limit: 0,
    note: 'Paid hosted model. No daily limit set here (0 = none). Your key is typed only into Add key.',
  },
] as const

export interface RouteTarget { serverUrl: string; token: string }

export type RouteState = 'ready' | 'off' | 'needs-key' | 'not-installed' | 'installing' | 'used-up' | 'manual'

export interface RouteEntry {
  id: string
  name: string
  kind: 'pi' | 'hosted'
  model: string
  base_url: string
  limit: number | null
  enabled: boolean
  note: string
  custom?: boolean
  protected?: boolean
  free_only?: boolean
  has_key: boolean
  installed: boolean | null
  used: number
  state: RouteState
  install_error: string
}

export interface RouteList { routes: RouteEntry[]; threshold: number; day: string; auto_free_only?: boolean }

const base = (t: RouteTarget) => t.serverUrl.replace(/\/+$/, '')
const head = (t: RouteTarget, json = false) => ({ Authorization: `Bearer ${t.token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) })

async function fail(res: Response): Promise<Error> {
  try {
    const j = (await res.json()) as { detail?: unknown }
    if (typeof j.detail === 'string') return new Error(j.detail)
  } catch { /* no body */ }
  if (res.status === 401) return new Error('Your sign-in ran out. Sign in again.')
  return new Error(`The Pi answered ${res.status}.`)
}

async function call(t: RouteTarget, path: string, method: string, body?: unknown, f: typeof fetch = fetch): Promise<unknown> {
  const res = await f(`${base(t)}/v1/routes${path}`, { method, headers: head(t, body !== undefined), body: body === undefined ? undefined : JSON.stringify(body) })
  if (!res.ok) throw await fail(res)
  return res.json()
}

export const listRoutes = (t: RouteTarget, f?: typeof fetch) => call(t, '', 'GET', undefined, f) as Promise<RouteList>
export const setRouteOrder = (t: RouteTarget, order: string[], f?: typeof fetch) => call(t, '/order', 'PUT', { order }, f)
export const patchRoute = (t: RouteTarget, id: string, patch: { enabled?: boolean; protected?: boolean; free_only?: boolean; limit?: number; clear_limit?: boolean; name?: string; model?: string }, f?: typeof fetch) => call(t, `/${encodeURIComponent(id)}`, 'PATCH', patch, f)
export const setRouteKey = (t: RouteTarget, id: string, key: string, f?: typeof fetch) => call(t, `/${encodeURIComponent(id)}/key`, 'PUT', { key }, f)
export const clearRouteKey = (t: RouteTarget, id: string, f?: typeof fetch) => call(t, `/${encodeURIComponent(id)}/key`, 'DELETE', undefined, f)
export const installRoute = (t: RouteTarget, id: string, f?: typeof fetch) => call(t, `/${encodeURIComponent(id)}/install`, 'POST', {}, f)
export const addRoute = (t: RouteTarget, r: { name: string; base_url: string; model: string; limit?: number; free_only?: boolean }, f?: typeof fetch) => call(t, '', 'POST', r, f)
export const removeRoute = (t: RouteTarget, id: string, f?: typeof fetch) => call(t, `/${encodeURIComponent(id)}`, 'DELETE', undefined, f)

/** The list with entry `id` moved one place up (-1) or down (+1): the ids in their new order. */
export function moved(ids: string[], id: string, by: -1 | 1): string[] {
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const out = ids.slice()
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

export const STATE_TEXT: Record<RouteState, string> = {
  ready: 'Ready',
  off: 'Off',
  'needs-key': 'Needs a key',
  'not-installed': 'Not installed on the Pi',
  installing: 'Installing on the Pi…',
  'used-up': 'Used up for today',
  manual: 'Manual only · free plan not confirmed',
}
