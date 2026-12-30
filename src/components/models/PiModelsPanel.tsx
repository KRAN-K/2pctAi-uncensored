import { useCallback, useEffect, useState } from 'react'
import { Globe, Pencil, RefreshCw, Server, Star, Zap } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { usePanelStore } from '../../stores/panelStore'
import { useModelStore } from '../../stores/modelStore'
import { prefixModelName, displayModelName } from '../../api/providers/model-name'
import { homeAiSlot } from '../../lib/sync/home-ai'
import { fetchLoadedModels, fetchPiModels, preloadPiModel, type LoadedModel, type PiModel } from '../../lib/sync/pi-models'
import { modelNote, type Specialty } from '../../lib/sync/model-specialty'
import { formatBytes } from '../../lib/formatters'
import { LIMIT_MS, healthText } from '../../lib/model-health'
import { useHealthCheck } from '../../hooks/useHealthCheck'
import { useServerDefault } from '../../hooks/useServerDefault'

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
  const modelNotes = usePanelStore((s) => s.modelNotes)
  const defaultModel = usePanelStore((s) => s.defaultPiModel)
  const setDefaultModel = usePanelStore((s) => s.setDefaultPiModel)
  const setModelNote = usePanelStore((s) => s.setModelNote)
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [loadMsg, setLoadMsg] = useState('')
  const [filter, setFilter] = useState<Specialty | null>(null)
  const [loadedNow, setLoadedNow] = useState<LoadedModel[]>([])
  const hc = useHealthCheck(token ? { serverUrl, token } : null)
  const everyone = useServerDefault()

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

  const refreshLoaded = useCallback(async () => {
    if (!token) return
    try { setLoadedNow(await fetchLoadedModels(serverUrl, token)) } catch { /* the Pi is busy or off: keep what was shown */ }
  }, [serverUrl, token])
  useEffect(() => {
    void refreshLoaded()
    const t = window.setInterval(() => void refreshLoaded(), 15000)
    return () => window.clearInterval(t)
  }, [refreshLoaded])

  const keepLoaded = async (name: string, release = false) => {
    if (!token) return
    setLoading(name)
    setLoadMsg('')
    try {
      await preloadPiModel(serverUrl, token, name, release ? '0' : '-1')
      setLoadMsg(release ? `${displayModelName(name)} was let go from memory.` : `${displayModelName(name)} is loaded and will stay in memory.`)
    } catch (e) {
      setLoadMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(null)
      void refreshLoaded()
    }
  }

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
          const isDefault = defaultModel === m.name
          const isEveryones = everyone.value === m.name
          return (
            <li
              key={m.name}
              data-testid="pi-model-row"
              data-default={isDefault ? 'true' : 'false'}
              className={`flex items-center justify-between gap-2 t-micro rounded-lg border p-2 ${
                isDefault
                  ? 'border-green-500 bg-green-500/15'
                  : 'border-gray-200 dark:border-white/10'
              }`}
            >
              <div className="min-w-0">
                <span
                  data-testid="pi-model-health"
                  data-state={hc.checking === `pi:${m.name}` ? 'checking' : hc.health[`pi:${m.name}`]?.state ?? 'unknown'}
                  title={hc.health[`pi:${m.name}`] ? healthText(hc.health[`pi:${m.name}`]) : 'Not checked on this device yet.'}
                  className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle ${hc.checking === `pi:${m.name}` ? 'animate-pulse bg-gray-400' : hc.health[`pi:${m.name}`]?.state === 'ok' || hc.health[`pi:${m.name}`]?.state === 'slow' ? 'bg-green-500' : hc.health[`pi:${m.name}`]?.state === 'fail' ? 'bg-red-500' : 'bg-gray-600'}`}
                />
                <span className="font-mono truncate">{displayModelName(m.name)}</span>
                {isDefault && <span className="ml-2 rounded bg-green-500/25 px-1 text-green-300" data-testid="pi-default-chip">Default</span>}
                {isEveryones && <span className="ml-2 rounded bg-violet-500/25 px-1 text-violet-300" data-testid="pi-everyone-chip">Default for everyone</span>}
                <span className="ml-2 text-gray-500">
                  {[m.parameters, m.quantization, formatBytes(m.size)].filter(Boolean).join(' · ')}
                </span>
                {hc.checking === `pi:${m.name}` && (
                  <div className="py-1" data-testid="pi-model-progress">
                    <div className="h-1.5 w-full overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-violet-400 transition-[width] duration-[var(--motion-slow)]" style={{ width: `${Math.min(100, (hc.elapsed * 1000 / LIMIT_MS) * 100)}%` }} /></div>
                    <div className="pt-0.5 text-violet-300">Checking… {hc.elapsed} s so far. Gives up at {LIMIT_MS / 1000} s. A model that was not loaded takes longer the first time.</div>
                  </div>
                )}
                {hc.health[`pi:${m.name}`] && hc.checking !== m.name && <div className="text-gray-500">{healthText(hc.health[`pi:${m.name}`])}</div>}
                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                  {note.tags.map((t) => (
                    <span key={t} className="px-1.5 rounded bg-black/[0.05] dark:bg-white/[0.08]">{t}</span>
                  ))}
                  {editing === m.name ? (
                    <input
                      autoFocus
                      defaultValue={modelNotes[m.name] ?? ''}
                      placeholder={note.blurb}
                      maxLength={200}
                      aria-label={`Your description of ${displayModelName(m.name)}`}
                      onBlur={(e) => { setModelNote(m.name, e.target.value); setEditing(null) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="min-w-0 flex-1 rounded border border-gray-200 bg-transparent px-1 dark:border-white/10"
                    />
                  ) : (
                    <>
                      <span className="text-gray-500">{modelNotes[m.name] || note.blurb}</span>
                      <button onClick={() => setEditing(m.name)} aria-label={`Edit the description of ${displayModelName(m.name)}`} className="text-gray-500">
                        <Pencil size={10} />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1">
              <button
                onClick={() => void hc.run(`pi:${m.name}`, m.name)}
                disabled={hc.checking !== null}
                data-testid="pi-model-check"
                title="Ask it one tiny question on this device and time the answer"
                className="t-micro flex items-center justify-center gap-1 px-2 py-1 rounded border border-gray-200 dark:border-white/10 disabled:opacity-60"
              >
                {hc.checking === `pi:${m.name}` ? 'Checking…' : 'Check here'}
              </button>
              {(() => {
                const state = loadedNow.find((l) => l.name === m.name)
                const kept = !!state?.kept
                return (
                  <button
                    onClick={() => void keepLoaded(m.name, kept)}
                    disabled={loading !== null}
                    data-testid="pi-keep-loaded"
                    data-state={kept ? 'kept' : state ? 'warm' : 'off'}
                    aria-pressed={kept}
                    title={kept ? 'Kept in memory. Click to let it go.' : state ? 'In memory for now, but it will unload when idle. Click to keep it.' : 'Load it into memory now and keep it there'}
                    className={`t-micro flex items-center justify-center gap-1 px-2 py-1 rounded border disabled:opacity-60 ${kept ? 'border-green-500 bg-green-500/20 font-medium' : state ? 'border-green-500/40' : 'border-gray-200 dark:border-white/10'}`}
                  >
                    <Zap size={10} className={kept ? 'text-green-500' : state ? 'text-green-500/70' : ''} fill={kept ? 'currentColor' : 'none'} /> {loading === m.name ? 'Working…' : kept ? 'Kept loaded' : state ? 'Loaded' : 'Keep loaded'}
                  </button>
                )
              })()}
              <button
                onClick={() => setActiveModel(full)}
                disabled={isActive}
                className="shrink-0 t-micro px-2 py-1 rounded border border-gray-200 dark:border-white/10 disabled:opacity-60"
              >
                {isActive ? 'In use' : 'Use'}
              </button>
              <button
                onClick={() => setDefaultModel(defaultModel === m.name ? '' : m.name)}
                aria-pressed={defaultModel === m.name}
                title="The model that is picked every time the app starts"
                className={`t-micro flex items-center justify-center gap-1 px-2 py-1 rounded border ${
                  isDefault ? 'border-green-500 bg-green-500/20 font-medium' : 'border-gray-200 dark:border-white/10'
                }`}
              >
                <Star size={10} className={isDefault ? 'text-green-500' : ''} fill={isDefault ? 'currentColor' : 'none'} /> {defaultModel === m.name ? 'Default' : 'Make default'}
              </button>
              <button
                onClick={() => void everyone.make(m.name)}
                disabled={everyone.busy}
                aria-pressed={isEveryones}
                data-testid="pi-default-everyone"
                title="Every account that has not picked its own model starts on this one"
                className={`t-micro flex items-center justify-center gap-1 px-2 py-1 rounded border disabled:opacity-60 ${
                  isEveryones ? 'border-violet-400 bg-violet-500/20 font-medium' : 'border-gray-200 dark:border-white/10'
                }`}
              >
                <Globe size={10} className={isEveryones ? 'text-violet-300' : ''} /> {isEveryones ? 'Default for everyone' : 'Default for all'}
              </button>
              </div>
            </li>
          )
        })}
      </ul>
      {loadMsg && <p className="mt-2 t-micro text-gray-500">{loadMsg}</p>}
      {everyone.error && <p className="mt-2 t-micro text-red-400" data-testid="pi-everyone-error">{everyone.error}</p>}
      <p className="mt-2 t-micro text-gray-500">New models are added on the Pi itself, then they show up here.</p>
    </section>
  )
}
