import { useEffect } from 'react'
import { useSyncStore } from '../stores/syncStore'
import { syncNow } from '../lib/sync/auto'
import { connectHomeAi } from '../lib/sync/home-ai'

const EVERY_MS = 5 * 60 * 1000

/** Keeps signed-in devices in step: once at start, every 5 minutes, and when the window comes back. */
export function useAutoSync() {
  const active = useSyncStore((s) => s.enabled && !!s.token)
  useEffect(() => {
    if (!active) return
    void syncNow()
    // Signed in: the Home AI stays set up, even on a device that signed in before it existed.
    { const st = useSyncStore.getState(); void connectHomeAi(st.serverUrl, st.token) }
    const timer = setInterval(() => void syncNow(), EVERY_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') void syncNow() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [active])
}
