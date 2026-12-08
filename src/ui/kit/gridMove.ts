/** Arrow-key movement in a grid of cells laid out row by row. Pure: no DOM access. */

/**
 * Where `key` takes the keyboard from cell `from` in a grid with `columns` cells per row, or -1 when the key
 * does not move (not a movement key, or nothing usable in that direction). `enabled[i]` says whether cell `i`
 * can be focused; disabled cells are stepped over.
 *
 * ← / → walk the cells in reading order and carry on into the previous / next row. ↑ / ↓ stay in the column;
 * ↓ from the row above a short last row lands on that row's last cell. Home / End go to the ends of the row,
 * or, with `whole` (Ctrl / ⌘ held), to the first and last cell of the grid.
 */
export function gridMove(key: string, from: number, enabled: boolean[], columns: number, whole = false): number {
  const count = enabled.length
  const cols = Math.max(1, Math.floor(columns))
  if (from < 0 || from >= count) return -1
  /** The first usable cell at or after `start`, stepping by `step`, while `inside` holds. */
  const scan = (start: number, step: number, inside: (i: number) => boolean): number => {
    for (let i = start; i >= 0 && i < count && inside(i); i += step) if (enabled[i]) return i
    return -1
  }
  const anywhere = () => true
  const rowStart = from - (from % cols)
  const rowEnd = Math.min(rowStart + cols, count) - 1
  switch (key) {
    case 'ArrowRight':
      return scan(from + 1, 1, anywhere)
    case 'ArrowLeft':
      return scan(from - 1, -1, anywhere)
    case 'ArrowDown': {
      const below = scan(from + cols, cols, anywhere)
      if (below >= 0) return below
      // The last row is shorter than this column: go to its last cell instead of nowhere.
      const lastRowStart = count - 1 - ((count - 1) % cols)
      return lastRowStart > rowStart ? scan(count - 1, -1, (i) => i >= lastRowStart) : -1
    }
    case 'ArrowUp':
      return scan(from - cols, -cols, anywhere)
    case 'Home':
      return whole ? scan(0, 1, (i) => i < from) : scan(rowStart, 1, (i) => i < from)
    case 'End':
      return whole ? scan(count - 1, -1, (i) => i > from) : scan(rowEnd, -1, (i) => i > from)
    default:
      return -1
  }
}
