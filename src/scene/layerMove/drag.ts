import { currentDoc, toast } from '../../commands/context'
import { snap } from '../../model/geometry'
import { layerDistanceRefusal, layerMoveRefusal, layerMoveSet, moveLayer, stayedSays } from '../../model/layerMove'
import { tidy } from '../../model/lineUp'
import type { ID, Vec2, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate, screenToPlane } from '../bridge'
import { snapStep } from '../handles/pointer'
import type { NamePress } from '../layerRaise/drag'
import { followNameDrag } from '../layerRaise/nameDragFollow'
import { shapesMoved } from '../shapesMoved'
import { sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { CLICK_SLOP } from '../stage/sheets/tabHit'

/**
 * A drag of a layer's name in the 3D view moves that layer across its plane: its shapes follow the pointer in
 * steps of the grid, in every phase, with the bend points between them, and so does the box that the layer keeps
 * of its sheet (model/layerMove.ts). A sheet that is worked out from its shapes goes with them; a layer with no
 * shape moves by its box, as large as its sheet is drawn. The name stays under the pointer. The layer stops where
 * the world ends, and stays where the pointer has no place on the plane that is a number, which is said once.
 *
 * The whole drag is one step of Undo, and a drag that ends where it began is none: nothing is written. Escape, a pointer that is cancelled and a window that loses the focus put
 * the layer back. Another drawing that comes onto the stage ends the drag: nothing is written in that drawing.
 *
 * With Shift held at the press the same drag raises the layer instead (../layerRaise/drag.ts).
 */

/** A move under way. */
interface Move {
  /** How many locked shapes of the layer stay. */
  stayed: number
  /** How far the layer has gone since the press: whole steps of the grid, less where the world ends. */
  gone: Vec2
  /** Whether this drag has said that the pointer's place is no number. */
  told: boolean
}

/** How far the pointer of the move under way has gone on the plane of the pressed name since the press. */
let travel: Vec2 | null = null

/** How far the pointer of a move of a layer has gone on the plane, or null while no layer is moved: the name goes as far (stage/sheets/NameTab.tsx). */
export function layerMoveTravel(): Vec2 | null {
  return travel
}

/** A move as it begins, or null where the layer cannot be moved, with the reason said. */
function begin(layerId: ID): Move | null {
  const doc = currentDoc()
  const refusal = layerMoveRefusal(doc, layerId)
  if (refusal !== null) {
    toast(refusal)
    return null
  }
  const ui = useUI.getState()
  ui.setActiveLayer(layerId)
  ui.setGesture('layerMove')
  useDoc.getState().begin()
  return { stayed: layerMoveSet(doc, layerId).stayed, gone: { x: 0, z: 0 }, told: false }
}

/**
 * Follows a press of the main mouse button on a layer's name with no key held, from its pointer-down event to
 * the end. Until the pointer has gone further than a click may, nothing is done; from then on the press is the
 * move, unless `held` says that the press had become a hold first. `at` is the point of the name that was
 * pressed: the travel is read on the level plane through it.
 *
 * Returns a function that says whether the press became a move: such a press is no click.
 */
export function followLayerMove(down: NamePress, layerId: ID, at: Vec3, held: () => boolean): () => boolean {
  if (down.pointerType !== 'mouse' || down.button !== 0 || down.shiftKey || down.altKey || down.ctrlKey || down.metaKey) return () => false
  let dragged = false
  let move: Move | null = null

  const follow = (e: PointerEvent) => {
    if (!dragged) {
      // A press that became a hold stays one, and a click may slip a little.
      if (held()) return stop()
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= CLICK_SLOP) return
      dragged = true
      move = begin(layerId)
    }
    if (!move) return stop()
    const now = screenToPlane(e.clientX, e.clientY, at.y)
    if (now === null) return
    const reached = { x: now.x - at.x, z: now.z - at.z }
    const refusal = layerDistanceRefusal(reached)
    if (refusal !== null) {
      if (!move.told) toast(refusal)
      move.told = true
      return
    }
    travel = reached
    // The stage draws when it is asked to: the name follows a pointer that has not yet gone a step of the grid.
    invalidate()
    const step = snapStep(false)
    const by = { x: snap(travel.x, step) - move.gone.x, z: snap(travel.z, step) - move.gone.z }
    if (by.x === 0 && by.z === 0) return
    const own = sheetsFitOwnShapes()
    let went: Readonly<Vec2> = { x: 0, z: 0 }
    shapesMoved.step((draft) => void (went = moveLayer(draft, layerId, by, own)))
    move.gone = { x: tidy(move.gone.x + went.x), z: tidy(move.gone.z + went.z) }
  }
  const end = () => {
    stop()
    travel = null
    shapesMoved.end()
    invalidate()
    if (move) useUI.getState().setGesture(null)
  }
  const letGo = () => {
    end()
    if (!move) return
    // A drag that ends where it began wrote nothing: the box that its first step gave a layer with no shape goes too.
    if (move.gone.x === 0 && move.gone.z === 0) return useDoc.getState().cancel()
    useDoc.getState().commit()
    if (move.stayed > 0) toast(stayedSays(move.stayed))
  }
  const putBack = () => {
    end()
    if (move) useDoc.getState().cancel()
  }
  // Escape is the move's once it has begun. Where another drawing comes the store closes the open step itself: the move only lets go.
  const stop = followNameDrag(down.pointerId, { moved: follow, letGo, putBack, escapes: () => move !== null, drawingWent: end })
  return () => dragged
}
