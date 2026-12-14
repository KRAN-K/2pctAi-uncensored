/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { SearchPanes } from '../SearchPanes'
import { useSearchPanesStore, MAX_SEARCH_PANES } from '../../../stores/searchPanesStore'
import { useChatStore } from '../../../stores/chatStore'

const msg = (id: string, content: string) => ({ id, role: 'user' as const, content, timestamp: 0 })

beforeEach(() => {
  useSearchPanesStore.setState({ panes: [] })
  useChatStore.setState({
    conversations: [
      { id: 'a', title: 'Keys chat', messages: [msg('1', 'master key and a key blank'), msg('2', 'Key again')], model: 'm', systemPrompt: '', createdAt: 0, updatedAt: 0 },
      { id: 'b', title: 'Doors chat', messages: [msg('3', 'door closer door')], model: 'm', systemPrompt: '', createdAt: 0, updatedAt: 0 },
    ] as never,
  })
})

describe('search windows', () => {
  it('opens one window per chat and word, and does not double-open', () => {
    act(() => { useSearchPanesStore.getState().open('a', 'key'); useSearchPanesStore.getState().open('a', 'KEY') })
    expect(useSearchPanesStore.getState().panes).toHaveLength(1)
  })
  it('two windows with two different words, each closable on its own', () => {
    act(() => { useSearchPanesStore.getState().open('a', 'key'); useSearchPanesStore.getState().open('b', 'door') })
    render(<SearchPanes />)
    expect(screen.getAllByTestId('search-pane')).toHaveLength(2)
    const counts = screen.getAllByTestId('search-pane-count').map((e) => e.textContent)
    expect(counts).toEqual(['1 of 3', '1 of 2'])
    fireEvent.click(screen.getAllByLabelText('Close this window')[0])
    expect(screen.getAllByTestId('search-pane')).toHaveLength(1)
    expect(screen.getByText('Doors chat')).toBeTruthy()
  })
  it('next jumps to the following hit and wraps round', () => {
    act(() => { useSearchPanesStore.getState().open('a', 'key') })
    const { container } = render(<SearchPanes />)
    const next = screen.getByLabelText('Next match')
    fireEvent.click(next)
    expect(screen.getByTestId('search-pane-count').textContent).toBe('2 of 3')
    expect(container.querySelector('[data-current="true"]')?.getAttribute('data-hit')).toBe('1')
    fireEvent.click(next); fireEvent.click(next)
    expect(screen.getByTestId('search-pane-count').textContent).toBe('1 of 3')
    fireEvent.click(screen.getByLabelText('Previous match'))
    expect(screen.getByTestId('search-pane-count').textContent).toBe('3 of 3')
  })
  it('keeps at most the allowed number of windows', () => {
    act(() => { for (let i = 0; i < MAX_SEARCH_PANES + 2; i++) useSearchPanesStore.getState().open('a', `w${i}`) })
    expect(useSearchPanesStore.getState().panes).toHaveLength(MAX_SEARCH_PANES)
  })
  it('says so when the chat is gone', () => {
    act(() => { useSearchPanesStore.getState().open('zzz', 'x') })
    render(<SearchPanes />)
    expect(screen.getByText(/chat is gone/i)).toBeTruthy()
  })
})
