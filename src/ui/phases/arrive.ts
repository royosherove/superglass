import { revealNodes } from '../../commands/context'
import type { ID } from '../../model/types'
import { bridge, stageOnPage } from '../../scene/bridge'
import { freeNow } from '../../scene/stage/freeNow'
import type { StagePart } from '../../scene/stage/math'
import { AT_FIRST_PLACE } from './windowFrame'

/** The air between the bar and the nearest shape under it, in pixels. */
const UNDER_BAR = 12

/**
 * The part of the stage that shapes are brought into while the phases' window stands at its first place: what
 * the interface leaves free, less the strip the window takes at its top. The window is NOT one of the stage's
 * bars for the automatic framing (`data-stage-bar`): its height changes from phase to phase (the story's line,
 * the selection's row), and a drawing that is framed again at every press would not be seen to grow.
 * Undefined where no window is drawn at the stage's top (the interface hidden, before a room, the window put
 * away or moved by a person): there the free part whole is the room.
 */
function underWindow(): StagePart | undefined {
  const stage = stageOnPage()
  const bar = typeof document === 'undefined' ? null : document.querySelector(AT_FIRST_PLACE)
  if (!stage || !bar) return undefined
  const free = freeNow(true) ?? { x: 0, y: 0, width: stage.width, height: stage.height }
  const top = Math.max(free.y, bar.getBoundingClientRect().bottom - stage.toPage(0, 0).y + UNDER_BAR)
  return { ...free, y: top, height: free.y + free.height - top }
}

/**
 * Brings shapes into view WHERE THE WINDOW DOES NOT COVER THEM, for shapes that came into the drawing and for
 * the shapes of another phase that is shown outside the view "Phases": by the least move (the camera's `fit`
 * with `least`: nothing moves where they are in view already), into the part under the window (`underWindow`).
 * Where there is none: the app's own least move (`revealNodes`), into the free part whole.
 */
export function bringIntoView(shapes: readonly ID[]): void {
  const into = underWindow()
  if (into) bridge.camera?.fit(shapes, { least: true, into })
  else revealNodes(shapes)
}

/**
 * WHAT ANOTHER PHASE BRINGS ONTO THE STAGE IS BROUGHT INTO VIEW WHILE IT IS DRAWN IN: by the camera's least
 * move for shapes that are being drawn in (`FitOptions.arriving`), into the same room. Nothing moves where
 * they are in view already; else the view slides at the zoom the person has, steps back only where a slide
 * cannot hold them beside what stood in view, and never comes closer. It is the camera's rule in Basic too,
 * whose own pan for a new shape never steps back.
 */
export function followPhase(came: readonly ID[]): void {
  bridge.camera?.fit(came, { least: true, arriving: true, into: underWindow() })
}
