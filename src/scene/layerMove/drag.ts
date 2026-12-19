import { currentDoc, toast } from '../../commands/context'
import { snap } from '../../model/geometry'
import { layerMoveRefusal, layerMoveSet, moveLayerShapes, stayedSays } from '../../model/layerMove'
import type { ID, Vec2, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate, screenToPlane } from '../bridge'
import { snapStep } from '../handles/pointer'
import type { NamePress } from '../layerRaise/drag'
import { shapesMoved } from '../shapesMoved'
import { CLICK_SLOP } from '../stage/sheets/tabHit'

/**
 * A drag of a layer's name in the 3D view moves that layer across its plane: its shapes follow the pointer in
 * steps of the grid, in every phase, with the bend points between them (model/layerMove.ts). The sheet of the
 * layer is worked out from its shapes and so goes with them; the name stays under the pointer.
 *
 * The whole drag is one step of Undo. Escape, a pointer that is cancelled and a window that loses the focus put
 * the layer back. Another drawing that comes onto the stage ends the drag: nothing is written in that drawing.
 *
 * With Shift held at the press the same drag raises the layer instead (../layerRaise/drag.ts).
 */

/** A move under way. */
interface Move {
  /** The shapes that go, and how many locked shapes of the layer stay. */
  goes: ID[]
  stayed: number
  /** How far the shapes have gone since the press: whole steps of the grid. */
  gone: Vec2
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
  return { ...layerMoveSet(doc, layerId), gone: { x: 0, z: 0 } }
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
    if (e.pointerId !== down.pointerId) return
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
    travel = { x: now.x - at.x, z: now.z - at.z }
    // The stage draws when it is asked to: the name follows a pointer that has not yet gone a step of the grid.
    invalidate()
    const step = snapStep(false)
    const to = { x: snap(travel.x, step), z: snap(travel.z, step) }
    const by = { x: to.x - move.gone.x, z: to.z - move.gone.z }
    if (by.x === 0 && by.z === 0) return
    const { goes } = move
    move.gone = to
    shapesMoved.step((draft) => moveLayerShapes(draft, goes, by))
  }
  const end = () => {
    stop()
    travel = null
    shapesMoved.end()
    invalidate()
    if (move) useUI.getState().setGesture(null)
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    const went = move !== null && (move.gone.x !== 0 || move.gone.z !== 0)
    const stayed = move?.stayed ?? 0
    end()
    if (move) useDoc.getState().commit()
    if (went && stayed > 0) toast(stayedSays(stayed))
  }
  const putBack = () => {
    end()
    if (move) useDoc.getState().cancel()
  }
  const lost = (e: PointerEvent) => {
    if (e.pointerId === down.pointerId) putBack()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !move) return
    // Escape belongs to the drag: it must not also put a tool down or clear the selection.
    e.preventDefault()
    e.stopPropagation()
    putBack()
  }
  const stop = () => {
    window.removeEventListener('pointermove', follow, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', lost, true)
    window.removeEventListener('blur', putBack)
    window.removeEventListener('keydown', key, true)
    offDoc()
  }
  window.addEventListener('pointermove', follow, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', lost, true)
  window.addEventListener('blur', putBack)
  window.addEventListener('keydown', key, true)
  // The store closes the open step itself where another drawing comes: the move only lets go.
  const offDoc = useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id) end()
  })
  return () => dragged
}
