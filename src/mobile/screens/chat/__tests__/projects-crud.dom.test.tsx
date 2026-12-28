// @vitest-environment jsdom
/**
 * Creating, renaming and deleting a project from the phone's Chats page
 * (the Projects fold). Moving a chat in/out of a project already worked via
 * ChatMenuSheet's "Project" group; this covers the part that was missing:
 * making, naming and removing the project itself.
 *
 * Run: npx vitest run src/mobile/screens/chat/__tests__/projects-crud.dom.test.tsx
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

let promptAnswer: string | null = null
let confirmAnswer = true
vi.mock('../../../nav', async (orig) => {
  const mod = await orig<typeof import('../../../nav')>()
  return {
    ...mod,
    nav: {
      ...mod.nav,
      prompt: async () => promptAnswer,
      confirm: async () => confirmAnswer,
    },
  }
})

const { useProjectStore } = await import('../../../../stores/projectStore')
const { useChatStore } = await import('../../../../stores/chatStore')
const ChatsPage = (await import('../ChatsPage')).default

beforeEach(() => {
  useProjectStore.setState({ projects: [], selectedProjectId: null })
  useChatStore.setState({ conversations: [] })
  promptAnswer = null
  confirmAnswer = true
})
afterEach(() => cleanup())

describe('project housekeeping on the phone', () => {
  it('creates a project from a typed name', async () => {
    promptAnswer = 'Garage build'
    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-projects-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-new-project'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useProjectStore.getState().projects.map((p) => p.name)).toEqual(['Garage build'])
  })

  it('does nothing when the name prompt is cancelled or blank', async () => {
    promptAnswer = null
    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-projects-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-new-project'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useProjectStore.getState().projects).toHaveLength(0)
  })

  it('renames an existing project', async () => {
    useProjectStore.getState().addProject('Old name')
    promptAnswer = 'New name'
    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-projects-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-project-rename'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useProjectStore.getState().projects[0].name).toBe('New name')
  })

  it('deletes a project after confirming, leaving its chats alone', async () => {
    const id = useProjectStore.getState().addProject('Temp')
    useChatStore.getState().createConversation('m', '', 'lu')
    const chatId = useChatStore.getState().conversations[0].id
    useChatStore.getState().setConversationProject(chatId, id)
    confirmAnswer = true
    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-projects-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-project-delete'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useProjectStore.getState().projects).toHaveLength(0)
    expect(useChatStore.getState().conversations[0].projectId).toBe(id)
  })

  it('keeps the project when deletion is not confirmed', async () => {
    useProjectStore.getState().addProject('Keep me')
    confirmAnswer = false
    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-projects-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-project-delete'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useProjectStore.getState().projects).toHaveLength(1)
  })
})
