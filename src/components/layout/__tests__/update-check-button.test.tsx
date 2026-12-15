/**
 * @vitest-environment jsdom
 *
 * The "Check for updates" button next to Settings: red letters while current,
 * green while a newer release exists, the version inside, and a click asks.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { UpdateCheckButton } from '../UpdateCheckButton'
import { useUpdateStore } from '../../../stores/updateStore'

const check = vi.fn(async (_force?: boolean) => {})
const clear = vi.fn()

function setStore(over: Record<string, unknown>) {
  useUpdateStore.setState({
    currentVersion: '3.1.11',
    latestVersion: null,
    updateAvailable: false,
    isChecking: false,
    lastCheckFailed: false,
    checkForUpdate: check,
    clearDismiss: clear,
    ...over,
  } as never)
}

beforeEach(() => { check.mockClear(); clear.mockClear() })

describe('UpdateCheckButton', () => {
  it('shows the version and red letters when there is no update', () => {
    setStore({})
    render(<UpdateCheckButton />)
    const b = screen.getByTestId('update-check-button')
    expect(b.textContent).toContain('Check for updates')
    expect(b.textContent).toContain('v3.1.11')
    expect(b.className).toContain('text-red-700')
    expect(b.className).not.toContain('text-emerald')
    expect(b.getAttribute('data-update')).toBe('no')
  })

  it('turns green and names the new version when an update exists', () => {
    setStore({ updateAvailable: true, latestVersion: '3.1.12' })
    render(<UpdateCheckButton />)
    const b = screen.getByTestId('update-check-button')
    expect(b.className).toContain('text-emerald-700')
    expect(b.className).not.toContain('text-red')
    expect(b.textContent).toContain('v3.1.11 → v3.1.12')
    expect(b.getAttribute('data-update')).toBe('yes')
  })

  it('a click checks for updates, forced, and lets a dismissed release show again', () => {
    setStore({})
    render(<UpdateCheckButton />)
    fireEvent.click(screen.getByTestId('update-check-button'))
    expect(check).toHaveBeenCalledTimes(1)
    expect(check).toHaveBeenCalledWith(true)
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('says it is checking and cannot be clicked twice', () => {
    setStore({ isChecking: true })
    render(<UpdateCheckButton />)
    const b = screen.getByTestId('update-check-button') as HTMLButtonElement
    expect(b.textContent).toContain('Checking')
    expect(b.disabled).toBe(true)
  })
})
