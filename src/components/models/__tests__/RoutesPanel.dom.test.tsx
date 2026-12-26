// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { listRoutes, setRouteOrder, setRouteKey, patchRoute, removeRoute } = vi.hoisted(() => ({
  removeRoute: vi.fn(async () => ({})),
  listRoutes: vi.fn(),
  setRouteOrder: vi.fn(async () => ({})),
  setRouteKey: vi.fn(async () => ({})),
  patchRoute: vi.fn(async () => ({})),
}))
vi.mock('../../../lib/sync/routes', async (orig) => ({ ...(await orig<typeof import('../../../lib/sync/routes')>()), listRoutes, setRouteOrder, setRouteKey, patchRoute, removeRoute }))
import { useSyncStore } from '../../../stores/syncStore'
import { RoutesPanel } from '../RoutesPanel'

const row = (id: string, over = {}) => ({ id, name: id, kind: 'pi', model: id, base_url: '', limit: null, enabled: true, note: '', has_key: false, installed: true, used: 0, state: 'ready', install_error: '', ...over })

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('RoutesPanel', () => {
  it('checks a model on this device and shows a green dot', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [row('a')], threshold: 0.9, day: 'd' })
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"a":1}\n\n')); c.close() } }), { status: 200 })))
    render(<RoutesPanel />)
    fireEvent.click(await screen.findByTestId('route-check'))
    await waitFor(() => expect(screen.getByTestId('route-health').getAttribute('data-state')).toBe('ok'))
    vi.unstubAllGlobals()
  })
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
    listRoutes.mockResolvedValue({ routes: [row('venice', { kind: 'hosted', limit: 50, used: 12, state: 'needs-key', installed: null }), row('coder'), row('other', { kind: 'hosted', state: 'needs-key', installed: null })], threshold: 0.9, day: 'd' })
    render(<RoutesPanel />)
    await waitFor(() => expect(screen.getAllByTestId('route-row')).toHaveLength(3))
    expect(screen.getByText(/12\/50 today/)).toBeTruthy()
    fireEvent.click(screen.getAllByTestId('route-down')[0])
    await waitFor(() => expect(setRouteOrder).toHaveBeenCalledWith({ serverUrl: 'https://x', token: 't' }, ['other', 'coder', 'venice']))
    fireEvent.click(screen.getAllByTestId('route-key')[0])
    const input = screen.getByTestId('route-key-input') as HTMLInputElement
    expect(input.type).toBe('password')
    fireEvent.change(input, { target: { value: 'sk-test' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    await waitFor(() => expect(setRouteKey).toHaveBeenCalledWith({ serverUrl: 'https://x', token: 't' }, 'venice', 'sk-test'))
  })

  it('keeps the models that need a key in their own section, and makes any of them the default for everyone', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [row('coder'), row('venice', { kind: 'hosted', has_key: true, state: 'ready', installed: null })], threshold: 0.9, day: 'd' })
    const f = vi.fn(async (_u: string, init?: RequestInit) => new Response(init?.method === 'PUT' ? '{"model":"route:venice"}' : '{"model":""}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    render(<RoutesPanel />)
    await screen.findAllByTestId('route-row')
    expect(screen.getByText(/Hosted models \(need an API key\)/)).toBeTruthy()
    expect(screen.getByText(/Pi models in the Auto list/)).toBeTruthy()
    const hosted = screen.getByText(/Hosted models \(need an API key\)/).closest('div')!.parentElement!
    expect(hosted.textContent).toContain('venice')
    fireEvent.click(screen.getAllByTestId('route-default-everyone')[0])
    await waitFor(() => expect(f.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'PUT' && String((c[1] as RequestInit).body).includes('route:venice'))).toBe(true))
  })

  it('has a lock that stops removal, and removes only after you confirm', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    listRoutes.mockResolvedValue({ routes: [row('a'), row('b', { protected: true })], threshold: 0.9, day: 'd', auto_free_only: true })
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<RoutesPanel />)
    await screen.findAllByTestId('route-remove')
    const [removeA, removeB] = screen.getAllByTestId('route-remove') as HTMLButtonElement[]
    expect(removeB.disabled).toBe(true)
    fireEvent.click(removeA)
    expect(removeRoute).not.toHaveBeenCalled()
    fireEvent.click(removeA)
    await waitFor(() => expect(removeRoute).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getAllByTestId('route-protect')[0])
    await waitFor(() => expect(patchRoute).toHaveBeenCalledWith(expect.anything(), 'a', { protected: true }))
  })
})
