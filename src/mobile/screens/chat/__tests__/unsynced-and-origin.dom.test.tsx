// @vitest-environment jsdom
/**
 * Doug asked to see which chats/projects haven't made it to another device
 * yet, in their own group, and for each chat to carry a small label saying
 * which app made it (Phone, Desktop, Web) — types/chat.ts's ChatOrigin,
 * stamped once at creation by lib/chat-origin.ts's currentOrigin().
 *
 * Run: npx vitest run src/mobile/screens/chat/__tests__/unsynced-and-origin.dom.test.tsx
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const syncNow = vi.fn(async () => ({ pulled: 0, pushed: 2 }))
vi.mock('../../../../lib/sync/auto', () => ({ syncNow }))

const { useChatStore } = await import('../../../../stores/chatStore')
const { useSyncStore } = await import('../../../../stores/syncStore')
const ChatsPage = (await import('../ChatsPage')).default

beforeEach(() => {
  useChatStore.setState({ conversations: [] })
  useSyncStore.setState({ token: '', synced: {} })
  syncNow.mockClear()
})
afterEach(() => cleanup())

describe('origin label and the "Not yet synced" group', () => {
  it('shows no unsynced group when signed out of sync', () => {
    useChatStore.getState().createConversation('m', '', 'lu')
    render(createElement(ChatsPage))
    expect(screen.queryByTestId('m-chats-unsynced-fold')).toBeNull()
  })

  it('stamps a new chat with where it was made, and shows it as unsynced once signed in', () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    const id = useChatStore.getState().createConversation('m', '', 'lu')
    expect(useChatStore.getState().conversations[0].origin).toBe('desktop')

    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-unsynced-fold'))
    expect(screen.getByTestId('m-chats-item-origin').textContent).toBe('Desktop')

    fireEvent.click(screen.getByTestId('m-chats-item-origin'))
    void id
  })

  it('drops a chat from the unsynced group once the server has its latest edit', () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    useChatStore.getState().createConversation('m', '', 'lu')
    const chat = useChatStore.getState().conversations[0]
    useSyncStore.setState({ synced: { [`chat:${chat.id}`]: chat.updatedAt } })

    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-unsynced-fold'))
    expect(screen.getByTestId('m-chats-unsynced-empty')).toBeTruthy()
  })

  it('"Sync now" in the group pushes and reports what went up', async () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    useChatStore.getState().createConversation('m', '', 'lu')

    render(createElement(ChatsPage))
    fireEvent.click(screen.getByTestId('m-chats-unsynced-fold'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('m-chats-unsynced-sync'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(syncNow).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('m-chats-unsynced-msg').textContent).toBe('Shared 2 items.')
  })
})
