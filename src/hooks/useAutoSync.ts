import { useEffect } from 'react'
import { useSyncStore } from '../stores/syncStore'
import { syncNow } from '../lib/sync/auto'

const EVERY_MS = 5 * 60 * 1000

/** Keeps signed-in devices in step: once at start, every 5 minutes, and when the window comes back. */
export function useAutoSync() {
  const active = useSyncStore((s) => s.enabled && !!s.token)
  useEffect(() => {
    if (!active) return
    void syncNow()
    const timer = setInterval(() => void syncNow(), EVERY_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') void syncNow() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [active])
}
