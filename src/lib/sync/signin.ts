// Sign in with Google for the 2%Ai apps. No Google code or secret lives in the
// app: it opens the server's sign-in page in the browser, you sign in there,
// and the app picks up a 2%Ai session token for this device.
//
//   app   -> makes a random `state`, shows a 6-character code, opens
//            {server}/signin?state=... in the system browser
//   page  -> shows the same code, Google sign-in, tells the server who signed in
//   app   -> asks {server}/v1/pair/poll?state=... until the token is ready
import { openExternal } from '../../api/backend'

export const SIGNIN_WAIT_MS = 10 * 60 * 1000
export const POLL_EVERY_MS = 2000
export const MAX_POLL_FAILURES = 8

export function newState(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The same 6 characters the sign-in page shows (first 6 of sha256, upper-case). */
export async function pairingCode(state: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state))
  return Array.from(new Uint8Array(digest).slice(0, 3), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

export interface SignInOptions {
  serverUrl: string
  onCode?: (code: string) => void
  signal?: AbortSignal
  fetchFn?: typeof fetch
  openFn?: (url: string) => Promise<void>
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

export async function signInWithGoogle(opts: SignInOptions): Promise<{ token: string; email: string }> {
  const base = opts.serverUrl.replace(/\/+$/, '')
  const doFetch = opts.fetchFn ?? fetch
  const open = opts.openFn ?? openExternal
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = opts.now ?? Date.now

  const state = newState()
  opts.onCode?.(await pairingCode(state))
  await open(`${base}/signin?state=${state}`)

  let failures = 0
  const deadline = now() + SIGNIN_WAIT_MS
  while (now() < deadline) {
    if (opts.signal?.aborted) throw new Error('Sign-in cancelled')
    await sleep(POLL_EVERY_MS)
    if (opts.signal?.aborted) throw new Error('Sign-in cancelled')
    let res: Response
    try {
      res = await doFetch(`${base}/v1/pair/poll?state=${state}`)
      failures = 0
    } catch (e) {
      // A dropped connection must not end the wait, but a request that never gets through must not
      // sit on "Waiting for sign-in" forever either (the app is blocked from reaching the server).
      failures += 1
      if (failures >= MAX_POLL_FAILURES) {
        throw new Error(`This app cannot reach ${base} (${e instanceof Error ? e.message : String(e)}). Check the internet connection, then try again.`)
      }
      continue
    }
    if (res.status === 429) continue
    if (!res.ok) throw new Error(`Sign-in server answered ${res.status}`)
    const j = (await res.json()) as { pending?: boolean; token?: string; email?: string }
    if (j.token && j.email) return { token: j.token, email: j.email }
  }
  throw new Error('Sign-in timed out. Try again.')
}
