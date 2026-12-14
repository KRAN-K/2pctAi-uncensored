/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../../api/backend', () => ({ openExternal: vi.fn(async () => {}) }))
const getAll = vi.fn()
const execute = vi.fn()
vi.mock('../../../api/mcp/tool-registry', () => ({ toolRegistry: { getAll: () => getAll(), execute: (...a: unknown[]) => execute(...a) } }))

import { SidebarToolbox } from '../SidebarToolbox'
import { useToolboxStore } from '../../../stores/toolboxStore'

beforeEach(() => {
  getAll.mockReset()
  execute.mockReset()
  useToolboxStore.setState({ urls: {}, custom: [] })
})

function openBox() {
  render(<SidebarToolbox />)
  fireEvent.click(screen.getByText('Toolbox'))
}

describe('Update Studio button', () => {
  it('says to connect Studio when its tools are not there', () => {
    getAll.mockReturnValue([])
    openBox()
    fireEvent.click(screen.getByText('Update Studio'))
    expect(screen.getByRole('status').textContent).toMatch(/Connect Apktool Studio first/)
    expect(execute).not.toHaveBeenCalled()
  })
  it('runs studio_update_tool and shows what Studio answered', async () => {
    getAll.mockReturnValue([{ name: 'studio_update_tool' }])
    execute.mockResolvedValue('Updated to abc123. Restarting.')
    openBox()
    fireEvent.click(screen.getByText('Update Studio'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Updated to abc123/))
    expect(execute).toHaveBeenCalledWith('studio_update_tool', {}, 0)
  })
  it('shows a failure instead of nothing', async () => {
    getAll.mockReturnValue([{ name: 'studio_update_tool' }])
    execute.mockRejectedValue(new Error('offline'))
    openBox()
    fireEvent.click(screen.getByText('Update Studio'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/offline/))
  })

  it('checks GitHub without updating, and marks Update when something is new', async () => {
    getAll.mockReturnValue([{ name: 'studio_check_update' }, { name: 'studio_update_tool' }])
    execute.mockResolvedValue('UPDATE AVAILABLE: 1 new change(s) on GitHub (Studio is on abc).\n- Shorter file lists')
    openBox()
    fireEvent.click(screen.getByText('Check for updates'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/UPDATE AVAILABLE/))
    expect(execute).toHaveBeenCalledWith('studio_check_update', {}, 0)
    expect(execute).not.toHaveBeenCalledWith('studio_update_tool', {}, 0)
    expect(screen.getByText('Update Studio').closest('button')!.className).toMatch(/emerald/)
  })
  it('tells an old Studio to update once before it can check', () => {
    getAll.mockReturnValue([{ name: 'studio_update_tool' }])
    openBox()
    fireEvent.click(screen.getByText('Check for updates'))
    expect(screen.getByRole('status').textContent).toMatch(/too old to check/)
    expect(execute).not.toHaveBeenCalled()
  })
  it('says to connect Studio when checking with nothing connected', () => {
    getAll.mockReturnValue([])
    openBox()
    fireEvent.click(screen.getByText('Check for updates'))
    expect(screen.getByRole('status').textContent).toMatch(/Connect Apktool Studio first/)
  })
})
