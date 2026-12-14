import { currentDoc, toast, untoast } from '../../commands/context'
import { fromAboveStaysSays, spreadOpenedSays, staysDown } from '../../commands/defs/layerRaise'
import { ROOM_FULL_FROM, roomShownAs } from '../../model/layerRoom'
import type { ID } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { beginSpread, endSpread, setSpread } from '../../ui/layers/layerOps'
import { screenToVertical } from '../bridge'
import { CLICK_SLOP } from '../stage/sheets/tabHit'
import { looksDownTheStack } from './fromAbove'

/**
 * A drag of a layer's name in the 3D view raises that layer: it follows the pointer up the screen with every
 * layer above it, and comes down again no lower than where the drawing has it. The drag lays the room under the
 * layer that "Raise layer" and "Let layer down" lay (commands/defs/layerRaise.ts) and keeps nothing after the
 * letting go: a way of looking, no part of the drawing, of Undo or of a file.
 *
 * Where the layers lie together (a Spread of 0) no room would show, so the drag first spreads them apart as
 * the Spread slider would. That is a change of the drawing: one step of Undo for the whole drag, and Undo of
 * that step puts the whole drag back.
 *
 * Escape, a pointer that is cancelled and a window that loses the focus put back what the drag changed.
 */

/** What the drag reads of the press on a name. */
export type NamePress = Pick<PointerEvent, 'pointerId' | 'pointerType' | 'button' | 'clientX' | 'clientY' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>

/** A raise under way: what to reckon from, and what to put back. */
interface Raise {
  /** The height on the stage that was under the pointer at the press. */
  from: number
  /** The room under the layer at the press. */
  room: number
  /** The drag spread the layers apart as it began. */
  opened: boolean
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
  const opened = currentDoc().settings.layerSpacing <= 0
  if (opened) {
    beginSpread()
    setSpread(ROOM_FULL_FROM)
  }
  return { from, room: useDoc.getState().layerGaps()[layerId] ?? 0, opened }
}

/**
 * Undo of the step by which a drag spread the layers apart puts the whole drag back: the layer comes down to the
 * room it had at the press, and the sentence of the letting go is taken down. Redo of that step spreads the
 * layers apart again and raises nothing. Heard until that step is undone or is gone from the history.
 */
function undoPutsBack(layerId: ID, room: number, said: string): void {
  const step = useDoc.getState().past.at(-1)
  if (!step) return
  const forget = useDoc.subscribe((state, before) => {
    if (state.past === before.past) return
    const undone = historyStep() === 'undo' && before.past.at(-1) === step
    if (!undone && state.past.includes(step)) return
    forget()
    if (!undone) return
    state.setLayerGap(layerId, room)
    untoast(said)
  })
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

  const move = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    if (!dragged) {
      // A press that became a hold stays one, and a click may slip a little.
      if (held()) return stop()
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= CLICK_SLOP) return
      dragged = true
      raise = begin(down, layerId, at)
    }
    if (!raise) return stop()
    const now = screenToVertical(e.clientX, e.clientY, at.x, at.z)
    // The store holds the room between none and its most, and writes nothing where it stands so already.
    if (now !== null) useDoc.getState().setLayerGap(layerId, raise.room + roomShownAs(now - raise.from, currentDoc().settings.layerSpacing))
  }
  const end = () => {
    stop()
    if (raise) useUI.getState().setGesture(null)
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    const opened = raise?.opened ? raise : null
    end()
    if (!opened) return
    const steps = useDoc.getState().past
    endSpread()
    const said = spreadOpenedSays(ROOM_FULL_FROM)
    toast(said)
    if (useDoc.getState().past !== steps) undoPutsBack(layerId, opened.room, said)
  }
  const putBack = () => {
    if (raise) useDoc.getState().setLayerGap(layerId, raise.room)
    // The drawing as it was at the press, with the room that was just laid back.
    if (raise?.opened) useDoc.getState().cancel()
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
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', lost, true)
  window.addEventListener('blur', putBack)
  window.addEventListener('keydown', key, true)
  return () => dragged
}
