/*
 * How many runs one list of view actions has the page begin. Each list has a count of its own. What is counted
 * is what an action of the list asks of the store of the run in its own turn: the caller lays those calls inside
 * `ownTurn`, which runs them at once and holds nothing that waits. So a run that the page begins by itself, or
 * that a key or a command of the person begins while the list waits, is never in a turn: it is neither counted
 * nor refused. With no turn the door of the store lets every run in.
 */

/** The most runs that one list of view actions has the page begin. */
export const MOST_RUNS_OF_A_LIST = 16

/** What an action answers whose run was not begun, behind the word for what became of the action: fixed words, with the number alone read. */
export const RUN_NOT_BEGUN_SAID = `One list of view actions has the page begin ${MOST_RUNS_OF_A_LIST} runs at the most, and this list has reached it: the run that this action needs was not begun, and what needs it was not done. Send the action in a next request, after this one is answered.`

/** The count of one list. */
export interface ListCount {
  /** Runs `calls` at once as the own turn of an action of this list and gives back what they gave. They wait for nothing. */
  ownTurn<T>(calls: () => T): T
  /** True where a run was refused in a turn of this list since this was asked last. */
  refusedSinceAsked(): boolean
}

interface Counted {
  tried: number
  refused: boolean
}

/** The count of the list whose action is in its own turn now. */
let inTurn: Counted | null = null

/** Opens the count of one list. Nothing is kept of it outside a turn, so a list that ends, however it ends, leaves nothing open. */
export function listBegins(): ListCount {
  const mine: Counted = { tried: 0, refused: false }
  return {
    ownTurn(calls) {
      const before = inTurn
      inTurn = mine
      try {
        return calls()
      } finally {
        inTurn = before
      }
    },
    refusedSinceAsked() {
      const { refused } = mine
      mine.refused = false
      return refused
    },
  }
}

/** Every try of a run since the page was loaded, in a turn of a list and outside one alike: it only grows. */
let triedInAll = 0

/** That total: whoever reads it before a piece of work and behind it learns whether a run was tried meanwhile, by whatever way. */
export function runsTriedInAll(): number {
  return triedInAll
}

/** The door of the store says so for every try of a run, also one that the engine cannot take. */
export function runTried(): void {
  triedInAll++
  if (inTurn !== null) inTurn.tried++
}

/** True where the list in turn has tried its most: the run that is asked for is not begun, and the count notes it. */
export function runRefused(): boolean {
  if (inTurn === null || inTurn.tried < MOST_RUNS_OF_A_LIST) return false
  inTurn.refused = true
  return true
}

/** The verbs of a `playback` action that ask the store of the run for a run in their own turn. */
const VERBS_THAT_ASK = ['play', 'step', 'back', 'sendOne', 'luck']

/** The fields of a `playback` action that do: a step or a moment to go to, a piece of work to follow. */
const FIELDS_THAT_ASK = ['beat', 'time', 'follow']

/** The slide of a `factory` action that asks for no run: the start of the run on the stage. */
const SLIDE_THAT_ASKS_NOT = 'first'

/** True for an action that by its form can ask for a run in its own turn: every other form begins none there. */
export function canAskForARun(action: unknown): boolean {
  if (typeof action !== 'object' || action === null) return false
  const a = action as Record<string, unknown>
  if (a.type === 'factory') return a.slide !== undefined && a.slide !== SLIDE_THAT_ASKS_NOT
  return a.type === 'playback' && (VERBS_THAT_ASK.includes(a.do as string) || FIELDS_THAT_ASK.some((field) => a[field] !== undefined))
}
