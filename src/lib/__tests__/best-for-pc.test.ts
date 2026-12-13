import { describe, it, expect } from 'vitest'
import { bestForPc } from '../best-for-pc'
import type { DiscoverModel } from '../../api/model-bundles'

const m = (name: string, sizeGB: number | undefined, extra: Partial<DiscoverModel> & { group?: string } = {}): DiscoverModel =>
  ({ name, description: '', pulls: '', tags: [], updated: '', downloadUrl: 'https://x/y.gguf', filename: 'y.gguf', sizeGB, ...extra }) as DiscoverModel

describe('bestForPc', () => {
  it('nothing without a budget', () => {
    expect(bestForPc([m('a', 2)], null)).toEqual([])
    expect(bestForPc([m('a', 2)], 0)).toEqual([])
  })
  it('only what fits in 85 percent of the budget', () => {
    const picks = bestForPc([m('small', 8), m('edge', 15.3), m('over', 15.4), m('huge', 80)], 18)
    expect(picks.map((p) => p.model.name)).toEqual(['edge', 'small'])
  })
  it('skips entries with no size or no way to download', () => {
    const picks = bestForPc([m('nosize', undefined), m('nolink', 3, { downloadUrl: undefined }), m('ok', 3)], 18)
    expect(picks.map((p) => p.model.name)).toEqual(['ok'])
  })
  it('offers one variant per family, the biggest that fits', () => {
    const picks = bestForPc([m('X Q2', 5, { group: 'X' }), m('X Q4', 9, { group: 'X' }), m('X Q8', 20, { group: 'X' }), m('Y', 6)], 18)
    expect(picks.map((p) => p.model.name)).toEqual(['X Q4', 'Y'])
  })
  it('tools and reasoning lift a model over a slightly bigger plain one', () => {
    const picks = bestForPc([m('plain', 10), m('smart', 9, { agent: true, tags: ['Reasoning'] })], 18)
    expect(picks[0].model.name).toBe('smart')
    expect(picks[0].why).toBe('thinks step by step, uses tools')
  })
  it('caps the list', () => {
    expect(bestForPc(Array.from({ length: 12 }, (_, i) => m(`m${i}`, 2 + i * 0.1)), 40, 3)).toHaveLength(3)
  })
})
