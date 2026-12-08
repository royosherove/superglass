import { toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { heardWhilePresenting } from '../../commands/presentKeys'
import { chordsFromEvent, commandsForChord, getCommand, isTextInput, runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import type { By } from '../../visited/history'
import { FAMILY_TITLE, KEYWORDS, TITLE } from '../../visited/words'
import { outlook, press } from './go'
import { hearMouseButtons } from './mouseButtons'

/**
 * "Go back" and "Go forward" between the places a person visited, in both interfaces.
 *
 * The keys are the ones a browser has for its own Back and Forward on a Mac: taking them is what keeps them
 * from leaving the app. So both commands are heard everywhere, in a text field and with a dialog open too,
 * where the registry swallows the chord, and `run` itself does nothing there: a key pressed while a name is
 * typed must not move the stage away from it. Chosen in the list of commands they run: the list is gone by then.
 * In a text field the key does not even reach the command (`stopInText`).
 *
 * Loading this module loads the keeper of the visits (./keeper.ts, through ./go.ts), which listens from then on,
 * and gives the mouse's own back and forward buttons to the pair (./mouseButtons.ts).
 */

export const VISITED: Record<By, string> = { back: 'visited.back', forward: 'visited.forward' }

const KEYS: Record<By, string[]> = { back: ['Mod+['], forward: ['Mod+]'] }
/** The one word each is asked for by. */
const NAMES: Record<By, string[]> = { back: ['Back'], forward: ['Forward'] }

/** Whether the keyboard is with a text or a dialog, where a press of the keys stays where it is. */
function keyboardIsElsewhere(): boolean {
  return (typeof document !== 'undefined' && isTextInput(document.activeElement)) || useUI.getState().dialog !== null
}

function def(by: By): CommandDef {
  return {
    id: VISITED[by],
    title: TITLE[by],
    group: 'Select',
    keys: KEYS[by],
    keywords: KEYWORDS[by],
    allowInInputs: true,
    allowInDialogs: true,
    // Quick presses all count: one made while the stage travels to the place before moves the place asked for.
    duringSwap: true,
    enabled: () => outlook(by).lit,
    run: () => {
      if (!keyboardIsElsewhere()) press(by)
    },
    meta: {
      names: NAMES[by],
      family: { id: 'visited', title: FAMILY_TITLE },
      unavailable: () => {
        const { lit, says } = outlook(by)
        return lit ? undefined : says
      },
    },
  }
}

export function visitedCommands(): CommandDef[] {
  return [def('back'), def('forward')]
}

/** A reason as a sentence, for a message: the commands write theirs without a full stop. */
const asSentence = (why: string): string => (/[.!?…]$/.test(why) ? why : `${why}.`)

/**
 * A press of one of the pair by the pointer: on its arrow, or on the mouse's own back or forward button. It
 * goes where the command goes; where the command cannot run it says why, once, and does nothing else. In front
 * of a room it is as silent as the keys are (src/commands/presentKeys.ts lists what is heard there), and it
 * does nothing while no command is registered.
 */
export function pressed(by: By): void {
  const id = VISITED[by]
  if (!getCommand(id) || (useUI.getState().presenting && !heardWhilePresenting(id))) return
  if (!runCommand(id)) toast(asSentence(outlook(by).says))
}

hearMouseButtons(pressed, keyboardIsElsewhere)

/**
 * In a text field the pair's keys stop HERE, before the field hears them, and no command runs. The registry
 * would swallow them too, but after the field: a shape's name that is being typed writes the text so far as an
 * Undo step ahead of every command that runs while typing (src/scene/overlay/editorSession.ts), so a renaming
 * would fall into one step more for each press of a key that goes nowhere.
 */
function stopInText(event: KeyboardEvent): void {
  if (!isTextInput(event.target)) return
  const ours = (id: string): boolean => id === VISITED.back || id === VISITED.forward
  if (!chordsFromEvent(event).some((chord) => commandsForChord(chord).some((command) => ours(command.id)))) return
  event.preventDefault()
  event.stopPropagation()
}

if (typeof window !== 'undefined') window.addEventListener('keydown', stopInText, true)
