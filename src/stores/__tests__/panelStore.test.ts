import { describe, it, expect } from 'vitest'
import { clampRightWidth, usePanelStore, RIGHT_WIDTH_MAX, RIGHT_WIDTH_MIN } from '../panelStore'

describe('side bars', () => {
  it('starts with the right bar closed and everything switched on', () => {
    const s = usePanelStore.getState()
    expect(s.rightOpen).toBe(false)
    expect(Object.values(s.right).every(Boolean)).toBe(true)
    expect(Object.values(s.left).every(Boolean)).toBe(true)
  })
  it('opens, closes and switches parts on and off', () => {
    const s = usePanelStore.getState()
    s.toggleRight(); expect(usePanelStore.getState().rightOpen).toBe(true)
    s.setRightSection('tasks', false); expect(usePanelStore.getState().right.tasks).toBe(false)
    s.setLeftSection('tips', false); expect(usePanelStore.getState().left.tips).toBe(false)
    expect(usePanelStore.getState().right.notes).toBe(true)
  })
  it('keeps notes per project', () => {
    const s = usePanelStore.getState()
    s.setNote('a', 'one'); s.setNote('', 'free')
    expect(usePanelStore.getState().notes).toMatchObject({ a: 'one', '': 'free' })
  })
  it('keeps the width inside its limits', () => {
    expect(clampRightWidth(10)).toBe(RIGHT_WIDTH_MIN)
    expect(clampRightWidth(9999)).toBe(RIGHT_WIDTH_MAX)
  })
})
