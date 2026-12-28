import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Doug, 2026-12-28: cloud provider API keys (extra OpenAI-compat slots, the
// additional entries, and the Anthropic slot) travel between devices when
// signed in. The shared `openai` slot (the device's own local/main backend)
// is deliberately left out — see providerStore.ts's syncableSecrets comment.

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

function installLocalStorage(): void {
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
}

describe('providerStore: synced secrets', () => {
  beforeEach(() => {
    for (const fn of Object.values(vault)) fn.mockReset()
    darkened.announce.mockReset()
    installLocalStorage()
    vault.secretGet.mockRejectedValue(new Error('keychain unavailable (web build)'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gathers only cloud backends, never the shared openai slot, never a local one', async () => {
    const useStore = await freshStore()
    useStore.getState().setProviderApiKey('anthropic', 'sk-ant-1')
    useStore.getState().setProviderConfig('anthropic', { enabled: true })
    useStore.getState().addCompatProvider({ slug: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', isLocal: false })
    useStore.getState().setProviderApiKey('openai-groq', 'gsk-1')
    useStore.getState().addCompatProvider({ slug: 'home', name: 'Home llama.cpp', baseUrl: 'http://192.168.1.5:8080/v1', isLocal: true })
    const xkiro = useStore.getState().addOpenAIEntry({ name: 'xKiro', baseUrl: 'https://api.xkiro.com/v1', isLocal: false })
    useStore.getState().setOpenAIEntryApiKey(xkiro, 'xk-1')
    useStore.getState().addOpenAIEntry({ name: 'My LAN box', baseUrl: 'http://10.0.0.9:11434/v1', isLocal: true })

    const secrets = useStore.getState().syncableSecrets()
    expect(secrets.fixed.anthropic).toEqual({ name: 'Anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant-1', enabled: true })
    expect(secrets.fixed['openai-groq']).toEqual({ name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk-1', enabled: false })
    expect(secrets.fixed['openai-home']).toBeUndefined()
    expect(secrets.fixed.openai).toBeUndefined()
    expect(secrets.entries[xkiro]).toEqual({ name: 'xKiro', baseUrl: 'https://api.xkiro.com/v1', apiKey: 'xk-1', enabled: true })
    expect(Object.keys(secrets.entries)).toHaveLength(1)
  })

  it('applying a pulled snapshot adds a new entry under the SAME id and fills in its key', async () => {
    const useStore = await freshStore()
    useStore.getState().applySyncedSecrets({
      fixed: { 'openai-groq': { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk-1', enabled: true } },
      entries: { 'xkiro-9f3a': { name: 'xKiro', baseUrl: 'https://api.xkiro.com/v1', apiKey: 'xk-1', enabled: true } },
    })
    expect(useStore.getState().providers['openai-groq']?.baseUrl).toBe('https://api.groq.com/openai/v1')
    expect(useStore.getState().getProviderApiKey('openai-groq')).toBe('gsk-1')
    const entry = useStore.getState().openaiEntries.find((e) => e.entryId === 'xkiro-9f3a')
    expect(entry?.name).toBe('xKiro')
    expect(useStore.getState().getOpenAIEntryApiKey('xkiro-9f3a')).toBe('xk-1')
  })

  it('applying again updates the same backend instead of duplicating it, and keeps a local enable/disable choice', async () => {
    const useStore = await freshStore()
    const patch = { fixed: {}, entries: { 'xkiro-9f3a': { name: 'xKiro', baseUrl: 'https://api.xkiro.com/v1', apiKey: 'xk-1', enabled: true } } }
    useStore.getState().applySyncedSecrets(patch)
    useStore.getState().updateOpenAIEntry('xkiro-9f3a', { enabled: false, disabledByUser: true })
    useStore.getState().applySyncedSecrets({ fixed: {}, entries: { 'xkiro-9f3a': { name: 'xKiro (renamed)', baseUrl: 'https://api.xkiro.com/v1', apiKey: 'xk-2', enabled: true } } })
    expect(useStore.getState().openaiEntries.filter((e) => e.entryId === 'xkiro-9f3a')).toHaveLength(1)
    expect(useStore.getState().openaiEntries.find((e) => e.entryId === 'xkiro-9f3a')?.name).toBe('xKiro (renamed)')
    expect(useStore.getState().getOpenAIEntryApiKey('xkiro-9f3a')).toBe('xk-2')
  })

  it('never touches the shared openai slot even if a patch named it', async () => {
    const useStore = await freshStore()
    const before = useStore.getState().providers.openai
    useStore.getState().applySyncedSecrets({ fixed: { openai: { name: 'Sneaky', baseUrl: 'https://sneaky.example/v1', apiKey: 'k', enabled: true } }, entries: {} })
    expect(useStore.getState().providers.openai).toBe(before)
  })
})
