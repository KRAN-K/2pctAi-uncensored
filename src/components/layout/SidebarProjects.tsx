import { useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Folder, Code, Pin, PinOff, Edit3, Trash2, Check, X, FolderOpen, Repeat } from 'lucide-react'
import { useProjectStore, sortProjects, type Project } from '../../stores/projectStore'
import { useChatStore } from '../../stores/chatStore'
import { usePanelStore } from '../../stores/panelStore'
import { openProject, switchProjectKind, pickProjectFolder } from '../../lib/projects'

/**
 * The Projects block of the left sidebar (2%Ai fork): pinned projects first,
 * a pin button on every row, and a menu to switch a project between normal
 * and code base. Picking a project filters the chat list below it.
 */
export function SidebarProjects() {
  const projects = useProjectStore((s) => s.projects)
  const selectedId = useProjectStore((s) => s.selectedProjectId)
  const addProject = useProjectStore((s) => s.addProject)
  const renameProject = useProjectStore((s) => s.renameProject)
  const deleteProject = useProjectStore((s) => s.deleteProject)
  const togglePin = useProjectStore((s) => s.togglePin)
  const setFolder = useProjectStore((s) => s.setFolder)
  const conversations = useChatStore((s) => s.conversations)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const folded = usePanelStore((s) => s.folded.projects)
  const toggleFold = usePanelStore((s) => s.toggleFold)

  const sorted = sortProjects(projects)
  const countOf = (id: string) => conversations.filter((c) => c.projectId === id).length

  const finishAdd = () => {
    const clean = name.trim()
    if (clean) {
      const id = addProject(clean)
      openProject(useProjectStore.getState().projects.find((p) => p.id === id) ?? null)
    }
    setAdding(false)
    setName('')
  }

  const finishRename = (p: Project) => {
    renameProject(p.id, name)
    setEditingId(null)
    setName('')
  }

  return (
    <div className="px-2.5 pb-1.25" aria-label="Projects">
      <div className="flex items-center justify-between px-1.25 pb-1.25">
        <button
          onClick={() => toggleFold('projects')}
          aria-expanded={!folded}
          aria-label={folded ? 'Show projects' : 'Hide projects'}
          data-testid="fold-projects"
          className="flex items-center gap-1 t-micro font-medium tracking-wide uppercase text-gray-500 hover:text-gray-300"
        >
          {folded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          Projects
          {folded && projects.length > 0 && <span className="normal-case text-gray-600">({projects.length})</span>}
        </button>
        <button
          onClick={() => { setAdding(true); setName(''); if (folded) toggleFold('projects') }}
          title="New project"
          aria-label="New project"
          className="p-1.25 rounded-md text-gray-500 hover:text-gray-300 hover:bg-white/5"
        >
          <Plus size={12} />
        </button>
      </div>

      {adding && (
        <div className="flex items-center gap-1.25 px-1.25 pb-1.25">
          <input
            autoFocus
            value={name}
            placeholder="Project name"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') finishAdd(); if (e.key === 'Escape') { setAdding(false); setName('') } }}
            className="flex-1 min-w-0 bg-white/5 rounded-md px-1.25 py-[2.5px] t-control text-white focus:outline-none"
          />
          <button onClick={finishAdd} aria-label="Create project" className="text-green-400"><Check size={14} /></button>
          <button onClick={() => { setAdding(false); setName('') }} aria-label="Cancel" className="text-gray-500"><X size={14} /></button>
        </div>
      )}

      {selectedId && (
        <button
          onClick={() => openProject(null)}
          className="w-full text-left px-2.5 py-[5px] rounded-md t-micro text-gray-500 hover:text-gray-300 hover:bg-white/5"
        >
          Show all chats
        </button>
      )}

      <div className={`space-y-px max-h-56 overflow-y-auto scrollbar-thin ${folded ? 'hidden' : ''}`} data-testid="projects-list">
        {sorted.map((p) => {
          const active = p.id === selectedId
          const Icon = p.kind === 'codebase' ? Code : Folder
          return (
            <div key={p.id} className="relative group">
              {editingId === p.id ? (
                <div className="flex items-center gap-1.25 px-1.25 py-[2.5px]">
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') finishRename(p); if (e.key === 'Escape') setEditingId(null) }}
                    className="flex-1 min-w-0 bg-white/5 rounded-md px-1.25 py-[2.5px] t-control text-white focus:outline-none"
                  />
                  <button onClick={() => finishRename(p)} aria-label="Save name" className="text-green-400"><Check size={14} /></button>
                  <button onClick={() => setEditingId(null)} aria-label="Cancel" className="text-gray-500"><X size={14} /></button>
                </div>
              ) : (
                <div
                  className={`flex items-center gap-1.25 rounded-md pr-1.25 ${active ? 'bg-gray-200 dark:bg-white/10' : 'hover:bg-gray-100 dark:hover:bg-white/5'}`}
                >
                  <button
                    onClick={() => openProject(p)}
                    aria-pressed={active}
                    title={p.kind === 'codebase' ? `${p.name} (code base)` : p.name}
                    className="flex items-center gap-[7.5px] flex-1 min-w-0 px-2.5 py-[6px] text-left t-control text-gray-700 dark:text-gray-300"
                  >
                    <Icon size={13} className="shrink-0 text-gray-500" />
                    <span className="truncate flex-1 min-w-0">{p.name}</span>
                    <span className="t-micro text-gray-600 shrink-0">{countOf(p.id)}</span>
                  </button>
                  <button
                    onClick={() => togglePin(p.id)}
                    title={p.pinned ? 'Unpin project' : 'Pin project'}
                    aria-label={p.pinned ? `Unpin ${p.name}` : `Pin ${p.name}`}
                    aria-pressed={p.pinned}
                    className={`p-1.25 rounded-md ${p.pinned ? 'text-blue-400' : 'text-gray-600 opacity-0 group-hover:opacity-100 focus:opacity-100'} hover:text-blue-300`}
                  >
                    {p.pinned ? <Pin size={12} /> : <PinOff size={12} />}
                  </button>
                  <button
                    onClick={() => setMenuId(menuId === p.id ? null : p.id)}
                    title="Project actions"
                    aria-label={`Actions for ${p.name}`}
                    aria-expanded={menuId === p.id}
                    className="p-1.25 rounded-md text-gray-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-gray-300 t-control leading-none"
                  >
                    ⋯
                  </button>
                </div>
              )}

              {menuId === p.id && (
                <div role="menu" aria-label={`Actions for ${p.name}`} className="ml-2.5 my-1 py-1.25 rounded-[8px] lu-elevated t-control">
                  <button
                    role="menuitem"
                    onClick={() => { switchProjectKind(p, p.kind === 'codebase' ? 'normal' : 'codebase'); setMenuId(null) }}
                    className="w-full flex items-center gap-2.5 px-3.75 py-[6px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
                  >
                    <Repeat size={14} />
                    <span>{p.kind === 'codebase' ? 'Switch to normal project' : 'Switch to code base'}</span>
                  </button>
                  {p.kind === 'codebase' && (
                    <button
                      role="menuitem"
                      onClick={async () => {
                        setMenuId(null)
                        const folder = await pickProjectFolder()
                        if (folder) { setFolder(p.id, folder); if (active) openProject({ ...p, folder }) }
                      }}
                      className="w-full flex items-center gap-2.5 px-3.75 py-[6px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
                      title={p.folder || 'No folder chosen yet'}
                    >
                      <FolderOpen size={14} />
                      <span>{p.folder ? 'Change folder' : 'Choose folder'}</span>
                    </button>
                  )}
                  <button
                    role="menuitem"
                    onClick={() => { setEditingId(p.id); setName(p.name); setMenuId(null) }}
                    className="w-full flex items-center gap-2.5 px-3.75 py-[6px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
                  >
                    <Edit3 size={14} />
                    <span>Rename project</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => { deleteProject(p.id); setMenuId(null) }}
                    className="w-full flex items-center gap-2.5 px-3.75 py-[6px] text-red-500 hover:bg-red-500/10"
                    title="Chats in this project are kept"
                  >
                    <Trash2 size={14} />
                    <span>Delete project</span>
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
