import { useCallback, useEffect, useState } from 'react'
import { useSyncStore } from '../stores/syncStore'
import { usePanelStore } from '../stores/panelStore'
import { useModelStore } from '../stores/modelStore'
import { prefixModelName } from '../api/providers/model-name'
import { fetchServerDefault, homeAiSlot, setServerDefault } from '../lib/sync/home-ai'

/**
 * The model everyone gets who has not picked their own, kept on the Pi. `make(model)` sets it for everyone
 * (a Pi model, "auto" or "route:<id>"); calling it again for the same model puts the Pi's own back.
 * The person's own default is cleared so they follow it too, and it takes effect on this device now.
 */
export function useServerDefault() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    let dead = false
    void fetchServerDefault(serverUrl, token).then((m) => { if (!dead) setValue(m) })
    return () => { dead = true }
  }, [serverUrl, token])

  const make = useCallback(async (model: string) => {
    if (!token) return
    setBusy(true)
    setError('')
    try {
      const next = model === value ? '' : model
      const now = await setServerDefault(serverUrl, token, next)
      setValue(now)
      usePanelStore.getState().setDefaultPiModel('')
      const slot = homeAiSlot()
      if (slot && now) useModelStore.getState().setActiveModel(prefixModelName(slot, now))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [serverUrl, token, value])

  return { value, make, error, busy }
}
