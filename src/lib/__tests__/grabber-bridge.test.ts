import { describe, it, expect } from 'vitest'
import { addGrabbedChats } from '../grabber-bridge'
import { useChatStore } from '../../stores/chatStore'

const conv = (id: string) => ({ id, conversation_id: id, title: 'Hi', create_time: 1700000000, update_time: 1700000100, current_node: 'b', mapping: {
  a: { id: 'a', parent: null, children: ['b'], message: { author: { role: 'user' }, create_time: 1700000000, content: { content_type: 'text', parts: ['hello'] } } },
  b: { id: 'b', parent: 'a', children: [], message: { author: { role: 'assistant' }, create_time: 1700000050, content: { content_type: 'text', parts: ['hi there'] } } } } })

describe('grabber bridge', () => {
  it('adds new chats and leaves present ones alone on a second run', async () => {
    const json = JSON.stringify([conv('x1'), conv('x2')])
    const first = await addGrabbedChats(json)
    expect(first).toMatchObject({ ok: true, added: 2, skipped: 0 })
    const before = useChatStore.getState().conversations.find((c) => c.id === 'import-chatgpt-x1')
    expect(before).toBeTruthy()
    const second = await addGrabbedChats(JSON.stringify([conv('x1'), conv('x2'), conv('x3')]))
    expect(second).toMatchObject({ ok: true, added: 1, skipped: 2 })
    expect(useChatStore.getState().conversations.find((c) => c.id === 'import-chatgpt-x1')).toBe(before)
  })
  it('never touches a chat that is already there, even when the export is newer', async () => {
    await addGrabbedChats(JSON.stringify([conv('y1')]))
    const id = 'import-chatgpt-y1'
    const mine = useChatStore.getState().conversations.find((c) => c.id === id)!
    useChatStore.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, title: 'My own title', updatedAt: 1 } : c)) }))
    const newer = { ...conv('y1'), update_time: 1800000000 }
    const r = await addGrabbedChats(JSON.stringify([newer]))
    expect(r).toMatchObject({ ok: true, added: 0, skipped: 1 })
    expect(useChatStore.getState().conversations.find((c) => c.id === id)!.title).toBe('My own title')
    expect(mine.title).toBe('Hi')
  })
  it('says so when nothing readable arrives', async () => {
    expect((await addGrabbedChats('[]')).ok).toBe(false)
  })
})
