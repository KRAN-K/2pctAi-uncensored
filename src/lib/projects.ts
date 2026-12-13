// Sidebar projects (2%Ai fork): what happens when a project is opened, gets a
// new chat, or is switched between normal and code base. The stores hold the
// data; this file is the one place that moves them together.
import { backendCall } from '../api/backend'
import { useChatStore } from '../stores/chatStore'
import { useCodexStore } from '../stores/codexStore'
import { useProjectStore, type Project, type ProjectKind } from '../stores/projectStore'

/** The chat mode a project's chats run in. 'codex' is the internal id of the
 *  Coding Agent (see types/codex.ts). */
export function modeForKind(kind: ProjectKind): 'lu' | 'codex' {
  return kind === 'codebase' ? 'codex' : 'lu'
}

/** Open a project: filter the list to it and put the sidebar in its mode.
 *  A code base project also gives the Coding Agent its working folder. */
export function openProject(project: Project | null): void {
  useProjectStore.getState().selectProject(project ? project.id : null)
  if (!project) return
  const codex = useCodexStore.getState()
  codex.setChatMode(modeForKind(project.kind))
  if (project.kind === 'codebase' && project.folder) codex.setWorkingDirectory(project.folder)
}

/** A new chat inside a project, in the mode the project's kind asks for. */
export function newChatInProject(project: Project, model: string): string {
  const chat = useChatStore.getState()
  const mode = modeForKind(project.kind)
  const id = chat.createConversation(model, '', mode)
  chat.setConversationProject(id, project.id)
  if (mode === 'codex') {
    const codex = useCodexStore.getState()
    codex.startConversationMode(id)
    if (project.folder) codex.setWorkingDirectory(project.folder)
  }
  return id
}

/** Switch a project between normal and code base. The chats follow, so a
 *  project's chats never sit in the other list. Messages are kept. */
export function switchProjectKind(project: Project, kind: ProjectKind): void {
  if (project.kind === kind) return
  useProjectStore.getState().setKind(project.id, kind)
  useChatStore.getState().setProjectChatsMode(project.id, modeForKind(kind))
  if (useProjectStore.getState().selectedProjectId === project.id) {
    useCodexStore.getState().setChatMode(modeForKind(kind))
  }
}

/** Ask for a working folder through the desktop folder picker. Null = cancel
 *  or not available (browser dev mode). */
export async function pickProjectFolder(): Promise<string | null> {
  try {
    const result = await backendCall<string | null>('pick_folder', { defaultPath: undefined })
    return result || null
  } catch {
    return null
  }
}

/** Put one chat into a project (or out of every project with null). The chat
 *  takes the project's mode, so it shows up in the list the project lives in. */
export function moveChatToProject(chatId: string, project: Project | null): void {
  const chat = useChatStore.getState()
  chat.setConversationProject(chatId, project ? project.id : undefined)
  if (!project) return
  const mode = modeForKind(project.kind)
  const conv = chat.conversations.find((c) => c.id === chatId)
  if (conv && conv.mode !== 'remote' && (conv.mode ?? 'lu') !== mode) {
    useChatStore.setState((s) => ({
      conversations: s.conversations.map((c) => (c.id === chatId ? { ...c, mode } : c)),
    }))
  }
}
