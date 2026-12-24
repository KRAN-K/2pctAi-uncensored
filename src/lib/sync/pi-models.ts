// What is installed on the Pi at home (names, sizes), for the Models page.
// The Pi's gateway answers /v1/ai/installed; the session token is the key.

export interface PiModel {
  name: string
  size: number
  modified: string
  family: string
  parameters: string
  quantization: string
}

export async function fetchPiModels(
  serverUrl: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<PiModel[]> {
  const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/ai/installed`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 502) throw new Error('The AI on the Pi is not answering right now.')
  if (res.status === 401) throw new Error('Your sign-in ran out. Sign in again in Settings.')
  if (!res.ok) throw new Error(`The Pi answered ${res.status}.`)
  const j = (await res.json()) as { models?: PiModel[] }
  return Array.isArray(j.models) ? j.models : []
}

/** Load a model into the Pi's memory now and keep it there ("-1"), or let it go ("0"). Can take a minute or two. */
export async function preloadPiModel(
  serverUrl: string,
  token: string,
  model: string,
  keepAlive: '-1' | '0' = '-1',
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/ai/preload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, keep_alive: keepAlive }),
  })
  if (res.status === 401) throw new Error('Your sign-in ran out. Sign in again in Settings.')
  if (!res.ok) throw new Error('The Pi could not load that model.')
}

export interface LoadedModel { name: string; kept: boolean }

/** Which models are in the Pi's memory right now, and which are kept there for good. */
export async function fetchLoadedModels(serverUrl: string, token: string, fetchFn: typeof fetch = fetch): Promise<LoadedModel[]> {
  const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/ai/loaded`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) return [] // an older gateway has no such page: show nothing rather than an error
  const j = (await res.json()) as { models?: LoadedModel[] }
  return Array.isArray(j.models) ? j.models : []
}
