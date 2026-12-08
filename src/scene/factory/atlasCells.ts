/**
 * Which cell of the work's atlas each glyph and each number is printed in (`itemMeshes.ts`). Pure bookkeeping,
 * no canvas: the atlas paints what this tells it to.
 *
 * A cell is given to what is asked for first. When all are taken, the one that has gone longest without being
 * asked for is printed over, and never one that was asked for in the frame being written: a sprite staged
 * earlier in that frame keeps what it shows. A frame that needs more marks at once than there are cells shows
 * the spare for the ones that found no room, and that only for as long as it lasts.
 */
export interface CellBook {
  /** Starts a frame: whatever is asked for from now on is on the stage together. */
  begin: () => void
  /** The cell a key is printed in; it is painted first when it has none. */
  cellOf: (key: string) => number
  /** Every key that has a cell now, with its cell: for painting everything again. */
  each: (visit: (key: string, cell: number) => void) => void
}

/**
 * `cells`: how many the atlas has. `paint(key, cell)`: prints a key in a cell. `spare`: the key printed in the
 * first cell, shown for what finds no cell of its own.
 */
export function createCellBook(cells: number, paint: (key: string, cell: number) => void, spare: string): CellBook {
  const keys: string[] = [spare]
  const byKey = new Map<string, number>([[spare, 0]])
  /** The frame each cell was last asked for in. */
  const askedIn = new Int32Array(Math.max(1, cells))
  let frame = 1
  paint(spare, 0)

  return {
    begin() {
      frame++
    },
    cellOf(key) {
      let cell = byKey.get(key)
      if (cell === undefined) {
        if (keys.length < cells) {
          cell = keys.length
        } else {
          // Full: over the one that has gone unasked the longest, as long as this frame does not show it.
          let oldest = -1
          for (let i = 1; i < cells; i++) if (askedIn[i] !== frame && (oldest < 0 || askedIn[i] < askedIn[oldest])) oldest = i
          if (oldest < 0) return 0
          byKey.delete(keys[oldest])
          cell = oldest
        }
        keys[cell] = key
        byKey.set(key, cell)
        paint(key, cell)
      }
      askedIn[cell] = frame
      return cell
    },
    each(visit) {
      for (const [key, cell] of byKey) visit(key, cell)
    },
  }
}
