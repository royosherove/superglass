import { isRecord } from '../api/fields'
import { DID, LUCK_WORDS, refusedBecause } from '../api/view'
import type { UiLuck } from '../api/view'
import { openScenario, useRun } from '../factory'
import { luckFor } from '../factory/lucks/choose'
import { useUI } from '../store/uiStore'
import { LUCK_COMMANDS } from '../ui/factory/lucks/commands'
import { tallyToChoose } from '../ui/factory/lucks/show'
import { sendHeldNow } from './doneAtOnce'
import { SEND_SAID } from './sendAsked'
import { press } from './speedAsked'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS } from './switchAsked'

/*
 * One of the forty runs of the load put on the stage, asked by the verb `luck` of a `playback`: the worst, the
 * typical one, the best, or the own run of the scenario again. It goes by the command of the person, so that
 * every reason of that command holds here: the run is worked out again with that luck, the count stays as it
 * is and nothing is written into the drawing. A list that holds one is judged as it arrives and again as the
 * action is obeyed (./doneAtOnce.ts): it is done at once or not at all, and the answer says what the page did.
 * Each run shown is one run of the load worked out on the page of the person, so that a program is given as
 * many as a switch has turns and the rest of a switch between two (./switchAsked.ts), and of the lucks of one
 * list the last alone is worked out.
 */

/** Most runs that a program shows on a page until the person presses a key or a button of it. */
const MOST_LUCKS = MOST_SWITCH_TURNS

/** The least time from one run that a program showed to the next, in thousandths of a second. */
const LUCK_REST_MS = SWITCH_REST_MS

/** How a sentence names the run that each word shows. */
const RUN_SAID: Record<UiLuck, string> = {
  worst: 'the worst of the 40 runs',
  typical: 'the typical one of the 40 runs',
  best: 'the best of the 40 runs',
  own: 'the own run of the scenario',
}

/** What the verb answers of its own; why a command is greyed is the sentence of that command. */
export const LUCK_SAID = {
  shown: (luck: UiLuck): string => `${DID.done}; the stage plays ${RUN_SAID[luck]} now, and nothing was written into the drawing.`,
  stands: (luck: UiLuck): string => `${DID.nothing}; the stage plays ${RUN_SAID[luck]} already.`,
  basic: refusedBecause('This page shows Basic, where no run is counted. The 40 runs are of a scenario in AI factory.'),
  notHere: refusedBecause('The command of the person that shows this run cannot run on this page as it stands: nothing was changed.'),
  bound: refusedBecause(`A program shows another run once in ${LUCK_REST_MS / 1000} seconds, and ${MOST_LUCKS} times until the person presses a key or a button of the page: nothing was changed. Tell the person so; do not try again at once.`),
  later: `${DID.nothing}; a later luck of this list says which run the stage plays, and this one was not worked out.`,
} as const

/** True where the run on the stage is the one that the word names, by the count that is in: no count is made to know it. */
function onStage(luck: UiLuck): boolean {
  const seed = luckFor(tallyToChoose(), luck, openScenario().clock.seed)
  return seed !== null && useRun.getState().run?.seed === seed
}

/** How many runs a program showed since the person last pressed a key or a button of the page, or since the page was loaded. */
let shown = 0
/** When a program last showed a run, by the clock of the page. */
let shownAt = -Infinity
let countsFromPress = false

/** A press of the person gives every showing back, and leaves the rest as it is. A key or a press that a script made is none of theirs. */
function countFromPressOfPerson(): void {
  if (countsFromPress || typeof window === 'undefined') return
  countsFromPress = true
  const anew = (event: Event): void => {
    if (SWITCH_READS.ofPerson(event)) shown = 0
  }
  window.addEventListener('keydown', anew, true)
  window.addEventListener('pointerdown', anew, true)
}

/** True for a `playback` that asks for a run by one of the four words and carries nothing beside it. */
const asksLuck = (action: unknown): boolean => isRecord(action) && action.type === 'playback' && action.do === 'luck' && Object.keys(action).length === 3 && LUCK_WORDS.some((word) => word === action.luck)

/**
 * For the lucks of one list: true for each that a later luck of the list follows. The person would see the
 * last alone, so that the ones before it are answered `LUCK_SAID.later` and not worked out.
 */
export function lucksBehindLater(actions: readonly unknown[]): (at: number) => boolean {
  const last = actions.findLastIndex(asksLuck)
  return (at) => at < last && asksLuck(actions[at])
}

/**
 * Shows one of the forty runs of the load, by the command of the person. Where the stage plays that run
 * already there is nothing to do and nothing is pressed; where the command is greyed the answer is the refusal
 * with its reason. A program is shown `MOST_LUCKS` runs until the person presses a key or a button, and none
 * sooner than `LUCK_REST_MS` after the one before it: a luck beyond either is refused, not kept for later, and
 * is none of the counted. The person themselves is never held. False for a word that names no run.
 */
export function applyLuck(asked: unknown): string | false {
  const luck = LUCK_WORDS.find((word) => word === asked)
  if (luck === undefined) return false
  const held = sendHeldNow()
  if (held !== null) return held
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return LUCK_SAID.basic
  if (ui.exporting) return SEND_SAID.filming
  if (onStage(luck)) return LUCK_SAID.stands(luck)
  countFromPressOfPerson()
  if (shown >= MOST_LUCKS || SWITCH_READS.now() - shownAt < LUCK_REST_MS) return LUCK_SAID.bound
  const pressed = press(LUCK_COMMANDS[luck])
  if (pressed !== true) return pressed === undefined ? LUCK_SAID.notHere : refusedBecause(pressed)
  shown++
  shownAt = SWITCH_READS.now()
  return LUCK_SAID.shown(luck)
}
