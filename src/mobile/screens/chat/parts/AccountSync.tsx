/**
 * Google sign-in and the Sync button, on the chat list itself (same logic as Settings, Sign in and sync).
 * Signed out: one button that opens the browser. Signed in: your account and Sync now.
 */
import { useRef, useState } from 'react'
import { GitBranch, LogIn, RefreshCw } from 'lucide-react'
import { useRepoSync } from '../../../../hooks/useRepoSync'
import { connectHomeAi } from '../../../../lib/sync/home-ai'
import { signInWithGoogle } from '../../../../lib/sync/signin'
import { syncNow } from '../../../../lib/sync/auto'
import { useSyncStore } from '../../../../stores/syncStore'
import { SETTINGS_STRINGS } from '../../../strings/settings'
import { Button } from '../../../ui'

const T = SETTINGS_STRINGS.sync

export function AccountSync() {
  const token = useSyncStore((s) => s.token)
  const email = useSyncStore((s) => s.email)
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [msg, setMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const repos = useRepoSync()

  const signIn = async () => {
    setMsg('')
    setWaiting(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const got = await signInWithGoogle({ serverUrl, signal: ctl.signal })
      useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
      void syncNow()
      void connectHomeAi(serverUrl, got.token)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setWaiting(false)
      abortRef.current = null
    }
  }

  const sync = async () => {
    setBusy(true)
    setMsg('')
    const r = await syncNow()
    setBusy(false)
    if (r) setMsg(T.synced(r.pulled, r.pushed))
  }

  return (
    <div className="m-chat-account" data-testid="m-chats-account">
      {token ? (
        <>
          <span className="m-chat-account-who">{T.signedInAs(email)}</span>
          <Button compact icon={RefreshCw} busy={busy} onPress={() => void sync()} testid="m-chats-sync" el="C1.9">
            {busy ? T.syncing : T.syncNow}
          </Button>
          {repos.available ? (
            <Button compact icon={GitBranch} busy={repos.running} onPress={() => void repos.pull()} testid="m-chats-github" el="C1.9">
              {repos.running ? T.githubPulling : T.github}
            </Button>
          ) : null}
        </>
      ) : waiting ? (
        <>
          <span className="m-chat-account-who">{T.waiting}</span>
          <Button compact variant="quiet" onPress={() => abortRef.current?.abort()} testid="m-chats-signin-cancel">
            {T.cancel}
          </Button>
        </>
      ) : (
        <Button compact variant="primary" icon={LogIn} onPress={() => void signIn()} risk="leaves-app" testid="m-chats-signin" el="C1.9">
          {T.signIn}
        </Button>
      )}
      {token && !msg && lastSyncAt ? <span className="m-chat-account-sub">{T.lastSync(new Date(lastSyncAt).toLocaleString())}</span> : null}
      {token && repos.available && repos.line ? <span className="m-chat-account-sub" data-testid="m-chats-github-line">{repos.line}</span> : null}
      {msg ? <span className="m-chat-account-sub" role="status" data-testid="m-chats-account-msg">{msg}</span> : null}
    </div>
  )
}
