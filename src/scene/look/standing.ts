import { stepShapes, useRun } from '../../factory'
import { runOnStage } from '../edges/run'

/**
 * True while something else is lit on the stage: a run that plays, or a run held on a step that touches shapes
 * (a step of a story too). Every standing halo is then drawn lower (`HALO_SHARE_WHILE_LIT` of src/look/glow.ts),
 * so that the glow of the work tells where the work is. Never in Basic, and never with no run on the stage.
 * Asked every frame by whoever draws a halo: nothing keeps the answer.
 */
export function otherLightOnStage(): boolean {
  return runOnStage() && (useRun.getState().playing || stepShapes().length > 0)
}
