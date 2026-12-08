import { useUI } from '../../../../store/uiStore'
import { agent } from '../../../agent/agent'
import { saidInUse } from '../../../chrome/leanPlace'
import { openShapes, useFootLineStands, useToolLineStands } from '../../../chrome/leanStands'
import { openListFromButton, usePaletteChord } from '../../../chrome/usePaletteChord'
import { Button, Kbd } from '../../../kit'
import { runOr, useShellCommand } from '../../useShellCommand'
import { ASK_TO_DRAW } from '../buildWords'
import './card.css'

/**
 * The Build card of a diagram with no shape (docs/design/ai-factory-spec.md, 8.7): an invitation, not a dialog.
 * One sentence says how to draw, the keyboard's way first: the key of the list of commands and shapes, and
 * what to type there. "Add a shape" opens that list (`openListFromButton`: Enter then drops what was picked);
 * where the simple UI's tool line stands the sentence names that line's first button in the place of the shapes
 * on the left, and "Add a shape" opens what that button opens;
 * "Open an example" opens the examples browser, which lists
 * the AI factory examples first; "Ask the agent to draw a factory" opens the chat with the start of a sentence in its message box.
 * The first shape that is drawn takes the card away.
 */

/** What the message box holds when the agent is asked from here, unless something is typed there already: the chat is told that the app wrote it. */
const DRAFT = 'Draw a factory for: '

/** How to draw without the list's key, as the interface in use says it. `after`: it follows the key's sentence. */
const byHand = (after: boolean): string => saidInUse(`${after ? 'Or pick' : 'Pick'} a part on the left, or double-click the stage and type.`)

/** What the tool line's first button opens, where that line has laid its door; else the list of commands. */
function addAShape(): void {
  if (!openShapes()) openListFromButton()
}

function openAnExample(): void {
  runOr('file.examples', () => useUI.getState().openDialog('examples'))
}

function askTheAgent(): void {
  runOr('agent.chat', () => {
    const ui = useUI.getState()
    if (!ui.showUI) ui.setShowUI(true)
    ui.setSidePanel('agent')
  })
  if (agent.currentDraft().trim() === '') agent.setDraft(DRAFT, DRAFT)
}

export function StartCard() {
  const add = useShellCommand('help.palette')
  const examples = useShellCommand('file.examples')
  const ask = useShellCommand('agent.chat')
  // The key the status bar names for the list, so that the whole screen teaches one key; none before the command exists.
  const listKey = usePaletteChord()
  // Drawn again as the simple UI's lines come and go: the sentence's last clause is theirs to turn.
  useFootLineStands()
  useToolLineStands()

  return (
    <div className="build-start" data-testid="build-start">
      <h2 className="build-start__title">Start a factory</h2>
      <p className="build-start__hint">
        {listKey ? (
          <>
            Press <Kbd chord={listKey} /> and type what you want: person, AI agent, queue. {byHand(true)}
          </>
        ) : (
          byHand(false)
        )}
      </p>
      <div className="build-start__actions">
        <Button variant="primary" shortcut={listKey} disabled={!add.enabled} data-command="help.palette" onClick={addAShape}>
          Add a shape
        </Button>
        <Button shortcut={examples.chord} disabled={!examples.enabled} data-command="file.examples" onClick={openAnExample}>
          Open an example
        </Button>
        <Button shortcut={ask.chord} disabled={!ask.enabled} data-command="agent.chat" onClick={askTheAgent}>
          {ASK_TO_DRAW}
        </Button>
      </div>
    </div>
  )
}
