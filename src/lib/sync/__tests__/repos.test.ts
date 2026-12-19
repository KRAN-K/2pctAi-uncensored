import { describe, expect, it } from 'vitest'
import { repoLine, repoPull, repoStatus } from '../repos'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const T = { serverUrl: 'https://x/', token: 't' }

describe('repos', () => {
  it('reads the status and builds the line', async () => {
    const f = (async () => json({ configured: true, allowed: true, running: false, last_sync: 5, repos: [{ name: 'a', files: 3 }, { name: 'b', files: 4 }] })) as unknown as typeof fetch
    const s = await repoStatus(T, f)
    expect(s.allowed).toBe(true)
    expect(repoLine(s)).toBe('GitHub: 2 repos, 7 files')
    expect(repoLine({ ...s, running: true, progress: '1/2 a' })).toContain('1/2 a')
    expect(repoLine({ ...s, repos: [] })).toBe('No GitHub repos pulled')
  })
  it('names what went wrong and sends the sign-in, never anything else', async () => {
    let auth = ''
    const f = (async (_u: string, i: RequestInit) => { auth = String((i.headers as Record<string, string>).Authorization); return json({}, 403) }) as unknown as typeof fetch
    await expect(repoPull(T, undefined, f)).rejects.toThrow(/not set up for your repos/)
    expect(auth).toBe('Bearer t')
    await expect(repoStatus(T, (async () => json({}, 503)) as unknown as typeof fetch)).rejects.toThrow(/GitHub is not set up/)
  })
})

describe('repoPull with a list', () => {
  it('sends only the named repos, and nothing in the body for all', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch
    await repoPull(T, ['KRAN-K/a'], f)
    await repoPull(T, undefined, f)
    const calls = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls
    expect(calls[0][1].body).toBe('{"repos":["KRAN-K/a"]}')
    expect(calls[1][1].body).toBeUndefined()
  })
})
