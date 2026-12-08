import { LandingRule } from '../docTabs/LandingRule'
import { Button, Kbd, Tooltip } from '../kit'
import { patternOf } from './cards'
import { refusalOfAll, rowsOf } from './form'
import { questionKeys } from './keys'
import { MAKE_BUTTON, makeAsked } from './make'
import { useGallery } from './store'
import { BACK, KEYS, MAKE_THE_DRAWING } from './words'

/** What the keys do on the cards, and the way to the tabs: said where the examples say theirs. */
function CardKeys() {
  // Chips stand between the cards and the tabs once there are references: the way back says so.
  const chips = useGallery((s) => s.references.listed.length > 0)
  return (
    <p className="ex-keys">
      <span className="ex-keys__item">
        <Kbd chord="ArrowLeft" />
        <Kbd chord="ArrowRight" />
        <Kbd chord="ArrowUp" />
        <Kbd chord="ArrowDown" />
        {KEYS.move}
      </span>
      <span className="ex-keys__item">
        <Kbd chord="Enter" />
        {KEYS.choose}
      </span>
      <span className="ex-keys__item">
        <Kbd chord="Shift+Tab" />
        {chips ? KEYS.chipsThenTabs : KEYS.tabs}
      </span>
      <span className="ex-keys__item">
        <Kbd chord="Escape" />
        {KEYS.close}
      </span>
    </p>
  )
}

/**
 * The dialog's foot while Patterns is in front. Under the cards: where an opening lands and what the keys do.
 * Under the questions: "Back" and "Make the drawing", each with its key, and the one key that makes the drawing
 * from a row (Enter on a choice), so that no drawing is made by surprise; answers that make nothing grey the
 * button, and the reader's sentence is its reason.
 */
export function PatternsFoot() {
  const asked = useGallery((s) => s.asked)
  const back = useGallery((s) => s.back)
  if (!asked) {
    return (
      <>
        <LandingRule />
        <CardKeys />
      </>
    )
  }
  const pattern = patternOf(asked.card)
  const refused = pattern ? refusalOfAll(pattern, asked.given) : null
  const choices = pattern !== undefined && rowsOf(pattern, asked.given).some((row) => row.kind === 'one' && row.as === 'segmented')
  // Greyed and not switched off: a button switched off under the hand drops the keyboard to the page.
  const make = (
    <Button variant="primary" shortcut="Mod+Enter" aria-disabled={refused !== null || undefined} {...{ [MAKE_BUTTON]: '' }} onClick={(event) => makeAsked(event)}>
      {MAKE_THE_DRAWING}
    </Button>
  )
  return (
    <div className="pt-foot" {...questionKeys}>
      <LandingRule />
      {choices && (
        <p className="ex-keys">
          <span className="ex-keys__item">
            <Kbd chord="Enter" />
            {KEYS.onChoice}
          </span>
        </p>
      )}
      <Button shortcut="Escape" onClick={back}>
        {BACK}
      </Button>
      {refused === null ? make : <Tooltip content={refused}>{make}</Tooltip>}
    </div>
  )
}
