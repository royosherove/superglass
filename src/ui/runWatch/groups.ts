import { WATCH_GROUPS } from '../../factory/words/watch'
import type { RowId, WatchRow } from './rows'

/** A group of the watch window: its quiet name and the rows under it, in the list's order. */
export interface WatchGroup {
  id: keyof typeof WATCH_GROUPS
  name: string
  rows: WatchRow[]
}

/** Which rows of the list (./rows.ts) stand under which name, in the window's order. */
const HOLDS: ReadonlyArray<{ id: WatchGroup['id']; rows: readonly RowId[] }> = [
  { id: 'shape', rows: ['now'] },
  { id: 'work', rows: ['visit', 'spent'] },
  { id: 'next', rows: ['next', 'then'] },
  { id: 'run', rows: ['run'] },
]

/**
 * The list of a stop as the watch window shows it: EVERY row, each under the name of what it is about. It picks,
 * it words nothing: no word the list lacks but the four names. A group with no row is not there.
 */
export function watchGroups(rows: readonly WatchRow[]): WatchGroup[] {
  return HOLDS.map(({ id, rows: held }) => ({ id, name: WATCH_GROUPS[id], rows: rows.filter((row) => held.includes(row.id)) })).filter((group) => group.rows.length > 0)
}
