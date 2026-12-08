import { FIXTURE_PATH, recordedRequestText } from '../../../aws'
import { stillPlaying, stopPlaying } from '../../../aws/live/play'
import { playRecorded } from '../../../aws/live/replay'
import { useAwsLive } from '../../../aws/live/store'
import { AWS_BUTTON, OPEN_RECORDED, OPEN_RECORDED_ABOUT, PLAY_RECORDED, PLAY_RECORDED_ABOUT, playedSoFar, STOP_PLAYING, STOP_PLAYING_ABOUT } from '../../../aws/live/words'
import { openText } from '../../factory/traces/open'
import { MenuButton } from '../../kit'
import type { MenuItem } from '../../kit'
import './awsBar.css'
import { whyNotPlay } from './commands'

/**
 * Observe's way in to live events from AWS (docs/live-aws.md, "Routing"): the button "AWS" at the head of the
 * view's buttons in the playback bar. Its menu plays the recorded request on the drawing, with no account, or
 * opens the same recording as a recorded run; WHILE A PLAY RUNS ITS FIRST ROW IS "Stop"; under the two rows it says
 * what the play in hand lit and, where something failed, the stream's own words. By the keys: Tab comes to the bar at its speed (the bar is one stop
 * of Tab, as every toolbar of the kit), End goes to the button, Enter or the arrows open the menu,
 * Up and Down along the rows, Enter takes one, Escape closes; from anywhere, the command of ./commands.ts.
 */
export function AwsBar() {
  return <MenuButton label={AWS_BUTTON} name="aws" align="end" size="sm" className="aws-bar__button" items={awsItems} />
}

/** The name the recorded request is opened under: its file's own. */
const RECORDED_NAME = FIXTURE_PATH.slice(FIXTURE_PATH.lastIndexOf('/') + 1)

/** The rows as they stand when the menu opens. */
function awsItems(): MenuItem[] {
  const whyNot = whyNotPlay()
  const { counts, failure } = useAwsLive.getState()
  const said = [playedSoFar(counts), failure].filter((line) => line !== null)
  return [
    stillPlaying()
      ? { id: 'stop', label: STOP_PLAYING, description: STOP_PLAYING_ABOUT, onSelect: stopPlaying }
      : { id: 'play', label: PLAY_RECORDED, description: whyNot ?? PLAY_RECORDED_ABOUT, disabled: whyNot !== undefined, onSelect: playRecorded },
    { id: 'open', label: OPEN_RECORDED, description: OPEN_RECORDED_ABOUT, onSelect: () => openText(recordedRequestText, RECORDED_NAME) },
    ...(said.length === 0 ? [] : [{ type: 'separator' } as const]),
    ...said.map((label) => ({ type: 'label', label }) as const),
  ]
}
