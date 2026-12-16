import { currentDoc, toast } from '../../commands/context'
import { fromAboveStaysSays, openSpreadForRaise, staysDown } from '../../commands/defs/layerRaise'
import type { SpreadOpening } from '../../commands/defs/layerRaise'
import { roomShownAs } from '../../model/layerRoom'
import { layerElevation } from '../../model/layers'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { hideLayersAsPerson } from '../../remote/viewReach'
import { useUI } from '../../store/uiStore'
import { invalidate, screenToVertical } from '../bridge'
import { CLICK_SLOP } from '../stage/sheets/tabHit'
import { atTheTop, goesToTheTop } from './atTheTop'
import { looksDownTheStack } from './fromAbove'

/**
 * A drag of a layer's name in the 3D view raises that layer: it follows the pointer up the screen with every
 * layer above it, and comes down again no lower than where the drawing has it. The drag lays the room under the
 * layer that "Raise layer" and "Let layer down" lay (commands/defs/layerRaise.ts) and keeps nothing after the
 * letting go: a way of looking, no part of the drawing, of Undo or of a file.
 *
 * Where the layers lie together (a Spread of 0) no room would show, so the drag first spreads them apart
 * (`openSpreadForRaise`). That is a change of the drawing: one step of Undo for the whole drag, and Undo of
 * that step puts the whole drag back. The opening itself lifts every layer that stands over the ground layer:
 * such a layer waits where the opening put it until the pointer has gone as far, and follows it from there.
 *
 * Let go at the top of the stage (atTheTop.ts), the drag raises nothing: the layer and the layers above it that
 * are on the stage are hidden in this window, as "Hide layer here" hides, and no room is left under it.
 *
 * Escape, a pointer that is cancelled and a window that loses the focus put back what the drag changed. Another
 * drawing that comes onto the stage ends the drag: nothing is put back, laid, hidden or said in that drawing.
 */

/** What the drag reads of the press on a name. */
export type NamePress = Pick<PointerEvent, 'pointerId' | 'pointerType' | 'button' | 'clientX' | 'clientY' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>

/** A raise under way: what to reckon from, and what to put back. */
interface Raise {
  /**
   * The height on the stage from which the travel of the pointer counts: the one that was under the pointer at
   * the press and, where the drag opened the Spread, as much higher as the opening lifted the layer.
   */
  from: number
  /** The room under the layer at the press. */
  room: number
  /** The Spread that the drag opened as it began; null where the layers stood apart. */
  opened: SpreadOpening | null
}

/** Where the pointer of the drag under way is on the page, in client pixels. */
let pointer: { x: number; y: number } | null = null
/** How far down the page the name of that drag was pressed, in client pixels. */
let pressedY = 0

/** Where the pointer of a drag of a layer's name is on the page now, or null while no layer is dragged: the name follows it across the page (stage/sheets/NameTab.tsx). */
export function layerDragPointer(): { x: number; y: number } | null {
  return pointer
}

/** Whether the name of the drag under way is held at the top of the stage: let go now, its layer is hidden in this window (atTheTop.ts). */
export function layerDragAtTheTop(): boolean {
  return pointer !== null && atTheTop(pointer.y, pressedY)
}

/** The sentence of a view from above is said once for a page: a second drag there needs no second telling. */
let saidFromAbove = false

/** A raise as it begins, or null where nothing can be raised, with the reason said. */
function begin(down: NamePress, layerId: ID, at: { x: number; z: number }): Raise | null {
  const stays = staysDown(layerId)
  if (stays !== null) {
    toast(stays)
    return null
  }
  if (looksDownTheStack()) {
    if (!saidFromAbove) toast(fromAboveStaysSays())
    saidFromAbove = true
    return null
  }
  const from = screenToVertical(down.clientX, down.clientY, at.x, at.z)
  if (from === null) return null
  const ui = useUI.getState()
  ui.setActiveLayer(layerId)
  ui.setGesture('layerRaise')
  const room = useDoc.getState().layerGaps()[layerId] ?? 0
  const lay = layerElevation(currentDoc(), layerId)
  const opened = openSpreadForRaise(layerId)
  return { from: from + layerElevation(currentDoc(), layerId) - lay, room, opened }
}

/**
 * Follows a press of the main mouse button on a layer's name, from its pointer-down event to the end. Until the
 * pointer has gone further than a click may, nothing is done; from then on the press is the drag, unless
 * `held` says that the press had become a hold first. `at` is the point of the name that was pressed: the
 * heights are read on the upright line through it.
 *
 * Returns a function that says whether the press became a drag: such a press is no click.
 */
export function followLayerDrag(down: NamePress, layerId: ID, at: { x: number; z: number }, held: () => boolean): () => boolean {
  if (down.pointerType !== 'mouse' || down.button !== 0 || down.shiftKey || down.altKey || down.ctrlKey || down.metaKey) return () => false
  let dragged = false
  let raise: Raise | null = null
  /** True once the drag has ended. Another drawing can end it inside the first write of its own beginning. */
  let over = false

  const move = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    if (!dragged) {
      // A press that became a hold stays one, and a click may slip a little.
      if (held()) return stop()
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= CLICK_SLOP) return
      dragged = true
      raise = begin(down, layerId, at)
      // Ended while it began: what the beginning set is taken down, and nothing is laid in the drawing that opened.
      if (over) return end()
    }
    if (!raise) return stop()
    pointer = { x: e.clientX, y: e.clientY }
    pressedY = down.clientY
    // The stage draws when it is asked to: a move to the side lays no room, and the name follows it all the same.
    invalidate()
    const now = screenToVertical(e.clientX, e.clientY, at.x, at.z)
    if (now === null) return
    // Where the drag opened the Spread the layer goes no lower than the opening put it.
    const travel = raise.opened ? Math.max(0, now - raise.from) : now - raise.from
    // The store holds the room between none and its most, and writes nothing where it stands so already.
    useDoc.getState().setLayerGap(layerId, raise.room + roomShownAs(travel, currentDoc().settings.layerSpacing))
  }
  const end = () => {
    over = true
    stop()
    pointer = null
    if (raise) useUI.getState().setGesture(null)
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    if (layerDragAtTheTop()) return hide()
    const opened = raise?.opened
    end()
    opened?.stands()
  }
  const hide = () => {
    const goes = goesToTheTop(currentDoc(), layerId)
    // A hidden layer holds no room, so that it comes back where the drawing has it; a Spread that the drag opened closes as at Escape.
    useDoc.getState().setLayerGap(layerId, 0)
    raise?.opened?.putBack()
    end()
    hideLayersAsPerson(goes)
  }
  const putBack = () => {
    if (raise) useDoc.getState().setLayerGap(layerId, raise.room)
    // The drawing as it was at the press, with the room that was just laid back.
    raise?.opened?.putBack()
    end()
  }
  const lost = (e: PointerEvent) => {
    if (e.pointerId === down.pointerId) putBack()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !raise) return
    // Escape belongs to the drag: it must not also put a tool down or clear the selection.
    e.preventDefault()
    e.stopPropagation()
    putBack()
  }
  const stop = () => {
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', lost, true)
    window.removeEventListener('blur', putBack)
    window.removeEventListener('keydown', key, true)
    offDoc()
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', lost, true)
  window.addEventListener('blur', putBack)
  window.addEventListener('keydown', key, true)
  const offDoc = useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id) end()
  })
  return () => dragged
}
