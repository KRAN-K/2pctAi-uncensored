// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { fetchPiModels, fetchLoadedModels } = vi.hoisted(() => ({ fetchPiModels: vi.fn(), fetchLoadedModels: vi.fn(async (): Promise<{ name: string; kept: boolean }[]> => []) }))
vi.mock('../../../lib/sync/pi-models', async (orig) => ({ ...(await orig<typeof import('../../../lib/sync/pi-models')>()), fetchPiModels, fetchLoadedModels }))
import { useSyncStore } from '../../../stores/syncStore'
import { PiModelsPanel } from '../PiModelsPanel'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

describe('PiModelsPanel health check', () => {
  it('checks an installed model on this device and shows a green dot', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    fetchPiModels.mockResolvedValue([{ name: 'huihui_ai/qwen3-abliterated:4b', size: 1, parameters: '4B', quantization: 'Q4' }])
    const f = vi.fn(async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"a":1}\n\n')); c.close() } }), { status: 200 }))
    vi.stubGlobal('fetch', f)
    render(<PiModelsPanel />)
    fireEvent.click(await screen.findByTestId('pi-model-check'))
    await waitFor(() => expect(screen.getByTestId('pi-model-health').getAttribute('data-state')).toBe('ok'))
    expect(JSON.parse(String((f.mock.calls.find((c) => String((c as unknown as [string])[0]).includes('/chat')) as unknown as [string, RequestInit])[1].body)).model).toBe('huihui_ai/qwen3-abliterated:4b')
  })
  it('shows a green kept-loaded button for a model the Pi keeps in memory', async () => {
    useSyncStore.setState({ token: 't', serverUrl: 'https://x' })
    fetchPiModels.mockResolvedValue([{ name: 'a:4b', size: 1, parameters: '4B', quantization: 'Q4' }, { name: 'b:7b', size: 1, parameters: '7B', quantization: 'Q4' }])
    fetchLoadedModels.mockResolvedValue([{ name: 'a:4b', kept: true }, { name: 'b:7b', kept: false }])
    render(<PiModelsPanel />)
    await waitFor(() => expect(screen.getAllByTestId('pi-keep-loaded').map((b) => b.getAttribute('data-state'))).toEqual(['kept', 'warm']))
  })
})
