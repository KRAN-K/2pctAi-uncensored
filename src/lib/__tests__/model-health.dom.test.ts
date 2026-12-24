// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { checkRoute, loadHealth, rememberHealth } from '../model-health'

const T = { serverUrl: 'https://x', token: 't' }
const sse = (chunks: string[]) => new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close() } }), { status: 200 })

describe('checkRoute', () => {
  it('is green on a quick first word and ignores keep-alive pings', async () => {
    let t = 0
    const f = (async () => { t += 3000; return sse([': still working\n\n', 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n']) }) as unknown as typeof fetch
    const h = await checkRoute(T, 'a', f, () => t)
    expect(h.state).toBe('ok')
  })
  it('is yellow when the first word takes long', async () => {
    let t = 0
    const f = (async () => { t += 60000; return sse(['data: {"x":1}\n\n']) }) as unknown as typeof fetch
    expect((await checkRoute(T, 'a', f, () => t)).state).toBe('slow')
  })
  it('is red on an error event, a bad status, or no answer', async () => {
    const e1 = (async () => sse(['data: {"error":{"message":"engine crashed"}}\n\n'])) as unknown as typeof fetch
    const h1 = await checkRoute(T, 'a', e1)
    expect(h1.state).toBe('fail'); expect(h1.msg).toBe('engine crashed')
    const e2 = (async () => new Response('', { status: 502 })) as unknown as typeof fetch
    expect((await checkRoute(T, 'a', e2)).state).toBe('fail')
    const e3 = (async () => { throw new TypeError('x') }) as unknown as typeof fetch
    expect((await checkRoute(T, 'a', e3)).state).toBe('fail')
  })
  it('remembers results on this device', () => {
    localStorage.clear()
    rememberHealth('a', { state: 'ok', ms: 1, at: 1, msg: '' })
    expect(loadHealth().a.state).toBe('ok')
  })
})
