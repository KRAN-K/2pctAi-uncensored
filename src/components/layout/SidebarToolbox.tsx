import { useState } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, Pencil, Plus, RefreshCw, Search, Trash2, Wrench } from 'lucide-react'
import { BUILT_IN_TOOLS } from '../../lib/toolbox'
import { useToolboxStore } from '../../stores/toolboxStore'
import { openExternal } from '../../api/backend'
import { toolRegistry } from '../../api/mcp/tool-registry'

const STUDIO_UPDATE_TOOL = 'studio_update_tool'
const STUDIO_CHECK_TOOL = 'studio_check_update'

/** The Toolbox block of the left sidebar: tools on your own machines, one
 *  click to open. Built-in tools ask for their address once; you can add
 *  your own. */
export function SidebarToolbox() {
  const urls = useToolboxStore((s) => s.urls)
  const custom = useToolboxStore((s) => s.custom)
  const setUrl = useToolboxStore((s) => s.setUrl)
  const addCustom = useToolboxStore((s) => s.addCustom)
  const removeCustom = useToolboxStore((s) => s.removeCustom)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [addr, setAddr] = useState('')
  const [bad, setBad] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [updateNote, setUpdateNote] = useState('')
  const [hasUpdate, setHasUpdate] = useState(false)

  const startEdit = (id: string, current: string) => {
    setEditing(id)
    setAddr(current)
    setBad(false)
  }

  const saveBuiltIn = (id: string) => {
    if (setUrl(id, addr)) {
      setEditing(null)
      setBad(false)
    } else setBad(true)
  }

  const saveCustom = () => {
    if (addCustom(name, addr)) {
      setAdding(false)
      setName('')
      setAddr('')
      setBad(false)
    } else setBad(true)
  }

  const go = (url: string) => { void openExternal(url) }

  const studioHas = (tool: string) => toolRegistry.getAll().some((t) => t.name === tool)
  const NOT_CONNECTED = 'Connect Apktool Studio first: Settings → Agent → MCP Servers.'

  /** Look at GitHub through the connected Studio, change nothing. */
  const checkStudio = async () => {
    if (updating) return
    if (!studioHas(STUDIO_CHECK_TOOL)) {
      setUpdateNote(studioHas(STUDIO_UPDATE_TOOL)
        ? 'This Studio is too old to check. Click Update Studio once, then Check again.'
        : NOT_CONNECTED)
      return
    }
    setUpdating(true)
    setUpdateNote('Checking GitHub…')
    try {
      const out = (await toolRegistry.execute(STUDIO_CHECK_TOOL, {}, 0)).trim()
      setHasUpdate(/^UPDATE AVAILABLE/i.test(out))
      setUpdateNote(out.slice(0, 600) || 'No answer from Studio.')
    } catch (e) {
      setUpdateNote(`Could not check: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setUpdating(false)
    }
  }

  /** One click: the connected Studio pulls its newest code from GitHub and
   *  restarts. Your own click is the approval, so no dialog. */
  const updateStudio = async () => {
    if (updating) return
    if (!studioHas(STUDIO_UPDATE_TOOL)) {
      setUpdateNote(NOT_CONNECTED)
      return
    }
    setUpdating(true)
    setUpdateNote('Updating Studio…')
    try {
      const out = await toolRegistry.execute(STUDIO_UPDATE_TOOL, {}, 0)
      setHasUpdate(false)
      setUpdateNote(out.trim().slice(0, 400) || 'Studio update finished.')
    } catch (e) {
      setUpdateNote(`Could not update Studio: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setUpdating(false)
    }
  }

  const row = 'flex items-center gap-1.5 px-1.5 py-1 rounded-[5px] text-[12px] text-gray-400'
  const icon = 'p-1 rounded text-gray-500 hover:text-gray-200 hover:bg-white/5'
  const input = 'w-full bg-transparent border border-white/10 rounded px-1.5 py-1 text-[12px] text-gray-200 outline-none focus:border-white/30'

  return (
    <div className="px-2.5 pb-1.25" aria-label="Toolbox">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-1 px-1.25 pb-1.25 text-[10px] font-medium tracking-wide uppercase text-gray-500 hover:text-gray-300"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Wrench size={11} />
        Toolbox
      </button>

      {open && (
        <div className="space-y-0.5">
          {BUILT_IN_TOOLS.map((t) => {
            const url = urls[t.id]
            return (
              <div key={t.id}>
                <div className={row}>
                  <button
                    type="button"
                    title={t.about}
                    disabled={!url}
                    onClick={() => url && go(url)}
                    className="flex-1 min-w-0 truncate text-left hover:text-gray-100 disabled:hover:text-gray-400"
                  >
                    {t.name}
                    {!url && <span className="ml-1 text-gray-600">(set address)</span>}
                  </button>
                  {url && (
                    <button type="button" aria-label={`Open ${t.name}`} title="Open" onClick={() => go(url)} className={icon}>
                      <ExternalLink size={12} />
                    </button>
                  )}
                  <button type="button" aria-label={`Change address of ${t.name}`} title="Change address" onClick={() => startEdit(t.id, url ?? '')} className={icon}>
                    <Pencil size={12} />
                  </button>
                </div>
                {t.id === 'apktool-studio' && (
                  <div className="px-1.5 pb-1">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => { void checkStudio() }}
                        aria-busy={updating}
                        className="flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-100"
                      >
                        <Search size={11} /> Check for updates
                      </button>
                      <button
                        type="button"
                        onClick={() => { void updateStudio() }}
                        aria-busy={updating}
                        className={`flex items-center gap-1.5 text-[11px] hover:text-gray-100 ${hasUpdate ? 'text-emerald-400' : 'text-gray-400'}`}
                      >
                        <RefreshCw size={11} className={updating ? 'animate-spin' : ''} /> Update Studio
                      </button>
                    </div>
                    {updateNote && <p role="status" className="mt-0.5 text-[11px] text-gray-500 break-words">{updateNote}</p>}
                  </div>
                )}
                {editing === t.id && (
                  <div className="px-1.5 pb-1 space-y-1">
                    <input
                      autoFocus
                      aria-label={`Address of ${t.name}`}
                      value={addr}
                      placeholder={t.example}
                      onChange={(e) => { setAddr(e.target.value); setBad(false) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') saveBuiltIn(t.id); if (e.key === 'Escape') setEditing(null) }}
                      className={input}
                    />
                    {bad && <p className="text-[11px] text-red-400">That is not a web address (https://…).</p>}
                    <div className="flex gap-2 text-[11px]">
                      <button type="button" onClick={() => saveBuiltIn(t.id)} className="text-emerald-400">Save</button>
                      <button type="button" onClick={() => setEditing(null)} className="text-gray-500">Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {custom.map((t) => (
            <div key={t.id} className={row}>
              <button type="button" title={t.url} onClick={() => go(t.url)} className="flex-1 min-w-0 truncate text-left hover:text-gray-100">
                {t.name}
              </button>
              <button type="button" aria-label={`Remove ${t.name}`} title="Remove" onClick={() => removeCustom(t.id)} className={icon}>
                <Trash2 size={12} />
              </button>
            </div>
          ))}

          {adding ? (
            <div className="px-1.5 pb-1 space-y-1">
              <input aria-label="Tool name" autoFocus value={name} placeholder="Name" onChange={(e) => setName(e.target.value)} className={input} />
              <input
                aria-label="Tool address"
                value={addr}
                placeholder="https://…"
                onChange={(e) => { setAddr(e.target.value); setBad(false) }}
                onKeyDown={(e) => { if (e.key === 'Enter') saveCustom() }}
                className={input}
              />
              {bad && <p className="text-[11px] text-red-400">Needs a name and a web address (https://…).</p>}
              <div className="flex gap-2 text-[11px]">
                <button type="button" onClick={saveCustom} className="text-emerald-400">Add</button>
                <button type="button" onClick={() => { setAdding(false); setBad(false) }} className="text-gray-500">Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => { setAdding(true); setName(''); setAddr(''); setBad(false) }} className={`${row} w-full hover:text-gray-200`}>
              <Plus size={12} /> Add a tool
            </button>
          )}
        </div>
      )}
    </div>
  )
}
