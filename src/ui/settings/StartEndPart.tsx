import { END_LOOKS, isDefaultChoice, MOTIONS, SIZES, START_COLOURS, START_LOOKS } from '../../startEnd/flag/choice'
import type { FlagChoice, Named } from '../../startEnd/flag/choice'
import { Button, Field, Select } from '../kit'
import { useLessMotionAsked } from './lessMotion'
import { ShownSwitch } from './ShownSwitch'
import { chooseFlag, resetFlagChoice, useFlagChoice } from './startEndChoices'
import { StartEndPicture } from './StartEndPicture'

/** The part's heading in Settings (its row is in ./parts.ts). */
export const START_END_TITLE = 'Start and end flags'

/** How a shape comes to wear a flag, which is the drawing's to say: the line that ends the part's rows. */
export const START_END_WHOSE = 'Right click a shape to make it a start or an end point.'

/** Said under "Motion" where the system asks for less motion: whatever is chosen, nothing moves. */
export const LESS_MOTION_ASKED = 'Your system asks for less motion, so the flags stand still.'

/** The part's own reset: the flags' defaults come back, and every other part of Settings stays as it is. */
export const RESET_FLAGS = 'Reset the flags'

/** One row of the part: a field of the choice, under its name, with every choice the field has. It is greyed while the flags are not shown. */
function Row<Key extends keyof FlagChoice>({ field, label, offered, chosen, hint }: { field: Key; label: string; offered: readonly Named<FlagChoice[Key]>[]; chosen: FlagChoice; hint?: string }) {
  return (
    <Field label={label} hint={hint} className="settings__flag-row">
      <Select value={chosen[field]} options={[...offered]} disabled={chosen.shown === 'never'} onChange={(value) => chooseFlag(field, value)} />
    </Field>
  )
}

/** What stands beside the part's heading: the switch that shows or hides the flags, turned without opening the part's rows. */
export function StartEndShown() {
  const { shown } = useFlagChoice()
  return <ShownSwitch of={START_END_TITLE} shown={shown} onChange={(now) => chooseFlag('shown', now)} />
}

/**
 * The rows of the part "Start and end flags" of Settings, behind its heading: how the flags move, the picture of
 * each, the largest they may be and the start cloth's colour. A choice holds at once and the stage follows;
 * beside the two pictures' rows stands the flag as it is drawn with the choice. While the flags are not shown
 * the rows are greyed and keep their values. The last line says how a shape comes to wear a flag, and ends in
 * the part's own reset, greyed while every choice is its default.
 */
export function StartEndPart() {
  const chosen = useFlagChoice()
  const lessMotion = useLessMotionAsked()
  const atDefaults = isDefaultChoice(chosen)
  return (
    <>
      <div className="settings__flag-rows">
        <Row field="motion" label="Motion" offered={MOTIONS} chosen={chosen} hint={lessMotion ? LESS_MOTION_ASKED : undefined} />
        <Row field="start" label="Start flag" offered={START_LOOKS} chosen={chosen} />
        <StartEndPicture kind="start" chosen={chosen} />
        <Row field="end" label="End flag" offered={END_LOOKS} chosen={chosen} />
        <StartEndPicture kind="end" chosen={chosen} />
        <Row field="size" label="Largest size" offered={SIZES} chosen={chosen} />
        <Row field="colour" label="Start flag colour" offered={START_COLOURS} chosen={chosen} />
      </div>
      <div className="settings__part-end">
        <p className="settings__flag-whose">{START_END_WHOSE}</p>
        {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
        <Button size="sm" aria-disabled={atDefaults || undefined} onClick={() => !atDefaults && resetFlagChoice()}>
          {RESET_FLAGS}
        </Button>
      </div>
    </>
  )
}
