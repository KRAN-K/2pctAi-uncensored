/**
 * Hand-over from the 2%Ai Chat Grabber extension. The extension's helper script on this page
 * posts the chats it copied from Claude or ChatGPT; they are added with the same add-only rule
 * strictly add-only: a chat that is already here is never touched, replaced or removed, whatever
 * the export says. Only chats that are not here yet come in.
 * Only a message from this very window is accepted (the helper script runs inside it).
 */
import { useEffect } from 'react'
import { importAsChats, importState } from './chat-import'
import { parseJsonText } from './parsers/chatbot-export'
import { flushChatPersist, useChatStore } from '../stores/chatStore'
import { useModelStore } from '../stores/modelStore'

export const GRABBER_FROM = '2pct-chat-grabber'
export const GRABBER_TO = '2pct-app'

export interface GrabberResult { ok: boolean; added?: number; skipped?: number; separate?: number; error?: string }

/** Pure enough to test: text of a JSON export in, result out. */
export async function addGrabbedChats(json: string): Promise<GrabberResult> {
  const parsed = parseJsonText(json)
  if (parsed.conversations.length === 0) return { ok: false, error: 'No chats found in what was sent.' }
  const have = new Map(useChatStore.getState().conversations.map((c) => [c.id, c]))
  const fresh = parsed.conversations.filter((c) => importState(c, have) === 'new' && !have.has(`imported-${c.platform}-${c.id}`))
  const kept = parsed.conversations.length - fresh.length
  if (fresh.length === 0) return { ok: true, added: 0, skipped: kept, separate: 0 }
  const r = await importAsChats(fresh, {
    model: useModelStore.getState().activeModel ?? '',
    getConversations: () => useChatStore.getState().conversations,
    importConversations: useChatStore.getState().importConversations,
  })
  await flushChatPersist()
  return { ok: true, added: r.added, skipped: kept + r.skipped, separate: 0 }
}

export function useGrabberBridge(): void {
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { source?: string; kind?: string; id?: string; json?: unknown } | null
      if (e.source !== window || !d || d.source !== GRABBER_FROM || d.kind !== 'chats' || typeof d.json !== 'string') return
      const reply = (result: GrabberResult) => window.postMessage({ source: GRABBER_TO, id: d.id, result }, window.location.origin)
      addGrabbedChats(d.json).then(reply, (err) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
}
