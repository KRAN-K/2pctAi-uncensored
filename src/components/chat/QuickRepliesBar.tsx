import { useRef, useState } from 'react'
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape'
import { Settings, ChevronDown, ChevronUp, Send, Plus, Trash2, ArrowUp, ArrowDown, X, Zap } from 'lucide-react'
import { useQuickRepliesStore } from '../../stores/quickRepliesStore'
import { exportQuickReplies, parseQuickRepliesJson, MAX_QUICK_REPLIES } from '../../lib/quick-replies'

interface Props {
  /** `send` false: put the text in the field. `send` true: put it in and send it. */
  onUse: (text: string, send: boolean) => void
  disabled?: boolean
}

const CHIP =
  'inline-flex items-center gap-1 rounded-md px-2 py-1 t-control bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.12] disabled:opacity-40 disabled:cursor-not-allowed transition-colors'

/** The quick replies above the composer, and the way to change them. */
export function QuickRepliesBar({ onUse, disabled }: Props) {
  const replies = useQuickRepliesStore((s) => s.replies)
  const clickSends = useQuickRepliesStore((s) => s.clickSends)
  const collapsed = useQuickRepliesStore((s) => s.collapsed)
  const setCollapsed = useQuickRepliesStore((s) => s.setCollapsed)
  const [managing, setManaging] = useState(false)

  const shown = replies.filter((r) => r.enabled && r.text.trim())

  return (
    <div className="px-2.5 pt-2" data-testid="quick-replies">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={CHIP}
          aria-label={collapsed ? 'Show quick replies' : 'Hide quick replies'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Show quick replies' : 'Hide quick replies'}
          onClick={() => setCollapsed(!collapsed)}
        >
          <Zap size={13} aria-hidden />
          {collapsed ? <ChevronDown size={13} aria-hidden /> : <ChevronUp size={13} aria-hidden />}
        </button>
        {!collapsed && shown.map((r) =>
          clickSends ? (
            <button
              key={r.id}
              type="button"
              className={CHIP}
              disabled={disabled}
              title={`Send: ${r.text}`}
              onClick={() => onUse(r.text, true)}
            >
              {r.icon && <span aria-hidden>{r.icon}</span>}
              <span>{r.label}</span>
            </button>
          ) : (
            <span key={r.id} className="inline-flex items-stretch gap-px">
              <button
                type="button"
                className={`${CHIP} rounded-r-none`}
                disabled={disabled}
                title={`Insert: ${r.text}`}
                onClick={() => onUse(r.text, false)}
              >
                {r.icon && <span aria-hidden>{r.icon}</span>}
                <span>{r.label}</span>
              </button>
              <button
                type="button"
                className={`${CHIP} rounded-l-none`}
                disabled={disabled}
                aria-label={`Insert and send: ${r.label}`}
                title={`Insert and send: ${r.text}`}
                onClick={() => onUse(r.text, true)}
              >
                <Send size={12} aria-hidden />
              </button>
            </span>
          ),
        )}
        {!collapsed && (
          <button
            type="button"
            className={CHIP}
            aria-label="Manage quick replies"
            title="Manage quick replies"
            onClick={() => setManaging(true)}
          >
            <Settings size={13} aria-hidden />
          </button>
        )}
      </div>
      {managing && <QuickRepliesManager onClose={() => setManaging(false)} />}
    </div>
  )
}

const FIELD =
  'w-full rounded-md border border-gray-300 bg-white px-2 py-1 t-control text-gray-800 dark:border-white/15 dark:bg-white/[0.04] dark:text-gray-100'

function QuickRepliesManager({ onClose }: { onClose: () => void }) {
  const { replies, clickSends, add, update, remove, move, setReplies, restoreDefaults, setClickSends } = useQuickRepliesStore()
  const [json, setJson] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useDismissOnEscape(true, onClose)

  const applyJson = (text: string) => {
    try {
      const list = parseQuickRepliesJson(text)
      setReplies(list)
      setNote({ ok: true, text: `Imported ${list.length} ${list.length === 1 ? 'reply' : 'replies'}.` })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : 'Could not import.' })
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick replies"
      data-testid="quick-replies-manager"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-xl lu-elevated p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100">Quick replies</h2>
          <button type="button" className={CHIP} aria-label="Close" onClick={onClose}><X size={14} aria-hidden /></button>
        </div>

        <label className="mb-3 flex items-center gap-2 t-control text-gray-700 dark:text-gray-200">
          <input type="checkbox" checked={clickSends} onChange={(e) => setClickSends(e.target.checked)} />
          One click inserts and sends (off: a click inserts, a separate arrow sends)
        </label>

        <ul className="space-y-2">
          {replies.map((r, i) => (
            <li key={r.id} className="rounded-lg border border-gray-200 p-2 dark:border-white/10" data-testid="quick-reply-row">
              <div className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  aria-label={`Show ${r.label || 'reply'} on the bar`}
                  checked={r.enabled}
                  onChange={(e) => update(r.id, { enabled: e.target.checked })}
                />
                <input className={`${FIELD} !w-14 text-center`} aria-label="Icon" placeholder="Icon" maxLength={8}
                  value={r.icon} onChange={(e) => update(r.id, { icon: e.target.value })} />
                <input className={FIELD} aria-label="Label" placeholder="Label"
                  value={r.label} onChange={(e) => update(r.id, { label: e.target.value })} />
                <button type="button" className={CHIP} aria-label="Move up" disabled={i === 0} onClick={() => move(r.id, -1)}><ArrowUp size={13} aria-hidden /></button>
                <button type="button" className={CHIP} aria-label="Move down" disabled={i === replies.length - 1} onClick={() => move(r.id, 1)}><ArrowDown size={13} aria-hidden /></button>
                <button type="button" className={CHIP} aria-label={`Delete ${r.label || 'reply'}`} onClick={() => remove(r.id)}><Trash2 size={13} aria-hidden /></button>
              </div>
              <textarea className={`${FIELD} mt-1.5`} rows={2} aria-label="Message text" placeholder="Message to send"
                value={r.text} onChange={(e) => update(r.id, { text: e.target.value })} />
            </li>
          ))}
        </ul>

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={CHIP} disabled={replies.length >= MAX_QUICK_REPLIES}
            onClick={() => { const id = add(); if (id) update(id, { enabled: true }) }}>
            <Plus size={13} aria-hidden /> Add reply
          </button>
          <button type="button" className={CHIP} onClick={() => { restoreDefaults(); setNote({ ok: true, text: 'Defaults restored.' }) }}>
            Restore defaults
          </button>
          <button type="button" className={CHIP} onClick={() => fileRef.current?.click()}>Import file…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="quick-replies-file"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) applyJson(await f.text())
            }} />
        </div>

        <details className="mt-3">
          <summary className="cursor-pointer t-control text-gray-600 dark:text-gray-300">Copy or paste settings (JSON)</summary>
          <textarea className={`${FIELD} mt-2 font-mono`} rows={6} aria-label="Settings JSON" value={json}
            placeholder="Paste exported settings here, then press Import" onChange={(e) => setJson(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={CHIP} onClick={() => setJson(exportQuickReplies(replies))}>Show current as JSON</button>
            <button type="button" className={CHIP} onClick={() => navigator.clipboard?.writeText(exportQuickReplies(replies)).then(
              () => setNote({ ok: true, text: 'Copied to the clipboard.' }), () => setNote({ ok: false, text: 'Could not copy.' }))}>Copy</button>
            <button type="button" className={CHIP} disabled={!json.trim()} onClick={() => applyJson(json)}>Import pasted JSON</button>
          </div>
        </details>

        {note && (
          <p role="status" className={`mt-2 t-control ${note.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{note.text}</p>
        )}
      </div>
    </div>
  )
}
