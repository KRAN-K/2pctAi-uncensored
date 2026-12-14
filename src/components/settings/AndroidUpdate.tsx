import { useState } from 'react'
import { openExternal } from '../../api/backend'
import { compareBuilds, currentBuildId, fetchAndroidRelease, type AndroidRelease } from '../../lib/android-update'

/** Check for updates and one-tap update for the Android app. Shown on
 *  Android only; the desktop app uses its own updater above. */
export function AndroidUpdate() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [release, setRelease] = useState<AndroidRelease | null>(null)
  const [newer, setNewer] = useState(false)

  const check = async () => {
    if (busy) return
    setBusy(true)
    setNote('Checking GitHub…')
    try {
      const r = await fetchAndroidRelease()
      if (!r) {
        setNewer(false)
        setNote('No Android build found on GitHub yet.')
        return
      }
      setRelease(r)
      const state = compareBuilds(currentBuildId(), r.build)
      setNewer(state !== 'current')
      setNote(state === 'current'
        ? 'You are on the newest Android build.'
        : state === 'newer'
          ? 'A newer Android build is ready.'
          : 'A build is ready. This copy cannot tell if it is newer, so you can update to be sure.')
    } catch {
      setNewer(false)
      setNote('Could not reach GitHub. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  const update = () => {
    if (!release) return
    void openExternal(release.apkUrl)
    setNote('The download started. When it finishes, open it and tap Install. Your chats stay.')
  }

  return (
    <div className="space-y-1" data-testid="android-update">
      <div className="flex items-center gap-4">
        <button onClick={() => { void check() }} disabled={busy} className="t-micro text-gray-400 hover:text-gray-200 disabled:opacity-40">
          {busy ? 'Checking...' : 'Check for Android update'}
        </button>
        {release && (
          <button onClick={update} className={`t-micro hover:text-gray-100 ${newer ? 'text-emerald-400' : 'text-gray-400'}`}>
            Update Android app
          </button>
        )}
      </div>
      {note && <p role="status" className="t-micro text-gray-500">{note}</p>}
    </div>
  )
}
