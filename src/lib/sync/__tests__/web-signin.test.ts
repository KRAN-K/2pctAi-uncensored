import { describe, it, expect } from 'vitest'
import { fetchClientId, exchangeCredential } from '../web-signin'

const json = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe('website sign-in (Google button on the page, no code)', () => {
  it('asks the Pi for the public client id', async () => {
    let url = ''
    const f = (async (u: string) => { url = u; return new Response(JSON.stringify({ google_client_id: 'abc.apps.googleusercontent.com' })) }) as unknown as typeof fetch
    expect(await fetchClientId('https://ai.2pct.app/', f)).toBe('abc.apps.googleusercontent.com')
    expect(url).toBe('https://ai.2pct.app/v1/signin-config')
  })
  it('says so when the Pi has no Google sign-in set up', async () => {
    await expect(fetchClientId('https://x', json(200, { google_client_id: '' }))).rejects.toThrow(/no Google sign-in/)
  })
  it('trades the Google answer for a session', async () => {
    expect(await exchangeCredential('https://x', 'cred', json(200, { token: '2pct_s_1', email: 'a@b.c' }))).toEqual({ token: '2pct_s_1', email: 'a@b.c' })
  })
  it('explains a 403 as "not on the approved list"', async () => {
    await expect(exchangeCredential('https://x', 'cred', json(403, {}))).rejects.toThrow(/approved list/)
  })
})
