// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../../hooks/useRepoSync', () => ({
  useRepoSync: () => ({ available: true, running: false, line: '47 repos', pull: vi.fn(), repos: [{ name: 'KRAN-K/a', files: 3 }, { name: 'KRAN-K/b', files: 5 }] }),
}))
import { GithubFold } from '../GithubFold'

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
})
