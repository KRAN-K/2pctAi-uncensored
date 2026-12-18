import { useEffect, useRef, useState } from 'react'
import { LogIn } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { connectHomeAi } from '../../lib/sync/home-ai'
import { signInWithGoogle } from '../../lib/sync/signin'
import { syncNow } from '../../lib/sync/auto'

/**
 * Website first screen (replaces the setup wizard): sign in with Google, and
 * the chat uses the AI on the Pi. Nothing is installed on this computer, so
 * there is nothing to set up. Already signed in: it just carries on.
 */
export function PiSignInGate() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  const finish = () => useSettingsStore.getState().updateSettings({ onboardingDone: true })

  useEffect(() => {
    // Signed in before (this browser keeps the session): no screen at all.
    if (token) {
      void connectHomeAi(serverUrl, token, true)
      finish()
    }
  }, [token, serverUrl])

  const signIn = async () => {
    setMsg('')
    setBusy(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const got = await signInWithGoogle({ serverUrl, onCode: setCode, signal: ctl.signal })
      useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
      void syncNow()
      await connectHomeAi(serverUrl, got.token, true)
      finish()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setCode('')
      abortRef.current = null
    }
  }

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[#202020] text-white p-6">
      <div className="max-w-sm w-full text-center space-y-4">
        <h1 className="text-2xl font-semibold">2%Ai <span className="text-sm font-normal text-gray-400">beta</span></h1>
        <p className="text-sm text-gray-400">
          Your private AI runs on your own Pi. Sign in with Google to use it here. Nothing is installed on this computer.
        </p>
        <button
          onClick={() => void signIn()}
          disabled={busy}
          className="lu-primary w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm disabled:opacity-60"
        >
          <LogIn size={14} /> {busy ? 'Waiting for sign-in…' : 'Sign in with Google'}
        </button>
        {busy && (
          <button onClick={() => abortRef.current?.abort()} className="text-xs text-gray-400 underline">Cancel</button>
        )}
        {busy && code && (
          <p className="text-xs text-gray-300">
            A sign-in page opened. Make sure it shows this code before you sign in:{' '}
            <span className="font-mono font-bold tracking-widest">{code}</span>
          </p>
        )}
        {msg && <p className="text-xs text-gray-400">{msg}</p>}
      </div>
    </div>
  )
}
