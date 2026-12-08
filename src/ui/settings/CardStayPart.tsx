import { CARD_STAYS, USUAL_STAY } from '../whatIs/staysFor'
import { Button, Field, Select } from '../kit'
import { cardStay, chooseCardStay, onCardStayChange, resetCardStay, useCardStay } from './cardStayChoices'
import type { SettingsPart } from './part'

/** The part's heading in Settings. */
export const CARD_STAY_TITLE = 'Card of a shape'

/** Which card the part is about. */
export const CARD_STAY_WHOSE = 'Rest the pointer on a shape or a connector and a card says what it is, with a small map of what it is connected to.'

/** The one row. */
export const CARD_STAY_ROW = 'A shape’s card stays for'

/** Said under the row. */
export const CARD_STAY_SAYS =
  'Counted from when the pointer has left both the shape and its card, and anew whenever it moves nearer to the card: on either, the card never goes by itself. A key, a click, the wheel, or resting on another shape takes it away at once. A card of words alone, with nothing to click, goes with the pointer.'

/** The part's own reset: the usual time comes back, and every other part of Settings stays as it is. */
export const RESET_CARD_STAY = 'Reset the card'

/** The times as the list offers them: each by its name, the usual one said to be the usual. */
const OFFERED = CARD_STAYS.map(({ value, label }) => ({ value, label: value === USUAL_STAY ? `${label} (the usual)` : label }))

/**
 * The part "Card of a shape" of Settings (a card stays until the pointer has been away from the shape and
 * from the card for a time that a person can set): how long the card stays
 * once the pointer is on neither the shape nor the card. A choice holds at once. Under the row the part's own
 * reset, greyed while the choice is the usual.
 */
function CardStayPart() {
  const stay = useCardStay()
  const usual = stay === USUAL_STAY
  return (
    <>
      <p className="settings__flag-whose">{CARD_STAY_WHOSE}</p>
      <div className="settings__flag-rows">
        <Field label={CARD_STAY_ROW} hint={CARD_STAY_SAYS} className="settings__flag-row">
          <Select value={stay} options={OFFERED} onChange={chooseCardStay} />
        </Field>
      </div>
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={usual || undefined} onClick={() => !usual && resetCardStay()}>
        {RESET_CARD_STAY}
      </Button>
    </>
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
