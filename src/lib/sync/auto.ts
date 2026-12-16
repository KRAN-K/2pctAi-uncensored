// What the buttons and the timer call: sync with this device's session token.
import { useSyncStore } from '../../stores/syncStore'
import { syncOnce } from './runner'
import { disconnectHomeAi } from './home-ai'

export const SIGN_IN_AGAIN = 'Sign in again'

/** One sync round. A refused session means signed out: forget the token so the
 *  screen shows the sign-in button again. */
export async function syncNow(): Promise<{ pulled: number; pushed: number } | null> {
  const st = useSyncStore.getState()
  if (!st.enabled || !st.token) return null
  try {
    return await syncOnce(async () => useSyncStore.getState().token)
  } catch (e) {
    if (e instanceof Error && e.message === SIGN_IN_AGAIN) {
      useSyncStore.getState().set({ token: '', lastError: 'Your sign-in ended. Sign in again to keep syncing.' })
    }
    return null
  }
}

/** Sign out here: tell the server to drop this device's session, then forget it.
 *  Chats on this device stay. */
export async function signOutOfSync(fetchFn: typeof fetch = fetch): Promise<void> {
  const { token, serverUrl } = useSyncStore.getState()
  if (token) {
    try {
      await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
    } catch { /* offline: the session simply expires on the server */ }
  }
  useSyncStore.getState().reset()
  disconnectHomeAi()
}
