// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pull = vi.fn()
vi.mock('../../../hooks/useRepoSync', () => ({
  useRepoSync: () => ({ available: true, running: false, line: '', pull, repos: [{ name: 'KRAN-K/a', files: 3 }, { name: 'KRAN-K/b', files: 5 }] }),
}))
import { usePanelStore } from '../../../stores/panelStore'
import { SidebarGithub } from '../SidebarGithub'

beforeEach(() => usePanelStore.setState({ githubChecked: [], folded: { ...usePanelStore.getState().folded, github: false } }))
afterEach(() => { cleanup(); pull.mockClear() })

describe('SidebarGithub', () => {
  it('Refresh selected needs a tick and sends only ticked repos; Refresh all sends none', () => {
    render(<SidebarGithub />)
    const sel = screen.getByTestId('sidebar-github-refresh-selected') as HTMLButtonElement
    expect(sel.disabled).toBe(true)
    fireEvent.click(screen.getAllByTestId('sidebar-github-check')[1])
    expect(sel.disabled).toBe(false)
    fireEvent.click(sel)
    expect(pull).toHaveBeenLastCalledWith(['KRAN-K/b'])
    fireEvent.click(screen.getByTestId('sidebar-github-refresh-all'))
    expect(pull).toHaveBeenLastCalledWith()
  })
  it('a tap on a repo offers copy and open', () => {
    render(<SidebarGithub />)
    fireEvent.click(screen.getAllByTestId('sidebar-github-repo')[0])
    expect(screen.getByTestId('sidebar-github-copy')).toBeTruthy()
    expect((screen.getByTestId('sidebar-github-open') as HTMLAnchorElement).href).toBe('https://github.com/KRAN-K/a')
  })
})
