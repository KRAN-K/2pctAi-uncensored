// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getHelperConfig, saveHelperConfig } from '../../../lib/device-helper'
import { DeviceHelperSettings } from '../DeviceHelperSettings'

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('DeviceHelperSettings', () => {
  it('a failed test never deletes the token that was already saved', async () => {
    saveHelperConfig({ url: 'http://127.0.0.1:8799', token: 'good' })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('blocked') }))
    render(<DeviceHelperSettings />)
    fireEvent.change(screen.getByTestId('device-token'), { target: { value: 'typo' } })
    fireEvent.click(screen.getByTestId('device-connect'))
    await waitFor(() => expect(screen.getByTestId('device-msg').textContent).toMatch(/kept/))
    expect(getHelperConfig()?.token).toBe('good')
  })

  it('a failed first connect saves nothing, a good one saves the token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('blocked') }))
    render(<DeviceHelperSettings />)
    fireEvent.change(screen.getByTestId('device-token'), { target: { value: 'tok' } })
    fireEvent.click(screen.getByTestId('device-connect'))
    await waitFor(() => expect(screen.getByTestId('device-msg').textContent).toMatch(/did not answer/))
    expect(getHelperConfig()).toBeNull()

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ host: 'pi', user: 'white' }), { status: 200 })))
    fireEvent.click(screen.getByTestId('device-connect'))
    await waitFor(() => expect(screen.getByTestId('device-msg').textContent).toMatch(/Connected to pi/))
    expect(getHelperConfig()?.token).toBe('tok')
  })
})
