import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Server } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useModelStore } from '../../stores/modelStore'
import { prefixModelName, displayModelName } from '../../api/providers/model-name'
import { homeAiSlot } from '../../lib/sync/home-ai'
import { fetchPiModels, type PiModel } from '../../lib/sync/pi-models'
import { modelNote, type Specialty } from '../../lib/sync/model-specialty'
import { formatBytes } from '../../lib/formatters'

/**
 * "Installed on the Pi at home": the models the sync server's AI has, with
 * their size, and a button to chat with one. Shown only when signed in.
 */
export function PiModelsPanel() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const active = useModelStore((s) => s.activeModel)
  const setActiveModel = useModelStore((s) => s.setActiveModel)
  const [models, setModels] = useState<PiModel[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<Specialty | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    setBusy(true)
    setError('')
    try {
      setModels(await fetchPiModels(serverUrl, token))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [serverUrl, token])

  useEffect(() => { void load() }, [load])

  if (!token) return null
  const slot = homeAiSlot()
  const total = (models ?? []).reduce((n, m) => n + m.size, 0)

  return (
    <section data-testid="pi-models" className="mb-4 rounded-lg border border-gray-200 dark:border-white/10 p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <Server size={14} className="text-gray-500" />
          <h3 className="t-micro font-medium">Installed on the Pi at home</h3>
          {models && <span className="t-micro text-gray-500">{models.length} models, {formatBytes(total)}</span>}
        </div>
        <button
          onClick={() => void load()}
          disabled={busy}
          className="t-micro flex items-center gap-1 px-2 py-1 rounded border border-gray-200 dark:border-white/10 disabled:opacity-50"
        >
          <RefreshCw size={11} className={busy ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      {error && <p className="t-micro text-gray-500">{error}</p>}
      {models && models.length === 0 && !error && <p className="t-micro text-gray-500">Nothing is installed on the Pi yet.</p>}
      {models && models.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Show models for">
          {([null, 'Code', 'Chat', 'Vision', 'Reasoning'] as const).map((f) => (
            <button
              key={f ?? 'all'}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`t-micro px-2 py-0.5 rounded-full border border-gray-200 dark:border-white/10 ${filter === f ? 'bg-black/[0.06] dark:bg-white/[0.1] font-medium' : ''}`}
            >
              {f ?? 'All'}
            </button>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {(models ?? []).filter((m) => !filter || modelNote(m.name, m.parameters).tags.includes(filter)).map((m) => {
          const note = modelNote(m.name, m.parameters)
          const full = slot ? prefixModelName(slot, m.name) : m.name
          const isActive = active === full
          return (
            <li key={m.name} className="flex items-center justify-between gap-2 t-micro">
              <div className="min-w-0">
                <span className="font-mono truncate">{displayModelName(m.name)}</span>
                <span className="ml-2 text-gray-500">
                  {[m.parameters, m.quantization, formatBytes(m.size)].filter(Boolean).join(' · ')}
                </span>
                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                  {note.tags.map((t) => (
                    <span key={t} className="px-1.5 rounded bg-black/[0.05] dark:bg-white/[0.08]">{t}</span>
                  ))}
                  <span className="text-gray-500">{note.blurb}</span>
                </div>
              </div>
              <button
                onClick={() => setActiveModel(full)}
                disabled={isActive}
                className="shrink-0 t-micro px-2 py-1 rounded border border-gray-200 dark:border-white/10 disabled:opacity-60"
              >
                {isActive ? 'In use' : 'Use'}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 t-micro text-gray-500">New models are added on the Pi itself, then they show up here.</p>
    </section>
  )
}
