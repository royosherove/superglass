import { currentDoc } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { phasesOf } from '../../model/phases'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { addPhase, askRemoveInHand, hasSelection, keyboardOnMark, movePhase, moveWindowByKeys, phaseInHand, putWindowHome, showPhase, showWindowInView, startPhases, stepPhase, thereAlways, windowInSight } from './actions'
import { phaseHoldsIn, startHolding } from './hold'
import { startWalking } from './walk'
import { rename } from './store'
import { putWindowAway, usePhasesWindow } from './windowKept'
import { AT_THE_FIRST, AT_THE_LAST, HINTS, KEYWORDS, NOTHING_SELECTED, NO_PHASES, NO_PHASE_IN_HAND, OPEN_PHASES_FIRST, TITLES, WINDOW } from './words'

/**
 * The phases' commands. None has a key (no new chord): the bar's own arrows,
 * Home, End and Shift+Enter (F2 too) work while it has the keyboard, and "Next phase" and "Previous phase" from the list of
 * commands put the keyboard there. A command that cannot run says why.
 *
 * IN BASIC THE COMMANDS DO NOT EXIST: Basic stays what it is, to the count of its list of commands.
 */

const PHASE_START = 'phase.start'
const PHASE_WINDOW = 'phase.window'
const PHASE_WINDOW_HIDE = 'phase.windowHide'
const PHASE_WINDOW_MOVE = 'phase.windowMove'
const PHASE_WINDOW_HOME = 'phase.windowHome'
const IDS = [PHASE_WINDOW, PHASE_WINDOW_HIDE, PHASE_WINDOW_MOVE, PHASE_WINDOW_HOME, PHASE_START, 'phase.next', 'phase.back', 'phase.everything', 'phase.add', 'phase.comesIn', 'phase.leaves', 'phase.always', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove']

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
 * from everywhere; `phase.windowHome` puts a window that a person moved back in its place.
 */
const WINDOW_COMMANDS = [
  { id: PHASE_WINDOW, key: 'show', run: showWindowInView, cannot: () => (windowInSight() ? WINDOW.show.cannot : undefined) },
  { id: PHASE_WINDOW_HIDE, key: 'hide', run: putWindowAway, cannot: () => (windowInSight() ? undefined : WINDOW.hide.cannot) },
  { id: PHASE_WINDOW_MOVE, key: 'move', run: moveWindowByKeys, cannot: () => undefined },
  { id: PHASE_WINDOW_HOME, key: 'home', run: putWindowHome, cannot: () => (usePhasesWindow.getState().at ? undefined : WINDOW.home.cannot) },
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
    def('rename', () => rename(phaseInHand()?.id ?? null), noneInHand),
    def('earlier', () => movePhase(-1), () => cannotMove(-1)),
    def('later', () => movePhase(1), () => cannotMove(1)),
    def('remove', askRemoveInHand, noneInHand),
    ...windowDefs(),
  ]
}

/** Brings the registry in line with the interface: the commands come with AI factory and go with Basic. */
function followInterface(): void {
  const there = getCommand(PHASE_START) !== undefined
  if (inFactory() && !there) registerCommands(splitDefs(defs()))
  else if (!inFactory() && there) {
    unregisterCommands(IDS)
    forgetCommandMeta(IDS)
  }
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
 * The commands for the app's list (`commandDefs`): there in AI factory, not in Basic. From the first time the
 * list is built they follow the interface and the drawing, and the stage is held to the phase in hand (./hold.ts).
 */
export function phaseCommands(): CommandDef[] {
  if (!following) {
    following = true
    useUI.subscribe((now, before) => {
      if (now.appMode !== before.appMode) followInterface()
    })
    useDoc.subscribe((now, before) => {
      if (now.doc.phases !== before.doc.phases) namedAgain(startDef())
    })
    startHolding()
    startWalking()
  }
  return inFactory() ? defs() : []
}
