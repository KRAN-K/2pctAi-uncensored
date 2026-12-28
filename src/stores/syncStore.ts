import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import type { SyncMemory } from '../lib/sync/engine'

/** Sync settings of THIS device. The server address and what both sides last
 *  agreed on, and this device's 2%Ai session token (from the server, not
 *  Google's: Google's own token never reaches the app). */
interface SyncState extends SyncMemory {
  enabled: boolean
  serverUrl: string
  /** Long-lived session token for this device. Empty when signed out. */
  token: string
  email: string
  cursor: number
  lastSyncAt: number
  lastError: string
  set: (p: Partial<SyncState>) => void
  reset: () => void
}

const EMPTY = {
  enabled: false, serverUrl: 'https://ai.2pct.app', token: '', email: '',
  cursor: 0, lastSyncAt: 0, lastError: '',
  synced: {} as Record<string, number>, settingsHash: null as string | null, settingsUpdatedAt: 0,
  prefsHash: null as string | null, prefsUpdatedAt: 0,
  secretsHash: null as string | null, secretsUpdatedAt: 0,
}

export const useSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      ...EMPTY,
      set: (p) => set(p),
      // Signing out: forget the account's bookkeeping, keep the local data.
      reset: () => set({ ...EMPTY }),
    }),
    { name: 'locally-uncensored-sync', storage: safeJSONStorage() },
  ),
)
