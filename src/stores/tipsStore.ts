import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import type { TipId } from '../lib/tips'

interface TipsState {
  dismissed: TipId[]
  dismiss: (id: TipId) => void
}

export const useTipsStore = create<TipsState>()(
  persist(
    (set) => ({
      dismissed: [],
      dismiss: (id) => set((s) => (s.dismissed.includes(id) ? s : { dismissed: [...s.dismissed, id] })),
    }),
    { name: 'locally-uncensored-tips', storage: safeJSONStorage() },
  ),
)
