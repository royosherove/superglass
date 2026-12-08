import { isOutsideSet } from '../../../art/registry'
import { shapeThemeOf } from '../../../model/themes'
import { useDoc } from '../../../store/docStore'
import { lookAtEveryChange } from './atEveryChange'

/**
 * "Repaint this drawing", offered wherever the open drawing wears a former paper of its set: at the change of
 * the set's paper, and quietly when such a drawing is opened. A set's paper is in
 * every shape that was made with it, and a set never writes a drawing: the person's press does, in one undo
 * step.
 *
 * This file is in the first download and only looks: what counts the shapes, the plate and the repaint itself
 * come with the first drawing in a set from outside (./paperPlateHost.tsx), the only kind of set that has had
 * another paper.
 */

let plate: Promise<typeof import('./paperPlateHost')> | null = null

function look(): void {
  if (plate === null && !isOutsideSet(shapeThemeOf(useDoc.getState().doc))) return
  plate ??= import('./paperPlateHost')
  void plate.then((module) => module.showRepaintOffer())
}

/** Begins to look, and looks once. */
export function startPaperOffer(): void {
  lookAtEveryChange(look)
}
