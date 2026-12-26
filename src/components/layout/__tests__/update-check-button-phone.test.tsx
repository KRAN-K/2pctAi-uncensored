/**
 * @vitest-environment jsdom
 *
 * On the Android app the version button compares its build with android-latest and says so:
 * "Up to date" or "New build: tap to update" (which opens the APK download).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const open = vi.fn()
vi.mock('../../../api/backend', async (orig) => ({ ...(await orig<typeof import('../../../api/backend')>()), isTauri: () => true, openExternal: (u: string) => open(u) }))
vi.mock('../../../lib/device-kind', async (orig) => ({ ...(await orig<typeof import('../../../lib/device-kind')>()), isAndroid: () => true }))
const fetchRel = vi.fn()
vi.mock('../../../lib/android-update', async (orig) => ({ ...(await orig<typeof import('../../../lib/android-update')>()), fetchAndroidRelease: () => fetchRel(), currentBuildId: () => 'aaaaaaa1111' }))
import { UpdateCheckButton } from '../UpdateCheckButton'
import { useUpdateStore } from '../../../stores/updateStore'

beforeEach(() => { open.mockClear(); fetchRel.mockReset(); useUpdateStore.setState({ currentVersion: '3.1.15' } as never) })

describe('UpdateCheckButton on the Android app', () => {
  it('says it is up to date when the newest build is this one', async () => {
    fetchRel.mockResolvedValue({ build: 'aaaaaaa1111ffff', apkUrl: 'https://github.com/x.apk', publishedAt: '' })
    render(<UpdateCheckButton />)
    await waitFor(() => expect(screen.getByTestId('update-check-button').textContent).toContain('Up to date'))
    expect(screen.getByTestId('update-check-button').getAttribute('data-update')).toBe('no')
  })
  it('turns green on a newer build and opens the download on a tap', async () => {
    fetchRel.mockResolvedValue({ build: 'bbbbbbb2222', apkUrl: 'https://github.com/KRAN-K/x.apk', publishedAt: '' })
    render(<UpdateCheckButton />)
    await waitFor(() => expect(screen.getByTestId('update-check-button').textContent).toContain('New build: tap to update'))
    expect(screen.getByTestId('update-check-button').getAttribute('data-update')).toBe('yes')
    fireEvent.click(screen.getByTestId('update-check-button'))
    expect(open).toHaveBeenCalledWith('https://github.com/KRAN-K/x.apk')
  })
  it('says so when GitHub cannot be reached', async () => {
    fetchRel.mockRejectedValue(new Error('offline'))
    render(<UpdateCheckButton />)
    await waitFor(() => expect(screen.getByTestId('update-check-button').textContent).toContain('Could not check'))
  })
})
