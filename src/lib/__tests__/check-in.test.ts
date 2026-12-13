import { describe, it, expect } from 'vitest'
import { nextCheckIn, checkInLabel, shouldCheckIn } from '../check-in'

describe('check-in', () => {
  it('cycles off, 30, 60, 120, off', () => {
    expect([0, 30, 60, 120].map(nextCheckIn)).toEqual([30, 60, 120, 0])
    expect(nextCheckIn(45)).toBe(30)
  })
  it('labels', () => {
    expect(checkInLabel(0)).toBe('Check-in off')
    expect(checkInLabel(30)).toBe('Check-in every 30 s')
    expect(checkInLabel(120)).toBe('Check-in every 2 min')
  })
  it('only sends during a run that can take a steer message, one at a time', () => {
    const on = { seconds: 30, isGenerating: true, canSteer: true, queued: 0 }
    expect(shouldCheckIn(on)).toBe(true)
    expect(shouldCheckIn({ ...on, seconds: 0 })).toBe(false)
    expect(shouldCheckIn({ ...on, isGenerating: false })).toBe(false)
    expect(shouldCheckIn({ ...on, canSteer: false })).toBe(false)
    expect(shouldCheckIn({ ...on, queued: 1 })).toBe(false)
  })
})

import { CHECK_IN_TEXT, KEEP_INFORMED_TEXT } from '../check-in'
describe('texts', () => {
  it('ask for what the user needs to know', () => {
    expect(CHECK_IN_TEXT).toMatch(/finished.*doing now.*next.*problem/)
    expect(KEEP_INFORMED_TEXT).toMatch(/after each major step/)
  })
})
