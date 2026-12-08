import { create } from 'zustand'
import type { ID, InsidePlace, Vec3 } from '../../model/types'
import type { EndName } from '../../ui/inside/ends'
import type { Facing } from './rimFacing'

/**
 * What the pointer is doing with the rim arrows of an open diagram. View state, outside React: the drag of an
 * arrow, taken by its line or by its name, runs on window listeners (`rimDrag.ts`), whatever is mounted meanwhile.
 */
export interface RimDragState {
  /** The rim arrow that is dragged: its end at its shape is in the hand, whichever part of it was taken. */
  key: string
  end: EndName
  /** The shape the way would be said at if it were let go now; null over nothing that takes it. */
  overId: ID | null
  /** The place on that shape's outline where the arrow's end would stand; null over the shape's middle, where the app chooses. */
  at: InsidePlace | null
  /** AI factory: the shape under the pointer takes no part in a run, so it takes no drop. */
  refusedId: ID | null
  /** The pointer on the sheet the arrow stands at, for the line that follows it over nothing and for the end in hand. */
  point: Vec3 | null
}

export interface RimState {
  /** The rim arrow whose plate the pointer is on. */
  hovered: string | null
  drag: RimDragState | null
  /**
   * The arrows that move a selected shape whose head lies on the name or the ring of a link, by their handles'
   * ids: the link has the press there, and the arrow is drawn faint so that the eye is told (handles/Arrow.tsx).
   */
  faint: readonly string[]
  /** The sides of a shape that face the camera, as chosen when the view last came to rest; null seen from above (`rimFacing.ts`). An arrow nobody placed keeps to them. */
  facing: Facing | null
}

/** How strongly such an arrow is drawn: enough to be found, too little to be taken for what a press there reaches. */
export const FAINT_ARROW = 0.3

export const useRim = create<RimState>()(() => ({ hovered: null, drag: null, faint: [], facing: null }))
