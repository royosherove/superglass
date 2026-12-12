import type { ArchDocument } from '../../model/types'
import { flagCountBox } from '../../ui/flags/countBox'
import { HOLD_MS, sameView } from '../breakpoints/breakRules'
import type { Rest } from '../breakpoints/breakRules'
import type { Box } from '../factory/plateLayout'
import { textBoxesOf } from '../factory/stageText'
import { neverCovered } from '../startEnd/standsThere'
import type { StageSeen } from '../startEnd/standsThere'

/**
 * What the flags on the changed shapes read of the stage and of the page before they take their places, once
 * a drawing: what stands there that a flag keeps clear of, and whether the view moves.
 */

/** The count of changes laid onto the stage: its box in pixels of the stage, from the corner of the canvas. None while the count is not up. */
function countOnStage(canvas: Element): Box[] {
  const count = flagCountBox()
  if (!count) return []
  const stage = canvas.getBoundingClientRect()
  return [{ x: count.left - stage.left, y: count.top - stage.top, width: count.width, height: count.height }]
}

/**
 * Everything a flag keeps clear of where one of its places is free, as the last drawing had it, each read from
 * its one place: what no mark covers (`neverCovered`: the readable names, the signs of the waits, the work at
 * rest, the signs of the breakpoints, the warning marks of Build and the chips of diagrams inside), the start
 * and end flags, and the count of changes at the top of the stage. A list of the caller's own: each flag that
 * is placed joins it, and the next one keeps clear of that flag too.
 */
export function keptClear(doc: ArchDocument, stage: StageSeen, canvas: Element): Box[] {
  return [...neverCovered(doc, stage), ...textBoxesOf('starts'), ...countOnStage(canvas)]
}

/** What the flags remember of the view: how the last drawing with a flag was seen, and when the view last moved, by the wall clock. */
export interface ViewSeen {
  rested: Pick<Rest, 'view'> | null
  movedAt: number
}

/** A view that nothing was seen in yet. */
export const NOTHING_SEEN: ViewSeen = { rested: null, movedAt: Number.NEGATIVE_INFINITY }

/** True while the view moves: where this drawing is seen otherwise than the last (a turn, a zoom, a pan), and for `HOLD_MS` after. */
export function viewMoves(seen: ViewSeen, { root, camera, size }: StageSeen, now: number): boolean {
  const rested = { view: [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements, ...root.matrixWorld.elements, size.width, size.height] }
  if (seen.rested !== null && !sameView(seen.rested, rested)) seen.movedAt = now
  seen.rested = rested
  return now - seen.movedAt < HOLD_MS
}
