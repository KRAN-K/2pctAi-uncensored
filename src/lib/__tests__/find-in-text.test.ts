import { describe, it, expect } from 'vitest'
import { splitByHits, stepHit } from '../find-in-text'

describe('find in text', () => {
  it('cuts at every hit, any case, and numbers them from the start value', () => {
    const r = splitByHits('Lock the lock. LOCKS', 'lock', 5)
    expect(r.count).toBe(3)
    expect(r.pieces.filter((p) => p.hit !== undefined).map((p) => [p.text, p.hit])).toEqual([['Lock', 5], ['lock', 6], ['LOCK', 7]])
    expect(r.pieces.map((p) => p.text).join('')).toBe('Lock the lock. LOCKS')
  })
  it('treats special characters as plain text', () => {
    expect(splitByHits('a (b) c.* d', '(b)').count).toBe(1)
    expect(splitByHits('a.*b', '.*').count).toBe(1)
  })
  it('finds nothing for an empty word', () => {
    expect(splitByHits('abc', '  ').count).toBe(0)
  })
  it('steps round the ends', () => {
    expect(stepHit(2, 3, 1)).toBe(0)
    expect(stepHit(0, 3, -1)).toBe(2)
    expect(stepHit(0, 0, 1)).toBe(0)
  })
})
