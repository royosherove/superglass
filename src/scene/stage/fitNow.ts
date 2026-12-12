import { visibleNodes } from '../../model/layers'
import type { ArchDocument, ID } from '../../model/types'
import { fitIsWorked, roomFit } from '../../stageRoom/fit'
import { room } from '../stageRoom/room'
import type { StagePart, Viewport } from './math'

/**
 * WHAT A FRAMING GOES INTO WHERE A VIEW FRAMES THE DRAWING ITSELF: the sum
 * of the stage's room (`roomFit` of src/stageRoom/fit.ts), worked for a stage of this size from what the bars
 * and cards of the interface leave free (`free`: the answer of `freeOf`, null for the whole stage) and from what
 * is declared to the room. It is clear of a declared bar at the size it keeps, of the room of a selection's pin
 * under it and, at the stage's foot, of the band of a selection's tools. Where nothing declared says that a fit
 * keeps out of it (every view but "Phases") it is `free` itself.
 *
 * The declared things are those of the room's last pass: a thing that has just spoken counts from the next frame,
 * and the rig's look at the free part (`watchFree` of ./Rig.ts) follows it.
 */
export function fitInRoom(stage: Viewport, free: StagePart | null): StagePart | null {
  const last = room.last()
  if (!last || !fitIsWorked(last.input.things)) return free
  return roomFit(stage, free ?? wholeOf(stage), last.input.things, last.places)
}

const wholeOf = (stage: Viewport): StagePart => ({ x: 0, y: 0, width: stage.width, height: stage.height })

/**
 * THE BAND THAT SUCH A FRAMING KEEPS AT THE STAGE'S FOOT for the tools of a selection: from the foot of
 * `fitInRoom` to the foot of the free part, as wide as the free part. Null where the framing keeps none: nothing
 * declared is worked, no thing keeps its room, or the stage is too low for the band. Whatever stands in it
 * (the messages of the app: ui/Toasts.tsx) lies on nothing that was framed.
 */
export function bandAtFoot(stage: Viewport, free: StagePart | null): StagePart | null {
  const fit = fitInRoom(stage, free)
  const part = free ?? wholeOf(stage)
  const top = fit ? fit.y + fit.height : Infinity
  const foot = part.y + part.height
  return foot > top ? { x: part.x, y: top, width: part.width, height: foot - top } : null
}

/**
 * WHAT "EVERYTHING" IS TO A FIT WHERE A VIEW FRAMES THE DRAWING ITSELF: the shapes in
 * sight with the connectors between them, as where shapes are shown alone. The layers' sheets, as large as the
 * whole drawing, do not count there: "All phases at once" is framed as each phase is. Null in every other view,
 * where everything is what the rig has always framed.
 */
export function shapesFramedAlone(doc: ArchDocument): ReadonlySet<ID> | null {
  const last = room.last()
  return last && fitIsWorked(last.input.things) ? shapesInSight(doc) : null
}

/** The shapes of the layers in sight: the drawing itself, to a fit that frames it without the layers' sheets. */
export const shapesInSight = (doc: ArchDocument): ReadonlySet<ID> => new Set(visibleNodes(doc).map((node) => node.id))
