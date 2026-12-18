import { useEffect, useState } from 'react'
import { useSyncStore } from '../../stores/syncStore'
import { fetchPiOverview, type PiOverview } from '../../lib/sync/pi-status'
import { formatBytes } from '../../lib/formatters'

/** My Pis: what the Pi at home offers this app, and how full its drive is. */
export function MyPisSettings() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const email = useSyncStore((s) => s.email)
  const [o, setO] = useState<PiOverview | null>(null)

  useEffect(() => {
    if (!token) return
    void fetchPiOverview(serverUrl, token).then(setO)
  }, [serverUrl, token])

  if (!token) return <p className="text-[0.65rem] text-gray-500">Sign in under "Sign in and sync" to see your Pi at home.</p>
  const row = 'flex items-center justify-between text-[0.7rem] text-gray-700 dark:text-gray-400'
  const used = o && o.diskTotal > 0 ? Math.round(((o.diskTotal - o.diskFree) / o.diskTotal) * 100) : null
  return (
    <div className="space-y-1.5" data-testid="my-pis">
      <div className={row}><span>Signed in as</span><span>{email || 'your Google account'}</span></div>
      <div className={row}><span>Pi server</span><span className="font-mono">{serverUrl.replace(/^https?:\/\//, '')}</span></div>
      <div className={row}><span>AI models on the Pi</span><span>{o ? `${o.models.length} (${formatBytes(o.models.reduce((n, m) => n + m.size, 0))})` : '…'}</span></div>
      <div className={row}><span>Voice (listen and speak)</span><span>{o ? (o.voice ? 'running' : 'not running') : '…'}</span></div>
      <div className={row}><span>Big drive</span><span>{o && o.diskTotal > 0 ? `${formatBytes(o.diskFree)} free of ${formatBytes(o.diskTotal)} (${used}% used)` : o ? 'unknown' : '…'}</span></div>
      <p className="text-[0.6rem] text-gray-500 leading-snug">More Pis (for example Pi 4s for extra storage) can be added later. They will show up here.</p>
    </div>
  )
}
