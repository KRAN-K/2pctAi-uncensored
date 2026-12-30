import type { ReactElement } from 'react'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape'
import { useUIStore, isNarrowViewport } from '../../stores/uiStore'
import { useChatStore } from '../../stores/chatStore'
import { useModelStore } from '../../stores/modelStore'
import { usePanelStore, type RightSection } from '../../stores/panelStore'
import { useProjectStore } from '../../stores/projectStore'
import { BarCustomize } from './BarCustomize'
import { useTodoStore, type TodoItem } from '../../stores/todoStore'

const NO_TODOS: TodoItem[] = []
const box = 'rounded-lg border border-black/[0.06] dark:border-white/[0.08] p-2.5'
const head = 'mb-1.5 text-[0.65rem] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400'

function ChatDetails() {
  const id = useChatStore((s) => s.activeConversationId)
  const chat = useChatStore((s) => s.conversations.find((c) => c.id === id))
  const activeModel = useModelStore((s) => s.activeModel)
  const projects = useProjectStore((s) => s.projects)
  const project = projects.find((p) => p.id === chat?.projectId)
  const model = (chat?.model || activeModel || '').replace(/^[a-z0-9-]+::/, '')
  return (
    <div className={box}>
      <div className={head}>Chat details</div>
      <dl className="space-y-1 text-xs">
        <div><dt className="inline text-gray-500">Model: </dt><dd className="inline break-all">{model || 'none picked'}</dd></div>
        <div><dt className="inline text-gray-500">Messages: </dt><dd className="inline">{chat?.messages.length ?? 0}</dd></div>
        <div><dt className="inline text-gray-500">Project: </dt><dd className="inline">{project?.name ?? 'none'}</dd></div>
      </dl>
    </div>
  )
}

function Tasks() {
  const id = useChatStore((s) => s.activeConversationId)
  const todos = useTodoStore((s) => (id ? s.byConversation[id] : undefined)) ?? NO_TODOS
  return (
    <div className={box}>
      <div className={head}>Tasks</div>
      {todos.length === 0 ? <p className="text-xs text-gray-500">No plan in this chat yet.</p> : (
        <ul className="space-y-1 text-xs">
          {todos.map((t, i) => (
            <li key={i} className={t.status === 'completed' ? 'text-gray-400 line-through' : t.status === 'in_progress' ? 'font-medium' : ''}>
              <span aria-hidden="true">{t.status === 'completed' ? '✓ ' : t.status === 'in_progress' ? '→ ' : '○ '}</span>{t.content}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Notes() {
  const projectId = useProjectStore((s) => s.selectedProjectId) ?? ''
  const project = useProjectStore((s) => s.projects.find((p) => p.id === projectId))
  const text = usePanelStore((s) => s.notes[projectId] ?? '')
  const setNote = usePanelStore((s) => s.setNote)
  return (
    <div className={box}>
      <div className={head}>Notes{project ? `: ${project.name}` : ''}</div>
      <textarea
        value={text}
        onChange={(e) => setNote(projectId, e.target.value)}
        placeholder={project ? 'Notes for this project' : 'Notes (pick a project in the left bar for its own notes)'}
        className="h-28 w-full resize-y rounded-md bg-black/[0.03] p-2 text-xs outline-none dark:bg-white/[0.05]"
      />
    </div>
  )
}

function ProjectChats() {
  const projectId = useProjectStore((s) => s.selectedProjectId)
  const chats = useChatStore((s) => s.conversations)
  const active = useChatStore((s) => s.activeConversationId)
  const setActive = useChatStore((s) => s.setActiveConversation)
  const list = projectId ? chats.filter((c) => c.projectId === projectId).slice(0, 30) : []
  return (
    <div className={box}>
      <div className={head}>Chats in this project</div>
      {!projectId ? <p className="text-xs text-gray-500">Pick a project in the left bar.</p>
        : list.length === 0 ? <p className="text-xs text-gray-500">No chats in it yet.</p> : (
          <ul className="space-y-0.5 text-xs">
            {list.map((c) => (
              <li key={c.id}>
                <button onClick={() => setActive(c.id)} className={`w-full truncate rounded px-1.5 py-1 text-left hover:bg-black/[0.05] dark:hover:bg-white/[0.07] ${c.id === active ? 'font-medium' : ''}`}>
                  {c.title || 'Untitled'}
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}

const VIEWS: Record<RightSection, () => ReactElement> = { chat: ChatDetails, tasks: Tasks, notes: Notes, projectChats: ProjectChats }
const ORDER: RightSection[] = ['chat', 'tasks', 'notes', 'projectChats']

/** The right side bar. Collapsed it is a thin button on the edge; Settings, Side bars, picks the parts. */
export function RightPanel() {
  const open = usePanelStore((s) => s.rightOpen)
  const width = usePanelStore((s) => s.rightWidth)
  const sections = usePanelStore((s) => s.right)
  const toggle = usePanelStore((s) => s.toggleRight)
  const narrow = isNarrowViewport(useUIStore((s) => s.viewportWidth))
  // Floating over the chat on a narrow window: Escape closes it.
  useDismissOnEscape(open && narrow, toggle)
  if (!open && narrow) return null
  if (!open) {
    return (
      <button onClick={toggle} aria-label="Open the right side bar" title="Open the right side bar"
        className="flex w-7 shrink-0 items-start justify-center rounded-xl pt-2 text-gray-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.07]">
        <PanelRightOpen size={16} />
      </button>
    )
  }
  const shown = ORDER.filter((id) => sections[id])
  // On a phone-width window the bar floats over the chat (never wider than the screen) with a dim area to tap to close.
  const frame = narrow ? 'fixed right-0 top-0 bottom-0 z-40 shadow-xl max-w-[88vw]' : 'shrink-0'
  return (
    <>
    {narrow && <div className="fixed inset-0 z-30 bg-black/40" onClick={toggle} data-testid="right-bar-scrim" aria-hidden="true" />}
    <aside style={{ width: narrow ? Math.min(width, 340) : width }} className={`flex ${frame} flex-col overflow-hidden ${narrow ? '' : 'rounded-xl'} bg-white ring-1 ring-black/[0.04] dark:bg-[#1e1e1e] dark:ring-white/[0.05]`} aria-label="Right side bar">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-xs font-medium">Details</span>
        <button onClick={toggle} aria-label="Close the right side bar" title="Close the right side bar" className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
          <PanelRightClose size={16} />
        </button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
        {shown.length === 0 ? <p className="px-1 text-xs text-gray-500">Nothing is switched on. Settings, Side bars.</p>
          : shown.map((id) => { const V = VIEWS[id]; return <V key={id} /> })}
        <BarCustomize side="right" />
      </div>
    </aside>
    </>
  )
}
