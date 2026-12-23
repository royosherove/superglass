import type { ThreeEvent } from '@react-three/fiber'
import { toast } from '../../commands/context'
import { layerById } from '../../model/layers'
import { sheetBoxKept } from '../../model/layerSheet'
import type { ID } from '../../model/types'
import { docOnStage } from '../../store/docOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate, screenToPlane } from '../bridge'
import { beginHandleDrag, cancelHandleDrag } from '../handles/drag'
import { pixelScale, snapStep } from '../handles/pointer'
import { givePx } from '../layerRaise/give'
import { layerSheet } from '../stage/sheets/sheetBox'
import { sideIsBeyond } from './sideBeyond'
import { sideGives } from './sideGive'
import { sideAxis } from './sides'
import type { Side } from './sides'
import { boxToWrite, holdSideOf, sideDragged } from './sideStop'
import { lockedSheetSays, sheetBeyondSays } from './sizeRefusals'

/**
 * A drag of a side of the sheet of the layer in hand, in the 3D view, sizes that sheet: the side follows the
 * pointer across the plane in steps of the grid and the layer keeps the box of its sheet (model/layerSheet.ts).
 * The side stops where the shapes of the layer are, with the margin of a kept sheet around them, and on a sheet with
 * an outline of its own where a shape would pass the rim (./sideStop.ts), and
 * gives a little there (./sideGive.ts); it goes no further out than a file can say. The first drag of a sheet
 * that was worked out from its shapes writes the whole box.
 *
 * The whole drag is one step of Undo, and a drag that ends where it began is none. Escape puts the sheet back.
 * A press that is let go where it went down is a click on empty space: it clears the selection and lets a picked
 * loop go, as a click beside the sheet does.
 * The sheet of a locked layer is not sized: a press on its side says so and is the stage's, and a drag ends, with
 * what it sized until then, the moment its layer is locked.
 * With Shift, Alt, Ctrl or Cmd held the press is not the side's: Cmd or Ctrl and a drag there draws the selection box.
 */

/** The id of the handle that a side is while it is under the pointer or in a hand (handles/handleStore.ts). */
export function sideHandleId(layerId: ID, side: Side): string {
  return `layer-side:${layerId}:${side}`
}

/**
 * Takes a side of the sheet of a layer in hand from its pointer-down event; `cursor` is the two-way arrow that
 * the side shows. Returns false, and does nothing, for a press that is not the side's.
 */
export function beginSideDrag(e: ThreeEvent<PointerEvent>, layerId: ID, side: Side, cursor: string): boolean {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false
  const layer = layerById(useDoc.getState().doc, layerId)
  if (!layer) return false
  if (layer.locked) {
    if (e.button === 0) toast(lockedSheetSays(layer))
    return false
  }
  const drawn = docOnStage(useDoc.getState().doc)
  const hold = holdSideOf(drawn, layerId, layerSheet(drawn, layerId), side)
  const before = sheetBoxKept(layer)
  const axis = sideAxis(side)
  const at = { x: e.point.x, y: e.point.y, z: e.point.z }
  let told = false
  return beginHandleDrag(e, {
    handleId: sideHandleId(layerId, side),
    gesture: 'layerSize',
    cursor,
    update: (input) => {
      if (!hold) {
        if (!told) toast(sheetBeyondSays(layer))
        told = true
        return
      }
      const now = layerById(useDoc.getState().doc, layerId)
      if (now?.locked) {
        // Locked by another hand meanwhile: the step is closed with what was sized until then, and the side is let go.
        toast(lockedSheetSays(now))
        useDoc.getState().commit()
        cancelHandleDrag()
        return
      }
      const place = screenToPlane(input.clientX, input.clientY, at.y)
      const travel = place ? place[axis] - at[axis] : Number.NaN
      // A pointer with no place on the plane that is a number moves nothing: the side waits where it is.
      if (!Number.isFinite(travel)) return
      const { rect, moved, past } = sideDragged(hold, travel, snapStep(input.mod))
      // Back where it stood, the layer keeps what it kept at the press: a sheet that was worked out is worked out again.
      const box = moved ? boxToWrite(rect) : before
      // What a file cannot say is not written: the side waits, and the status bar says why.
      sideIsBeyond(moved && !box)
      if (moved && !box) return
      useDoc.getState().keepLayerSheetBox([layerId], box)
      const scale = pixelScale(at)
      sideGives(layerId, side, givePx(past / scale) * scale)
      invalidate()
    },
    done: () => {
      sideIsBeyond(false)
      sideGives(layerId, side, 0)
      invalidate()
    },
    tap: () => useUI.getState().clearSelection(),
  })
}
