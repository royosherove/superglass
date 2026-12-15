import { useLayoutEffect } from 'react'
import { runCommand } from '../../commands/registry'
import { CONNECT, PLAY, TEXT, TOOLS } from '../../factory/words/leanLines'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { CommandButton } from '../chrome/CommandButton'
import { placeOf } from '../chrome/leanPlace'
import { pressedWordsFailed, usePressedOnLine } from '../chrome/leanStands'
import { useCommand } from '../chrome/useCommand'
import { ScenarioPicker } from '../factory/ScenarioPicker'
import { openScenarioPicker } from '../factory/shell'
import { Button, Tooltip } from '../kit'
import { notePlayStandsIn } from '../modes/parts'
import { useRunInHand } from '../runDebug/shown'
import { useNothingToPlay } from './playable'
import { PressedTools } from './PressedTools'
import { useRunOnStage } from './runOnStage'
import { saysOf } from './saysOf'
import { takeListOwed, useScenarioAsked } from './scenarioAsked'
import { ShapeList } from './ShapeList'

/*
 * THE TOOL LINE of the simple UI (UI-v2): one line of worded buttons above the foot line, in the status bar's
 * cell, in every place and in Basic, at one height (the cell is taller by it for as long as it stands:
 * src/styles/shell.css). It stands only over a foot line that stands, in a boundary of its own (src/App.tsx):
 * where it throws it is taken out with that boundary, the cell is the foot line's alone again, and the fault
 * is said once (./toolLineFault.ts).
 *
 * Its first button is “Shape…”, which opens the list of shapes upward (./ShapeList.tsx), and is lit while a
 * kind that is no text is in the hand, by whatever road it came there.
 *
 * "Connect" and "Text" stand beside it, each the button of its own command and lit while its tool is in the
 * hand. Select and the Hand have no button: Select is how the drawing rests, and a press on a lit tool goes
 * back to it.
 *
 * In Build a fourth stands apart from the three: “Play”, which plays one piece of work through the drawing; and
 * directly before it the scenario's picker, once it was asked for there.
 *
 * At the line's right end, laid from that end, stand the words of what is pressed (./PressedTools.tsx), for as
 * long as the line holds them (`pressedOnLine` of ../chrome/leanStands.ts), beside the bar over the selection:
 * nothing of the line moves when they come. They have a boundary of their own: where they throw they are taken
 * out with it, the line's own buttons and the bar stand on, and the fault is said once (./toolLineFault.ts).
 */

/** The commands of the line's two tools, and the Select tool's, which a press on a lit button runs. */
const CONNECT_TOOL = 'tool.connect'
const TEXT_IN_HAND = 'insert.text'
const SELECT_TOOL = 'tool.select'
/** The command of the key of Play, which plays one piece of work through the drawing and pauses it (src/commands/defs/factory.ts). */
const PLAY_OR_PAUSE = 'run.toggle'

/**
 * A tool of the line, over its own command: lit while that command says the tool is in the hand, and for as
 * long the same button is over the Select tool, so that a second press puts the tool down. A press of the
 * pointer leaves the keyboard on the drawing, where the tool is then used.
 */
function Tool({ command, children }: { command: string; children: string }) {
  const lit = useCommand(command).checked === true
  const pressed = useCommand(lit ? SELECT_TOOL : command)
  return (
    <CommandButton command={pressed.id} label={saysOf(pressed.id, pressed.title)} pressed={lit} keepFocus className="lean-tools__button">
      {children}
    </CommandButton>
  )
}

/**
 * “Play”: the button of the command that plays one piece of work, under one word and under the command's own
 * title as its name; lit while the work plays, and a second press pauses it, as the key does. Until a piece of
 * work can be played (./playable.ts) it is grey and says why, after its name at a rest of the pointer and at a
 * press where the app speaks, and a press runs nothing: a run of such a drawing has no step to show, and would
 * bring the run bar onto the drawing. It is greyed for a person and not disabled for the browser
 * (`aria-disabled`; the look is in ./lean.css), so that the pointer and the keyboard still reach it and what
 * it says. A run that plays can always be paused. A press of the pointer leaves the keyboard on the drawing.
 *
 * While it is in the page and no run is on the stage, or none is in hand (../runDebug/shown.ts), it stands in
 * for the run bar, and says so to the window's parts (../modes/parts.ts): Build's bar is then off the drawing.
 * It comes as a run is played or stepped, and leaves again at “Back to the start”.
 */
function Play() {
  const play = useCommand(PLAY_OR_PAUSE)
  const why = useNothingToPlay()
  const runIsOnStage = useRunOnStage()
  const runInHand = useRunInHand()
  useLayoutEffect(() => {
    notePlayStandsIn(!runIsOnStage || !runInHand)
    return () => notePlayStandsIn(false)
  }, [runIsOnStage, runInHand])
  const playing = play.checked === true
  const grey = why !== null && !playing
  const says = saysOf(PLAY_OR_PAUSE, play.title)
  return (
    <Tooltip content={grey ? `${says} ${why}` : says} shortcut={play.chord}>
      <Button
        className="lean-tools__button lean-tools__play"
        aria-label={play.title}
        aria-pressed={playing}
        aria-disabled={grey || undefined}
        data-command={PLAY_OR_PAUSE}
        disabled={!play.enabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (grey ? useUI.getState().toast(why) : void runCommand(PLAY_OR_PAUSE))}
      >
        {PLAY}
      </Button>
    </Tooltip>
  )
}

/**
 * The scenario's picker, in Build once it was asked for (./scenarioAsked.ts): the classic UI's own picker, as it
 * is. Where the command that chooses a scenario asked for it, it opens its list as it comes: that command found
 * no picker in the page to open. A rename brings it for the name's field alone, and a line that is drawn again
 * while the picker stands (the interface shown again, the switch back from the classic UI) opens nothing.
 */
function Scenario() {
  useLayoutEffect(() => {
    if (takeListOwed()) openScenarioPicker()
  }, [])
  return (
    <div className="factory-strip lean-tools__scenario">
      <ScenarioPicker />
    </div>
  )
}

export function ToolLine() {
  const inBuild = useUI((s) => placeOf(s) === 'build')
  const scenarioAsked = useScenarioAsked((s) => s.asked)
  const pressedOnLine = usePressedOnLine()
  return (
    <div className="lean-tools" data-testid="lean-tools" role="group" aria-label={TOOLS}>
      <ShapeList />
      <Tool command={CONNECT_TOOL}>{CONNECT}</Tool>
      <Tool command={TEXT_IN_HAND}>{TEXT}</Tool>
      {scenarioAsked && <Scenario />}
      {inBuild && <Play />}
      {pressedOnLine && (
        <Boundary name="Tools of what is pressed" onCatch={pressedWordsFailed}>
          <PressedTools />
        </Boundary>
      )}
    </div>
  )
}
