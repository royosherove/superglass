import { SWITCH_STANDS } from '../api/switchStands'
import { DID, refusedBecause, SWITCH_WORDS } from '../api/view'
import type { UiSwitch, ViewSwitches } from '../api/view'
import { getCommand } from '../commands/registry'
import { useUI } from '../store/uiStore'
import type { UIState } from '../store/uiStore'
import { switchHeldNow } from './doneAtOnce'
import { SEND_SAID } from './sendAsked'
import { press } from './speedAsked'

/*
 * The three switches of the page of the person that a `view` action turns: dark or light (`theme`), the signs
 * that a run draws for waiting work (`waits`) and the spotlight while presenting (`spotlight`). Each goes by
 * the command of the person, pressed only where the switch does not stand as asked, so that every sentence of
 * that command holds and the one thing kept is what the command keeps: its key of the browser. Nothing is
 * written into the drawing. A list that holds one is judged as it arrives and again as the action is obeyed
 * (./doneAtOnce.ts): it is done at once or not at all, and the answer says what the page did.
 */

/** A switch by its word: the command of the person that turns it, and how it stands in the store. How a sentence says a way that it stands: `SWITCH_STANDS`. */
const SWITCHES: { [Word in UiSwitch]: { command: string; of: (ui: UIState) => Required<ViewSwitches>[Word] } } = {
  theme: { command: 'view.theme', of: (ui) => ui.theme },
  waits: { command: 'factory.waits', of: (ui) => ui.waits },
  spotlight: { command: 'factory.present.spotlight', of: (ui) => ui.roomLight },
}

/** How the three switches stand on this page, for its report. It reads the store alone: nothing is pressed, no turn of a program is counted and no rest of a switch begins. */
export function switchesStand(ui: UIState): Required<ViewSwitches> {
  return { theme: SWITCHES.theme.of(ui), waits: SWITCHES.waits.of(ui), spotlight: SWITCHES.spotlight.of(ui) }
}

/** Most turns of one switch that a program does on a page until the person presses a key or a button of it: a switch that is turned again and again is a page that flashes. */
export const MOST_SWITCH_TURNS = 8

/** The least time from a turn of one switch, by the person or by a program, to the next turn of it by a program, in thousandths of a second: a page must never go from dark to light and back in a moment. */
export const SWITCH_REST_MS = 2000

/**
 * What the page reads of the world around it: its clock, in thousandths of a second, and whether the browser
 * marks an event as made by the person. A row of tests hands its own in their place: a test page marks no
 * event so, and no row waits.
 */
export const SWITCH_READS = {
  now: (): number => performance.now(),
  ofPerson: (event: Event): boolean => event.isTrusted,
}

/** What a switch answers of its own; why a command is greyed is the sentence of that command. `stands`: a way that the switch stands, as `SWITCHES` says it. */
export const SWITCH_SAID = {
  done: (stands: string): string => `${DID.done}; ${stands} now, and the browser of the person keeps it as after their own press.`,
  stands: (stands: string): string => `${DID.nothing}; ${stands} already.`,
  notHere: refusedBecause('The command of the person that turns this switch cannot run on this page as it stands: nothing was changed.'),
  soon: refusedBecause(`This switch was turned a moment ago, and a program turns one switch once in ${SWITCH_REST_MS / 1000} seconds at the most: nothing was changed. Tell the person so; do not try again at once.`),
  most: (title: string): string => refusedBecause(`${MOST_SWITCH_TURNS} turns by a program are the most for one page. Tell the person: their command "${title}" turns it. Do nothing else: no reload, no change to what they made.`),
} as const

/** How often a program turned each switch since the person last pressed a key or a button of the page, or since the page was loaded. */
const turned: Record<UiSwitch, number> = { theme: 0, waits: 0, spotlight: 0 }
/** When each switch last turned, by the clock of the page, whoever turned it: the person by their command or a program by its ask. */
const turnedAt: Record<UiSwitch, number> = { theme: -Infinity, waits: -Infinity, spotlight: -Infinity }
let countsFromPress = false

/* Heard from the moment the page is loaded, so that a turn of the person before the first ask of a program starts the clock of its switch too. */
useUI.subscribe((ui, was) => {
  for (const word of SWITCH_WORDS) if (SWITCHES[word].of(ui) !== SWITCHES[word].of(was)) turnedAt[word] = SWITCH_READS.now()
})

/** A press of the person puts every count back to nought: the page that they work at is theirs to have turned again. A key or a press that a script made is none of theirs. */
function countFromPressOfPerson(): void {
  if (countsFromPress || typeof window === 'undefined') return
  countsFromPress = true
  const anew = (event: Event): void => {
    if (SWITCH_READS.ofPerson(event)) SWITCH_WORDS.forEach((word) => (turned[word] = 0))
  }
  window.addEventListener('keydown', anew, true)
  window.addEventListener('pointerdown', anew, true)
}

/** The word of the one switch that an action carries with nothing beside it and a value that the word takes; undefined for any other action. */
function switchOf(action: Record<string, unknown>): UiSwitch | undefined {
  const word = SWITCH_WORDS.find((one) => action[one] !== undefined)
  if (word === undefined || Object.keys(action).length !== 2) return undefined
  const asked = action[word]
  return (word === 'theme' ? asked === 'dark' || asked === 'light' : typeof asked === 'boolean') ? word : undefined
}

/**
 * Turns one switch of the page to what the action asks, by the command of the person. Where it stands so
 * already there is nothing to do; where the command is greyed the answer is the refusal with its reason. A
 * program turns each switch a bounded number of times until the person presses a key or a button, and no
 * sooner than `SWITCH_REST_MS` after the switch last turned, by the person or by a program: a turn that comes
 * sooner is refused, not kept for later, and is none of the counted. The person themselves is never held.
 * False for an action that carries more than its one switch.
 */
export function applySwitch(action: Record<string, unknown>): string | false {
  const word = switchOf(action)
  if (word === undefined) return false
  const held = switchHeldNow(action)
  if (held !== null) return held
  if (useUI.getState().exporting) return SEND_SAID.filming
  const { command, of } = SWITCHES[word]
  const said = SWITCH_STANDS[word]
  const asked = action[word]
  if (of(useUI.getState()) === asked) return SWITCH_SAID.stands(said(asked))
  countFromPressOfPerson()
  if (turned[word] >= MOST_SWITCH_TURNS) return SWITCH_SAID.most(getCommand(command)?.title ?? command)
  if (SWITCH_READS.now() - turnedAt[word] < SWITCH_REST_MS) return SWITCH_SAID.soon
  const pressed = press(command)
  if (pressed !== true) return pressed === undefined ? SWITCH_SAID.notHere : refusedBecause(pressed)
  turned[word]++
  return SWITCH_SAID.done(said(asked))
}
