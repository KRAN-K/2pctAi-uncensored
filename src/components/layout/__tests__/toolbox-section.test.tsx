/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const openExternal = vi.fn(async (_url: string) => {})
vi.mock('../../../api/backend', () => ({ openExternal: (u: string) => openExternal(u) }))

import { SidebarToolbox } from '../SidebarToolbox'
import { useToolboxStore } from '../../../stores/toolboxStore'

beforeEach(() => {
  openExternal.mockClear()
  useToolboxStore.setState({ urls: {}, custom: [] })
})

describe('Toolbox section', () => {
  it('is closed until you open it, and lists Apktool Studio', () => {
    render(<SidebarToolbox />)
    expect(screen.queryByText('Apktool Studio')).toBeNull()
    fireEvent.click(screen.getByText('Toolbox'))
    expect(screen.getByText('Apktool Studio')).toBeTruthy()
  })
  it('asks for the address once, refuses a bad one, then opens the tool', () => {
    render(<SidebarToolbox />)
    fireEvent.click(screen.getByText('Toolbox'))
    fireEvent.click(screen.getByLabelText('Change address of Apktool Studio'))
    const box = screen.getByLabelText('Address of Apktool Studio')
    fireEvent.change(box, { target: { value: 'javascript:alert(1)' } })
    fireEvent.click(screen.getByText('Save'))
    expect(screen.getByText(/not a web address/i)).toBeTruthy()
    fireEvent.change(box, { target: { value: 'https://pi.example.com/studio' } })
    fireEvent.click(screen.getByText('Save'))
    fireEvent.click(screen.getByLabelText('Open Apktool Studio'))
    expect(openExternal).toHaveBeenCalledWith('https://pi.example.com/studio')
  })
  it('does not open a tool that has no address yet', () => {
    render(<SidebarToolbox />)
    fireEvent.click(screen.getByText('Toolbox'))
    fireEvent.click(screen.getByText('Apktool Studio'))
    expect(openExternal).not.toHaveBeenCalled()
  })
  it('adds and removes a tool of your own', () => {
    render(<SidebarToolbox />)
    fireEvent.click(screen.getByText('Toolbox'))
    fireEvent.click(screen.getByText('Add a tool'))
    fireEvent.change(screen.getByLabelText('Tool name'), { target: { value: 'Pi dashboard' } })
    fireEvent.change(screen.getByLabelText('Tool address'), { target: { value: 'https://pi.example.com/' } })
    fireEvent.click(screen.getByText('Add'))
    fireEvent.click(screen.getByText('Pi dashboard'))
    expect(openExternal).toHaveBeenCalledWith('https://pi.example.com/')
    fireEvent.click(screen.getByLabelText('Remove Pi dashboard'))
    expect(screen.queryByText('Pi dashboard')).toBeNull()
  })
})
