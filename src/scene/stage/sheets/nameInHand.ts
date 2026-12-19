import type { ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import type { NameColumn } from './namePlate'

/**
 * A layer that is dragged by its name follows the pointer, up the stage with Shift held (../../layerRaise/drag.ts)
 * and across its plane without (../../layerMove/drag.ts), and its name stays with it:
 * for the length of the drag the name hangs on its sheet where it hung in the last frame before the drag began,
 * from the same box, at the same place in its column and as far along its edge. Raised, it rides with its sheet, and
 * along its own line it keeps the point that was pressed under the pointer; moved, it goes as far across the plane
 * as the pointer has gone. Every other name, and every name while none is dragged, hangs as the view has it (namePlate.ts,
 * tabSlide.ts).
 */

/** Where a name hangs on its sheet: its place among the names of its plane, and how far along its edge it has slid. */
export interface Hang {
  column: NameColumn
  slide: number
  /** How far along the line of the name its last press was, in the plate's own units; absent until it is pressed. */
  pressed?: number
}

let dragged: ID | null = null

// The drag takes its layer in hand and then says that it has begun: the layer in hand at that moment is the
// dragged one. It is kept, because a key may take another layer in hand before the drag ends.
useUI.subscribe((now, was) => {
  if (now.gesture !== was.gesture) dragged = now.gesture === 'layerRaise' || now.gesture === 'layerMove' ? now.activeLayerId : null
})

/** The layer whose name is being dragged now, or null. */
export function nameDragged(): ID | null {
  return dragged
}

/** Keeps where a name hangs in a frame in which it is not dragged: in `kept` itself, from its second frame on. */
export function keepHang(kept: Hang | null, column: NameColumn, slide: number): Hang {
  if (!kept) return { column, slide }
  kept.column = column
  kept.slide = slide
  return kept
}
