import { describe, expect, it } from 'vitest'
import { moved, setRouteOrder, setRouteKey } from '../routes'

const T = { serverUrl: 'https://x/', token: 't' }

describe('routes', () => {
  it('moves an entry one place and stops at the ends', () => {
    expect(moved(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moved(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(moved(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
  })
  it('sends the order and the key to the Pi with the sign-in', async () => {
    const seen: [string, RequestInit][] = []
    const f = (async (u: string, init: RequestInit) => { seen.push([u, init]); return new Response('{}', { status: 200 }) }) as unknown as typeof fetch
    await setRouteOrder(T, ['b', 'a'], f)
    await setRouteKey(T, 'venice-free', 'k', f)
    expect(seen[0][0]).toBe('https://x/v1/routes/order')
    expect(seen[0][1].body).toBe('{"order":["b","a"]}')
    expect(seen[1][0]).toBe('https://x/v1/routes/venice-free/key')
    expect((seen[1][1].headers as Record<string, string>).Authorization).toBe('Bearer t')
  })
})
