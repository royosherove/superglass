import { currentDoc } from '../../commands/context'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands } from '../../commands/registry'
import { phasesOf } from '../../model/phases'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { addPhase, askRemoveInHand, chipToNextCorner, hasSelection, hasShapesSelected, keyboardOnMark, laterPhaseOnStage, movePhase, moveWindowByKeys, phaseInHand, putWindowHome, sameInEvery, selectionChanges, showPhase, showWindowInView, startPhases, stepPhase, takeBackShown, thereAlways, windowInSight } from './actions'
import { phaseHoldsIn, startHolding } from './hold'
import { startWalking } from './walk'
import { rename } from './store'
import { putWindowAway, usePhasesWindow } from './windowKept'
import { AT_THE_FIRST, AT_THE_LAST, HINTS, KEYWORDS, NOTHING_SELECTED, NO_LATER_PHASE_SHOWN, NO_PHASES, NO_PHASE_IN_HAND, NO_SHAPES_SELECTED, noneChangesIn, OPEN_PHASES_FIRST, SAME_ALREADY, TITLES, WINDOW } from './words'

/**
 * The phases' commands. None has a key (no new chord): the bar's own arrows,
 * Home, End and Shift+Enter (F2 too) work while it has the keyboard, and "Next phase" and "Previous phase" from the list of
 * commands put the keyboard there. A command that cannot run says why.
 *
 * ONE LIST FOR BOTH INTERFACES: in Basic the commands are those of AI factory, with the same words and reasons.
 */

const PHASE_START = 'phase.start'
const PHASE_WINDOW = 'phase.window'
const PHASE_WINDOW_HIDE = 'phase.windowHide'
const PHASE_WINDOW_MOVE = 'phase.windowMove'
const PHASE_WINDOW_HOME = 'phase.windowHome'
const PHASE_CHIP_CORNER = 'phase.chipCorner'

function hasPhases(): boolean {
  return phasesOf(currentDoc()).length > 0
}

function phaseHoldsHere(): boolean {
  return phaseHoldsIn(useUI.getState())
}

/** Why a command that needs phases cannot run; undefined while it can. */
function noPhases(): string | undefined {
  return hasPhases() ? undefined : NO_PHASES
}

/** Why a command about the phase in hand cannot run. */
function noneInHand(): string | undefined {
  return noPhases() ?? (phaseHoldsHere() ? undefined : OPEN_PHASES_FIRST) ?? (phaseInHand() ? undefined : NO_PHASE_IN_HAND)
}

/** Why a command about the selected shapes cannot run. It runs in every view: the options hold the two fields everywhere. */
function noneSelected(): string | undefined {
  return noPhases() ?? (hasSelection() ? undefined : NOTHING_SELECTED)
}

/** Why a command about the selected shapes that change in a later phase cannot run. Connectors are passed over. */
function noShapes(): string | undefined {
  return noPhases() ?? (hasShapesSelected() ? undefined : NO_SHAPES_SELECTED)
}

/** Why what the selected shapes change in the phase shown cannot be taken back: it takes a later phase on the stage. */
function cannotTakeBack(): string | undefined {
  const phase = laterPhaseOnStage()
  return noShapes() ?? (phase === undefined ? NO_LATER_PHASE_SHOWN : selectionChanges(phase) ? undefined : noneChangesIn(phase.name))
}

/** Why the selected shapes cannot be made the same in every phase. It runs in every view and whichever phase is shown. */
function cannotBeSame(): string | undefined {
  return noShapes() ?? (selectionChanges() ? undefined : SAME_ALREADY)
}

/** Why the phase in hand cannot move one place earlier (-1) or later (1). */
function cannotMove(by: 1 | -1): string | undefined {
  const phases = phasesOf(currentDoc())
  const inHand = phaseInHand()
  const at = inHand ? phases.indexOf(inHand) : -1
  return noneInHand() ?? (by === -1 && at === 0 ? AT_THE_FIRST : by === 1 && at === phases.length - 1 ? AT_THE_LAST : undefined)
}

type Key = Exclude<keyof typeof TITLES, 'start' | 'open'>

function def(key: Key, run: () => void, unavailable: () => string | undefined): CommandDef {
  return { id: `phase.${key}`, title: TITLES[key], group: 'Factory', keywords: KEYWORDS, run, enabled: () => unavailable() === undefined, meta: { hint: HINTS[key], unavailable } }
}

/** `phase.start`: named by what it will do, which is another thing once the drawing has phases. */
function startDef(): CommandDef {
  const has = hasPhases()
  return { id: PHASE_START, title: has ? TITLES.open : TITLES.start, group: 'Factory', keywords: KEYWORDS, run: startPhases, meta: { hint: has ? HINTS.open : HINTS.start } }
}

/**
 * The window's commands, each with why it cannot run on a drawing that has phases (undefined while it can).
 * `phase.window` shows it from everywhere it is not in sight and `phase.windowHide` hides it where it is:
 * each can run where the other cannot, so a list or a menu that asks which can run reads the
 * one a person means: who types "show" is never handed "hide". `phase.windowMove` puts the keyboard on its grip,
 * from everywhere; `phase.windowHome` puts a window that a person moved back in its place. `phase.chipCorner` is
 * of what stays while the window is away: each run takes that chip one corner of the stage on; it waits while the
 * window is in sight and where no phase holds the stage.
 */
const WINDOW_COMMANDS = [
  { id: PHASE_WINDOW, key: 'show', run: showWindowInView, cannot: () => (windowInSight() ? WINDOW.show.cannot : undefined) },
  { id: PHASE_WINDOW_HIDE, key: 'hide', run: putWindowAway, cannot: () => (windowInSight() ? undefined : WINDOW.hide.cannot) },
  { id: PHASE_WINDOW_MOVE, key: 'move', run: moveWindowByKeys, cannot: () => undefined },
  { id: PHASE_WINDOW_HOME, key: 'home', run: putWindowHome, cannot: () => (usePhasesWindow.getState().at ? undefined : WINDOW.home.cannot) },
  { id: PHASE_CHIP_CORNER, key: 'corner', run: chipToNextCorner, cannot: () => (!phaseHoldsIn(useUI.getState()) ? WINDOW.corner.elsewhere : windowInSight() ? WINDOW.corner.cannot : undefined) },
] as const

function windowDefs(): CommandDef[] {
  return WINDOW_COMMANDS.map(({ id, key, run, cannot }) => {
    const unavailable = () => noPhases() ?? cannot()
    return { id, title: WINDOW[key].title, group: 'Factory', keywords: `${KEYWORDS} ${WINDOW[key].keywords}`, run, enabled: () => unavailable() === undefined, meta: { hint: WINDOW[key].hint, unavailable } }
  })
}

function defs(): CommandDef[] {
  return [
    startDef(),
    def('next', () => stepPhase(1), noPhases),
    def('back', () => stepPhase(-1), noPhases),
    def('everything', () => showPhase(null), noPhases),
    def('add', addPhase, noPhases),
    def('comesIn', () => keyboardOnMark('comesIn'), noneSelected),
    def('leaves', () => keyboardOnMark('goneFrom'), noneSelected),
    def('always', thereAlways, noneSelected),
    def('takeBack', takeBackShown, cannotTakeBack),
    def('same', sameInEvery, cannotBeSame),
    def('rename', () => rename(phaseInHand()?.id ?? null), noneInHand),
    def('earlier', () => movePhase(-1), () => cannotMove(-1)),
    def('later', () => movePhase(1), () => cannotMove(1)),
    def('remove', askRemoveInHand, noneInHand),
    ...windowDefs(),
  ]
}

/**
 * A command that is named by what it will do is named again, where it stands in the list, when that is another
 * thing: `phase.start` when the drawing gets its first phases or loses its last.
 */
function namedAgain(def: CommandDef): void {
  const command = getCommand(def.id)
  if (command && command.title !== def.title) registerCommands(splitDefs([def]))
}

let following = false

/**
 * The commands for the app's list (`commandDefs`), in both interfaces. From the first time the list is built
 * they follow the drawing, and the stage is held to the phase in hand (./hold.ts).
 */
export function phaseCommands(): CommandDef[] {
  if (!following) {
    following = true
    useDoc.subscribe((now, before) => {
      if (now.doc.phases !== before.doc.phases) namedAgain(startDef())
    })
    startHolding()
    startWalking()
  }
  return defs()
}
