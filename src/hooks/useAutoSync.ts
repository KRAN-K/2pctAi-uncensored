import { useEffect } from 'react'
import { useSyncStore } from '../stores/syncStore'
import { syncNow } from '../lib/sync/auto'
import { connectHomeAi } from '../lib/sync/home-ai'
import { useChatStore } from '../stores/chatStore'
import { useProjectStore } from '../stores/projectStore'
import { usePanelStore } from '../stores/panelStore'
import { useSettingsStore } from '../stores/settingsStore'

/** Pull what the other devices did. */
const EVERY_MS = 60 * 1000
/** After you stop typing or changing something, send it. */
const QUIET_MS = 4000

/** Keeps signed-in devices in step: at start, every minute, a few seconds after a change, when the window comes back and when the network does. */
export function useAutoSync() {
  const active = useSyncStore((s) => s.enabled && !!s.token)
  useEffect(() => {
    if (!active) return
    void syncNow()
    // Signed in: the Home AI stays set up, even on a device that signed in before it existed.
    { const st = useSyncStore.getState(); void connectHomeAi(st.serverUrl, st.token) }
    const timer = setInterval(() => void syncNow(), EVERY_MS)
    // A change here goes up soon after it stops (the other devices pick it up on their next minute).
    let quiet: ReturnType<typeof setTimeout> | undefined
    const soon = () => {
      if (quiet) clearTimeout(quiet)
      quiet = setTimeout(() => void syncNow(), QUIET_MS)
    }
    const unsubs = [
      useChatStore.subscribe((s, prev) => { if (s.conversations !== prev.conversations) soon() }),
      useProjectStore.subscribe((s, prev) => { if (s.projects !== prev.projects) soon() }),
      usePanelStore.subscribe((s, prev) => { if (s.notes !== prev.notes || s.modelNotes !== prev.modelNotes || s.defaultPiModel !== prev.defaultPiModel || s.left !== prev.left || s.right !== prev.right) soon() }),
      useSettingsStore.subscribe((s, prev) => { if (s.settings !== prev.settings) soon() }),
    ]
    const onOnline = () => void syncNow()
    window.addEventListener('online', onOnline)
    const onVisible = () => { if (document.visibilityState === 'visible') void syncNow() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      if (quiet) clearTimeout(quiet)
      unsubs.forEach((u) => u())
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active])
}
