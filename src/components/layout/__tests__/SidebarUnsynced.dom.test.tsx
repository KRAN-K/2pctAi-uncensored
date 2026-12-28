// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { syncNow } = vi.hoisted(() => ({ syncNow: vi.fn(async () => ({ pulled: 0, pushed: 1 })) }))
vi.mock('../../../lib/sync/auto', () => ({ syncNow }))

import { useChatStore } from '../../../stores/chatStore'
import { useProjectStore } from '../../../stores/projectStore'
import { useSyncStore } from '../../../stores/syncStore'
import { usePanelStore } from '../../../stores/panelStore'
import { SidebarUnsynced } from '../SidebarUnsynced'

beforeEach(() => {
  useChatStore.setState({ conversations: [] })
  useProjectStore.setState({ projects: [] })
  useSyncStore.setState({ token: '', synced: {} })
  usePanelStore.setState({ folded: { ...usePanelStore.getState().folded, unsynced: false } })
  syncNow.mockClear()
})
afterEach(cleanup)

describe('SidebarUnsynced', () => {
  it('renders nothing when signed out of sync', () => {
    useChatStore.getState().createConversation('m', '', 'lu')
    const { container } = render(<SidebarUnsynced />)
    expect(container.firstChild).toBeNull()
  })

  it('lists an unpushed chat and project with their origin, and drops a chat once it catches up', () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    useChatStore.getState().createConversation('m', '', 'lu')
    useProjectStore.getState().addProject('Garage build')

    const { rerender } = render(<SidebarUnsynced />)
    expect(screen.getByTestId('sidebar-unsynced-chat')).toBeTruthy()
    expect(screen.getByTestId('sidebar-unsynced-project').textContent).toContain('Garage build')
    expect(screen.getAllByText('Desktop').length).toBeGreaterThan(0)

    const chat = useChatStore.getState().conversations[0]
    useSyncStore.setState({ synced: { [`chat:${chat.id}`]: chat.updatedAt } })
    rerender(<SidebarUnsynced />)
    expect(screen.queryByTestId('sidebar-unsynced-chat')).toBeNull()
    expect(screen.getByTestId('sidebar-unsynced-project')).toBeTruthy()
  })

  it('shows the caught-up message when there is nothing pending', () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    render(<SidebarUnsynced />)
    expect(screen.getByTestId('sidebar-unsynced-empty')).toBeTruthy()
  })

  it('"Sync now" pushes and reports what went up', async () => {
    useSyncStore.setState({ token: 'sess_abc', synced: {} })
    useChatStore.getState().createConversation('m', '', 'lu')
    render(<SidebarUnsynced />)
    await act(async () => {
      fireEvent.click(screen.getByTestId('sidebar-unsynced-sync'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(syncNow).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('sidebar-unsynced-msg').textContent).toBe('Shared 1 item.')
  })
})
