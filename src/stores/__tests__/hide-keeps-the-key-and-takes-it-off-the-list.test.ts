import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Hide (Doug, 2026-12-29): a provider he no longer wants cluttering the
// Settings list or the model picker, but whose key he wants kept for later
// (xKiro was the concrete case). `hiddenByUser` is independent of
// enabled/disabledByUser: hiding never touches the key, address or enabled
// state, it only takes the row out of providerRowIds and out of
// getEnabledProviders. Unhide clears the flag and nothing else, so the row
// comes back exactly as it was. Same mocking scaffold as
// providerStore.compat-slots.test.ts, because `keychainReady` is module-level
// state and these tests re-import the store per case.

const vault = vi.hoisted(() => ({
  secretGet: vi.fn(),
  secretSet: vi.fn(),
  secretDelete: vi.fn(),
  secretParkGet: vi.fn(),
  secretParkSet: vi.fn(),
  secretParkDelete: vi.fn(),
}))
const darkened = vi.hoisted(() => ({ announce: vi.fn() }))

vi.mock('../../api/providers/client-cache', () => ({ clearProviderCache: vi.fn() }))
vi.mock('../../api/backend', () => vault)
vi.mock('../../lib/provider-slot-darkening', () => ({ announceDarkenedSlots: darkened.announce }))
vi.mock('../../lib/builtin-slot-eviction', () => ({ onLocalSlotChanged: vi.fn() }))

async function freshStore() {
  vi.resetModules()
  const mod = await import('../providerStore')
  return mod.useProviderStore
}

function installLocalStorage(): Map<string, string> {
  const map = new Map<string, string>()
  const ls = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(k, String(v)) },
    removeItem: (k: string) => { map.delete(k) },
    clear: () => { map.clear() },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size },
  }
  vi.stubGlobal('localStorage', ls)
  vi.stubGlobal('window', { localStorage: ls })
  return map
}

describe('hiding a provider', () => {
  beforeEach(() => {
    for (const fn of Object.values(vault)) fn.mockReset()
    darkened.announce.mockReset()
    installLocalStorage()
    vault.secretGet.mockRejectedValue(new Error('keychain unavailable (web build)'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('drops a hidden fixed slot from getEnabledProviders but keeps its key', async () => {
    const useStore = await freshStore()
    useStore.getState().setProviderConfig('anthropic', { enabled: true })
    useStore.getState().setProviderApiKey('anthropic', 'sk-ant-secret')
    expect(useStore.getState().getEnabledProviders().map((p) => p.id)).toContain('anthropic')

    useStore.getState().setProviderConfig('anthropic', { hiddenByUser: true })
    const ids = useStore.getState().getEnabledProviders().map((p) => p.id)
    expect(ids).not.toContain('anthropic')
    // Still enabled underneath, still has its key - hiding never touched either.
    expect(useStore.getState().providers.anthropic.enabled).toBe(true)
    expect(useStore.getState().getProviderApiKey('anthropic')).toBe('sk-ant-secret')

    useStore.getState().setProviderConfig('anthropic', { hiddenByUser: false })
    expect(useStore.getState().getEnabledProviders().map((p) => p.id)).toContain('anthropic')
  })

  it('drops a hidden openai-compatible entry (the xKiro case) but keeps its key', async () => {
    const useStore = await freshStore()
    const entryId = useStore.getState().addOpenAIEntry({ name: 'xKiro', baseUrl: 'https://xkiro.example/v1', isLocal: false })
    useStore.getState().setOpenAIEntryApiKey(entryId, 'xk-secret-1')
    expect(useStore.getState().getEnabledProviders().some((p) => p.entryId === entryId)).toBe(true)

    useStore.getState().updateOpenAIEntry(entryId, { hiddenByUser: true })
    expect(useStore.getState().getEnabledProviders().some((p) => p.entryId === entryId)).toBe(false)
    const entry = useStore.getState().openaiEntries.find((e) => e.entryId === entryId)
    expect(entry?.enabled).toBe(true)
    expect(useStore.getState().getOpenAIEntryApiKey(entryId)).toBe('xk-secret-1')

    useStore.getState().updateOpenAIEntry(entryId, { hiddenByUser: false })
    expect(useStore.getState().getEnabledProviders().some((p) => p.entryId === entryId)).toBe(true)
  })
})

describe('provider-visibility: hidden rows', () => {
  it('providerRowIds drops a hidden row even if it is enabled or user-disabled', async () => {
    const { providerRowIds, hiddenProviderRowIds } = await import('../../lib/provider-visibility')
    const providers = {
      a: { enabled: true },
      b: { enabled: false, disabledByUser: true },
      c: { enabled: true, hiddenByUser: true },
      d: { enabled: false, disabledByUser: true, hiddenByUser: true },
    }
    expect(providerRowIds(providers).sort()).toEqual(['a', 'b'])
    expect(hiddenProviderRowIds(providers).sort()).toEqual(['c', 'd'])
  })

  it('noChatBackendEnabled treats a hidden provider as not offering anything', async () => {
    const { noChatBackendEnabled } = await import('../../lib/provider-visibility')
    const providers = { ollama: { enabled: true, hiddenByUser: true } }
    expect(noChatBackendEnabled(providers, 'local')).toBe(true)
  })
})
