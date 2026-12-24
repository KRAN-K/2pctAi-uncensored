import { useEffect, useState } from 'react'
import { checkModel, loadHealth, rememberHealth, type Health } from '../lib/model-health'
import type { RouteTarget } from '../lib/sync/routes'

/** Per-device "does it work here" checks with a live seconds counter. */
export function useHealthCheck(target: RouteTarget | null) {
  const [health, setHealth] = useState<Record<string, Health>>(() => loadHealth())
  const [checking, setChecking] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [clock, setClock] = useState(0)
  useEffect(() => {
    if (checking === null) return
    const t = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [checking])
  const elapsed = checking !== null ? Math.max(0, Math.round((clock - startedAt) / 1000)) : 0
  const run = async (key: string, model: string) => {
    if (!target || checking !== null) return
    setStartedAt(Date.now())
    setClock(Date.now())
    setChecking(key)
    const h = await checkModel(target, model)
    setHealth(rememberHealth(key, h))
    setChecking(null)
  }
  return { health, checking, elapsed, run }
}
