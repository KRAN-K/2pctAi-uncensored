import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { installKind, onInstallChange, runInstallPrompt, type InstallKind } from '../../lib/install-prompt'

const HELP: Record<Exclude<InstallKind, 'installed' | 'prompt'>, string> = {
  ios: 'On an iPhone or iPad, open this page in Safari, tap the Share button (the square with an arrow), then tap "Add to Home Screen" and "Add".',
  'android-menu': 'In Chrome, tap the three dots at the top right, then "Add to Home screen" (or "Install app"), then "Install".',
  other: 'On your phone, open this page and use the browser menu: "Add to Home screen" on Android, or Share, "Add to Home Screen" on an iPhone.',
}

/** A home-screen shortcut for the website: one tap on Android, three short steps on an iPhone. */
export function InstallToHomeScreen() {
  const [kind, setKind] = useState<InstallKind>(() => installKind())
  useEffect(() => onInstallChange(() => setKind(installKind())), [])

  if (kind === 'installed') return <p className="t-body text-gray-500" data-testid="install-done">2%Ai is on your home screen.</p>
  return (
    <div className="space-y-2" data-testid="install-card">
      <p className="t-body text-gray-500">Put 2%Ai on your phone's home screen. It opens like an app, with no address bar.</p>
      {kind === 'prompt' ? (
        <button type="button" onClick={() => void runInstallPrompt()} className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-white/90 text-black">
          <Smartphone size={14} /> Add to home screen
        </button>
      ) : (
        <p className="t-body text-gray-400">{HELP[kind]}</p>
      )}
    </div>
  )
}
