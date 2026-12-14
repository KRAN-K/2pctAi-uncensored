import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useChatStore } from '../../stores/chatStore'
import { useSearchPanesStore, type SearchPane as Pane } from '../../stores/searchPanesStore'
import { splitByHits, stepHit, type Piece } from '../../lib/find-in-text'

/** One window beside the chat: the chat you clicked, its search words painted,
 *  and buttons to jump from hit to hit. */
export function SearchPane({ pane }: { pane: Pane }) {
  const conv = useChatStore((s) => s.conversations.find((c) => c.id === pane.conversationId))
  const close = useSearchPanesStore((s) => s.close)
  const [current, setCurrent] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)

  const { rows, total } = useMemo(() => {
    let n = 0
    const out: { id: string; role: string; pieces: Piece[] }[] = []
    for (const m of conv?.messages ?? []) {
      const { pieces, count } = splitByHits(m.content, pane.term, n)
      n += count
      out.push({ id: m.id, role: m.role, pieces })
    }
    return { rows: out, total: n }
  }, [conv?.messages, pane.term])

  // Keep the position inside the range when the chat changes under us.
  const shown = total === 0 ? 0 : Math.min(current, total - 1)

  useEffect(() => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-hit="${shown}"]`)
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [shown, total])

  return (
    <section
      data-testid="search-pane"
      aria-label={`Search window: ${pane.term}`}
      className="flex flex-col min-h-0 h-full w-full md:w-[380px] md:shrink-0 rounded-xl bg-white dark:bg-[#1e1e1e] ring-1 ring-black/[0.04] dark:ring-white/[0.05] overflow-hidden"
    >
      <header className="flex items-center gap-2 px-3 py-2 border-b border-black/10 dark:border-white/10">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-gray-800 dark:text-gray-100">{conv?.title ?? 'Chat was deleted'}</p>
          <p className="truncate text-[11px] text-gray-500">
            Searching: <span className="text-sky-500">{pane.term}</span>
          </p>
        </div>
        <span data-testid="search-pane-count" className="text-[11px] tabular-nums text-gray-500 shrink-0">
          {total === 0 ? '0 found' : `${shown + 1} of ${total}`}
        </span>
        <button
          type="button"
          aria-label="Previous match"
          title="Previous match"
          disabled={total === 0}
          onClick={() => setCurrent(stepHit(shown, total, -1))}
          className="p-1 rounded text-gray-500 hover:text-gray-900 dark:hover:text-white disabled:opacity-30"
        >
          <ChevronUp size={16} />
        </button>
        <button
          type="button"
          aria-label="Next match"
          title="Next match"
          disabled={total === 0}
          onClick={() => setCurrent(stepHit(shown, total, 1))}
          className="p-1 rounded text-gray-500 hover:text-gray-900 dark:hover:text-white disabled:opacity-30"
        >
          <ChevronDown size={16} />
        </button>
        <button
          type="button"
          aria-label="Close this window"
          title="Close this window"
          onClick={() => close(pane.id)}
          className="p-1 rounded text-gray-500 hover:text-red-400"
        >
          <X size={16} />
        </button>
      </header>
      <div ref={bodyRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
        {rows.map((r) => (
          <div key={r.id}>
            <p className="text-[10px] uppercase tracking-wide text-gray-500 mb-0.5">{r.role === 'user' ? 'You' : r.role}</p>
            <p className="whitespace-pre-wrap break-words text-[13px] text-gray-800 dark:text-gray-200">
              {r.pieces.map((p, i) =>
                p.hit === undefined ? (
                  <span key={i}>{p.text}</span>
                ) : (
                  <mark
                    key={i}
                    data-hit={p.hit}
                    data-current={p.hit === shown ? 'true' : undefined}
                    className={p.hit === shown ? 'rounded-sm px-0.5 bg-sky-500 text-white' : 'rounded-sm px-0.5 bg-sky-500/25 text-inherit'}
                  >
                    {p.text}
                  </mark>
                ),
              )}
            </p>
          </div>
        ))}
        {!conv && <p className="text-[13px] text-gray-500">This chat is gone. Close this window.</p>}
      </div>
    </section>
  )
}
