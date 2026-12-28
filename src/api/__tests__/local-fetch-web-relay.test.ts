/**
 * The web build's fallback when a direct browser fetch to a cloud provider
 * dies on CORS (no server-side Rust proxy to lean on, unlike Tauri): a
 * signed-in device may ask the Pi's /v1/relay to make the call instead
 * (web-relay.ts). Pinned here:
 *  - webRelay: false (the default) never touches the relay, even signed in.
 *  - webRelay: true but signed out still surfaces the original fetch error.
 *  - webRelay: true and signed in retries through the Pi, and that response
 *    (status, body and all) is what the caller sees.
 *  - an aborted signal never falls through to the relay.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../../stores/syncStore', () => ({
  useSyncStore: { getState: () => syncState },
}))

import { localFetch, localFetchStream } from '../backend'
import { isRecord } from '../../types/json-guards'

let syncState: { enabled: boolean; token: string; serverUrl: string }
const fetchMock = vi.fn()

function tauriMode(on: boolean) {
  const existing: unknown = Reflect.get(globalThis, 'window')
  const w: Record<string, unknown> = isRecord(existing) ? existing : {}
  Reflect.set(globalThis, 'window', w)
  if (on) w.__TAURI_INTERNALS__ = {}
  else { delete w.__TAURI_INTERNALS__; delete w.__TAURI__ }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  tauriMode(false)
  syncState = { enabled: true, token: 'sess_abc', serverUrl: 'https://ai.2pct.app' }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('localFetch, web build, webRelay: false', () => {
  it('never calls the relay, even signed in', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(localFetch('https://api.xkiro.com/v1/models', { webRelay: false })).rejects.toThrow('Failed to fetch')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://api.xkiro.com/v1/models', expect.anything())
  })
})

describe('localFetch, web build, webRelay: true', () => {
  it('surfaces the original error when signed out of sync', async () => {
    syncState = { enabled: false, token: '', serverUrl: 'https://ai.2pct.app' }
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(localFetch('https://api.xkiro.com/v1/models', { webRelay: true })).rejects.toThrow('Failed to fetch')

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries through the Pi relay when signed in, and returns its answer', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === 'https://api.xkiro.com/v1/models') return Promise.reject(new TypeError('Failed to fetch'))
      return Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }))
    })

    const res = await localFetch('https://api.xkiro.com/v1/models', {
      headers: { Authorization: 'Bearer sk-xkiro' },
      webRelay: true,
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: [] })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [relayUrl, relayInit] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(relayUrl).toBe('https://ai.2pct.app/v1/relay')
    expect(relayInit.headers).toMatchObject({ Authorization: 'Bearer sess_abc' })
    const body = JSON.parse(relayInit.body as string)
    expect(body).toMatchObject({
      url: 'https://api.xkiro.com/v1/models',
      headers: { Authorization: 'Bearer sk-xkiro' },
    })
  })

  it('never tries the relay for an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    fetchMock.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))

    await expect(
      localFetch('https://api.xkiro.com/v1/models', { webRelay: true, signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('localFetchStream, web build, webRelay: true', () => {
  it('retries a streaming call through the relay when the direct fetch dies', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === 'https://api.xkiro.com/v1/chat/completions') return Promise.reject(new TypeError('Failed to fetch'))
      return Promise.resolve(new Response('data: [DONE]\n\n', { status: 200 }))
    })

    const res = await localFetchStream('https://api.xkiro.com/v1/chat/completions', {
      method: 'POST',
      body: '{"stream":true}',
      webRelay: true,
    })

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('data: [DONE]\n\n')
    const [relayUrl] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(relayUrl).toBe('https://ai.2pct.app/v1/relay')
  })

  it('webRelay: false still returns the no-proxy-in-this-build error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    const res = await localFetchStream('https://api.xkiro.com/v1/chat/completions', { webRelay: false })

    expect(res.status).toBe(500)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
