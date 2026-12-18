// Website sign-in: the Google button sits on the page itself (Google Identity
// Services), the page hands Google's answer to the Pi, and the Pi gives back a
// 2%Ai session. Nothing opens in another tab and there is no code to compare:
// the answer from Google goes straight back to THIS page, so a sign-in link
// someone else made cannot be used to take over your session.

const GSI = 'https://accounts.google.com/gsi/client'

type Gsi = {
  accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } }
}

export async function fetchClientId(serverUrl: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/signin-config`)
  if (!res.ok) throw new Error(`The Pi did not answer (${res.status}).`)
  const j = (await res.json()) as { google_client_id?: string }
  if (!j.google_client_id) throw new Error('The Pi has no Google sign-in set up yet.')
  return j.google_client_id
}

export function loadGoogleScript(doc: Document = document): Promise<Gsi> {
  const w = window as unknown as { google?: Gsi }
  if (w.google?.accounts?.id) return Promise.resolve(w.google)
  return new Promise((resolve, reject) => {
    const s = doc.createElement('script')
    s.src = GSI
    s.async = true
    s.onload = () => (w.google?.accounts?.id ? resolve(w.google) : reject(new Error('Google sign-in did not load.')))
    s.onerror = () => reject(new Error('Google sign-in could not be loaded. Check your connection and reload.'))
    doc.head.appendChild(s)
  })
}

/** Trade Google's answer for a 2%Ai session. */
export async function exchangeCredential(
  serverUrl: string,
  credential: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ token: string; email: string }> {
  const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  })
  if (res.status === 403) throw new Error('This Google account is not on the approved list. Ask Doug to add it.')
  if (!res.ok) throw new Error(`Could not sign in (${res.status}).`)
  const j = (await res.json()) as { token?: string; email?: string }
  if (!j.token || !j.email) throw new Error('Could not sign in (no session came back).')
  return { token: j.token, email: j.email }
}

export async function renderGoogleButton(
  el: HTMLElement,
  serverUrl: string,
  onSignedIn: (r: { token: string; email: string }) => void,
  onError: (message: string) => void,
): Promise<void> {
  try {
    const [clientId, gsi] = await Promise.all([fetchClientId(serverUrl), loadGoogleScript()])
    gsi.accounts.id.initialize({
      client_id: clientId,
      callback: (r: { credential: string }) => {
        exchangeCredential(serverUrl, r.credential).then(onSignedIn, (e) => onError(e instanceof Error ? e.message : String(e)))
      },
    })
    gsi.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill' })
  } catch (e) {
    onError(e instanceof Error ? e.message : String(e))
  }
}
