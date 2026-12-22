// The Device Helper: a small program on THIS computer (public/device-helper). On the website it lets the chat
// read the computer's files and, once the person has said yes, create files and folders and run commands.
// Reading is free. Anything that changes the computer asks first, unless the person switched on "let it work
// for this session" (kept in memory only: closing the page switches it off).
import { create } from 'zustand'

const KEY = '2pct-device-helper'
export const DEFAULT_HELPER_URL = 'http://127.0.0.1:8799'

export interface HelperConfig { url: string; token: string }

export function getHelperConfig(): HelperConfig | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const j = JSON.parse(raw) as Partial<HelperConfig>
    if (typeof j.token !== 'string' || !j.token) return null
    return { url: typeof j.url === 'string' && j.url ? j.url.replace(/\/+$/, '') : DEFAULT_HELPER_URL, token: j.token }
  } catch {
    return null
  }
}

export function saveHelperConfig(c: HelperConfig | null): void {
  try {
    if (!c || !c.token.trim()) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify({ url: (c.url || DEFAULT_HELPER_URL).trim().replace(/\/+$/, ''), token: c.token.trim() }))
  } catch { /* storage full or blocked: the setting simply does not stick */ }
}

export function helperConfigured(): boolean {
  return getHelperConfig() !== null
}

/** Asks the helper. Throws a sentence the person can act on. */
export async function helperCall<T = Record<string, unknown>>(path: string, body: Record<string, unknown> = {}, fetchFn: typeof fetch = fetch): Promise<T> {
  const cfg = getHelperConfig()
  if (!cfg) throw new Error('The Device Helper is not set up. Add its token in Settings, under This computer.')
  let res: Response
  try {
    res = await fetchFn(`${cfg.url}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error(`The Device Helper did not answer at ${cfg.url}. Is it running on this computer, and did the browser allow this site to reach it?`)
  }
  let j: Record<string, unknown> = {}
  try { j = (await res.json()) as Record<string, unknown> } catch { /* not JSON */ }
  if (res.status === 401) throw new Error('The Device Helper refused the token. Paste the token again in Settings.')
  if (!res.ok) throw new Error(typeof j.error === 'string' ? j.error : `The Device Helper answered ${res.status}.`)
  return j as T
}

// ── Asking first ────────────────────────────────────────────────

export interface PendingApproval { id: number; title: string; detail: string }

interface ApprovalState {
  /** "Let it work for this session": memory only, off again when the page closes. */
  sessionOn: boolean
  queue: PendingApproval[]
  setSession: (on: boolean) => void
}

export const useDeviceApprovals = create<ApprovalState>((set) => ({
  sessionOn: false,
  queue: [],
  setSession: (on) => set({ sessionOn: on }),
}))

let nextId = 1
const waiting = new Map<number, (ok: boolean) => void>()

/** True when the person said yes (or the session switch is on). */
export function askToChange(title: string, detail: string): Promise<boolean> {
  if (useDeviceApprovals.getState().sessionOn) return Promise.resolve(true)
  const id = nextId++
  return new Promise<boolean>((resolve) => {
    waiting.set(id, resolve)
    useDeviceApprovals.setState((s) => ({ queue: [...s.queue, { id, title, detail }] }))
  })
}

export function answerApproval(id: number, ok: boolean, forSession = false): void {
  if (forSession && ok) useDeviceApprovals.setState({ sessionOn: true })
  useDeviceApprovals.setState((s) => ({ queue: s.queue.filter((q) => q.id !== id) }))
  const w = waiting.get(id)
  waiting.delete(id)
  w?.(ok)
}
