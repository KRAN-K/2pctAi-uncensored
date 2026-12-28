import { useState } from 'react'
import { ChevronDown, ChevronRight, CloudUpload, Folder, MessageSquare } from 'lucide-react'
import { useChatStore } from '../../stores/chatStore'
import { useProjectStore, sortProjects } from '../../stores/projectStore'
import { useSyncStore } from '../../stores/syncStore'
import { usePanelStore } from '../../stores/panelStore'
import { useUIStore } from '../../stores/uiStore'
import { isUnsynced } from '../../lib/sync/engine'
import { syncNow } from '../../lib/sync/auto'
import { ORIGIN_LABEL } from '../../lib/chat-origin'

/**
 * The "Not yet synced" block of the left sidebar: chats and projects made
 * here that the sync server has not seen yet (lib/sync/engine.ts's
 * isUnsynced), with a one-tap push and each row's origin
 * (lib/chat-origin.ts) so you can tell which device made it. Signed-out:
 * nothing to show, since every item would count as "unsynced" trivially.
 */
export function SidebarUnsynced() {
  const token = useSyncStore((s) => s.token)
  const synced = useSyncStore((s) => s.synced)
  const conversations = useChatStore((s) => s.conversations)
  const projects = useProjectStore((s) => s.projects)
  const folded = usePanelStore((s) => s.folded.unsynced)
  const toggleFold = usePanelStore((s) => s.toggleFold)
  const setActiveConversation = useChatStore((s) => s.setActiveConversation)
  const setView = useUIStore((s) => s.setView)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  if (!token) return null

  const chats = conversations.filter((c) => c.mode !== 'remote' && isUnsynced('chat', c.id, c.updatedAt, { synced }))
  const unsyncedProjects = sortProjects(projects.filter((p) => isUnsynced('project', p.id, p.updatedAt, { synced })))
  const count = chats.length + unsyncedProjects.length

  const push = () => {
    setBusy(true)
    setMsg('')
    void syncNow().then((r) => {
      setBusy(false)
      if (r) setMsg(r.pushed === 1 ? 'Shared 1 item.' : `Shared ${r.pushed} items.`)
    })
  }

  return (
    <div className="px-2.5 pb-1.25" aria-label="Not yet synced">
      <div className="flex items-center justify-between px-1.25 pb-1.25">
        <button
          onClick={() => toggleFold('unsynced')}
          aria-expanded={!folded}
          aria-label={folded ? 'Show not-yet-synced items' : 'Hide not-yet-synced items'}
          data-testid="fold-unsynced"
          className="flex items-center gap-1 t-micro font-medium tracking-wide uppercase text-gray-500 hover:text-gray-300"
        >
          {folded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          Not yet synced
          <span className="normal-case text-gray-600">({count})</span>
        </button>
        {!folded && count > 0 && (
          <button
            onClick={push}
            title="Sync now"
            aria-label="Sync now"
            disabled={busy}
            data-testid="sidebar-unsynced-sync"
            className="flex items-center p-1.25 rounded-md text-gray-500 hover:text-gray-300 hover:bg-white/5 disabled:opacity-40"
          >
            <CloudUpload size={12} className={busy ? 'animate-pulse' : ''} />
          </button>
        )}
      </div>
      {!folded && (
        <div className="max-h-56 overflow-y-auto">
          {count === 0 ? (
            <p className="px-1.25 pb-1.25 t-micro text-gray-500" data-testid="sidebar-unsynced-empty">
              Signed in and caught up: nothing is waiting to share.
            </p>
          ) : (
            <>
              {msg && <div className="px-1.25 pb-1.25 t-micro text-gray-500" data-testid="sidebar-unsynced-msg">{msg}</div>}
              {unsyncedProjects.map((p) => (
                <div key={p.id} className="flex items-center gap-1.5 px-1.25 py-[3px] t-control text-gray-300" data-testid="sidebar-unsynced-project">
                  <Folder size={12} className="shrink-0 text-gray-500" />
                  <span className="truncate flex-1 min-w-0">{p.name}</span>
                  {p.origin && <span className="t-micro text-gray-600 shrink-0">{ORIGIN_LABEL[p.origin]}</span>}
                </div>
              ))}
              {chats.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { setActiveConversation(c.id); setView('chat') }}
                  data-testid="sidebar-unsynced-chat"
                  className="w-full flex items-center gap-1.5 px-1.25 py-[3px] rounded-md hover:bg-white/5 t-control text-gray-300 text-left"
                >
                  <MessageSquare size={12} className="shrink-0 text-gray-500" />
                  <span className="truncate flex-1 min-w-0">{c.title}</span>
                  {c.origin && <span className="t-micro text-gray-600 shrink-0">{ORIGIN_LABEL[c.origin]}</span>}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
