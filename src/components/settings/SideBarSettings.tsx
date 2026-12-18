import { InlineToggle } from './InlineToggle'
import { LEFT_SECTIONS, RIGHT_SECTIONS, usePanelStore } from '../../stores/panelStore'

/** Settings, Side bars: what each side bar shows. Both collapse from the app itself. */
export function SideBarSettings() {
  const left = usePanelStore((s) => s.left)
  const right = usePanelStore((s) => s.right)
  const rightOpen = usePanelStore((s) => s.rightOpen)
  const setLeft = usePanelStore((s) => s.setLeftSection)
  const setRight = usePanelStore((s) => s.setRightSection)
  const toggleRight = usePanelStore((s) => s.toggleRight)
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500">Collapse the left bar with its own button. The right bar opens and closes with the small button on the right edge.</p>
      <div className="space-y-1.5">
        <div className="text-xs font-medium">Right bar</div>
        <InlineToggle label="Show the right bar" enabled={rightOpen} onChange={toggleRight} />
        {RIGHT_SECTIONS.map((s) => (
          <InlineToggle key={s.id} label={`${s.label} (${s.hint})`} enabled={right[s.id]} onChange={() => setRight(s.id, !right[s.id])} />
        ))}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-medium">Left bar</div>
        {LEFT_SECTIONS.map((s) => (
          <InlineToggle key={s.id} label={`${s.label} (${s.hint})`} enabled={left[s.id]} onChange={() => setLeft(s.id, !left[s.id])} />
        ))}
      </div>
    </div>
  )
}
