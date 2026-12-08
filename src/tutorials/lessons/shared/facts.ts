import type { ID, NodeItem } from '../../../model/types'
import type { Facts } from '../../types'

/** What more than one lesson asks of the facts, beside the questions of ../../facts.ts. Nothing here changes anything. */

/** How high a layer lies in the drawing: 0 is the lowest; -1 where the drawing has no such layer. */
export function heightOf(facts: Pick<Facts, 'doc'>, layer: ID): number {
  return facts.doc.layers.findIndex((one) => one.id === layer)
}

/** How high the layer a shape stands on lies; -1 with no shape. */
export function layerOf(facts: Pick<Facts, 'doc'>, shape: NodeItem | null): number {
  return shape ? heightOf(facts, shape.layerId) : -1
}

/**
 * The active layer is one the drawing did not have as the task began, and it lies above another: what "Add layer
 * above" leaves from wherever it is pressed. A layer added beneath is the active one too, and lies lowest: that
 * is not it.
 */
export function addedLayerAbove(now: Pick<Facts, 'doc' | 'ui'>, began: Pick<Facts, 'doc'>): boolean {
  return heightOf(began, now.ui.activeLayerId) === -1 && heightOf(now, now.ui.activeLayerId) > 0
}

/** A run is on the stage and its playhead has passed the first step: the work has moved on since it began to play. */
export function playsOn(facts: Pick<Facts, 'run'>): boolean {
  return facts.run.status === 'ready' && facts.run.beat > 0
}

/**
 * Something of a run has happened since the task began: it plays where it did not, or stands at another step. The
 * first check of a task that plays a run, before `playsOn`: a run that played before the task is not this one.
 */
export function beganToPlay(now: Pick<Facts, 'run'>, began: Pick<Facts, 'run'>): boolean {
  return (now.run.playing && !began.run.playing) || now.run.beat !== began.run.beat
}

/**
 * The run on the stage is of the scenario's load, and worked out. Never `run.part` beside `run.status`: that is
 * the part that was ASKED for, and it turns one write of the store before the run of that part is there, while
 * the lead's run still stands as ready (seen in Observe: the task was done at that instant, and "Do it for me"
 * stood at the next task, whose command was still greyed).
 */
export function readsLoad(facts: Pick<Facts, 'run'>): boolean {
  return facts.run.status === 'ready' && facts.run.run?.part === 'load'
}
