import { useRef, useState } from 'react'
import { LogIn, User } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useUIStore } from '../../stores/uiStore'
import { signInWithGoogle } from '../../lib/sync/signin'
import { syncNow } from '../../lib/sync/auto'
import { connectHomeAi } from '../../lib/sync/home-ai'

const chip =
  'flex items-center gap-1 px-2 py-[3px] rounded-md t-micro transition-colors text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white'

/** The name part of an address, so the header stays short ("doug" for doug@example.com). */
export const accountName = (email: string): string => (email.split('@')[0] || email).trim()

/**
 * Header account spot: "Sign in" before you are signed in, your name after.
 * One click opens the browser to sign in; the 6-character code it shows must
 * match the one in the browser. Click again while waiting to cancel.
 */
export function AccountChip() {
  const token = useSyncStore((s) => s.token)
  const email = useSyncStore((s) => s.email)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const setView = useUIStore((s) => s.setView)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  if (token) {
    return (
      <button
        type="button"
        onClick={() => setView('settings')}
        title={`Signed in as ${email}. Open settings.`}
        aria-label={`Signed in as ${email}`}
        data-testid="header-account"
        className={chip}
      >
        <User size={13} />
        <span className="max-w-[9rem] truncate">{accountName(email)}</span>
      </button>
    )
  }

  const start = async () => {
    if (busy) {
      abortRef.current?.abort()
      return
    }
    setMsg('')
    setBusy(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const got = await signInWithGoogle({ serverUrl, onCode: setCode, signal: ctl.signal })
      useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
      void syncNow()
      void connectHomeAi(serverUrl, got.token)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setCode('')
      abortRef.current = null
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void start()}
        data-testid="header-sign-in"
        title={busy ? 'Click to cancel' : 'Sign in with Google'}
        className={chip}
      >
        <LogIn size={13} />
        <span>{busy ? (code ? `Waiting… ${code} (cancel)` : 'Waiting…') : 'Sign in'}</span>
      </button>
      {msg && <span role="status" className="t-micro text-red-500 max-w-[16rem] truncate" title={msg}>{msg}</span>}
    </div>
  )
}
