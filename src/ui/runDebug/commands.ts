import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { runCommand } from '../../commands/registry'
import { factoryGraph, useRun } from '../../factory'
import type { Move } from '../../runDebug/moves'
import { runOnStage } from '../factory/readout'
import { POV, STEP_BACK, STEP_CARD, STEP_INTO, STEP_OUT, STEP_OVER } from './ids'
import { cardOnStage, lessonLeads, toggleCard } from './shown'
import { unlessFirstRunOfPicture } from '../factory/picture/actions'
import { canTakeOne, pieceNow, playFirstNow, step, whyNot } from './step'
import { CARD_AWAY_TITLE, CARD_HINT, CARD_KEYWORDS, CARD_TITLE, LESSON_LEADS, NO_PIECE, POV_HINT, POV_KEYWORDS, POV_OFF_TITLE, POV_TITLE, STEP_HINTS, STEP_KEYWORDS, STEP_TITLES } from './words'

/**
 * The commands that step a piece of work through a run as a debugger steps through code (./ids.ts names them),
 * in the AI factory interface: the four steps, the card that names the piece of work in hand, and the camera
 * that goes with it. The card's buttons, the playback bar's button, the keys and the list of commands all run
 * these, so they cannot drift apart.
 *
 * THE KEYS. Each step has a chord with Alt (Option on a Mac) on the two keys that make a run faster and slower:
 * Alt+. steps the piece of work in hand on and Alt+, steps it back; with Shift as well they go through a shape's
 * door, in and out. (Not on ' and ;, the run's own step keys: a French keyboard types ' and " with the third and
 * fourth keys of its digit row, where Alt goes to a saved view.) These are the chords a button, a menu and the
 * sheet of keys show: every keyboard reaches them. Each step keeps a function key as a second way, for hands
 * that know a debugger's: F8, F7 and Shift+F8 are "step over", "step into" and "step out" in the JetBrains
 * tools, beside the breakpoint's F9 (F10 opens the app's menus and F11 is the browser's full screen); Step back
 * has a key in no debugger and takes the one left of the four, Shift+F7. Alt+L is the card's; Alt+V is the
 * camera's, for the piece's point of view (Alt+8, beside the 8 that follows, goes to the eighth saved view).
 * A key is free only when `chordConflicts()` names none of these ids, and when src/commands/digitRow.test.ts
 * still reaches every saved view: the tests ask both.
 */

const STEP_IDS: Readonly<Record<Move, string>> = { over: STEP_OVER, into: STEP_INTO, out: STEP_OUT, back: STEP_BACK }
const STEP_KEYS: Readonly<Record<Move, string[]>> = { over: ['Alt+.', 'F8'], into: ['Alt+Shift+.', 'F7'], out: ['Alt+Shift+,', 'Shift+F8'], back: ['Alt+,', 'Shift+F7'] }
/** The order the four are listed in: forward first, as a debugger's bar has them. */
const MOVES: readonly Move[] = ['over', 'into', 'out', 'back']

/**
 * One step. It moves the playhead and edits nothing, so it runs while the stage swaps one diagram for another,
 * as the run's own commands do: a second press made while the stage is on its way into a diagram is not lost.
 * On a picture, where it would make the first run, it makes none and says where its stories play.
 */
function stepCommand(move: Move): CommandDef {
  return {
    id: STEP_IDS[move],
    title: STEP_TITLES[move],
    group: 'Factory',
    keys: STEP_KEYS[move],
    keywords: STEP_KEYWORDS[move],
    duringSwap: true,
    run: unlessFirstRunOfPicture(() => step(move)),
    enabled: () => whyNot(move) === undefined,
    meta: { hint: STEP_HINTS[move], unavailable: () => whyNot(move) },
  }
}

/** Why the card cannot be brought onto the stage, or undefined when it can: a tutorial's card leads, or there is no run to step. */
function noCard(): string | undefined {
  if (lessonLeads()) return LESSON_LEADS
  return runOnStage(useRun.getState().run, factoryGraph()) ? undefined : playFirstNow()
}

/** Why the camera cannot go with a piece of work, or undefined when it can: there is a run, and a piece to take in hand. */
function noPov(): string | undefined {
  if (!useRun.getState().run) return playFirstNow()
  return pieceNow() !== null || canTakeOne() ? undefined : NO_PIECE
}

/**
 * Holds the camera on the piece of work in hand, and again lets it go; with none in hand it takes one in hand
 * with the camera, by `run.follow` and its own choice. The piece stays in hand either way: letting it go is
 * key 8's and the bar's.
 */
function togglePov(): void {
  if (pieceNow() === null) runCommand('run.follow')
  else useRun.getState().holdCamera()
}

export function runDebugCommands(): CommandDef[] {
  return onlyIn('factory', [
    ...MOVES.map(stepCommand),
    {
      id: STEP_CARD,
      title: CARD_TITLE,
      group: 'Factory',
      keys: ['Alt+L'],
      keywords: CARD_KEYWORDS,
      run: toggleCard,
      enabled: () => noCard() === undefined,
      checked: cardOnStage,
      meta: { hint: () => (cardOnStage() ? `Again: ${CARD_AWAY_TITLE.toLowerCase()}` : CARD_HINT), unavailable: noCard },
    },
    {
      id: POV,
      title: POV_TITLE,
      group: 'Factory',
      keys: ['Alt+V'],
      keywords: POV_KEYWORDS,
      run: togglePov,
      enabled: () => noPov() === undefined,
      checked: () => pieceNow() !== null && useRun.getState().cameraHeld,
      meta: { hint: () => (useRun.getState().cameraHeld && pieceNow() !== null ? `Again: ${POV_OFF_TITLE.toLowerCase()}` : POV_HINT), unavailable: noPov },
    },
  ])
}
