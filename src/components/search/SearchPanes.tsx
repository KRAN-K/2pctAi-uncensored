import { useSearchPanesStore } from '../../stores/searchPanesStore'
import { SearchPane } from './SearchPane'

/** The row of search windows to the right of the main area. On a phone each
 *  one covers the screen; close it with the X to get back. */
export function SearchPanes() {
  const panes = useSearchPanesStore((s) => s.panes)
  const close = useSearchPanesStore((s) => s.close)
  if (panes.length === 0) return null
  return (
    <div
      data-testid="search-panes"
      onKeyDown={(e) => { if (e.key === 'Escape') close(panes[panes.length - 1].id) }}
      className="fixed inset-0 z-40 flex md:static md:inset-auto md:z-auto md:gap-2 md:shrink-0 bg-white dark:bg-[#1e1e1e] md:bg-transparent md:dark:bg-transparent">
      {panes.map((p) => (
        <SearchPane key={p.id} pane={p} />
      ))}
    </div>
  )
}
