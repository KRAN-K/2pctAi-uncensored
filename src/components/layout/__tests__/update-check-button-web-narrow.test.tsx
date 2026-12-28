/**
 * @vitest-environment jsdom
 *
 * The website runs the desktop header on a phone's narrow screen (there is no
 * mobile shell there). The long "New build: tap to reload" copy used to run
 * into the logo next to it. Below NARROW_VIEWPORT_WIDTH the label hides, same
 * as the desktop button already does below `md` — the colour and the version
 * swap still say there's an update.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.mock('../../../lib/hosted-web', async (orig) => ({ ...(await orig<typeof import('../../../lib/hosted-web')>()), isHostedWeb: () => true }))
const fetchLatest = vi.fn()
vi.mock('../../../lib/android-update', async (orig) => ({ ...(await orig<typeof import('../../../lib/android-update')>()), fetchLatestBuild: () => fetchLatest(), currentBuildId: () => 'aaaaaaa1111' }))
import { UpdateCheckButton } from '../UpdateCheckButton'
import { useUIStore } from '../../../stores/uiStore'
import { useUpdateStore } from '../../../stores/updateStore'

beforeEach(() => {
  fetchLatest.mockReset()
  useUpdateStore.setState({ currentVersion: '3.1.15' } as never)
  useUIStore.setState({ viewportWidth: 1280 })
})

describe('UpdateCheckButton on the website, narrow', () => {
  it('shows the full phone copy at a normal width', async () => {
    useUIStore.setState({ viewportWidth: 1280 })
    fetchLatest.mockResolvedValue('bbbbbbb2222')
    render(<UpdateCheckButton />)
    await waitFor(() => expect(screen.getByTestId('update-check-button').textContent).toContain('New build: tap to reload'))
    const label = screen.getByText('New build: tap to reload')
    expect(label.className).not.toContain('hidden')
  })

  it('hides the phone copy below the narrow breakpoint, keeping the version', async () => {
    useUIStore.setState({ viewportWidth: 375 })
    fetchLatest.mockResolvedValue('bbbbbbb2222')
    render(<UpdateCheckButton />)
    await waitFor(() => expect(screen.getByTestId('update-check-button').getAttribute('data-update')).toBe('yes'))
    const label = screen.getByText('New build: tap to reload')
    expect(label.className).toContain('hidden')
    expect(screen.getByTestId('update-check-button').textContent).toContain('v3.1.15')
  })
})
