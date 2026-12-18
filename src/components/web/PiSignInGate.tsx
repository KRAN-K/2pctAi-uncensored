import { useEffect, useRef, useState } from 'react'
import { useSyncStore } from '../../stores/syncStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { connectHomeAi } from '../../lib/sync/home-ai'
import { renderGoogleButton } from '../../lib/sync/web-signin'
import { InstallToHomeScreen } from './InstallToHomeScreen'

/** Signed in on the website: keep the session, connect the Pi AI, mark setup done, refresh the page. */
export async function finishWebSignIn(serverUrl: string, got: { token: string; email: string }): Promise<void> {
  useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
  await connectHomeAi(serverUrl, got.token, true)
  useSettingsStore.getState().updateSettings({ onboardingDone: true })
  window.location.reload()
}

/**
 * Website first screen (replaces the setup wizard): the Google button is right
 * here, you pick your account, and the page refreshes into the chat that uses
 * the AI on the Pi. Nothing is installed on this computer. Already signed in:
 * no screen at all.
 */
export function PiSignInGate() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const [msg, setMsg] = useState('')
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (token) {
      void connectHomeAi(serverUrl, token, true)
      useSettingsStore.getState().updateSettings({ onboardingDone: true })
      return
    }
    if (holder.current) {
      void renderGoogleButton(holder.current, serverUrl, (got) => void finishWebSignIn(serverUrl, got), setMsg)
    }
  }, [token, serverUrl])

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[#202020] text-white p-6">
      <div className="max-w-sm w-full text-center space-y-4">
        <h1 className="text-2xl font-semibold">2%Ai <span className="text-sm font-normal text-gray-400">beta</span></h1>
        <p className="text-sm text-gray-400">
          Your private AI runs on your own Pi. Sign in with Google to use it here. Nothing is installed on this computer.
        </p>
        <div ref={holder} className="flex justify-center min-h-[44px]" />
        {msg && <p className="text-xs text-gray-400">{msg}</p>}
        <div className="pt-4 border-t border-white/10 text-left"><InstallToHomeScreen /></div>
      </div>
    </div>
  )
}
