/**
 * The user's quick replies (the buttons above the composer).
 *
 * Persisted, so they survive a restart. The list is the user's own: nothing in
 * the app reads it except the bar and its manager.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import {
  type QuickReply,
  MAX_QUICK_REPLIES,
  cleanQuickReplies,
  defaultQuickReplies,
  newQuickReplyId,
} from '../lib/quick-replies'

interface QuickRepliesState {
  replies: QuickReply[]
  /** One click inserts and sends. Off: a click inserts, the arrow sends. */
  clickSends: boolean
  /** The bar is folded into a single small button. */
  collapsed: boolean
  add: () => string | null
  update: (id: string, patch: Partial<Omit<QuickReply, 'id'>>) => void
  remove: (id: string) => void
  move: (id: string, delta: -1 | 1) => void
  setReplies: (list: QuickReply[]) => void
  restoreDefaults: () => void
  setClickSends: (on: boolean) => void
  setCollapsed: (on: boolean) => void
}

export const useQuickRepliesStore = create<QuickRepliesState>()(
  persist(
    (set, get) => ({
      replies: defaultQuickReplies(),
      clickSends: true,
      collapsed: false,
      add: () => {
        if (get().replies.length >= MAX_QUICK_REPLIES) return null
        const id = newQuickReplyId()
        set((s) => ({ replies: [...s.replies, { id, label: 'New reply', text: '', icon: '', enabled: false }] }))
        return id
      },
      update: (id, patch) =>
        set((s) => ({ replies: s.replies.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      remove: (id) => set((s) => ({ replies: s.replies.filter((r) => r.id !== id) })),
      move: (id, delta) =>
        set((s) => {
          const i = s.replies.findIndex((r) => r.id === id)
          const j = i + delta
          if (i < 0 || j < 0 || j >= s.replies.length) return s
          const next = [...s.replies]
          ;[next[i], next[j]] = [next[j], next[i]]
          return { replies: next }
        }),
      setReplies: (list) => set({ replies: cleanQuickReplies(list) }),
      restoreDefaults: () => set({ replies: defaultQuickReplies() }),
      setClickSends: (on) => set({ clickSends: on }),
      setCollapsed: (on) => set({ collapsed: on }),
    }),
    {
      name: 'locally-uncensored-quick-replies',
      storage: safeJSONStorage(),
      version: 1,
      // First version: nothing older to carry over.
      migrate: (persisted) => persisted as QuickRepliesState,
      partialize: (s) => ({ replies: s.replies, clickSends: s.clickSends, collapsed: s.collapsed }),
    },
  ),
)
