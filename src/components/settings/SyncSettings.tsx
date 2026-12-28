import { DeviceHelperSettings } from './DeviceHelperSettings'
import { InstallToHomeScreen } from '../web/InstallToHomeScreen'
import { useEffect, useRef, useState } from 'react'
import { GitBranch, LogIn, LogOut, RefreshCw } from 'lucide-react'
import { useRepoSync } from '../../hooks/useRepoSync'
import { useSyncStore } from '../../stores/syncStore'
import { connectHomeAi } from '../../lib/sync/home-ai'
import { signInWithGoogle } from '../../lib/sync/signin'
import { signOutOfSync, syncNow } from '../../lib/sync/auto'
import { isHostedWeb } from '../../lib/hosted-web'
import { renderGoogleButton } from '../../lib/sync/web-signin'

const btn =
  'flex-1 text-[0.65rem] flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-gray-400 dark:hover:border-white/20 transition-colors disabled:opacity-50'

/**
 * Sign in with Google and keep chats, projects, a few settings, and cloud
 * provider API keys the same on every device (desktop, phone, website chat;
 * Doug, 2026-12-28). The main local backend on each device (2%Ai Engine,
 * Ollama, LM Studio) stays its own.
 */
export function SyncSettings() {
  const { token, email, enabled, lastSyncAt, lastError, serverUrl } = useSyncStore()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const repos = useRepoSync()
  const signedIn = !!token
  // Website: the Google button sits right here, no other tab, no code.
  const webButton = useRef<HTMLDivElement>(null)
  const onWeb = isHostedWeb()
  useEffect(() => {
    if (!onWeb || signedIn || !webButton.current) return
    void renderGoogleButton(
      webButton.current,
      serverUrl,
      (got) => {
        useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
        void connectHomeAi(serverUrl, got.token, true).finally(() => window.location.reload())
      },
      setMsg,
    )
  }, [onWeb, signedIn, serverUrl])

  const signIn = async () => {
    setMsg('')
    setBusy(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const got = await signInWithGoogle({ serverUrl, onCode: setCode, signal: ctl.signal })
      useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
      setMsg(`Signed in as ${got.email}.`)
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

  const syncButton = async () => {
    setBusy(true)
    setMsg('')
    const r = await syncNow()
    setBusy(false)
    if (r) setMsg(`Synced: ${r.pulled} received, ${r.pushed} sent.`)
  }

  return (
    <div className="space-y-2">
      <div className="text-[0.6rem] text-gray-500 dark:text-gray-500 leading-relaxed">
        Sign in with Google to keep your chats, projects, a few settings, and your cloud provider API keys (like
        xKiro) the same on all your devices. Only approved accounts can sign in. The main local backend on each
        device (2%Ai Engine, Ollama, LM Studio) stays its own, device by device.
      </div>

      {signedIn ? (
        <>
          <div className="text-[0.65rem] text-gray-700 dark:text-gray-200">Signed in as {email}</div>
          <div className="text-[0.6rem] text-gray-500">
            {lastSyncAt ? `Last synced ${new Date(lastSyncAt).toLocaleString()}` : 'Not synced yet'}
          </div>
          <div className="flex gap-2">
            <button onClick={() => void syncButton()} disabled={busy} className={btn}>
              <RefreshCw size={12} /> Sync now
            </button>
            <button onClick={() => void signOutOfSync()} disabled={busy} className={btn}>
              <LogOut size={12} /> Sign out
            </button>
          </div>
          {repos.available && (
            <>
              <div className="flex gap-2">
                <button onClick={() => void repos.pull()} disabled={repos.running} className={btn}>
                  <GitBranch size={12} /> {repos.running ? 'Pulling GitHub repos…' : 'Pull GitHub repos'}
                </button>
              </div>
              {repos.line && <div className="text-[0.6rem] text-gray-500">{repos.line}</div>}
            </>
          )}
          <label className="flex items-center gap-2 text-[0.65rem] text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => useSyncStore.getState().set({ enabled: e.target.checked })}
            />
            Keep devices in sync automatically
          </label>
        </>
      ) : (
        onWeb ? (
          <div ref={webButton} className="flex justify-start min-h-[44px]" />
        ) : (
        <>
          <div className="flex gap-2">
            <button onClick={() => void signIn()} disabled={busy} className={btn}>
              <LogIn size={12} /> {busy ? 'Waiting for sign-in…' : 'Sign in with Google'}
            </button>
            {busy && (
              <button onClick={() => abortRef.current?.abort()} className={btn}>Cancel</button>
            )}
          </div>
          {busy && code && (
            <div className="text-[0.65rem] text-gray-600 dark:text-gray-300">
              Your browser opened. Sign in there; this screen finishes by itself.
            </div>
          )}
        </>
        )
      )}
      {(msg || lastError) && (
        <div className="text-[0.6rem] text-gray-500 dark:text-gray-400">{msg || lastError}</div>
      )}
      {isHostedWeb() && <div className="pt-3 mt-2 border-t border-white/10"><InstallToHomeScreen /></div>}
      <DeviceHelperSettings />
    </div>
  )
}
