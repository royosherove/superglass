/**
 * What a key does on a row of a table whose rows fold: Simulate's table "Shapes" (Shapes.tsx) and the table of
 * an added view (src/ui/factory/added/parts.tsx) both ask here, so a key means the same in both. Pure: it reads
 * the key, the listed rows and the place of the row with the keyboard; no event, no page, no store, no React.
 *
 * It is not the walk of a list of tiles (src/ui/rail/library.ts: there an arrow goes round at the ends and left
 * and right step sideways among tiles), not `gridMove` (src/ui/kit/gridMove.ts: one grid of cells, nothing
 * folds) and not the keys of Observe's rows (src/ui/factory/observe/dock/Rows.tsx: they act on the picked row
 * and leave the page keys to the browser). Here an arrow stops at the ends, left and right fold, unfold and go
 * to the row above, and Home, End, Enter and Space are of the rule.
 *
 * The answer is one of three things to do, told apart by `does`, or null for a key that is not the table's: the
 * table then leaves the event alone. A place to go to is not held to the ends: each table holds it between its
 * first and its last row where it moves the keyboard.
 */

/** What the rule reads of a row: a row of Simulate's table and a row of an added view both have it. */
export interface FoldRow {
  id: string
  /** How many rows are listed under it. */
  holds: number
  /** The row it is listed under; null for none. */
  under: string | null
}

export type FoldRowAnswer =
  /** Go to this place among the listed rows; the place of the row itself where the key goes nowhere. */
  | { does: 'go'; to: number }
  /** Unfold this row (`open`), or fold it. */
  | { does: 'fold'; open: boolean }
  /** Choose this row. */
  | { does: 'choose' }

const go = (to: number): FoldRowAnswer => ({ does: 'go', to })

/**
 * What `key` does on the row at the place `at` of `listed`, the rows that are on the screen. `unfolded`: that row
 * holds rows and they are listed under it now. `page`: how many rows Page down and Page up go; a table that hands
 * none takes no page key.
 */
export function keyOnFoldRow(key: string, listed: readonly FoldRow[], at: number, unfolded: boolean, page?: number): FoldRowAnswer | null {
  const row = listed[at]
  switch (key) {
    case 'ArrowDown':
      return go(at + 1)
    case 'ArrowUp':
      return go(at - 1)
    case 'PageDown':
      return page === undefined ? null : go(at + page)
    case 'PageUp':
      return page === undefined ? null : go(at - page)
    case 'Home':
      return go(0)
    case 'End':
      return go(listed.length - 1)
    case 'ArrowRight':
      // Unfolds; on a row that is unfolded, goes to the first row inside it.
      if (row.holds > 0) return unfolded ? go(at + 1) : { does: 'fold', open: true }
      return go(at)
    case 'ArrowLeft':
      // Folds; on a row with nothing unfolded, goes to the row it is listed under.
      if (unfolded) return { does: 'fold', open: false }
      return go(row.under === null ? at : listed.findIndex((one) => one.id === row.under))
    case 'Enter':
    case ' ':
      return { does: 'choose' }
    default:
      return null
  }
}
