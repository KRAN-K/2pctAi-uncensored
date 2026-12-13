// 2%Ai sync engine: chats, projects and a short list of settings, kept equal
// between devices through the sync server on the Pi (pi-server/sync).
//
// The merge rule is the server's: per item, the newest edit wins. Deleting
// something leaves a marker (a tombstone) so the other devices delete it too.
// Secrets never leave the device: only the settings named in SYNCED_SETTINGS
// are sent, and the server refuses anything with a secret-looking key name.
import type { Conversation } from '../../types/chat'
import type { Project } from '../../stores/projectStore'

export type SyncKind = 'chat' | 'project' | 'settings'

export interface SyncItem {
  kind: SyncKind
  id: string
  updated_at: number
  deleted: boolean
  data: unknown
}

/** The ONLY settings that travel. Device-specific ones (the endpoint address,
 *  which model is installed here) and anything secret stay out on purpose. */
export const SYNCED_SETTINGS = [
  'temperature', 'topP', 'topK', 'maxTokens', 'theme',
  'thinkingEnabled', 'reasoningEffort', 'personasEnabled',
  'emojiAutoReplace', 'enterKey',
] as const

export const SETTINGS_ID = 'settings'

/** Items bigger than this are not sent (the server refuses 5 MB). */
export const MAX_ITEM_CHARS = 4_500_000

export const keyOf = (kind: SyncKind, id: string) => `${kind}:${id}`

export function pickSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of SYNCED_SETTINGS) if (settings[k] !== undefined) out[k] = settings[k]
  return out
}

/** Key-sorted JSON, so the same settings always give the same text. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export interface LocalSnapshot {
  chats: Conversation[]
  projects: Project[]
  settings: Record<string, unknown>
}

export interface SyncMemory {
  /** key -> the updated_at both sides last agreed on. */
  synced: Record<string, number>
  settingsHash: string | null
  settingsUpdatedAt: number
}

/** What has to go up: edits, new things, deletions and changed settings. */
export function planPush(
  snap: LocalSnapshot,
  mem: SyncMemory,
  now: number,
): { items: SyncItem[]; skippedTooBig: string[]; settingsHash: string; settingsUpdatedAt: number } {
  const items: SyncItem[] = []
  const skippedTooBig: string[] = []
  const present = new Set<string>()

  for (const c of snap.chats) {
    if (c.mode === 'remote') continue
    const key = keyOf('chat', c.id)
    present.add(key)
    if (mem.synced[key] === c.updatedAt) continue
    if (JSON.stringify(c).length > MAX_ITEM_CHARS) { skippedTooBig.push(key); continue }
    items.push({ kind: 'chat', id: c.id, updated_at: c.updatedAt, deleted: false, data: c })
  }
  for (const p of snap.projects) {
    const key = keyOf('project', p.id)
    present.add(key)
    if (mem.synced[key] === p.updatedAt) continue
    items.push({ kind: 'project', id: p.id, updated_at: p.updatedAt, deleted: false, data: p })
  }
  // Known to both sides before, gone here now: a deletion.
  for (const key of Object.keys(mem.synced)) {
    if (present.has(key)) continue
    const [kind, ...rest] = key.split(':')
    if (kind !== 'chat' && kind !== 'project') continue
    items.push({ kind, id: rest.join(':'), updated_at: now, deleted: true, data: null })
  }

  const hash = stableStringify(pickSettings(snap.settings))
  let settingsUpdatedAt = mem.settingsUpdatedAt
  if (hash !== mem.settingsHash) {
    settingsUpdatedAt = now
    items.push({ kind: 'settings', id: SETTINGS_ID, updated_at: now, deleted: false, data: pickSettings(snap.settings) })
  }
  return { items, skippedTooBig, settingsHash: hash, settingsUpdatedAt }
}

export interface PullResult {
  upsertChats: Conversation[]
  deleteChatIds: string[]
  upsertProjects: Project[]
  deleteProjectIds: string[]
  settingsPatch: Record<string, unknown> | null
  /** New agreed state for the items this pull touched. */
  synced: Record<string, number>
  dropSynced: string[]
  settingsUpdatedAt: number | null
}

/** Decide what to take from the server. Local wins when it is newer; a remote
 *  deletion wins only over an older local edit. */
export function planPull(remote: SyncItem[], snap: LocalSnapshot, mem: SyncMemory): PullResult {
  const res: PullResult = {
    upsertChats: [], deleteChatIds: [], upsertProjects: [], deleteProjectIds: [],
    settingsPatch: null, synced: {}, dropSynced: [], settingsUpdatedAt: null,
  }
  const chats = new Map(snap.chats.map((c) => [c.id, c]))
  const projects = new Map(snap.projects.map((p) => [p.id, p]))

  for (const it of remote) {
    const key = keyOf(it.kind, it.id)
    if (it.kind === 'chat') {
      const local = chats.get(it.id)
      if (local && local.updatedAt > it.updated_at) continue
      if (it.deleted) {
        if (local) res.deleteChatIds.push(it.id)
        res.dropSynced.push(key)
      } else if (!local || local.updatedAt < it.updated_at) {
        res.upsertChats.push(it.data as Conversation)
        res.synced[key] = it.updated_at
      } else {
        res.synced[key] = it.updated_at
      }
    } else if (it.kind === 'project') {
      const local = projects.get(it.id)
      if (local && local.updatedAt > it.updated_at) continue
      if (it.deleted) {
        if (local) res.deleteProjectIds.push(it.id)
        res.dropSynced.push(key)
      } else {
        const p = { ...(it.data as Project), updatedAt: it.updated_at }
        if (!local || local.updatedAt < it.updated_at) res.upsertProjects.push(p)
        res.synced[key] = it.updated_at
      }
    } else if (it.kind === 'settings' && !it.deleted && it.updated_at > mem.settingsUpdatedAt) {
      res.settingsPatch = pickSettings((it.data ?? {}) as Record<string, unknown>)
      res.settingsUpdatedAt = it.updated_at
    }
  }
  return res
}

// ── Talking to the server ────────────────────────────────────

export interface PushResponse {
  accepted: { kind: SyncKind; id: string }[]
  conflicts: SyncItem[]
  rejected: { kind: SyncKind; id: string; reason: string }[]
  cursor: number
}

export interface PullResponse { items: SyncItem[]; cursor: number; more: boolean }

export interface SyncApi {
  pull(since: number): Promise<PullResponse>
  push(items: SyncItem[]): Promise<PushResponse>
}

export function createApi(baseUrl: string, getToken: () => Promise<string>, fetchFn: typeof fetch = fetch): SyncApi {
  const base = baseUrl.replace(/\/+$/, '')
  const call = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = await getToken()
    const res = await fetchFn(`${base}${path}`, {
      ...init,
      headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    })
    if (res.status === 401) throw new Error('Sign in again')
    if (res.status === 403) throw new Error('This account is not approved for sync')
    if (!res.ok) throw new Error(`Sync server answered ${res.status}`)
    return (await res.json()) as T
  }
  return {
    pull: (since) => call<PullResponse>(`/v1/pull?since=${since}&limit=200`),
    push: (items) => call<PushResponse>('/v1/push', { method: 'POST', body: JSON.stringify({ items }) }),
  }
}

/** Split a push so one request stays small (the server takes 200 items). */
export function chunkItems(items: SyncItem[], maxItems = 50, maxChars = 6_000_000): SyncItem[][] {
  const out: SyncItem[][] = []
  let cur: SyncItem[] = []
  let size = 0
  for (const it of items) {
    const n = it.deleted ? 100 : JSON.stringify(it.data).length
    if (cur.length && (cur.length >= maxItems || size + n > maxChars)) { out.push(cur); cur = []; size = 0 }
    cur.push(it)
    size += n
  }
  if (cur.length) out.push(cur)
  return out
}
