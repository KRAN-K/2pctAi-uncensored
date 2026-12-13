import { describe, it, expect } from 'vitest'
import { nextTip, type TipState } from '../tips'

const base: TipState = { projectCount: 0, mcpServerCount: 0, syncEnabled: false, dismissed: [] }

describe('nextTip', () => {
  it('starts with projects', () => expect(nextTip(base)?.id).toBe('projects'))
  it('skips what the user already did', () => {
    expect(nextTip({ ...base, projectCount: 2 })?.id).toBe('plugins')
    expect(nextTip({ ...base, projectCount: 2, mcpServerCount: 1 })?.id).toBe('home-ai')
  })
  it('skips dismissed tips', () => expect(nextTip({ ...base, dismissed: ['projects', 'plugins'] })?.id).toBe('home-ai'))
  it('is null when nothing is left', () => {
    expect(nextTip({ projectCount: 1, mcpServerCount: 1, syncEnabled: true, dismissed: ['home-ai'] })).toBeNull()
  })
})
