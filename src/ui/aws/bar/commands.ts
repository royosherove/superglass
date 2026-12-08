import { stillPlaying, stopPlaying } from '../../../aws/live/play'
import { playRecorded, recordedIsOnDrawing } from '../../../aws/live/replay'
import { PLAY_RECORDED_COMMAND, PLAY_RECORDED_HINT, PLAY_STOPPED, PLAYING_HINT, playNothingBound, STOPPED_PLAYING } from '../../../aws/live/words'
import { toast } from '../../../commands/context'
import { onlyIn } from '../../../commands/interface'
import type { CommandDef } from '../../../commands/meta'
import { SAMPLES } from '../../../samples'
import { useLiveFeed } from '../../../sim/liveFeed'

/** The example whose shapes stand for what the recording calls. */
const EXAMPLE_ID = 'agentcore-on-aws'

/**
 * Why the recorded request cannot be played now, for the button's row and the command alike: a person stopped
 * live events, or no shape of this drawing stands for anything the recording calls (a play would light nothing and
 * say nothing). Undefined where it can. (While a play runs the row and the command STOP it: nothing plays twice.)
 */
export function whyNotPlay(): string | undefined {
  if (useLiveFeed.getState().stopped) return PLAY_STOPPED
  if (recordedIsOnDrawing()) return undefined
  return playNothingBound(SAMPLES.find((sample) => sample.id === EXAMPLE_ID)?.name ?? EXAMPLE_ID)
}

/**
 * "Play the recorded request (AWS)" in the list of commands (docs/live-aws.md, "The demo with no account"): the
 * button AWS stands at the end of Observe's playback bar, where Tab comes late; the list finds it from anywhere.
 * AI factory's, as the button is. Never greyed there: where it cannot play, it says why at once, where the person
 * looks. RUN WHILE A PLAY RUNS, IT STOPS THE PLAY (its row says so meanwhile): before a room, where no button
 * stands, this is the Stop.
 */
export function awsBarCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: 'aws.playRecorded',
      title: PLAY_RECORDED_COMMAND,
      group: 'Factory',
      keywords: 'live events trace',
      run: () => {
        if (stillPlaying()) {
          stopPlaying()
          return toast(STOPPED_PLAYING)
        }
        const whyNot = whyNotPlay()
        if (whyNot === undefined) playRecorded()
        else toast(whyNot)
      },
      meta: { hint: () => (stillPlaying() ? PLAYING_HINT : PLAY_RECORDED_HINT) },
    },
  ])
}
