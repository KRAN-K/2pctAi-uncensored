import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import type { SyncMemory } from '../lib/sync/engine'

/** Sync settings of THIS device. The server address and what both sides last
 *  agreed on. The Google sign-in token is never stored here. */
interface SyncState extends SyncMemory {
  enabled: boolean
  serverUrl: string
  /** Google OAuth client ID of this app (a public value, not a secret). */
  clientId: string
  email: string
  cursor: number
  lastSyncAt: number
  lastError: string
  set: (p: Partial<SyncState>) => void
  reset: () => void
}

const EMPTY = {
  enabled: false, serverUrl: 'https://2pct.app/sync', clientId: '', email: '',
  cursor: 0, lastSyncAt: 0, lastError: '',
  synced: {} as Record<string, number>, settingsHash: null as string | null, settingsUpdatedAt: 0,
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
