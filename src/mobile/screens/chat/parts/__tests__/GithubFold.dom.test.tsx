// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const pull = vi.fn()
vi.mock('../../../../../hooks/useRepoSync', () => ({
  useRepoSync: () => ({ available: true, running: false, line: '47 repos', pull, repos: [{ name: 'KRAN-K/a', files: 3 }, { name: 'KRAN-K/b', files: 5 }] }),
}))
import { usePanelStore } from '../../../../../stores/panelStore'
import { GithubFold } from '../GithubFold'

beforeEach(() => {
  pull.mockClear()
  usePanelStore.setState({ githubChecked: [] })
})
afterEach(() => {
  usePanelStore.setState({ githubChecked: [] })
})

describe('GithubFold', () => {
  it('renders folded and open', () => {
    const { rerender } = render(<GithubFold open={false} onToggle={() => {}} />)
    expect(screen.getByTestId('m-chats-github-fold')).toBeTruthy()
    rerender(<GithubFold open onToggle={() => {}} />)
    expect(screen.getAllByTestId('m-chats-github-repo')).toHaveLength(2)
    expect(screen.queryByTestId('m-chats-github-copy')).toBeNull()
    fireEvent.click(screen.getAllByTestId('m-chats-github-repo')[0])
    expect(screen.getByTestId('m-chats-github-copy')).toBeTruthy()
    expect(screen.getByTestId('m-chats-github-open')).toBeTruthy()
  })

  it('"Selected" is off until a repo is ticked, then pulls only the ticked ones', () => {
    render(<GithubFold open onToggle={() => {}} />)
    const selected = screen.getByTestId('m-chats-github-selected')
    expect(selected.hasAttribute('disabled')).toBe(true)

    fireEvent.click(screen.getAllByTestId('m-chats-github-check')[0])
    expect(selected.hasAttribute('disabled')).toBe(false)

    fireEvent.click(selected)
    expect(pull).toHaveBeenCalledWith(['KRAN-K/a'])
  })

  it('"All" pulls with no filter', () => {
    render(<GithubFold open onToggle={() => {}} />)
    fireEvent.click(screen.getByTestId('m-chats-github'))
    expect(pull).toHaveBeenCalledWith()
  })
})
