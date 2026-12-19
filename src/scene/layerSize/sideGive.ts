import type { ID } from '../../model/types'
import type { Side } from './sides'

/**
 * How far a side of a layer's sheet stands inside its stop while a hand pulls it nearer to the shapes than it
 * goes: the side comes after the pointer a little and stops, so that the hand feels the stop (../layerRaise/give.ts
 * is the curve). The drag says it here at each move of its pointer (./sideDrag.ts); the side reads it in each frame
 * (./SheetSides.tsx). A way of looking for the length of a drag: no part of the drawing, of a store or of a file.
 */
let given: { layerId: ID; side: Side; units: number } | null = null

/** That side of the sheet of this layer stands so many units of the stage inside its stop from the next frame on; 0 puts it back. */
export function sideGives(layerId: ID, side: Side, units: number): void {
  given = units > 0 ? { layerId, side, units } : null
}

/** How far that side stands inside its stop now, in units of the stage: 0 while it does not give. */
export function sideGive(layerId: ID, side: Side): number {
  return given?.layerId === layerId && given.side === side ? given.units : 0
}
