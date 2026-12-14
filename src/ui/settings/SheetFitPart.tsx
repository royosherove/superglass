import { Segmented } from '../kit'
import { NoRows } from './NoRows'
import type { SettingsPart } from './part'
import { chooseSheetFit, onSheetFitChange, resetSheetFit, SHEET_FITS, sheetFitAtDefault, useSheetFit } from './sheetFitChoices'

/** The part's heading in Settings, which names the two choices beside it and reads on into the chosen one. */
const SHEET_FIT_TITLE = 'In 3D, a layer sheet fits'

/** What stands beside the heading: the two ways side by side, each one press. A choice holds at once, on the stage behind the dialog. */
function SheetFits() {
  return <Segmented value={useSheetFit()} options={SHEET_FITS} onChange={chooseSheetFit} />
}

/** The part "In 3D, a layer sheet fits" of Settings: one line, its heading and the two ways. */
export const SHEET_FIT_PART: SettingsPart = {
  id: 'sheetFit',
  title: SHEET_FIT_TITLE,
  Beside: SheetFits,
  Body: NoRows,
  atDefaults: sheetFitAtDefault,
  reset: resetSheetFit,
  onChange: onSheetFitChange,
}
