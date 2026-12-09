import { END_LOOKS, isDefaultChoice, MOTIONS, SHOWN, SIZES, START_COLOURS, START_LOOKS } from '../../startEnd/flag/choice'
import type { FlagChoice, Named } from '../../startEnd/flag/choice'
import { Button, Field, Select } from '../kit'
import { useLessMotionAsked } from './lessMotion'
import { chooseFlag, resetFlagChoice, useFlagChoice } from './startEndChoices'
import { StartEndPicture } from './StartEndPicture'

/** The part's heading in Settings (its row is in ./parts.ts). */
export const START_END_TITLE = 'Start and end flags'

/** Which shapes wear a flag is the drawing's, and where that is set. */
export const START_END_WHOSE = 'Which shapes are a start point or an end point is part of the drawing: right click a shape to set one.'

/** Said under "Motion" where the system asks for less motion: whatever is chosen, nothing moves. */
export const LESS_MOTION_ASKED = 'Your system asks for less motion, so the flags stand still.'

/** Said under "Size": the choice is the most a flag may be, not the size of every flag. */
export const SIZE_IS_THE_MOST = 'The largest a flag is drawn. On a small shape a flag is Medium at the most.'

/** Said under "Colour": whose colour it is. */
export const COLOUR_OF_START = 'The cloth of the start flag.'

/** The part's own reset: the flags' defaults come back, and every other part of Settings stays as it is. */
export const RESET_FLAGS = 'Reset the flags'

/** One row of the part: a field of the choice, under its name, with every choice the field has. */
function Row<Key extends keyof FlagChoice>({ field, label, offered, chosen, hint }: { field: Key; label: string; offered: readonly Named<FlagChoice[Key]>[]; chosen: FlagChoice; hint?: string }) {
  return (
    <Field label={label} hint={hint} className="settings__flag-row">
      <Select value={chosen[field]} options={[...offered]} onChange={(value) => chooseFlag(field, value)} />
    </Field>
  )
}

/**
 * The part "Start and end flags" of Settings: whether the flags show, how they move, the picture of each, how large they may be and the start
 * cloth's colour. A choice holds at once and the
 * stage follows; beside the two pictures' rows stands the flag as it is drawn with the choice. Under the rows
 * the part's own reset, greyed while every choice is its default: the dialog's "Reset to defaults" brings
 * the defaults of the other parts of its tab back too.
 */
export function StartEndPart() {
  const chosen = useFlagChoice()
  const lessMotion = useLessMotionAsked()
  const atDefaults = isDefaultChoice(chosen)
  return (
    <>
      <p className="settings__flag-whose">{START_END_WHOSE}</p>
      <div className="settings__flag-rows">
        <Row field="shown" label="Shown" offered={SHOWN} chosen={chosen} />
        <Row field="motion" label="Motion" offered={MOTIONS} chosen={chosen} hint={lessMotion ? LESS_MOTION_ASKED : undefined} />
        <Row field="start" label="Start flag" offered={START_LOOKS} chosen={chosen} />
        <StartEndPicture kind="start" chosen={chosen} />
        <Row field="end" label="End flag" offered={END_LOOKS} chosen={chosen} />
        <StartEndPicture kind="end" chosen={chosen} />
        <Row field="size" label="Size" offered={SIZES} chosen={chosen} hint={SIZE_IS_THE_MOST} />
        <Row field="colour" label="Colour" offered={START_COLOURS} chosen={chosen} hint={COLOUR_OF_START} />
      </div>
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={atDefaults || undefined} onClick={() => !atDefaults && resetFlagChoice()}>
        {RESET_FLAGS}
      </Button>
    </>
  )
}
