import { revealNodes } from '../../commands/context'
import type { ID } from '../../model/types'
import { bridge, stageOnPage } from '../../scene/bridge'
import { freeNow } from '../../scene/stage/freeNow'
import { AT_FIRST_PLACE } from './windowFrame'

/** The air between the bar and the nearest shape under it, in pixels. */
const UNDER_BAR = 12

/**
 * Brings shapes into view WHERE THE BAR DOES NOT COVER THEM, for shapes that came into the drawing and for the
 * shapes of another phase that is shown outside the view "Phases": by the least move (the
 * camera's `fit` with `least`: nothing moves where they are in view already), into the part of the stage that
 * the interface leaves free, less the strip the phases' bar takes at its top. The bar is NOT one of the stage's
 * bars for the automatic framing (`data-stage-bar`): its height changes from phase to phase (the story's line,
 * the selection's row), and a drawing that is framed again at every press would not be seen to grow.
 * Where no bar is drawn at the stage's top (the interface hidden, before a room, the window put away or moved
 * by a person): the app's own least move (`revealNodes`), into the free part whole.
 */
export function bringIntoView(shapes: readonly ID[]): void {
  const stage = stageOnPage()
  const bar = typeof document === 'undefined' ? null : document.querySelector(AT_FIRST_PLACE)
  if (!stage || !bar) {
    revealNodes(shapes)
    return
  }
  const free = freeNow(true) ?? { x: 0, y: 0, width: stage.width, height: stage.height }
  const top = Math.max(free.y, bar.getBoundingClientRect().bottom - stage.toPage(0, 0).y + UNDER_BAR)
  bridge.camera?.fit(shapes, { least: true, into: { ...free, y: top, height: free.y + free.height - top } })
}
