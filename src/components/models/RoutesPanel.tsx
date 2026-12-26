import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Globe, Key, Lock, LockOpen, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useModelStore } from '../../stores/modelStore'
import { prefixModelName } from '../../api/providers/model-name'
import { homeAiSlot } from '../../lib/sync/home-ai'
import { useServerDefault } from '../../hooks/useServerDefault'
import { LIMIT_MS, checkRoute, healthText, loadHealth, rememberHealth, type Health } from '../../lib/model-health'
import {
  HOSTED_ROUTE_PRESETS, STATE_TEXT, addRoute, clearRouteKey, installRoute, listRoutes, moved, patchRoute, removeRoute, setRouteKey, setRouteOrder,
  type RouteEntry,
} from '../../lib/sync/routes'

/**
 * "Model routes": the models the chat can use, in the order Auto goes down them. A hosted model has a daily request
 * budget; at 90% of it (or when the host says it is out) the next one on the list takes over. Pick Auto to use the
 * whole list, or "Use this one" to stay on a single model. Keys are typed here and kept on the Pi only.
 */
export function RoutesPanel() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const active = useModelStore((s) => s.activeModel)
  const setActiveModel = useModelStore((s) => s.setActiveModel)
  const [routes, setRoutes] = useState<RouteEntry[] | null>(null)
  const [error, setError] = useState('')
  const [freeOnlySupported, setFreeOnlySupported] = useState(false)
  const [keyFor, setKeyFor] = useState<string | null>(null)
  const [keyText, setKeyText] = useState('')
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ name: '', base_url: '', model: '', limit: '' })
  const timer = useRef<number | undefined>(undefined)
  const [health, setHealth] = useState<Record<string, Health>>(() => loadHealth())
  const [checking, setChecking] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [clock, setClock] = useState(0)
  const [batch, setBatch] = useState<{ at: number; of: number } | null>(null)
  // Tick once a second while a check runs so the person can see it is still going.
  useEffect(() => {
    if (checking === null) return
    const t = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [checking])
  const elapsed = checking !== null ? Math.max(0, Math.round((clock - startedAt) / 1000)) : 0
  const target = token ? { serverUrl, token } : null
  const everyone = useServerDefault()

  const [tick, setTick] = useState(0)
  const load = useCallback(() => setTick((n) => n + 1), [])

  // Read the list now, and again every 5 s while a download is running on the Pi.
  useEffect(() => {
    if (!token) return
    let dead = false
    void listRoutes({ serverUrl, token }).then(
      (got) => {
        if (dead) return
        setRoutes(got.routes)
        setFreeOnlySupported(got.auto_free_only === true)
        setError('')
        if (got.routes.some((r) => r.state === 'installing')) timer.current = window.setTimeout(() => setTick((n) => n + 1), 5000)
      },
      (e: unknown) => { if (!dead) setError(e instanceof Error ? e.message : String(e)) },
    )
    return () => { dead = true; window.clearTimeout(timer.current) }
  }, [serverUrl, token, tick])

  if (!token || (error.includes('not set up for model routes') && !routes)) return null

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); setError('') } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    load()
  }
  const check = async (id: string) => {
    if (!target) return
    setStartedAt(Date.now())
    setClock(Date.now())
    setChecking(id)
    const h = await checkRoute(target, id)
    setHealth(rememberHealth(id, h))
    setChecking(null)
  }
  const checkAll = async () => {
    const list = (routes ?? []).filter((r) => r.enabled && r.state === 'ready')
    for (let i = 0; i < list.length; i++) {
      setBatch({ at: i + 1, of: list.length })
      await check(list[i].id)
    }
    setBatch(null)
  }
  const slot = homeAiSlot()
  const choose = (name: string) => { if (slot) setActiveModel(prefixModelName(slot, name)) }
  const isActive = (name: string) => !!slot && active === prefixModelName(slot, name)
  const ids = (routes ?? []).map((r) => r.id)
  const hosted = (routes ?? []).filter((r) => r.kind === 'hosted')
  const onPi = (routes ?? []).filter((r) => r.kind !== 'hosted')
  // Move one entry inside its own section; the other section keeps its places in the full order.
  const moveInGroup = (group: RouteEntry[], id: string, by: -1 | 1): string[] => {
    const inGroup = new Set(group.map((g) => g.id))
    const reordered = moved(group.map((g) => g.id), id, by)
    let n = 0
    return ids.map((x) => (inGroup.has(x) ? reordered[n++] : x))
  }

  const row = (r: RouteEntry, i: number, group: RouteEntry[]) => (
        <div key={r.id} className="py-1.5 border-t border-white/5" data-testid="route-row">
          <div className="flex items-center gap-2">
            <span className="w-4 text-right text-gray-600 t-micro">{i + 1}</span>
            <input type="checkbox" checked={r.enabled} onChange={() => target && void act(() => patchRoute(target, r.id, { enabled: !r.enabled }))} aria-label={`Use ${r.name}`} data-testid="route-enabled" className="accent-violet-400" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 truncate t-control text-gray-200">
                <span
                  data-testid="route-health"
                  data-state={checking === r.id ? 'checking' : health[r.id]?.state ?? 'unknown'}
                  title={checking === r.id ? 'Checking…' : health[r.id] ? healthText(health[r.id]) : 'Not checked on this device yet.'}
                  className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${checking === r.id ? 'animate-pulse bg-gray-400' : health[r.id]?.state === 'ok' ? 'bg-green-500' : health[r.id]?.state === 'slow' ? 'bg-amber-400' : health[r.id]?.state === 'fail' ? 'bg-red-500' : 'bg-gray-600'}`}
                />
                {r.name}
              </div>
              {checking === r.id && (
                <div className="py-1" data-testid="route-progress">
                  <div className="h-1.5 w-full overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-violet-400 transition-all duration-1000" style={{ width: `${Math.min(100, (elapsed * 1000 / LIMIT_MS) * 100)}%` }} /></div>
                  <div className="pt-0.5 t-micro text-violet-300">Checking… {elapsed} s so far. Gives up at {LIMIT_MS / 1000} s. A model that was not loaded takes longer the first time.</div>
                </div>
              )}
              <div className="t-micro text-gray-500">
                {STATE_TEXT[r.state]}
                {r.kind === 'hosted' && r.limit ? ` · ${r.used}/${r.limit} today` : ''}
                {r.install_error ? ` · ${r.install_error}` : ''}
                {r.note ? ` · ${r.note}` : ''}
                {health[r.id] ? ` · ${healthText(health[r.id])}` : ''}
              </div>
            </div>
            <button onClick={() => target && void act(() => setRouteOrder(target, moveInGroup(group, r.id, -1)))} disabled={i === 0} aria-label="Move up" data-testid="route-up" className="p-1 text-gray-500 hover:text-white disabled:opacity-30"><ArrowUp size={12} /></button>
            <button onClick={() => target && void act(() => setRouteOrder(target, moveInGroup(group, r.id, 1)))} disabled={i === group.length - 1} aria-label="Move down" data-testid="route-down" className="p-1 text-gray-500 hover:text-white disabled:opacity-30"><ArrowDown size={12} /></button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6 pt-1">
            {(r.kind === 'hosted' && !r.has_key) || (r.kind === 'pi' && r.installed === false) ? (
              <span className="px-1.5 py-0.5 t-micro text-gray-600" data-testid="route-not-ready">{r.kind === 'hosted' ? 'Add a key to use this one' : 'Install it to use this one'}</span>
            ) : (
              <button onClick={() => choose(`route:${r.id}`)} data-testid="route-use" className={`px-1.5 py-0.5 rounded t-micro ${isActive(`route:${r.id}`) ? 'bg-violet-500/30 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}>
                {isActive(`route:${r.id}`) ? 'Using this one' : 'Use this one'}
              </button>
            )}
            {r.kind === 'pi' && r.installed === false && r.state !== 'installing' && (
              <button onClick={() => target && void act(() => installRoute(target, r.id))} data-testid="route-install" className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 t-micro text-gray-400 hover:text-white"><Download size={11} />Install on the Pi</button>
            )}
            {r.kind === 'hosted' && freeOnlySupported && (
              <label className="flex items-center gap-1 t-micro text-gray-400">
                <input type="checkbox" checked={!!r.free_only} onChange={() => target && void act(() => patchRoute(target, r.id, { free_only: !r.free_only }))} />
                Free plan confirmed
              </label>
            )}
            {r.kind === 'hosted' && (
              <button onClick={() => { setKeyFor(keyFor === r.id ? null : r.id); setKeyText('') }} data-testid="route-key" className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 t-micro text-gray-400 hover:text-white"><Key size={11} />{r.has_key ? 'Change key' : 'Add key'}</button>
            )}
            {r.kind === 'hosted' && r.has_key && (
              <button onClick={() => target && void act(() => clearRouteKey(target, r.id))} className="px-1.5 py-0.5 rounded bg-white/5 t-micro text-gray-400 hover:text-white">Remove key</button>
            )}
            {!((r.kind === 'hosted' && !r.has_key) || (r.kind === 'pi' && r.installed === false)) && (
              <button
                onClick={() => void everyone.make(`route:${r.id}`)}
                disabled={everyone.busy}
                aria-pressed={everyone.value === `route:${r.id}`}
                data-testid="route-default-everyone"
                title="Every account that has not picked its own model starts on this one"
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded t-micro ${everyone.value === `route:${r.id}` ? 'bg-violet-500/30 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
              ><Globe size={11} />{everyone.value === `route:${r.id}` ? 'Default for everyone' : 'Default for all'}</button>
            )}
            <button onClick={() => void check(r.id)} disabled={checking !== null} data-testid="route-check" className="px-1.5 py-0.5 rounded bg-white/5 t-micro text-gray-400 hover:text-white disabled:opacity-40">Check here</button>
            <button
              onClick={() => target && void act(() => patchRoute(target, r.id, { protected: !r.protected }))}
              aria-label={r.protected ? 'Unprotect this route' : 'Protect this route from removal'}
              aria-pressed={!!r.protected}
              data-testid="route-protect"
              title={r.protected ? 'Protected. Click to unlock.' : 'Click to protect from removal.'}
              className={`p-1 ${r.protected ? 'text-amber-300' : 'text-gray-500 hover:text-white'}`}
            >{r.protected ? <Lock size={11} /> : <LockOpen size={11} />}</button>
            <button
              onClick={() => target && !r.protected && window.confirm(`Remove "${r.name}" from the list?`) && void act(() => removeRoute(target, r.id))}
              disabled={!!r.protected}
              aria-label="Remove this route"
              data-testid="route-remove"
              className="p-1 text-gray-500 hover:text-red-400 disabled:opacity-30 disabled:hover:text-gray-500"
            ><Trash2 size={11} /></button>
          </div>
          {keyFor === r.id && (
            <form
              className="flex items-center gap-2 pl-6 pt-1.5"
              onSubmit={(e) => { e.preventDefault(); if (target && keyText.trim()) void act(() => setRouteKey(target, r.id, keyText.trim()).then(() => { setKeyFor(null); setKeyText('') })) }}
            >
              <input type="password" autoComplete="off" value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder="Paste the key here" data-testid="route-key-input" className="flex-1 min-w-0 bg-white/5 rounded-md px-2 py-1 t-control text-white focus:outline-none" />
              <button type="submit" className="px-2 py-1 rounded-md bg-violet-500/30 t-micro text-white">Save on the Pi</button>
            </form>
          )}
        </div>
  )

  return (
    <div className="mb-4 rounded-lg border border-white/10 p-3" data-testid="routes-panel">
      <div className="flex items-center justify-between pb-2">
        <div className="flex items-center gap-1.5 t-control font-medium text-gray-200"><RouteIcon size={14} />Model routes</div>
        <button onClick={() => void checkAll()} disabled={checking !== null} data-testid="routes-check-all" className="px-2 py-1 rounded-md bg-white/5 t-micro text-gray-300 hover:bg-white/10 disabled:opacity-40">{batch ? `Checking ${batch.at} of ${batch.of}…` : checking ? 'Checking…' : 'Check all on this device'}</button>
        <button
          onClick={() => choose('auto')}
          disabled={!freeOnlySupported}
          data-testid="routes-use-auto"
          className={`px-2 py-1 rounded-md t-micro ${isActive('auto') ? 'bg-violet-500/30 text-white' : 'bg-white/5 text-gray-300 hover:bg-white/10'}`}
        >
          {isActive('auto') ? 'Using Auto' : 'Use Auto (go down the list)'}
        </button>
        <button
          onClick={() => void everyone.make('auto')}
          disabled={!freeOnlySupported || everyone.busy}
          aria-pressed={everyone.value === 'auto'}
          data-testid="routes-default-auto"
          title="Every account that has not picked its own model starts on Auto"
          className={`px-2 py-1 rounded-md t-micro ${everyone.value === 'auto' ? 'bg-violet-500/30 text-white' : 'bg-white/5 text-gray-300 hover:bg-white/10'}`}
        >
          {everyone.value === 'auto' ? 'Auto is the default for everyone' : 'Auto: default for all'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 t-micro text-gray-400" data-testid="health-legend">
        <span className="text-gray-500">Works on this device?</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-green-500" />Works, quick</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Works, slow</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />Did not work</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-gray-600" />Not checked</span>
      </div>
      <p className="t-micro text-gray-500 pb-2">Auto follows the list and skips hosted routes unless you confirm their free plan. At 90% of the daily budget, or when the host is out, the next route takes over.</p>
      {routes && !freeOnlySupported && <p className="t-micro text-amber-400">Update the Pi gateway to enable free-only Auto. The older gateway may use paid routes.</p>}
      {error && <p className="t-micro text-red-400 pb-2" data-testid="routes-error">{error}</p>}
      <div className="flex items-center justify-between pt-1 pb-1">
        <h4 className="t-control font-medium text-gray-200 flex items-center gap-1.5"><Key size={12} />Hosted models (need an API key)</h4>
      </div>
      <p className="t-micro text-gray-500 pb-1">Every model you add a key for lives here. Keys are typed in this box and kept on the Pi only.</p>
      {hosted.length === 0 && <p className="t-micro text-gray-500 pb-1">None yet. Add one below.</p>}
      {hosted.map((r, i) => row(r, i, hosted))}
      <div className="pt-2 border-t border-white/5">
        {adding ? (
          <form
            className="grid gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (!target) return
              const limit = Number(draft.limit)
              void act(() => addRoute(target, { name: draft.name, base_url: draft.base_url, model: draft.model, limit: limit > 0 ? limit : undefined }).then(() => { setAdding(false); setDraft({ name: '', base_url: '', model: '', limit: '' }) }))
            }}
          >
            <label className="grid gap-1 t-micro text-gray-400">
              Fill from a free API example
              <select
                value=""
                data-testid="route-preset"
                onChange={(e) => {
                  const preset = HOSTED_ROUTE_PRESETS[Number(e.target.value)]
                  if (preset) setDraft({ name: preset.name, base_url: preset.base_url, model: preset.model, limit: String(preset.limit) })
                }}
                className="bg-gray-800 rounded-md px-2 py-1 t-control text-white"
              >
                <option value="" disabled>Choose a provider</option>
                {HOSTED_ROUTE_PRESETS.map((p, i) => <option key={p.name} value={String(i)}>{p.name}</option>)}
              </select>
            </label>
            <p className="t-micro text-gray-500">
              Free allowances can change and may be shared with other apps. Check the provider's plan before adding a key.
            </p>
            {(['name', 'base_url', 'model', 'limit'] as const).map((f) => (
              <input key={f} value={draft[f]} onChange={(e) => setDraft({ ...draft, [f]: e.target.value })} placeholder={{ name: 'Name', base_url: 'Address, like https://openrouter.ai/api/v1', model: 'Model name', limit: 'Requests per day (blank = no limit)' }[f]} className="bg-white/5 rounded-md px-2 py-1 t-control text-white focus:outline-none" />
            ))}
            <div className="flex gap-2"><button type="submit" className="px-2 py-1 rounded-md bg-violet-500/30 t-micro text-white">Add to the list</button><button type="button" onClick={() => setAdding(false)} className="px-2 py-1 t-micro text-gray-500">Cancel</button></div>
          </form>
        ) : (
          <button onClick={() => setAdding(true)} data-testid="route-add" className="t-micro text-gray-400 hover:text-white">+ Add another hosted model</button>
        )}
      </div>
      <div className="pt-3 pb-1 border-t border-white/5">
        <h4 className="t-control font-medium text-gray-200 flex items-center gap-1.5"><RouteIcon size={12} />Pi models in the Auto list</h4>
        <p className="t-micro text-gray-500">These run on your Pi and need no key.</p>
      </div>
      {onPi.map((r, i) => row(r, i, onPi))}
      {everyone.error && <p className="t-micro text-red-400 pt-1" data-testid="routes-everyone-error">{everyone.error}</p>}
    </div>
  )
}
