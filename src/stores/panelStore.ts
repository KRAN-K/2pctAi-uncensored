import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'

/**
 * The two side bars (2%Ai fork). The left one is the chat list (Sidebar.tsx, its open state is in
 * uiStore); the right one is RightPanel.tsx. Both can be collapsed, and Settings, Side bars,
 * decides which parts each one shows. Notes are kept per project ('' = no project).
 */
export type RightSection = 'chat' | 'tasks' | 'notes' | 'projectChats'
export type LeftSection = 'projects' | 'toolbox' | 'tips'

export const RIGHT_SECTIONS: ReadonlyArray<{ id: RightSection; label: string; hint: string }> = [
  { id: 'chat', label: 'Chat details and model', hint: 'The model, how many messages, which project' },
  { id: 'tasks', label: 'Tasks', hint: 'The plan the AI is working through in this chat' },
  { id: 'notes', label: 'Project notes', hint: 'Your own notes for the selected project' },
  { id: 'projectChats', label: 'Chats in this project', hint: 'Jump between the chats of the selected project' },
]

export const LEFT_SECTIONS: ReadonlyArray<{ id: LeftSection; label: string; hint: string }> = [
  { id: 'projects', label: 'Projects', hint: 'The project list under the chats' },
  { id: 'toolbox', label: 'Toolbox', hint: 'The tool shortcuts' },
  { id: 'tips', label: 'Tips', hint: 'The small tip at the bottom' },
]

export const RIGHT_WIDTH_MIN = 220
export const RIGHT_WIDTH_MAX = 520

export type FoldBlock = 'projects' | 'chats' | 'github' | 'unsynced'

interface PanelState {
  rightOpen: boolean
  rightWidth: number
  right: Record<RightSection, boolean>
  left: Record<LeftSection, boolean>
  notes: Record<string, string>
  /** Folded-up blocks of the left bar (Projects, Chats). Open by default. */
  folded: Record<FoldBlock, boolean>
  toggleFold: (id: FoldBlock) => void
  /** The GitHub repos (owner/name) ticked for "Refresh selected". */
  githubChecked: string[]
  toggleGithubChecked: (name: string) => void
  /** Your own one-line description of a model (key: the model's name), shown instead of the guessed one. */
  modelNotes: Record<string, string>
  /** The Pi model that is picked at every start ('' = none chosen). */
  defaultPiModel: string
  setDefaultPiModel: (model: string) => void
  setModelNote: (model: string, text: string) => void
  toggleRight: () => void
  setRightOpen: (open: boolean) => void
  setRightWidth: (w: number) => void
  setRightSection: (id: RightSection, on: boolean) => void
  setLeftSection: (id: LeftSection, on: boolean) => void
  setNote: (projectId: string, text: string) => void
}

export const clampRightWidth = (w: number): number => Math.min(RIGHT_WIDTH_MAX, Math.max(RIGHT_WIDTH_MIN, Math.round(w) || 300))

export const usePanelStore = create<PanelState>()(
  persist(
    (set) => ({
      rightOpen: false,
      rightWidth: 300,
      right: { chat: true, tasks: true, notes: true, projectChats: true },
      left: { projects: true, toolbox: true, tips: true },
      notes: {},
      folded: { projects: false, chats: false, github: true, unsynced: false },
      githubChecked: [],
      toggleGithubChecked: (name) => set((s) => ({ githubChecked: s.githubChecked.includes(name) ? s.githubChecked.filter((n) => n !== name) : [...s.githubChecked, name] })),
      toggleFold: (id) => set((s) => ({ folded: { ...s.folded, [id]: !s.folded[id] } })),
      modelNotes: {},
      defaultPiModel: '',
      setDefaultPiModel: (model) => set({ defaultPiModel: model }),
      setModelNote: (model, text) => set((s) => {
        const next = { ...s.modelNotes }
        if (text.trim()) next[model] = text.slice(0, 200)
        else delete next[model]
        return { modelNotes: next }
      }),
      toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
      setRightOpen: (open) => set({ rightOpen: open }),
      setRightWidth: (w) => set({ rightWidth: clampRightWidth(w) }),
      setRightSection: (id, on) => set((s) => ({ right: { ...s.right, [id]: on } })),
      setLeftSection: (id, on) => set((s) => ({ left: { ...s.left, [id]: on } })),
      setNote: (projectId, text) => set((s) => ({ notes: { ...s.notes, [projectId]: text } })),
    }),
    {
      name: 'side-panels',
      storage: safeJSONStorage(),
      partialize: (s) => ({ rightOpen: s.rightOpen, rightWidth: s.rightWidth, right: s.right, left: s.left, notes: s.notes, folded: s.folded, githubChecked: s.githubChecked, modelNotes: s.modelNotes, defaultPiModel: s.defaultPiModel }),
      // A saved choice from before a section existed must not hide the new one.
      merge: (saved, current) => {
        const p = (saved ?? {}) as Partial<PanelState>
        return { ...current, ...p, right: { ...current.right, ...(p.right ?? {}) }, left: { ...current.left, ...(p.left ?? {}) }, folded: { ...current.folded, ...(p.folded ?? {}) } }
      },
    },
  ),
)
