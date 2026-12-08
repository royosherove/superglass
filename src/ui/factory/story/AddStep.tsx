import { MessageSquarePlus, Plus } from 'lucide-react'
import { commandUnavailable } from '../../../commands/meta'
import { Kbd } from '../../kit'
import { runOr, useShellCommand } from '../useShellCommand'
import { addStep } from './actions'
import { addCaptionLast } from './addCaptionLast'
import { afterClick } from './afterClick'
import { useNextStep } from './nextStepNow'

/** The command that adds the next step, on Shift+6 (9.7). */
const ADD = 'story.addStep'
/** The command that adds a caption with nothing moving (9.7): how a tour gets its next stop. */
const NOTE = 'story.note'

/**
 * The dashed cell after the last card of the storyboard: the button that adds a step, in the words `nextStep`
 * gives it now ("Add the first step" for a scenario with no steps, where a press adds it along the only way;
 * then "Add a step"). It runs `story.addStep`, shows its chord and, while it cannot run, its reason.
 *
 * A tour (2.3) has no work of its own, so no way leads on and there is no step to add along one: its stops are
 * captions, and the cell reads "Add a caption" and runs `story.note` after the last of them (`addCaptionLast`).
 */
export function AddStep({ tour = false }: { tour?: boolean }) {
  const next = useNextStep()
  const id = next.command
  const command = useShellCommand(id)
  // Read when drawn, and only while the command is off: the sentence that says what it waits for.
  const why = command.registered && !command.enabled ? commandUnavailable(id) : undefined
  const Icon = tour ? MessageSquarePlus : Plus
  return (
    <button
      type="button"
      className="story-add"
      // One of the kit's controls as far as the keyboard goes: a click does not keep the focus (docs/ui-kit.md, 2).
      data-k-control=""
      data-command={id}
      disabled={!command.enabled}
      title={why}
      onClick={() => afterClick(() => (id === NOTE ? addCaptionLast() : runOr(ADD, addStep)))}
    >
      <Icon className="story-add__icon" strokeWidth={1.75} aria-hidden="true" />
      <span>{next.button}</span>
      {command.chord !== undefined && <Kbd chord={command.chord} />}
    </button>
  )
}
