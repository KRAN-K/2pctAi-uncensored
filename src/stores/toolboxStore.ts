import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import { cleanToolUrl } from '../lib/toolbox'

export interface CustomTool {
  id: string
  name: string
  url: string
}

interface ToolboxState {
  /** The address of each built-in tool, by tool id. */
  urls: Record<string, string>
  custom: CustomTool[]
  /** Returns false when the address is not a web address. */
  setUrl: (id: string, raw: string) => boolean
  addCustom: (name: string, raw: string) => boolean
  removeCustom: (id: string) => void
}

export const useToolboxStore = create<ToolboxState>()(
  persist(
    (set) => ({
      urls: {},
      custom: [],
      setUrl: (id, raw) => {
        const url = cleanToolUrl(raw)
        if (!url) return false
        set((s) => ({ urls: { ...s.urls, [id]: url } }))
        return true
      },
      addCustom: (name, raw) => {
        const url = cleanToolUrl(raw)
        const n = name.trim()
        if (!url || !n) return false
        set((s) => ({ custom: [...s.custom, { id: `custom-${Date.now()}-${s.custom.length}`, name: n, url }] }))
        return true
      },
      removeCustom: (id) => set((s) => ({ custom: s.custom.filter((t) => t.id !== id) })),
    }),
    { name: 'locally-uncensored-toolbox', storage: safeJSONStorage() },
  ),
)
