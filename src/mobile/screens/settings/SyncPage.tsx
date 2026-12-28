/**
 * X1 Sign in and sync. Route /settings/sync, page, strand 5 (Account, cloud, settings).
 *
 * Sign in with Google in the browser (the server's sign-in page, no Google code
 * in the app), then chats, projects, a few settings, and cloud provider API
 * keys stay the same on every signed-in device (Doug, 2026-12-28). The main
 * local backend on each device (2%Ai Engine, Ollama, LM Studio) stays its own.
 */
import { useRef, useState } from 'react'
import { LogIn, LogOut, RefreshCw } from 'lucide-react'
import { connectHomeAi } from '../../../lib/sync/home-ai'
import { signInWithGoogle } from '../../../lib/sync/signin'
import { signOutOfSync, syncNow } from '../../../lib/sync/auto'
import { useSyncStore } from '../../../stores/syncStore'
import { SETTINGS_STRINGS } from '../../strings/settings'
import { ListGroup, Notice, Page, Row } from '../../ui'
import { Block, Hint } from './parts/layout'

const T = SETTINGS_STRINGS.sync

export default function SyncPage() {
  const { token, email, enabled, lastSyncAt, lastError, serverUrl } = useSyncStore()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const signedIn = !!token

  const signIn = async () => {
    setMsg('')
    setBusy(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const got = await signInWithGoogle({ serverUrl, onCode: setCode, signal: ctl.signal })
      useSyncStore.getState().set({ token: got.token, email: got.email, enabled: true, lastError: '' })
      setMsg(T.signedIn(got.email))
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
    if (r) setMsg(T.synced(r.pulled, r.pushed))
  }

  return (
    <Page title={T.title} screen="settings-sync">
      <Block lead>
        <Hint>{T.intro}</Hint>
      </Block>
      {signedIn ? (
        <>
          <ListGroup title={T.groupAccount}>
            <Row
              icon={RefreshCw}
              title={T.syncNow}
              subtitle={busy ? T.syncing : lastSyncAt ? T.lastSync(new Date(lastSyncAt).toLocaleString()) : T.never}
              chevron={false}
              disabled={busy}
              onPress={() => void syncButton()}
              testid="m-settings-sync-now"
            />
            <Row
              icon={LogOut}
              title={T.signOut}
              subtitle={T.signOutSub}
              chevron={false}
              disabled={busy}
              onPress={() => void signOutOfSync()}
              testid="m-settings-sync-out"
            />
            <Row
              title={T.auto}
              value={enabled ? T.on : SETTINGS_STRINGS.root.syncOff}
              chevron={false}
              onPress={() => useSyncStore.getState().set({ enabled: !enabled })}
              testid="m-settings-sync-auto"
            />
          </ListGroup>
          <Block>
            <Hint>{T.signedInAs(email)}</Hint>
          </Block>
        </>
      ) : (
        <ListGroup title={T.groupAccount}>
          <Row
            icon={LogIn}
            title={busy ? T.waiting : T.signIn}
            subtitle={busy ? undefined : T.signInSub}
            chevron={false}
            disabled={busy}
            onPress={() => void signIn()}
            risk="leaves-app"
            testid="m-settings-sync-in"
          />
          {busy ? (
            <Row title={T.cancel} chevron={false} onPress={() => abortRef.current?.abort()} testid="m-settings-sync-cancel" />
          ) : null}
        </ListGroup>
      )}
      {busy && code ? <Notice testid="m-settings-sync-code">{T.codeNote(code)}</Notice> : null}
      {msg || lastError ? <Notice variant={lastError && !msg ? 'error' : 'info'} testid="m-settings-sync-msg">{msg || lastError}</Notice> : null}
    </Page>
  )
}
