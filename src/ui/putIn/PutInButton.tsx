import { SquareSquare } from 'lucide-react'
import { toast } from '../../commands/context'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, liveChord, runCommand } from '../../commands/registry'
import { IconButton } from '../kit'
import type { Side } from '../kit'
import { PUT_IN } from './commands'
import './putIn.css'

/**
 * The selection toolbar's button, over one shape and over several: "Put in…", a whole frame round ONE box (the
 * Wrap's, beside it over several, is the corners of a frame round two boxes), with the command's chord in its
 * tooltip. It is that command and nothing else: live where the command is; where it cannot run (shapes of two
 * layers) the button rests, as the bar's "Edit label" rests, and says why: in its name, which is its tooltip,
 * and once more on a press, for a hand that is faster than a tooltip. Nothing where the command does not
 * exist: in Basic.
 *
 * `givesWay`, over ONE shape: there the button is the first thing the bar does without (putIn.css). That bar
 * stands where it stood before it had the button, and has the row "Put in…" in its "More actions".
 */
export function PutInButton({ away, givesWay = false }: { away: Side; givesWay?: boolean }) {
  const command = getCommand(PUT_IN)
  if (!command) return null
  const rests = !isEnabled(command)
  const why = rests ? commandUnavailable(PUT_IN) : undefined
  return (
    <IconButton
      className={givesWay ? 'put-in-gives-way' : undefined}
      icon={<SquareSquare />}
      label={why ? `${command.title} ${why}.` : command.title}
      shortcut={liveChord(PUT_IN)}
      aria-disabled={rests ? true : undefined}
      tooltipSide={away}
      data-put-in-button=""
      onClick={() => {
        if (!runCommand(PUT_IN) && why) toast(why)
      }}
    />
  )
}
