import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import { CHECK_IN_CHOICES } from '../lib/check-in'

interface CheckInState {
  /** 0 = off. */
  seconds: number
  setSeconds: (s: number) => void
}

export const useCheckInStore = create<CheckInState>()(
  persist(
    (set) => ({
      seconds: 0,
      setSeconds: (s) => set({ seconds: (CHECK_IN_CHOICES as readonly number[]).includes(s) ? s : 0 }),
    }),
    { name: 'locally-uncensored-check-in', storage: safeJSONStorage() },
  ),
)
