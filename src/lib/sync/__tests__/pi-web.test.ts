import { describe, expect, it, vi } from 'vitest'
import { piWebFetch, piWebSearch } from '../pi-web'

const t = { serverUrl: 'https://ai.example/', token: 'tkn' }
const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch

describe('pi-web', () => {
  it('searches with the sign-in header', async () => {
    const f = ok({ results: [{ title: 'a', url: 'https://a.example', snippet: 's' }] })
    expect(await piWebSearch(t, 'door lock', 5, f)).toHaveLength(1)
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toBe('https://ai.example/v1/search?q=door%20lock&n=5')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tkn')
  })
  it('reads a page and says why a closed address failed', async () => {
    expect((await piWebFetch(t, 'https://a.example', 40000, ok({ url: 'u', status: 200, title: 't', text: 'x', truncated: false }))).text).toBe('x')
    const f = vi.fn(async () => new Response(JSON.stringify({ detail: 'that address is closed' }), { status: 403 })) as unknown as typeof fetch
    await expect(piWebFetch(t, 'http://localhost', 40000, f)).rejects.toThrow('closed')
  })
})
