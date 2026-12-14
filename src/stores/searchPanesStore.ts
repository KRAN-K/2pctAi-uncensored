import { create } from 'zustand'

// The side windows that open when a search result is clicked. Not saved: they
// are a working view, and a restart should start clean.

export interface SearchPane {
  id: string
  conversationId: string
  term: string
}

/** At most this many windows side by side; the oldest one gives way. */
export const MAX_SEARCH_PANES = 3

interface SearchPanesState {
  panes: SearchPane[]
  open: (conversationId: string, term: string) => void
  close: (id: string) => void
  closeAll: () => void
}

export const useSearchPanesStore = create<SearchPanesState>()((set) => ({
  panes: [],
  open: (conversationId, rawTerm) =>
    set((s) => {
      const term = rawTerm.trim()
      if (!term) return s
      // The same chat with the same words is already open: leave it be.
      if (s.panes.some((p) => p.conversationId === conversationId && p.term.toLowerCase() === term.toLowerCase())) return s
      const id = `${conversationId}::${term.toLowerCase()}::${Date.now()}`
      return { panes: [...s.panes, { id, conversationId, term }].slice(-MAX_SEARCH_PANES) }
    }),
  close: (id) => set((s) => ({ panes: s.panes.filter((p) => p.id !== id) })),
  closeAll: () => set({ panes: [] }),
}))
