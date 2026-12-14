// Find a word or phrase in a text and cut the text into pieces, so a reader
// can paint the hits. Case does not matter. Pure, no React.

export interface Piece {
  text: string
  /** Set on a hit: its number among all hits of the whole document. */
  hit?: number
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Cuts `text` at every hit of `term`. `start` is the number the first hit
 *  of this text gets, so hits count on across several texts. */
export function splitByHits(text: string, term: string, start = 0): { pieces: Piece[]; count: number } {
  const t = term.trim()
  if (!t || !text) return { pieces: text ? [{ text }] : [], count: 0 }
  const re = new RegExp(escapeRegExp(t), 'gi')
  const pieces: Piece[] = []
  let last = 0
  let n = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) { re.lastIndex++; continue }
    if (m.index > last) pieces.push({ text: text.slice(last, m.index) })
    pieces.push({ text: m[0], hit: start + n })
    n++
    last = m.index + m[0].length
  }
  if (last < text.length) pieces.push({ text: text.slice(last) })
  return { pieces, count: n }
}

/** The hit to jump to: one step forward or back, wrapping round the ends. */
export function stepHit(current: number, count: number, dir: 1 | -1): number {
  if (count <= 0) return 0
  return (current + dir + count) % count
}
