import { describe, it, expect, beforeEach, vi } from 'vitest'
import { newState, pairingCode, signInWithGoogle } from '../signin'
import { signOutOfSync, syncNow } from '../auto'
import { useSyncStore } from '../../../stores/syncStore'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(() => useSyncStore.getState().reset())

describe('sign in with Google (pairing)', () => {
  it('makes a long random hex state and a stable 6-character code', async () => {
    const s = newState()
    expect(s).toMatch(/^[0-9a-f]{48}$/)
    expect(newState()).not.toBe(s)
    const code = await pairingCode(s)
    expect(code).toMatch(/^[0-9A-F]{6}$/)
    expect(await pairingCode(s)).toBe(code)
  })

  it('matches the server: the code is the first 6 characters of sha256(state)', async () => {
    // sha256("ab"*16) computed by the Python server test helper
    const { createHash } = await import('node:crypto')
    const state = 'ab'.repeat(16)
    expect(await pairingCode(state)).toBe(createHash('sha256').update(state).digest('hex').slice(0, 6).toUpperCase())
  })

  it('opens the sign-in page with the state, shows the code, and returns the token when ready', async () => {
    const opened: string[] = []
    const codes: string[] = []
    let polls = 0
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toContain('/v1/pair/poll?state=')
      polls++
      return polls < 3 ? json({ pending: true }) : json({ token: '2pct_s_abc', email: 'doug@example.com' })
    }) as unknown as typeof fetch
    const got = await signInWithGoogle({
      serverUrl: 'https://ai.2pct.app/', onCode: (c) => codes.push(c),
      fetchFn, openFn: async (u) => { opened.push(u) }, sleep: async () => {},
    })
    expect(got).toEqual({ token: '2pct_s_abc', email: 'doug@example.com' })
    expect(opened[0]).toMatch(/^https:\/\/ai\.2pct\.app\/signin\?state=[0-9a-f]{48}$/)
    expect(codes[0]).toMatch(/^[0-9A-F]{6}$/)
    expect(polls).toBe(3)
  })

  it('keeps waiting through a dropped connection', async () => {
    let n = 0
    const fetchFn = (async () => {
      if (++n === 1) throw new TypeError('offline')
      return json({ token: '2pct_s_x', email: 'a@b.c' })
    }) as unknown as typeof fetch
    const got = await signInWithGoogle({ serverUrl: 'https://x', fetchFn, openFn: async () => {}, sleep: async () => {} })
    expect(got.token).toBe('2pct_s_x')
  })

  it('gives up after ten minutes and can be cancelled', async () => {
    let t = 0
    const fetchFn = (async () => json({ pending: true })) as unknown as typeof fetch
    await expect(signInWithGoogle({
      serverUrl: 'https://x', fetchFn, openFn: async () => {}, now: () => t, sleep: async () => { t += 60_000 },
    })).rejects.toThrow(/timed out/i)
    const ctl = new AbortController()
    ctl.abort()
    await expect(signInWithGoogle({ serverUrl: 'https://x', fetchFn, openFn: async () => {}, sleep: async () => {}, signal: ctl.signal }))
      .rejects.toThrow(/cancelled/i)
  })
})

describe('signed-in state', () => {
  it('does nothing when signed out', async () => {
    expect(await syncNow()).toBeNull()
  })

  it('a refused session signs the device out', async () => {
    useSyncStore.getState().set({ enabled: true, token: '2pct_s_old', email: 'a@b.c' })
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }))
    expect(await syncNow()).toBeNull()
    expect(useSyncStore.getState().token).toBe('')
    expect(useSyncStore.getState().lastError).toMatch(/sign in again/i)
    vi.unstubAllGlobals()
  })

  it('signing out tells the server and forgets the token but keeps nothing secret', async () => {
    useSyncStore.getState().set({ enabled: true, token: '2pct_s_t', email: 'a@b.c' })
    const calls: string[] = []
    await signOutOfSync((async (url: RequestInfo | URL) => { calls.push(String(url)); return json({ ok: true }) }) as unknown as typeof fetch)
    expect(calls[0]).toBe('https://ai.2pct.app/v1/logout')
    expect(useSyncStore.getState().token).toBe('')
    expect(useSyncStore.getState().email).toBe('')
  })
})
