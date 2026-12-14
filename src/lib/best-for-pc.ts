// "Fits this PC" (2%Ai fork): the models from the catalog that run fully in
// this computer's graphics memory (or shared memory), best first.
//
// Same fit rule as the tiles (computeFit in components/models/ModelTiles):
// a file up to 85 % of the budget fits with room for the context. Within one
// family (`group`) only the biggest variant that fits is offered, so the list
// is five different models and not five quants of one.

import type { DiscoverModel } from '../api/model-bundles'

export const FIT_RATIO = 0.85

export interface PcPick {
  model: DiscoverModel
  sizeGB: number
  /** Why it is in the list, one short phrase. */
  why: string
}

const sizeOf = (m: DiscoverModel): number | undefined => (typeof m.sizeGB === 'number' && m.sizeGB > 0 ? m.sizeGB : undefined)

function score(m: DiscoverModel, size: number): number {
  const reasoning = m.tags.some((t) => /reasoning/i.test(t))
  // A bigger model that still fits is the stronger one; tools and reasoning count extra.
  return size + (m.agent ? 1.5 : 0) + (reasoning ? 1 : 0) + (m.updated === 'Hot' ? 0.5 : 0)
}

function why(m: DiscoverModel): string {
  const bits: string[] = []
  if (m.tags.some((t) => /reasoning/i.test(t))) bits.push('thinks step by step')
  if (m.agent) bits.push('uses tools')
  if (m.tags.some((t) => /vision/i.test(t))) bits.push('sees images')
  return bits.length ? bits.join(', ') : 'good all-round fit'
}

/** The best `n` models that fit `budgetGb`. Nothing when the budget is unknown. */
export function bestForPc(models: DiscoverModel[], budgetGb: number | null | undefined, n = 5): PcPick[] {
  if (!budgetGb || budgetGb <= 0) return []
  const limit = budgetGb * FIT_RATIO
  const bestPerFamily = new Map<string, { model: DiscoverModel; size: number; s: number }>()
  for (const m of models) {
    const size = sizeOf(m)
    if (size === undefined || size > limit + 1e-9) continue
    if (!m.downloadUrl && !m.ollamaModel) continue
    const family = (m as DiscoverModel & { group?: string }).group ?? m.name
    const s = score(m, size)
    const cur = bestPerFamily.get(family)
    if (!cur || s > cur.s) bestPerFamily.set(family, { model: m, size, s })
  }
  return [...bestPerFamily.values()]
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map(({ model, size }) => ({ model, sizeGB: size, why: why(model) }))
}
