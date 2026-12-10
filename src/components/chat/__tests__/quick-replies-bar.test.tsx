/**
 * @vitest-environment jsdom
 *
 * Quick replies above the composer. One click sends the reply as its own
 * message (and leaves a draft the user was writing alone); with the switch
 * off a click only inserts and the arrow sends. The manager changes the list.
 *
 * Run: npx vitest run src/components/chat/__tests__/quick-replies-bar.test.tsx
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ChatInput } from '../ChatInput'
import { useQuickRepliesStore } from '../../../stores/quickRepliesStore'
import { defaultQuickReplies } from '../../../lib/quick-replies'

beforeEach(() => { useQuickRepliesStore.setState({ replies: defaultQuickReplies(), clickSends: true, collapsed: false }) })
afterEach(() => cleanup())

function composer(onSend: (text: string) => void = () => {}) {
  const view = render(
    <ChatInput onSend={(text) => onSend(text)} onStop={() => {}} isGenerating={false} modelReady={() => true} />,
  )
  return view.container.querySelector('textarea[data-lu-composer]') as HTMLTextAreaElement
}

describe('quick replies bar', () => {
  it('sends the reply on one click', () => {
    const onSend = vi.fn()
    composer(onSend)
    fireEvent.click(screen.getByRole('button', { name: /Keep going/ }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend.mock.calls[0][0]).toBe('Keep going')
  })

  it('keeps a draft the user was writing, and sends only the reply', () => {
    const onSend = vi.fn()
    const field = composer(onSend)
    fireEvent.change(field, { target: { value: 'my half-written thought' } })
    fireEvent.click(screen.getByRole('button', { name: /Pause/ }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend.mock.calls[0][0]).toBe('Pause')
    expect(field.value).toBe('my half-written thought')
  })

  it('with one-click-sends off: the label inserts, the arrow sends', () => {
    useQuickRepliesStore.setState({ clickSends: false })
    const onSend = vi.fn()
    const field = composer(onSend)
    fireEvent.click(screen.getByRole('button', { name: /^Keep working$/ }))
    expect(onSend).not.toHaveBeenCalled()
    expect(field.value).toBe('Keep working')
    fireEvent.change(field, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Insert and send: Keep working' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend.mock.calls[0][0]).toBe('Keep working')
  })

  it('inserts after existing text when inserting', () => {
    useQuickRepliesStore.setState({ clickSends: false })
    const field = composer()
    fireEvent.change(field, { target: { value: 'please' } })
    fireEvent.click(screen.getByRole('button', { name: /^Pause$/ }))
    expect(field.value).toBe('please Pause')
  })

  it('shows only enabled replies with text, and folds away', () => {
    useQuickRepliesStore.getState().update('default-pause', { enabled: false })
    composer()
    expect(screen.queryByRole('button', { name: /^⏸\s*Pause$/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Hide quick replies' }))
    expect(screen.queryByRole('button', { name: /Keep going/ })).toBeNull()
    expect(useQuickRepliesStore.getState().collapsed).toBe(true)
  })

  it('the manager edits, adds, and reorders', () => {
    composer()
    fireEvent.click(screen.getByRole('button', { name: 'Manage quick replies' }))
    const dialog = screen.getByTestId('quick-replies-manager')
    fireEvent.click(within(dialog).getByRole('button', { name: /Add reply/ }))
    const rows = within(dialog).getAllByTestId('quick-reply-row')
    expect(rows).toHaveLength(6)
    const last = rows[5]
    fireEvent.change(within(last).getByLabelText('Label'), { target: { value: 'Thanks' } })
    fireEvent.change(within(last).getByLabelText('Message text'), { target: { value: 'Thanks!' } })
    expect(useQuickRepliesStore.getState().replies.at(-1)).toMatchObject({ label: 'Thanks', text: 'Thanks!', enabled: true })
    fireEvent.click(within(last).getByRole('button', { name: 'Move up' }))
    expect(useQuickRepliesStore.getState().replies[4].label).toBe('Thanks')
  })

  it('the manager imports pasted JSON and says why a bad one fails', () => {
    composer()
    fireEvent.click(screen.getByRole('button', { name: 'Manage quick replies' }))
    const dialog = screen.getByTestId('quick-replies-manager')
    const box = within(dialog).getByLabelText('Settings JSON')
    fireEvent.change(box, { target: { value: '[{"label":"Status","icon":"📊","text":"status"}]' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import pasted JSON' }))
    expect(useQuickRepliesStore.getState().replies).toHaveLength(1)
    expect(within(dialog).getByRole('status').textContent).toMatch(/Imported 1 reply/)
    fireEvent.change(box, { target: { value: 'nope' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import pasted JSON' }))
    expect(within(dialog).getByRole('status').textContent).toMatch(/valid JSON/)
    expect(useQuickRepliesStore.getState().replies).toHaveLength(1)
  })
})
