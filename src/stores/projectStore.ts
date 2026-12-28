import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeJSONStorage } from '../lib/storage-quota'
import { currentOrigin } from '../lib/chat-origin'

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
  favorite?: boolean
  createdAt: number
  /** Last edit. Sync uses it: the newest edit of a project wins. */
  updatedAt: number
  /** Which app made this project: 'phone', 'desktop' or 'web'. Set once at
   *  creation, travels with the project through sync. Absent on projects
   *  made before this field existed. */
  origin?: ProjectOrigin
}

export type ProjectOrigin = 'phone' | 'desktop' | 'web'

interface ProjectState {
  projects: Project[]
  /** Runtime only. null = all chats. */
  selectedProjectId: string | null
  addProject: (name: string, kind?: ProjectKind, folder?: string) => string
  renameProject: (id: string, name: string) => void
  deleteProject: (id: string) => void
  togglePin: (id: string) => void
  toggleFavorite: (id: string) => void
  setKind: (id: string, kind: ProjectKind) => void
  setFolder: (id: string, folder: string) => void
  selectProject: (id: string | null) => void
  /** Sync: take these projects as they are (insert or replace by id), and
   *  drop the ids in `removeIds`. Does not touch updatedAt. */
  applyRemote: (upserts: Project[], removeIds: string[]) => void
}

function newId(): string {
  return `prj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Pinned first, then oldest first, so the list does not jump around. */
export function sortProjects(projects: readonly Project[]): Project[] {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (!!a.favorite !== !!b.favorite) return a.favorite ? -1 : 1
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
          projects: [...s.projects, { id, name: clean, kind, folder, pinned: false, createdAt: Date.now(), updatedAt: Date.now(), origin: currentOrigin() }],
        }))
        return id
      },

      renameProject: (id, name) => {
        const clean = name.trim()
        if (!clean) return
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p)) }))
      },

      deleteProject: (id) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          selectedProjectId: s.selectedProjectId === id ? null : s.selectedProjectId,
        })),

      togglePin: (id) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, pinned: !p.pinned, updatedAt: Date.now() } : p)) })),

      toggleFavorite: (id) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, favorite: !p.favorite, updatedAt: Date.now() } : p)) })),

      setKind: (id, kind) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, kind, updatedAt: Date.now() } : p)) })),

      setFolder: (id, folder) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, folder, updatedAt: Date.now() } : p)) })),

      selectProject: (id) => set({ selectedProjectId: id }),

      applyRemote: (upserts, removeIds) =>
        set((s) => {
          const byId = new Map(s.projects.map((p) => [p.id, p]))
          for (const p of upserts) byId.set(p.id, p)
          for (const id of removeIds) byId.delete(id)
          return {
            projects: [...byId.values()],
            selectedProjectId: s.selectedProjectId && byId.has(s.selectedProjectId) ? s.selectedProjectId : null,
          }
        }),
    }),
    {
      name: 'locally-uncensored-projects',
      storage: safeJSONStorage(),
      // The selection is not saved: a restart opens on all chats.
      partialize: (s) => ({ projects: s.projects }),
      // Projects saved before updatedAt existed take their creation time.
      merge: (persisted, current) => {
        const saved = (persisted as { projects?: Project[] } | undefined)?.projects ?? []
        return { ...current, projects: saved.map((p) => ({ ...p, updatedAt: p.updatedAt ?? p.createdAt })) }
      },
    },
  ),
)
