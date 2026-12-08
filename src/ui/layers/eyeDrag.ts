import { pruneSelection } from '../../commands/context'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { beginEyeDrag, crossEye, panelOrder } from './layerMath'
import type { EyeDrag } from './layerMath'
import { noteShownAlone } from './ticks'

/**
 * The eye column as an image editor's: press on an eye and drag down or up across other rows, and every row
 * the pointer crosses takes the state the first one took. The whole drag is one undo step.
 *
 * A press that never leaves its own row is an ordinary click and is left to the eye's `onClick`. Escape, a lost
 * pointer or a window that loses focus take the drag back.
 */

/** Rows mark themselves with this attribute (its value is the layer id). */
const ROW = '[data-layer-row]'

/** True from the end of a drag until the click the browser may send to the eye it ended on has been answered. */
let justDragged = false

/** For the eye's `onClick`: true when that click is only the end of a drag, which has done its work already. */
export function eyeClickWasDrag(): boolean {
  const was = justDragged
  justDragged = false
  return was
}

/** Call from the `pointerdown` of a row's eye. */
export function followEyeDrag(e: PointerEvent, id: ID): void {
  // Alt-click shows the layer alone; that is not the start of a drag.
  if (e.button !== 0 || e.altKey) return
  justDragged = false
  const pointerId = e.pointerId
  // The row is read at the height of the pointer, in the column the press began in: a pointer that drifts off the
  // eyes sideways is still dragging down them.
  const x = e.clientX
  let drag: EyeDrag | null = null

  const rowAt = (y: number): ID | null => document.elementFromPoint(x, y)?.closest(ROW)?.getAttribute('data-layer-row') ?? null

  const finish = () => {
    window.removeEventListener('pointermove', onMove, true)
    window.removeEventListener('pointerup', onUp, true)
    window.removeEventListener('pointercancel', onLost, true)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('blur', onBlur)
  }

  const takeBack = () => {
    finish()
    if (drag) useDoc.getState().cancel()
  }

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    const over = rowAt(ev.clientY)
    if (over === null) return
    const { layers } = useDoc.getState().doc
    if (!drag) {
      if (over === id) return
      const begun = beginEyeDrag(layers, id)
      if (!begun || useDoc.getState().inGesture()) {
        finish()
        return
      }
      // Showing or hiding by hand ends "show only": what was remembered no longer describes "before".
      const ui = useUI.getState()
      if (ui.soloRestore) ui.setSoloRestore(null)
      noteShownAlone(null)
      useDoc.getState().begin()
      drag = begun
    }
    // The first row is set with the second: until the pointer has left it, the press is still a click.
    const next = crossEye(
      panelOrder(layers).map((l) => l.id),
      drag,
      over,
    )
    if (next === drag) return
    drag = next
    const { rows, visible } = next
    useDoc.getState().apply((draft) => {
      for (const layer of draft.layers) if (rows.includes(layer.id)) layer.visible = visible
    })
  }

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    finish()
    if (!drag) return
    useDoc.getState().commit()
    // What went out of sight is let go, as when one eye is clicked.
    pruneSelection()
    // The click that follows a release on the first eye is not another press of it.
    justDragged = true
    window.setTimeout(() => {
      justDragged = false
    }, 0)
  }

  const onLost = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) takeBack()
  }

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !drag) return
    // Escape belongs to the drag: it must not also cancel a tool or clear the selection.
    ev.preventDefault()
    ev.stopPropagation()
    takeBack()
  }

  const onBlur = () => takeBack()

  window.addEventListener('pointermove', onMove, true)
  window.addEventListener('pointerup', onUp, true)
  window.addEventListener('pointercancel', onLost, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('blur', onBlur)
}
