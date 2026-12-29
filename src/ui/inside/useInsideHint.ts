import { IS_MAC } from '../../commands/registry'
import { ARROW_DRAG_HINT, refusedHint } from '../../scene/inside/rimLayout'
import { useRim } from '../../scene/inside/rimState'
import type { RimDragState } from '../../scene/inside/rimState'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { contextHint } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { nameOf } from './ends'
import { insideHint } from './insideHint'

/**
 * `insideHint` for the selection as it is now. What is asked of the stage answers the sentence itself, a string or
 * null, so whoever asks (the status bar) draws again when the sentence changes and not on every frame of a drag.
 */
export function useInsideHint(): string | null {
  const selection = useUI((s) => s.selection)
  const factory = useUI((s) => s.appMode === 'factory')
  return usePartOnStage(() => insideHint(useDoc.getState().doc, selection, factory))
}

/**
 * What the bar says while the end of a connector is carried, asked of the bar's own rule (a connector alone
 * selected, its end in hand): the one sentence for every end that is carried, typed in one place.
 */
export function carriedEndHint(isMac: boolean): string {
  return contextHint({ tool: 'select', gesture: 'move', viewMode: '2d', editing: false, placing: null, selection: { nodes: 0, edges: 1 }, empty: false, handle: 'end', keys: keyNames(isMac) })
}

/**
 * What the status bar says of an arrow at the rim of an open diagram. While it is carried (`drag`), by its line
 * or by its name: what the bar says of every connector's end that is carried, since it lands as one does; over
 * a shape that takes no part in a run (`refused`: its name), that nothing is put there. While the pointer rests
 * on one (`pointed`): that it can be dragged. Null otherwise.
 */
export function rimHint(drag: Pick<RimDragState, 'end'> | null, refused: string | null, pointed: boolean, isMac: boolean): string | null {
  if (!drag) return pointed ? ARROW_DRAG_HINT : null
  return refused === null ? carriedEndHint(isMac) : refusedHint(drag.end, refused)
}

/** `rimHint` for the rim as it is now. */
export function useRimDragHint(): string | null {
  const drag = useRim((s) => s.drag)
  const pointed = useRim((s) => s.hovered !== null)
  const refused = usePartOnStage((drawn) => {
    const shape = drag?.refusedId ? drawn.nodes[drag.refusedId] : undefined
    return shape ? nameOf(shape) : null
  })
  return rimHint(drag, refused, pointed, IS_MAC)
}
