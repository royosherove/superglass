import { CARD_STAYS, USUAL_STAY } from '../whatIs/staysFor'
import { Field, Select } from '../kit'
import { cardStay, chooseCardStay, onCardStayChange, resetCardStay, useCardStay } from './cardStayChoices'
import type { SettingsPart } from './part'

/** The part's heading in Settings. */
export const CARD_STAY_TITLE = 'Card of a shape'

/** The one row. */
export const CARD_STAY_ROW = 'A shape’s card stays for'

/** Said under the row: from when the time is counted. */
export const CARD_STAY_SAYS = 'Counted from when the pointer leaves the shape and its card.'

/** The times as the list offers them: each by its name, the usual one marked. */
const OFFERED = CARD_STAYS.map(({ value, label }) => ({ value, label: value === USUAL_STAY ? `${label} (usual)` : label }))

/**
 * The part "Card of a shape" of Settings (a card stays until the pointer has been away from the shape and
 * from the card for a time that a person can set): how long the card stays
 * once the pointer is on neither the shape nor the card. A choice holds at once. The list marks the usual time
 * and the dialog's own reset brings it back: the part has no button of its own.
 */
function CardStayPart() {
  const stay = useCardStay()
  return (
    <Field label={CARD_STAY_ROW} hint={CARD_STAY_SAYS} className="settings__flag-row">
      <Select value={stay} options={OFFERED} onChange={chooseCardStay} />
    </Field>
  )
}

/** The part's row of the list of Settings' parts (./parts.ts). */
export const CARD_STAY_PART: SettingsPart = {
  id: 'cardStay',
  title: CARD_STAY_TITLE,
  Body: CardStayPart,
  atDefaults: () => cardStay() === USUAL_STAY,
  reset: resetCardStay,
  onChange: onCardStayChange,
}
