// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { listRoutes, setRouteOrder, setRouteKey, patchRoute } = vi.hoisted(() => ({
  listRoutes: vi.fn(),
  setRouteOrder: vi.fn(async () => ({})),
  setRouteKey: vi.fn(async () => ({})),
  patchRoute: vi.fn(async () => ({})),
}))
vi.mock('../../../lib/sync/routes', async (orig) => ({ ...(await orig<typeof import('../../../lib/sync/routes')>()), listRoutes, setRouteOrder, setRouteKey, patchRoute }))
import { useSyncStore } from '../../../stores/syncStore'
import { RoutesPanel } from '../RoutesPanel'

const row = (id: string, over = {}) => ({ id, name: id, kind: 'pi', model: id, base_url: '', limit: null, enabled: true, note: '', has_key: false, installed: true, used: 0, state: 'ready', install_error: '', ...over })

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('RoutesPanel', () => {
  it('requires confirmation before a hosted route enters Auto', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [row('host', { kind: 'hosted', has_key: true, state: 'manual' })], threshold: 0.9, day: 'd', auto_free_only: true })
    render(<RoutesPanel />)
    const checkbox = await screen.findByLabelText('Free plan confirmed')
    fireEvent.click(checkbox)
    await waitFor(() => expect(patchRoute).toHaveBeenCalledWith({ serverUrl: 'https://x', token: 't' }, 'host', { free_only: true }))
  })
  it('fills a free provider example without submitting it', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [], threshold: 0.9, day: 'd' })
    render(<RoutesPanel />)
    await waitFor(() => expect(listRoutes).toHaveBeenCalled())
    fireEvent.click(screen.getByTestId('route-add'))
    fireEvent.change(screen.getByTestId('route-preset'), { target: { value: '0' } })
    expect((screen.getByPlaceholderText('Model name') as HTMLInputElement).value).toBe('openrouter/free')
    expect((screen.getByPlaceholderText('Requests per day (blank = no limit)') as HTMLInputElement).value).toBe('50')
  })
  it('shows the list, reorders, and saves a key without showing it again', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [row('venice', { kind: 'hosted', limit: 50, used: 12, state: 'needs-key', installed: null }), row('coder')], threshold: 0.9, day: 'd' })
    render(<RoutesPanel />)
    await waitFor(() => expect(screen.getAllByTestId('route-row')).toHaveLength(2))
    expect(screen.getByText(/12\/50 today/)).toBeTruthy()
    fireEvent.click(screen.getAllByTestId('route-down')[0])
    await waitFor(() => expect(setRouteOrder).toHaveBeenCalledWith({ serverUrl: 'https://x', token: 't' }, ['coder', 'venice']))
    fireEvent.click(screen.getByTestId('route-key'))
    const input = screen.getByTestId('route-key-input') as HTMLInputElement
    expect(input.type).toBe('password')
    fireEvent.change(input, { target: { value: 'sk-test' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    await waitFor(() => expect(setRouteKey).toHaveBeenCalledWith({ serverUrl: 'https://x', token: 't' }, 'venice', 'sk-test'))
  })
})
