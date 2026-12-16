import type { ID } from '../../model/types'

/**
 * How far the sheet of a layer stands under its place while its name is pulled lower than the layer can go
 * (./give.ts says how far). The drag says it here at each move of its pointer (./drag.ts); the sheet reads it in
 * each frame, and so does the grid that lies on that sheet (../stage/sheets/LayerSheet.tsx, ../LayerSheets.tsx).
 * A way of looking for the length of a drag: no part of the drawing, of a store or of a file.
 */
let given: { layerId: ID; units: number } | null = null

/** The sheet of this layer stands that many units of the stage under its place from the next frame on; 0 puts it back. */
export function sheetGives(layerId: ID, units: number): void {
  given = units > 0 ? { layerId, units } : null
}

/** How far the sheet of this layer stands under its place now, in units of the stage: 0 while it does not give. */
export function sheetGive(layerId: ID): number {
  return given?.layerId === layerId ? given.units : 0
}
