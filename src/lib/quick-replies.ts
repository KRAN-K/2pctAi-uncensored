/**
 * Quick replies: short canned messages shown above the chat composer.
 *
 * One click inserts the text into the field and sends it (or, with the
 * "one click sends" switch off, a click inserts and a separate arrow sends).
 * The settings travel as plain JSON, and the parser here reads three shapes:
 * a bare list, `{ "replies": [...] }` (the Windows companion's export) and the
 * list the Tampermonkey userscript exports, so a user keeps one set of replies
 * across the browser script, the Windows companion and this app.
 */

export interface QuickReply {
  id: string
  label: string
  text: string
  icon: string
  enabled: boolean
}

/** More than this is a wall of buttons nobody scans. */
export const MAX_QUICK_REPLIES = 40
const MAX_LABEL = 60
const MAX_TEXT = 4000

export function newQuickReplyId(): string {
  return `qr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function defaultQuickReplies(): QuickReply[] {
  return [
    { id: 'default-keep-working', label: 'Keep working', text: 'Keep working', icon: '▶', enabled: true },
    { id: 'default-keep-going', label: 'Keep going', text: 'Keep going', icon: '⏩', enabled: true },
    { id: 'default-how', label: "How's it going?", text: "How's it going?", icon: '💬', enabled: true },
    { id: 'default-pause', label: 'Pause', text: 'Pause', icon: '⏸', enabled: true },
    { id: 'default-question', label: 'I have a question', text: 'I have a question', icon: '❓', enabled: true },
  ]
}

function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null
}

/** One entry of an imported list, or null when it is not a reply at all. */
function toReply(item: unknown): QuickReply | null {
  if (typeof item === 'string') {
    const t = item.trim()
    return t ? { id: newQuickReplyId(), label: t.slice(0, MAX_LABEL), text: t.slice(0, MAX_TEXT), icon: '', enabled: true } : null
  }
  if (!item || typeof item !== 'object') return null
  const o = item as Record<string, unknown>
  const label = (str(o.label) ?? str(o.name) ?? str(o.title) ?? '').trim()
  const text = (str(o.text) ?? str(o.message) ?? label).trim()
  if (!text) return null
  return {
    id: str(o.id)?.trim() || newQuickReplyId(),
    label: (label || text).slice(0, MAX_LABEL),
    text: text.slice(0, MAX_TEXT),
    icon: (str(o.icon) ?? '').trim().slice(0, 8),
    enabled: o.enabled !== false,
  }
}

/** Makes the ids unique and drops entries past the cap. */
export function cleanQuickReplies(list: QuickReply[]): QuickReply[] {
  const seen = new Set<string>()
  const out: QuickReply[] = []
  for (const r of list) {
    let id = r.id
    if (!id || seen.has(id)) id = newQuickReplyId()
    seen.add(id)
    out.push({ ...r, id })
    if (out.length >= MAX_QUICK_REPLIES) break
  }
  return out
}

/**
 * Reads replies from parsed JSON. Throws an Error with a plain message when
 * the shape is wrong, so the manager can show it as it is.
 */
export function parseQuickReplies(raw: unknown): QuickReply[] {
  let list: unknown = raw
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>
    if (typeof o.schemaVersion === 'number' && o.schemaVersion > 2) {
      throw new Error(`This file was written by a newer version (schema ${o.schemaVersion}).`)
    }
    list = o.replies
  }
  if (!Array.isArray(list)) throw new Error('No list of replies found. Expected a list, or an object with a "replies" list.')
  const replies = list.map(toReply).filter((r): r is QuickReply => r !== null)
  if (replies.length === 0) throw new Error('The file has no usable replies.')
  return cleanQuickReplies(replies)
}

export function parseQuickRepliesJson(text: string): QuickReply[] {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('That is not valid JSON.') }
  return parseQuickReplies(data)
}

/** The export: the same shape the Windows companion writes, so the two can swap files. */
export function exportQuickReplies(replies: QuickReply[]): string {
  return JSON.stringify({ schemaVersion: 1, replies }, null, 2)
}
