import { ChevronsUp, FlaskConical } from 'lucide-react'
import type { CSSProperties } from 'react'
import { toast } from '../../../commands/context'
import { commandUnavailable } from '../../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../../commands/registry'
import { IconButton, MenuButton } from '../../kit'
import type { MenuItem } from '../../kit'
import { useShellCommand } from '../useShellCommand'
import { PUSH_TITLE } from './commands'
import { targetsOfSelection, whatIfMenuItems } from './session'

/**
 * The Simulate view's two buttons at the right end of the playback bar (docs/design/ai-factory-spec.md, 2.1: a
 * view has up to three there; they are the first version's and stay): "What if", a menu, and
 * "Push it". Each runs what a command runs.
 *
 * "What if" lists what every "+" of the view lists (`whatIfMenuItems` of the session: an empty what-if, the
 * five ready-made ones, then the first version's other rows), led by the way to the card's numbers when
 * something is selected. It shows the chord of "What if…" (`simulate.whatIf.new`) beside its name, not in it.
 * That chord opens the same list at the card (10.8), not here: this button answers the pointer and its own keys.
 */

/** The class of the "What if" button: how a script or a test finds it. */
const WHAT_IF_BUTTON = 'sim-extras-whatif'

/**
 * How the button of `simulate.push` looks while it cannot run: greyed as a disabled button of the kit is, and it does not answer the
 * pointer's hover. It is not disabled for the browser, so that the arrow keys of the bar still stop on it and
 * its tooltip, which says what to do first, is in reach of the keyboard too.
 */
const GREYED: CSSProperties = { opacity: 0.45, cursor: 'default', background: 'none' }

/** A reason as a sentence, for a toast. */
const sentence = (why: string): string => (/[.!?…]$/.test(why) ? why : `${why}.`)

/** The menu of "What if": the view's one list of what-ifs, led by the way to the card's numbers when something is selected. */
function whatIfItems(chord: string | undefined): MenuItem[] {
  const list = whatIfMenuItems()
  const selected = targetsOfSelection().length
  if (selected === 0) return list
  // The card has no number for some selections (a note, a hand-off that is the only way on): the row then says so.
  const here = getCommand('simulate.here')
  const why = here && !isEnabled(here) ? commandUnavailable('simulate.here') : undefined
  const numbers: MenuItem = {
    id: 'here',
    label: selected === 1 ? 'Change its numbers on the card' : 'Change their numbers on the card',
    shortcut: chord,
    onSelect: () => runCommand('simulate.here'),
    ...(why ? { disabled: true, description: why } : {}),
  }
  return list.length === 0 ? [numbers] : [numbers, { type: 'separator' }, ...list]
}

export function Extras() {
  const whatIf = useShellCommand('simulate.whatIf.new')
  const here = useShellCommand('simulate.here')
  const push = useShellCommand('simulate.push')
  // A greyed button says what to do first, where its name is said: in its tooltip.
  const why = push.enabled ? undefined : commandUnavailable('simulate.push')

  return (
    <>
      <MenuButton icon={<FlaskConical />} label="What if" shortcut={whatIf.chord} className={WHAT_IF_BUTTON} align="end" items={() => whatIfItems(here.chord)} />
      <IconButton
        icon={<ChevronsUp />}
        label={why ? `${PUSH_TITLE}. ${why}` : PUSH_TITLE}
        shortcut={push.chord}
        aria-disabled={push.enabled ? undefined : true}
        style={push.enabled ? undefined : GREYED}
        data-command="simulate.push"
        onClick={() => {
          // Pressed while greyed, it says why and does nothing else.
          if (push.enabled) runCommand('simulate.push')
          else if (why) toast(sentence(why))
        }}
      />
    </>
  )
}
