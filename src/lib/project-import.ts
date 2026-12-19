// Claude projects (projects.json of the account export, or the Chat Grabber's
// claude-projects-DATE.json) become projects in 2%Ai: the project itself, its
// instructions and description as the project's notes, and every file of the
// project as a chat inside it, so the text is there to read and to ask about.
//
// Re-import never overrides: a project that exists keeps everything the user
// changed (name, notes); only files that are not in it yet are added.

import type { Conversation, Message } from '../types/chat'
import type { Project } from '../stores/projectStore'
import type { NormalisedProject, NormalisedProjectDoc } from './parsers/chatbot-export'
import { stableHash } from './parsers/chatbot-export'

/** The project id an imported Claude project gets. The same export always lands on the same id. */
export function importedProjectId(p: Pick<NormalisedProject, 'id'>): string {
  return `prj-claude-${p.id}`
}

/** The chat id of one file of an imported project. */
export function importedDocChatId(p: Pick<NormalisedProject, 'id'>, d: Pick<NormalisedProjectDoc, 'id'>): string {
  return `import-claude-doc-${p.id}-${d.id}`
}

/** The project notes: its instructions first, then the description. Empty when it has neither. */
export function projectNoteText(p: Pick<NormalisedProject, 'instructions' | 'description'>): string {
  const parts: string[] = []
  if (p.instructions.trim()) parts.push(`Instructions\n${p.instructions.trim()}`)
  if (p.description.trim()) parts.push(`Description\n${p.description.trim()}`)
  return parts.join('\n\n')
}

/** The chat that holds one project file. Pure. */
export function docToChat(p: NormalisedProject, d: NormalisedProjectDoc, model: string, now: number): Conversation {
  const id = importedDocChatId(p, d)
  const createdAt = d.createdAt ?? p.createdAt ?? now
  const messages: Message[] = [{ id: `${id}-m0`, role: 'user', content: `${d.filename}\n\n${d.content}`, timestamp: createdAt }]
  return {
    id,
    title: d.filename,
    messages,
    model,
    systemPrompt: '',
    mode: 'lu',
    personaEnabled: false,
    projectId: importedProjectId(p),
    importedFrom: { fingerprint: `${messages.length}:${stableHash(messages[0].content)}`, version: createdAt },
    createdAt,
    updatedAt: createdAt,
  }
}

export interface ProjectImportDeps {
  model: string
  getProjects: () => ReadonlyArray<Project>
  getChatIds: () => ReadonlySet<string>
  getNote: (projectId: string) => string
  addProject: (p: Project) => void
  setNote: (projectId: string, text: string) => void
  addChats: (chats: Conversation[]) => void
  now?: number
}

export interface ProjectImportResult {
  /** Projects that were not in 2%Ai yet. */
  projectsAdded: number
  /** Projects that were already there (left as they are). */
  projectsKept: number
  /** Files added as chats. */
  filesAdded: number
}

export function importClaudeProjects(projects: ReadonlyArray<NormalisedProject>, deps: ProjectImportDeps): ProjectImportResult {
  const now = deps.now ?? Date.now()
  const haveProjects = new Set(deps.getProjects().map(p => p.id))
  const haveChats = deps.getChatIds()
  const result: ProjectImportResult = { projectsAdded: 0, projectsKept: 0, filesAdded: 0 }
  const chats: Conversation[] = []
  for (const p of projects) {
    const id = importedProjectId(p)
    if (haveProjects.has(id)) {
      result.projectsKept++
    } else {
      const createdAt = p.createdAt ?? now
      deps.addProject({ id, name: p.name, kind: 'normal', folder: '', pinned: false, createdAt, updatedAt: p.updatedAt ?? createdAt })
      haveProjects.add(id)
      const note = projectNoteText(p)
      if (note && !deps.getNote(id)) deps.setNote(id, note)
      result.projectsAdded++
    }
    for (const d of p.docs) {
      const chat = docToChat(p, d, deps.model, now)
      if (haveChats.has(chat.id) || chats.some(c => c.id === chat.id)) continue
      chats.push(chat)
    }
  }
  if (chats.length > 0) deps.addChats(chats)
  result.filesAdded = chats.length
  return result
}
