import { describe, it, expect, beforeEach } from 'vitest'
import { useChatStore } from '../../stores/chatStore'
import { useCodexStore } from '../../stores/codexStore'
import { useProjectStore } from '../../stores/projectStore'
import { modeForKind, newChatInProject, switchProjectKind, moveChatToProject, openProject } from '../projects'

describe('sidebar projects', () => {
  beforeEach(() => {
    useChatStore.setState({ conversations: [], activeConversationId: null })
    useProjectStore.setState({ projects: [], selectedProjectId: null })
  })

  it('maps kind to the chat mode', () => {
    expect(modeForKind('normal')).toBe('lu')
    expect(modeForKind('codebase')).toBe('codex')
  })

  it('a new chat in a code base project is a Coding Agent chat in that project', () => {
    const id = useProjectStore.getState().addProject('code', 'codebase', 'D:\\repo')
    const project = useProjectStore.getState().projects[0]
    const chatId = newChatInProject(project, 'qwen3')
    const conv = useChatStore.getState().conversations.find((c) => c.id === chatId)!
    expect(conv.mode).toBe('codex')
    expect(conv.projectId).toBe(id)
  })

  it('switching a project moves its chats to the other mode and back', () => {
    useProjectStore.getState().addProject('p')
    const project = useProjectStore.getState().projects[0]
    const chatId = newChatInProject(project, 'qwen3')
    switchProjectKind(project, 'codebase')
    expect(useProjectStore.getState().projects[0].kind).toBe('codebase')
    expect(useChatStore.getState().conversations.find((c) => c.id === chatId)!.mode).toBe('codex')
    switchProjectKind(useProjectStore.getState().projects[0], 'normal')
    expect(useChatStore.getState().conversations.find((c) => c.id === chatId)!.mode).toBe('lu')
  })

  it('moving a chat into a project gives it the project mode; null takes it out', () => {
    useProjectStore.getState().addProject('code', 'codebase')
    const project = useProjectStore.getState().projects[0]
    const chatId = useChatStore.getState().createConversation('qwen3', '', 'lu')
    moveChatToProject(chatId, project)
    const conv = () => useChatStore.getState().conversations.find((c) => c.id === chatId)!
    expect(conv()).toMatchObject({ mode: 'codex', projectId: project.id })
    moveChatToProject(chatId, null)
    expect(conv().projectId).toBeUndefined()
  })

  it('opening a project filters to it and sets the sidebar mode', () => {
    useProjectStore.getState().addProject('code', 'codebase')
    const project = useProjectStore.getState().projects[0]
    openProject(project)
    expect(useProjectStore.getState().selectedProjectId).toBe(project.id)
    expect(useCodexStore.getState().chatMode).toBe('codex')
    openProject(null)
    expect(useProjectStore.getState().selectedProjectId).toBeNull()
  })
})
