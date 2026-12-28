// 2%Ai sync engine: chats, projects, a short list of settings, and (Doug,
// 2026-12-28) cloud provider API keys, kept equal between devices through the
// sync server on the Pi (pi-server/sync).
//
// The merge rule is the server's: per item, the newest edit wins. Deleting
// something leaves a marker (a tombstone) so the other devices delete it too.
// Outside the dedicated 'secrets' kind below, secrets never leave the device:
// only the settings named in SYNCED_SETTINGS are sent, and the server refuses
// anything else with a secret-looking key name.
import type { Conversation } from '../../types/chat'
import type { Project } from '../../stores/projectStore'

export type SyncKind = 'chat' | 'project' | 'settings' | 'prefs' | 'secrets'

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
export const PREFS_ID = 'prefs'
export const SECRETS_ID = 'secrets'

/** One cloud backend worth carrying between devices: its display name,
 *  address and API key. Only CLOUD backends travel this way (isLocal ones —
 *  Ollama, LM Studio, the bundled 2%Ai Engine — stay per-device on purpose,
 *  since their address is only meaningful on the machine that runs them). */
export interface SyncedBackend {
  name: string
  baseUrl: string
  apiKey: string
  enabled: boolean
}

/** The whole cloud-provider picture that travels as one item: the fixed
 *  slots (keyed by provider id, e.g. "anthropic", or an extra fixed slot's
 *  "openai-<slug>"), and the additional OpenAI-compatible entries (GitHub
 *  #173, keyed by entryId). */
export interface SyncedSecrets {
  fixed: Record<string, SyncedBackend>
  entries: Record<string, SyncedBackend>
}

function cleanBackend(raw: unknown): SyncedBackend | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<SyncedBackend>
  if (typeof r.baseUrl !== 'string' || !/^https?:\/\//i.test(r.baseUrl)) return null
  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : r.baseUrl,
    baseUrl: r.baseUrl,
    apiKey: typeof r.apiKey === 'string' ? r.apiKey : '',
    enabled: r.enabled !== false,
  }
}

function cleanBackendMap(raw: unknown): Record<string, SyncedBackend> {
  const out: Record<string, SyncedBackend> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const clean = cleanBackend(v)
    if (clean) out[id] = clean
  }
  return out
}

/** Only what is expected, with the right shapes, from whatever arrived. */
export function cleanSecrets(raw: unknown): SyncedSecrets {
  if (!raw || typeof raw !== 'object') return { fixed: {}, entries: {} }
  const r = raw as Partial<SyncedSecrets>
  return { fixed: cleanBackendMap(r.fixed), entries: cleanBackendMap(r.entries) }
}

/** The side-bar and model choices that travel as one item: project notes, your model descriptions,
 *  the default model, and which parts each side bar shows. Widths and open/closed stay per device. */
export interface Prefs {
  notes: Record<string, string>
  modelNotes: Record<string, string>
  defaultPiModel: string
  left: Record<string, boolean>
  right: Record<string, boolean>
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Only what is expected, with the right shapes, from whatever arrived. */
export function cleanPrefs(raw: unknown): Partial<Prefs> {
  if (!isRec(raw)) return {}
  const strMap = (v: unknown): Record<string, string> | undefined => {
    if (!isRec(v)) return undefined
    const o: Record<string, string> = {}
    for (const [k, x] of Object.entries(v)) if (typeof x === 'string') o[k] = x
    return o
  }
  const boolMap = (v: unknown): Record<string, boolean> | undefined => {
    if (!isRec(v)) return undefined
    const o: Record<string, boolean> = {}
    for (const [k, x] of Object.entries(v)) if (typeof x === 'boolean') o[k] = x
    return o
  }
  const out: Partial<Prefs> = {}
  const notes = strMap(raw.notes); if (notes) out.notes = notes
  const mn = strMap(raw.modelNotes); if (mn) out.modelNotes = mn
  if (typeof raw.defaultPiModel === 'string') out.defaultPiModel = raw.defaultPiModel
  const l = boolMap(raw.left); if (l) out.left = l
  const r = boolMap(raw.right); if (r) out.right = r
  return out
}

/** Items bigger than this are not sent (the server refuses 5 MB). */
export const MAX_ITEM_CHARS = 4_500_000

export const keyOf = (kind: SyncKind, id: string) => `${kind}:${id}`

/** True when this chat or project has edits the server has not seen yet
 *  (never pushed, or changed since the last push). A 'remote' chat is never
 *  counted: planPush never sends those, so they can never catch up. */
export function isUnsynced(kind: 'chat' | 'project', id: string, updatedAt: number, mem: Pick<SyncMemory, 'synced'>): boolean {
  return mem.synced[keyOf(kind, id)] !== updatedAt
}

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
  prefs?: Partial<Prefs>
  secrets?: SyncedSecrets
}

export interface SyncMemory {
  /** key -> the updated_at both sides last agreed on. */
  synced: Record<string, number>
  settingsHash: string | null
  settingsUpdatedAt: number
  prefsHash?: string | null
  prefsUpdatedAt?: number
  secretsHash?: string | null
  secretsUpdatedAt?: number
}

/** What has to go up: edits, new things, deletions and changed settings. */
export function planPush(
  snap: LocalSnapshot,
  mem: SyncMemory,
  now: number,
): { items: SyncItem[]; skippedTooBig: string[]; settingsHash: string; settingsUpdatedAt: number; prefsHash: string | null; prefsUpdatedAt: number; secretsHash: string | null; secretsUpdatedAt: number } {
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
  let prefsHash: string | null = mem.prefsHash ?? null
  let prefsUpdatedAt = mem.prefsUpdatedAt ?? 0
  if (snap.prefs) {
    const clean = cleanPrefs(snap.prefs)
    const ph = stableStringify(clean)
    if (ph !== prefsHash) {
      prefsHash = ph
      prefsUpdatedAt = now
      items.push({ kind: 'prefs', id: PREFS_ID, updated_at: now, deleted: false, data: clean })
    }
  }
  let secretsHash: string | null = mem.secretsHash ?? null
  let secretsUpdatedAt = mem.secretsUpdatedAt ?? 0
  if (snap.secrets) {
    const clean = cleanSecrets(snap.secrets)
    const sh = stableStringify(clean)
    if (sh !== secretsHash) {
      secretsHash = sh
      secretsUpdatedAt = now
      items.push({ kind: 'secrets', id: SECRETS_ID, updated_at: now, deleted: false, data: clean })
    }
  }
  return { items, skippedTooBig, settingsHash: hash, settingsUpdatedAt, prefsHash, prefsUpdatedAt, secretsHash, secretsUpdatedAt }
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
  prefsPatch: Partial<Prefs> | null
  prefsUpdatedAt: number | null
  secretsPatch: SyncedSecrets | null
  secretsUpdatedAt: number | null
}

/** True when `theirs` has the same first messages as `mine` and more after them. */
export function extendsMessages(mine: Conversation, theirs: Conversation): boolean {
  const a = mine.messages ?? []
  const b = theirs.messages ?? []
  if (b.length <= a.length) return false
  return a.every((m, i) => m.id === b[i].id)
}

/** Decide what to take from the server. Local wins when it is newer; a remote
 *  deletion wins only over an older local edit. */
export function planPull(remote: SyncItem[], snap: LocalSnapshot, mem: SyncMemory): PullResult {
  const res: PullResult = {
    upsertChats: [], deleteChatIds: [], upsertProjects: [], deleteProjectIds: [],
    settingsPatch: null, synced: {}, dropSynced: [], settingsUpdatedAt: null, prefsPatch: null, prefsUpdatedAt: null,
    secretsPatch: null, secretsUpdatedAt: null,
  }
  const chats = new Map(snap.chats.map((c) => [c.id, c]))
  const projects = new Map(snap.projects.map((p) => [p.id, p]))

  for (const it of remote) {
    const key = keyOf(it.kind, it.id)
    if (it.kind === 'chat') {
      const local = chats.get(it.id)
      if (local && local.updatedAt > it.updated_at) {
        // This device holds the newer edit, but the other one may have carried the chat on (more messages after
        // the ones held here): keep this device's edit and take the extra messages, so nothing typed elsewhere is lost.
        const theirs = !it.deleted ? (it.data as Conversation) : null
        if (theirs && extendsMessages(local, theirs)) {
          res.upsertChats.push({ ...local, messages: theirs.messages })
        }
        continue
      }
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
        // A working folder is a path on ONE computer: this device keeps its own, a new one starts empty.
        const p = { ...(it.data as Project), updatedAt: it.updated_at, folder: local?.folder ?? '' }
        if (!local || local.updatedAt < it.updated_at) res.upsertProjects.push(p)
        res.synced[key] = it.updated_at
      }
    } else if (it.kind === 'prefs' && !it.deleted && it.updated_at > (mem.prefsUpdatedAt ?? 0)) {
      res.prefsPatch = cleanPrefs(it.data)
      res.prefsUpdatedAt = it.updated_at
    } else if (it.kind === 'settings' && !it.deleted && it.updated_at > mem.settingsUpdatedAt) {
      res.settingsPatch = pickSettings((it.data ?? {}) as Record<string, unknown>)
      res.settingsUpdatedAt = it.updated_at
    } else if (it.kind === 'secrets' && !it.deleted && it.updated_at > (mem.secretsUpdatedAt ?? 0)) {
      res.secretsPatch = cleanSecrets(it.data)
      res.secretsUpdatedAt = it.updated_at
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
