import { revealNodes } from '../../../commands/context'
import { landingAt } from '../../../commands/dropRoom'
import { inFactory } from '../../../commands/interface'
import { useUI } from '../../../store/uiStore'
import { staysArmed } from '../armed'
import { placeShape, sayNoSpot } from '../create'
import type { Gesture } from '../gesture'
import type { PointerSample, PressInfo } from '../pointer'
import { isOverStage } from '../stage'

/**
 * Drops the shape the place tool is armed with where the pointer is, provided that is on the stage
 * (a press that wanders off onto a panel drops nothing). Shift keeps the tool armed for another, and so does a
 * shape that was armed to stay (armed.ts: its tile was clicked with Shift held).
 *
 * In AI factory the drop ends as a drop by the Enter key does (`finish` of commands/place.ts): the shape is seen,
 * with the field its name is typed in. The room beside a shape that stands at the stage's edge is out of sight,
 * and a point clicked at the edge leaves part of the shape there: the view follows by the commands' one door
 * (`revealNodes`: the least move, and none where the shape is in view). Basic is as it always was.
 */
export function dropArmedShape(p: PointerSample): void {
  const ui = useUI.getState()
  if (ui.tool !== 'place' || !ui.placing || !isOverStage(p.clientX, p.clientY)) return
  // Where its ghost stands: in AI factory a click on a shape lands beside it, not on top of it (`landingAt`).
  const at = landingAt(ui.placing, ui.activeLayerId, p.clientX, p.clientY, p.mods)
  if (!at) {
    sayNoSpot(p.clientX, p.clientY, ui.activeLayerId)
    return
  }
  const landed = placeShape(ui.placing, at, p.mods.shift || staysArmed(ui.placing))
  if (landed && inFactory()) revealNodes([landed])
}

/**
 * Press on the stage with the place tool: the shape lands where the pointer is released, so a press can still
 * be nudged into position before letting go. The controller keeps the ghost under the pointer meanwhile.
 */
export function createPlaceGesture(press: PressInfo): Gesture {
  return {
    pointerId: press.pointerId,
    ownsCamera: true,
    dragging: false,
    pending: false,
    move() {},
    release(p) {
      dropArmedShape(p)
      return 'done'
    },
    cancel() {},
    interrupt() {},
  }
}
