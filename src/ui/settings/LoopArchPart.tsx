import { archedTrip } from '../../scene/homeLoops/arched'
import { Segmented } from '../kit'
import { onLineOf } from './closedLine'
import { LoopArchSample } from './LoopArchSample'
import { chooseLoopArch, loopArchAtDefault, LOOP_ARCH_TRIPS, onLoopArchChange, resetLoopArch, useLoopArch } from './loopArchChoices'
import type { SettingsPart } from './part'

/** The part's heading in Settings, which names the two choices beside it and reads on into the chosen one. That the choice shows in 3D is said by the heading that the part stands behind (./tabs.ts). */
const LOOP_ARCH_TITLE = 'The arch of a loop is'

/** Said under the two choices: where the trip that is not chosen is drawn. */
const OTHER_WAY = 'The other way is the dashed line on the floor.'

/** What stands beside the heading: the two trips side by side, each one press. A choice holds at once, on the stage behind the dialog. */
function LoopArchTrips() {
  return <Segmented value={useLoopArch()} options={LOOP_ARCH_TRIPS} onChange={chooseLoopArch} />
}

/** Under the heading's line: the one sentence, and a small picture of the loop with the chosen trip as its arch. */
function OtherWay() {
  return (
    <>
      <p className="settings__flag-whose">{OTHER_WAY}</p>
      <LoopArchSample trip={useLoopArch()} />
    </>
  )
}

/** The part "The arch of a loop is" of Settings: its heading with the two trips on one line, and under it one sentence and a small picture of the chosen trip. */
export const LOOP_ARCH_PART: SettingsPart = {
  id: 'loopArch',
  title: LOOP_ARCH_TITLE,
  Beside: LoopArchTrips,
  Body: OtherWay,
  preview: 'picture',
  closedSays: () => [{ words: onLineOf(LOOP_ARCH_TRIPS, archedTrip()), usual: loopArchAtDefault() }],
  atDefaults: loopArchAtDefault,
  reset: resetLoopArch,
  onChange: onLoopArchChange,
}
