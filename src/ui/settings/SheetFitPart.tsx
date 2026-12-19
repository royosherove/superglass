import { Segmented } from '../kit'
import { onLineOf } from './closedLine'
import type { SettingsPart } from './part'
import { SheetFitSample } from './SheetFitSample'
import { chooseSheetFit, onSheetFitChange, resetSheetFit, SHEET_FITS, sheetFit, sheetFitAtDefault, useSheetFit } from './sheetFitChoices'

/** The part's heading in Settings, which names the two choices beside it and reads on into the chosen one. That the choice shows in 3D is said by the heading that the part stands behind (./tabs.ts). */
const SHEET_FIT_TITLE = 'A layer sheet fits'

/** What stands beside the heading: the two ways side by side, each one press. A choice holds at once, on the stage behind the dialog. */
function SheetFits() {
  return <Segmented value={useSheetFit()} options={SHEET_FITS} onChange={chooseSheetFit} />
}

/** Under the heading's line: a small picture of two sheets that fit the chosen way. */
function SheetsFitted() {
  return <SheetFitSample fit={useSheetFit()} />
}

/** The part "A layer sheet fits" of Settings: one line, its heading and the two ways, and under it a small picture of the chosen way. */
export const SHEET_FIT_PART: SettingsPart = {
  id: 'sheetFit',
  title: SHEET_FIT_TITLE,
  Beside: SheetFits,
  Body: SheetsFitted,
  preview: 'picture',
  closedSays: () => [{ words: onLineOf(SHEET_FITS, sheetFit()), usual: sheetFitAtDefault() }],
  atDefaults: sheetFitAtDefault,
  reset: resetSheetFit,
  onChange: onSheetFitChange,
}
