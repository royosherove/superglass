import type { LookAsked } from '../../look/palette'
import { useDoc } from '../../store/docStore'
import { Segmented } from '../kit'
import { drawingLook, layDrawingLook } from '../look/drawingLook'
import { DRAWING_LOOK, LOOK_NAMES } from '../look/words'
import { KEPT_IN_THE_DRAWING } from './part'
import type { SettingsPart } from './part'

/** The drawing as it was drawn: what a drawing without a look says. */
const AS_DRAWN: LookAsked = 'none'

/** The three choices in the order they stand beside the heading: the drawing as it was drawn, then the two looks. */
const LOOK_CHOICES: Array<{ value: LookAsked; label: string }> = ([AS_DRAWN, 'dark', 'neon'] as const).map((look) => ({ value: look, label: LOOK_NAMES[look] }))

/**
 * What stands beside the heading: the three choices, the look of the open drawing chosen. A press is the press
 * of the row in the list of commands, message and all, and the stage turns at once behind the dialog.
 */
function DrawingLooks() {
  return <Segmented value={useDoc(drawingLook)} options={LOOK_CHOICES} onChange={layDrawingLook} />
}

/** The line of the heading says and sets all of it: the part has no rows. */
function NoRows() {
  return null
}

/** The part "Drawing look" of Settings: one line. The look is kept in the drawing, so the reset of the tab leaves it. */
export const DRAWING_LOOK_PART: SettingsPart = {
  id: 'drawingLook',
  title: DRAWING_LOOK,
  Beside: DrawingLooks,
  Body: NoRows,
  preview: 'stage',
  // Asked of the drawing itself: the reset's answer below is the same whatever the drawing holds.
  closedSays: () => [{ words: LOOK_NAMES[drawingLook()], usual: drawingLook() === AS_DRAWN }],
  ...KEPT_IN_THE_DRAWING,
}
