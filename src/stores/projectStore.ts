import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'

/**
 * Projects for the left sidebar (2%Ai fork).
 *
 * A project is a named group of chats. It is either a normal chat project
 * (`'normal'`) or a code base project (`'codebase'`), which runs its chats in
 * the Coding Agent (stored internally as mode 'codex') on a working folder.
 * Any project can be switched between the two; the chats follow the project
 * (see `switchProjectKind` in lib/projects.ts).
 *
 * Pinned projects sort first. The selected project is runtime-only: a restart
 * opens on all chats, like before.
 */
export type ProjectKind = 'normal' | 'codebase'

export interface Project {
  id: string
  name: string
  kind: ProjectKind
  /** Working folder for a code base project. Empty until one is picked. */
  folder: string
  pinned: boolean
  createdAt: number
}

interface ProjectState {
  projects: Project[]
  /** Runtime only. null = all chats. */
  selectedProjectId: string | null
  addProject: (name: string, kind?: ProjectKind, folder?: string) => string
  renameProject: (id: string, name: string) => void
  deleteProject: (id: string) => void
  togglePin: (id: string) => void
  setKind: (id: string, kind: ProjectKind) => void
  setFolder: (id: string, folder: string) => void
  selectProject: (id: string | null) => void
}

function newId(): string {
  return `prj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Pinned first, then oldest first, so the list does not jump around. */
export function sortProjects(projects: readonly Project[]): Project[] {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => ({
      projects: [],
      selectedProjectId: null,

      addProject: (name, kind = 'normal', folder = '') => {
        const id = newId()
        const clean = name.trim() || 'New project'
        set((s) => ({
          projects: [...s.projects, { id, name: clean, kind, folder, pinned: false, createdAt: Date.now() }],
        }))
        return id
      },

      renameProject: (id, name) => {
        const clean = name.trim()
        if (!clean) return
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, name: clean } : p)) }))
      },

      deleteProject: (id) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          selectedProjectId: s.selectedProjectId === id ? null : s.selectedProjectId,
        })),

      togglePin: (id) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, pinned: !p.pinned } : p)) })),

      setKind: (id, kind) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, kind } : p)) })),

      setFolder: (id, folder) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, folder } : p)) })),

      selectProject: (id) => set({ selectedProjectId: id }),
    }),
    {
      name: 'locally-uncensored-projects',
      storage: safeJSONStorage(),
      // The selection is not saved: a restart opens on all chats.
      partialize: (s) => ({ projects: s.projects }),
    },
  ),
)
