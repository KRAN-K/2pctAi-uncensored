// The website cannot read other sites from the browser, so the Pi does it: search and read a page.
// Reads only. Nothing here logs in, posts or clicks.

export interface PiWebTarget { serverUrl: string; token: string }

const base = (t: PiWebTarget) => t.serverUrl.replace(/\/+$/, '')
const auth = (t: PiWebTarget) => ({ Authorization: `Bearer ${t.token}` })

async function detail(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { detail?: unknown }
    if (typeof j.detail === 'string') return j.detail
  } catch { /* no body */ }
  return `The Pi answered ${res.status}.`
}

export interface PiSearchHit { title: string; url: string; snippet: string }

export async function piWebSearch(t: PiWebTarget, query: string, n = 5, f: typeof fetch = fetch): Promise<PiSearchHit[]> {
  const res = await f(`${base(t)}/v1/search?q=${encodeURIComponent(query)}&n=${Math.min(Math.max(n, 1), 10)}`, { headers: auth(t) })
  if (!res.ok) throw new Error(await detail(res))
  return ((await res.json()) as { results?: PiSearchHit[] }).results ?? []
}

export interface PiPage { url: string; status: number; title: string; text: string; truncated: boolean }

export async function piWebFetch(t: PiWebTarget, url: string, maxChars = 40000, f: typeof fetch = fetch): Promise<PiPage> {
  const res = await f(`${base(t)}/v1/web/fetch?url=${encodeURIComponent(url)}&max_chars=${Math.min(Math.max(maxChars, 500), 40000)}`, { headers: auth(t) })
  if (!res.ok) throw new Error(await detail(res))
  return (await res.json()) as PiPage
}
