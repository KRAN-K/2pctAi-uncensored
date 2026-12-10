/**
 * Quick replies: the parser reads the three shapes of settings a user may bring
 * (a bare list, the Windows companion's export, the userscript's export), and
 * the store keeps the list in the order the user set.
 *
 * Run: npx vitest run src/lib/__tests__/quick-replies.test.ts
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  defaultQuickReplies,
  exportQuickReplies,
  parseQuickReplies,
  parseQuickRepliesJson,
  MAX_QUICK_REPLIES,
} from '../quick-replies'
import { useQuickRepliesStore } from '../../stores/quickRepliesStore'

describe('quick replies: the lists a user brings', () => {
  it('ships the five defaults, all switched on', () => {
    const d = defaultQuickReplies()
    expect(d.map((r) => r.label)).toEqual(['Keep working', 'Keep going', "How's it going?", 'Pause', 'I have a question'])
    expect(d.every((r) => r.enabled)).toBe(true)
  })

  it('reads the userscript export (a bare list of label/icon/text/enabled)', () => {
    const list = parseQuickReplies([
      { id: '1', label: 'Keep working', icon: '▶', text: 'keep working', enabled: true },
      { id: '2', label: 'Status', icon: '📊', text: 'status', enabled: false },
    ])
    expect(list).toHaveLength(2)
    expect(list[1]).toMatchObject({ id: '2', label: 'Status', text: 'status', enabled: false })
  })

  it('reads the Windows companion export ({ schemaVersion, replies })', () => {
    const json = JSON.stringify({ schemaVersion: 2, replies: [{ id: 'a', label: 'Go', text: 'Go on', icon: '', enabled: true }] })
    expect(parseQuickRepliesJson(json)).toEqual([{ id: 'a', label: 'Go', text: 'Go on', icon: '', enabled: true }])
  })

  it('reads plain strings and the older name/message keys', () => {
    const list = parseQuickReplies(['One', { name: 'Hi', message: 'Hello there' }])
    expect(list[0]).toMatchObject({ label: 'One', text: 'One' })
    expect(list[1]).toMatchObject({ label: 'Hi', text: 'Hello there' })
  })

  it('repairs duplicate ids and drops entries with no text', () => {
    const list = parseQuickReplies([{ id: 'x', label: 'A', text: 'a' }, { id: 'x', label: 'B', text: 'b' }, { label: 'Empty', text: '  ' }])
    expect(list).toHaveLength(2)
    expect(new Set(list.map((r) => r.id)).size).toBe(2)
  })

  it('refuses what is not a list of replies, and files from a newer schema', () => {
    expect(() => parseQuickRepliesJson('{ not json')).toThrow(/valid JSON/)
    expect(() => parseQuickReplies(42)).toThrow(/No list/)
    expect(() => parseQuickReplies([])).toThrow(/no usable/)
    expect(() => parseQuickReplies({ schemaVersion: 99, replies: [] })).toThrow(/newer version/)
  })

  it('keeps no more than the cap', () => {
    const many = Array.from({ length: MAX_QUICK_REPLIES + 10 }, (_, i) => ({ label: `r${i}`, text: `t${i}` }))
    expect(parseQuickReplies(many)).toHaveLength(MAX_QUICK_REPLIES)
  })

  it('exports what it can read back', () => {
    const d = defaultQuickReplies()
    expect(parseQuickRepliesJson(exportQuickReplies(d))).toEqual(d)
  })
})

describe('quick replies: the store', () => {
  beforeEach(() => { useQuickRepliesStore.setState({ replies: defaultQuickReplies(), clickSends: true, collapsed: false }) })

  it('adds a reply switched off until it has text, edits it, and removes it', () => {
    const s = useQuickRepliesStore.getState()
    const id = s.add()!
    expect(useQuickRepliesStore.getState().replies.at(-1)).toMatchObject({ id, enabled: false, text: '' })
    useQuickRepliesStore.getState().update(id, { label: 'Thanks', text: 'Thanks!', enabled: true })
    expect(useQuickRepliesStore.getState().replies.at(-1)).toMatchObject({ label: 'Thanks', text: 'Thanks!', enabled: true })
    useQuickRepliesStore.getState().remove(id)
    expect(useQuickRepliesStore.getState().replies).toHaveLength(5)
  })

  it('moves a reply up and down and stops at the ends', () => {
    const first = useQuickRepliesStore.getState().replies[0].id
    useQuickRepliesStore.getState().move(first, -1)
    expect(useQuickRepliesStore.getState().replies[0].id).toBe(first)
    useQuickRepliesStore.getState().move(first, 1)
    expect(useQuickRepliesStore.getState().replies[1].id).toBe(first)
  })

  it('restores the defaults', () => {
    useQuickRepliesStore.getState().setReplies([{ id: 'z', label: 'Z', text: 'z', icon: '', enabled: true }])
    useQuickRepliesStore.getState().restoreDefaults()
    expect(useQuickRepliesStore.getState().replies.map((r) => r.label)).toEqual(defaultQuickReplies().map((r) => r.label))
  })
})
