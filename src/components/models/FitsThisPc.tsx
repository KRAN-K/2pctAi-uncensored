import { Cpu, Download, Check } from 'lucide-react'
import type { DiscoverModel } from '../../api/model-bundles'
import { bestForPc } from '../../lib/best-for-pc'
import { modelDisplayLabel } from '../../lib/model-label'

interface Props {
  /** Every text model the page offers on this platform. */
  models: DiscoverModel[]
  /** What fits, in GB: graphics memory, or shared memory on a Mac. */
  budgetGb: number | null
  gpuGb: number | null
  ramGb: number | null
  isInstalled: (m: DiscoverModel) => boolean
  onGet: (m: DiscoverModel) => void
  /** Where Get puts it (2%Ai Engine, Ollama ...): same words as the tiles. */
  targetOf: (m: DiscoverModel) => string
}

/** "Fits this PC": reads this computer's memory now and lists what runs on it. */
export function FitsThisPc({ models, budgetGb, gpuGb, ramGb, isInstalled, onGet, targetOf }: Props) {
  if (!budgetGb) return null
  const picks = bestForPc(models, budgetGb, 5)
  if (picks.length === 0) return null
  return (
    <section
      className="rounded-lg border border-white/10 bg-white/[0.02] p-3 space-y-2"
      data-testid="fits-this-pc"
      aria-label="Fits this PC"
    >
      <div className="flex items-center gap-2">
        <Cpu size={13} className="text-blue-400" aria-hidden />
        <h3 className="t-control font-medium text-gray-200">Fits this PC</h3>
        <span className="t-micro text-gray-500">
          {gpuGb ? `${Math.round(gpuGb)} GB graphics` : 'no graphics card found'}
          {ramGb ? ` · ${Math.round(ramGb)} GB RAM` : ''}
          {` · best that run fully on it, up to ${Math.round(budgetGb * 0.85)} GB`}
        </span>
      </div>
      <ul className="space-y-1">
        {picks.map(({ model, sizeGB: size, why }) => {
          const have = isInstalled(model)
          return (
            <li key={model.name} className="flex items-center gap-2 t-micro">
              <span className="flex-1 min-w-0">
                <span className="text-gray-200">{modelDisplayLabel(models, model.name)}</span>
                <span className="text-gray-500"> · {size.toFixed(1)} GB · {why}</span>
              </span>
              {have ? (
                <span className="flex items-center gap-1 text-emerald-400"><Check size={11} /> Installed</span>
              ) : (
                <button type="button" className="lu-control" onClick={() => onGet(model)}>
                  <Download size={11} /> Get → {targetOf(model)}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
