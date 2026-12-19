import { useCallback, useEffect, useRef, useState } from 'react'
import { useSyncStore } from '../stores/syncStore'
import { repoLine, repoPull, repoStatus, type RepoStatus } from '../lib/sync/repos'

/** The GitHub pull button's state: status of the pull on the Pi, polled while it runs. */
export function useRepoSync() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const [status, setStatus] = useState<RepoStatus | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const timer = useRef<number | undefined>(undefined)

  const refresh = useCallback(() => setTick((n) => n + 1), [])

  // Read the status now and every 3 s while a pull runs.
  useEffect(() => {
    if (!token) return
    let dead = false
    void repoStatus({ serverUrl, token }).then(
      (s) => {
        if (dead) return
        setStatus(s)
        setError('')
        if (s.running) timer.current = window.setTimeout(() => setTick((n) => n + 1), 3000)
      },
      (e: unknown) => {
        if (!dead) setError(e instanceof Error ? e.message : String(e))
      },
    )
    return () => {
      dead = true
      window.clearTimeout(timer.current)
    }
  }, [token, serverUrl, tick])

  const pull = useCallback(async (only?: string[]) => {
    if (!token) return
    setError('')
    try {
      await repoPull({ serverUrl, token }, only)
      refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [token, serverUrl, refresh])

  const running = !!status?.running
  const line = error || (status ? repoLine(status) : '')
  // Only accounts the Pi has set up for your repos see the button.
  const available = !!token && (status === null ? false : status.allowed)
  const repos = status?.repos ?? []
  return { available, running, line, pull, repos }
}
