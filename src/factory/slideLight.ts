import type { ID } from '../model/types'
import { useUI } from '../store/uiStore'
import { DIM_MOST } from './dim'

/**
 * The light of a slide of Basic: while someone presents saved views with the spotlight on, what the view in
 * hand shows whole stands as it is drawn and the rest keeps `DIM_MOST` of its strength, the number of AI factory
 * in front of a room. No ring and no glow: a view may show forty shapes whole.
 *
 * The set is the slide's: src/commands/slides.ts lays it when the camera has arrived on a view and takes it off.
 * Here it is kept, and the ONE place says where a room is looked after in Basic: someone presents, the
 * interface is Basic, no picture is being taken (a picture and the screen agree), the spotlight is on and a set
 * stands. The stage's two doors (`stationLook`, `connectorLook` of ./stage.ts) answer by `inSlideLight`.
 */

/** The shapes and the connectors that stand out on the slide in hand. */
export interface SlideLight {
  nodes: ReadonlySet<ID>
  edges: ReadonlySet<ID>
}

let laid: SlideLight | null = null

/** Lays what stands out on the slide in hand, or takes it off (null). True where that changed something: the stage owes a frame then. */
export function laySlideLight(next: SlideLight | null): boolean {
  if (laid === next) return false
  laid = next
  return true
}

/** The set that lights the stage at this moment; null wherever no room is looked after in Basic. */
export function slideLightNow(): SlideLight | null {
  if (!laid) return null
  const ui = useUI.getState()
  return ui.presenting && ui.appMode !== 'factory' && !ui.exporting && ui.roomLight ? laid : null
}

/** The look that steps back, of each neutral look: ONE object for as long as the number is the same. */
const steppedBack = new WeakMap<object, object>()

/**
 * The look of a shape or of a connector in Basic: the neutral look that is handed in, the very object, wherever
 * no light of a slide stands and for what stands out; for the rest the one copy of it that keeps `DIM_MOST`.
 */
export function inSlideLight<Look extends { emphasis: number }>(neutral: Look, id: ID, edge: boolean): Look {
  const light = slideLightNow()
  if (!light || (edge ? light.edges : light.nodes).has(id)) return neutral
  let back = steppedBack.get(neutral) as Look | undefined
  if (!back) {
    back = Object.freeze({ ...neutral, emphasis: DIM_MOST })
    steppedBack.set(neutral, back)
  }
  return back
}
