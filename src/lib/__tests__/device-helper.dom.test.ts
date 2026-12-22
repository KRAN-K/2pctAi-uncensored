// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerApproval, askToChange, getHelperConfig, helperCall, saveHelperConfig, useDeviceApprovals } from '../device-helper'

beforeEach(() => { localStorage.clear(); useDeviceApprovals.setState({ sessionOn: false, queue: [] }) })
afterEach(() => vi.restoreAllMocks())

const ok = (j: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(j), { status }))

describe('device helper client', () => {
  it('keeps the address and token, trims the address, and forgets them on null', () => {
    saveHelperConfig({ url: 'http://127.0.0.1:8799/', token: ' abc ' })
    expect(getHelperConfig()).toEqual({ url: 'http://127.0.0.1:8799', token: 'abc' })
    saveHelperConfig(null)
    expect(getHelperConfig()).toBeNull()
  })

  it('sends the token as a bearer and returns the answer', async () => {
    saveHelperConfig({ url: 'http://127.0.0.1:8799', token: 'tok' })
    const f = ok({ ok: true })
    await helperCall('/v1/info', { a: 1 }, f as unknown as typeof fetch)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8799/v1/info')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('says something useful when the helper is off, the token is wrong, or the file is missing', async () => {
    saveHelperConfig({ url: 'http://127.0.0.1:8799', token: 'tok' })
    await expect(helperCall('/v1/info', {}, (async () => { throw new TypeError('x') }) as unknown as typeof fetch)).rejects.toThrow(/did not answer/)
    await expect(helperCall('/v1/info', {}, ok({ error: 'x' }, 401) as unknown as typeof fetch)).rejects.toThrow(/refused the token/)
    await expect(helperCall('/v1/read', {}, ok({ error: 'not found: /x' }, 404) as unknown as typeof fetch)).rejects.toThrow('not found: /x')
  })
})

describe('asking first', () => {
  it('waits for a yes, a no, and the session switch', async () => {
    const a = askToChange('Write a.txt', 'hello')
    expect(useDeviceApprovals.getState().queue).toHaveLength(1)
    answerApproval(useDeviceApprovals.getState().queue[0].id, true)
    expect(await a).toBe(true)

    const b = askToChange('Run ls', '')
    answerApproval(useDeviceApprovals.getState().queue[0].id, false)
    expect(await b).toBe(false)

    const c = askToChange('Make a folder', '')
    answerApproval(useDeviceApprovals.getState().queue[0].id, true, true)
    expect(await c).toBe(true)
    expect(useDeviceApprovals.getState().sessionOn).toBe(true)
    expect(await askToChange('No box now', '')).toBe(true)
    expect(useDeviceApprovals.getState().queue).toHaveLength(0)
  })
})
