import { CARD_STAYS, USUAL_STAY } from '../whatIs/staysFor'
import { Field, Select } from '../kit'
import { CARD_APPEARS, cardAppears, chooseCardAppears, onCardAppearsChange, resetCardAppears, USUAL_APPEARS, useCardAppears } from './cardAppearsChoices'
import { CardPicture } from './CardPicture'
import { cardStay, chooseCardStay, onCardStayChange, resetCardStay, useCardStay } from './cardStayChoices'
import { onLineOf } from './closedLine'
import type { SettingsPart } from './part'
import { useRowInHand } from './picturePlay'

/** The part's heading in Settings. */
export const CARD_STAY_TITLE = 'Card of a shape'

/** The first row: how long. */
export const CARD_STAY_ROW = 'A shape’s card stays for'

/** Said under the row: from when the time is counted. */
export const CARD_STAY_SAYS = 'Counted from when the pointer leaves the shape and its card.'

/** The second row: where. */
export const CARD_APPEARS_ROW = 'A shape’s card appears'

/** The times as the list offers them: each by its name, the usual one marked. */
const OFFERED = CARD_STAYS.map(({ value, label }) => ({ value, label: value === USUAL_STAY ? `${label} (usual)` : label }))

/** The row of the part that something on the page lies in, if it lies in one. */
const rowOf = (on: EventTarget | null): Element | undefined => (on instanceof Element ? on.closest('.settings__flag-row') : null) ?? undefined

/**
 * The part "Card of a shape" of Settings (a card stays until the pointer has been away from the shape and
 * from the card for a time that a person can set): how long the card stays
 * once the pointer is on neither the shape nor the card, and where the card appears: in the corner of the diagram
 * nearest to the shape, or beside the shape. A choice holds at once. The list marks the usual time
 * and the dialog's own reset brings both rows back, open or closed: the part has no button of its own. Under the
 * rows a small picture plays both choices for the row in hand (./CardPicture.tsx).
 */
function CardStayPart() {
  const stay = useCardStay()
  const appears = useCardAppears()
  const { inHand, hears } = useRowInHand<Element | null>(null, rowOf)
  return (
    <>
      <div className="settings__played" {...hears}>
        <Field label={CARD_STAY_ROW} hint={CARD_STAY_SAYS} className="settings__flag-row">
          <Select value={stay} options={OFFERED} onChange={chooseCardStay} />
        </Field>
        <Field label={CARD_APPEARS_ROW} className="settings__flag-row">
          <Select value={appears} options={CARD_APPEARS} onChange={chooseCardAppears} />
        </Field>
      </div>
      <CardPicture stay={stay} appears={appears} pointed={inHand.pointed} comings={inHand.comings} />
    </>
  )
}

/** The part's row of the list of Settings' parts (./parts.ts). */
export const CARD_STAY_PART: SettingsPart = {
  id: 'cardStay',
  title: CARD_STAY_TITLE,
  // Set once and then left: the two rows stand behind the heading, and the tab shows whole without them.
  folds: true,
  Body: CardStayPart,
  preview: 'picture',
  closedSays: () => [
    { words: onLineOf(CARD_STAYS, cardStay()), usual: cardStay() === USUAL_STAY },
    { words: onLineOf(CARD_APPEARS, cardAppears()), usual: cardAppears() === USUAL_APPEARS },
  ],
  atDefaults: () => cardStay() === USUAL_STAY && cardAppears() === USUAL_APPEARS,
  reset: () => {
    resetCardStay()
    resetCardAppears()
  },
  onChange: (reader) => {
    const ends = [onCardStayChange(reader), onCardAppearsChange(reader)]
    return () => ends.forEach((end) => end())
  },
}
