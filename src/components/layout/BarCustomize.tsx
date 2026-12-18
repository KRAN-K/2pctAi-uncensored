import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { InlineToggle } from '../settings/InlineToggle'
import { LEFT_SECTIONS, RIGHT_SECTIONS, usePanelStore } from '../../stores/panelStore'

/** A small "Customize" button for a side bar: opens the list of parts with a switch each, to add or remove them in place. */
export function BarCustomize({ side }: { side: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const left = usePanelStore((s) => s.left)
  const right = usePanelStore((s) => s.right)
  const setLeft = usePanelStore((s) => s.setLeftSection)
  const setRight = usePanelStore((s) => s.setRightSection)
  return (
    <div className="px-2 py-1" data-testid={`bar-customize-${side}`}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-[0.7rem] text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <SlidersHorizontal size={12} />
        {open ? 'Done' : 'Customize this bar'}
      </button>
      {open && (
        <div className="mt-1 space-y-0.5 rounded-lg border border-black/[0.06] p-2 dark:border-white/[0.08]">
          {side === 'right'
            ? RIGHT_SECTIONS.map((s) => <InlineToggle key={s.id} label={s.label} enabled={right[s.id]} onChange={() => setRight(s.id, !right[s.id])} />)
            : LEFT_SECTIONS.map((s) => <InlineToggle key={s.id} label={s.label} enabled={left[s.id]} onChange={() => setLeft(s.id, !left[s.id])} />)}
        </div>
      )}
    </div>
  )
}
