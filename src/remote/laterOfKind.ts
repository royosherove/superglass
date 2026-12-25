import { isRecord } from '../api/fields'
import { DID, readSpeed } from '../api/view'
import { nameNow } from '../factory/words'
import type { ID, WhatIf } from '../model/types'

/*
 * The last of a kind. Where several actions of one list set the same thing of the page, each whole, and nothing
 * but such settings stands between them, the page carries out the last: nothing between them waits for the
 * page, shows what an earlier one set or reads it, so that the page ends where the whole list would have put
 * it. A kind is the one thing that an action sets where it stands alone in its action; `KINDS` has a row for
 * each. An earlier one is answered `LATER_OF_KIND_SAID`. A luck keeps its own rule (./luckAsked.ts).
 */

/** What an earlier action of a kind answers: fixed words, whatever the list and the drawing hold. It does not say that the later one was done, which may be refused. */
export const LATER_OF_KIND_SAID = `${DID.nothing}; a later action of this list decides the same thing, and this one was not carried out.`

/** What the rule reads of the page as an action comes to its turn. Reading it writes nothing. */
export interface StageSet {
  /** The what-if on the stage, or null. */
  whatIf: ID | null
  /** The what-ifs of the scenario in hand. */
  whatIfs: readonly Pick<WhatIf, 'id' | 'name'>[]
  /** True while the run is compared with another. */
  compares: boolean
}

type Action = Record<string, unknown>

interface Kind {
  /** True for an action that sets the thing whole and carries no field beside it. */
  sets: (action: Action) => boolean
  /** True for a later one that will set the thing on the page as it stands: one that names what is not there sets nothing. */
  decides: (later: Action, stage: () => StageSet) => boolean
  /** True where the earlier one leaves something on the page that the last one does not lay again: it is carried out then. */
  leaves: (earlier: Action, last: Action, stage: () => StageSet) => boolean
}

/** The what-if that an action puts on the stage: null for none, undefined where it names one that the scenario in hand does not have. */
function whatIfPut(action: Action, whatIfs: StageSet['whatIfs']): ID | null | undefined {
  const asked = action.whatIf
  if (typeof asked !== 'string') return null
  const called = (name: string): ID | undefined => whatIfs.find((one) => one.name.trim().toLowerCase() === name.trim().toLowerCase())?.id
  return whatIfs.find((one) => one.id === asked)?.id ?? called(asked) ?? called(nameNow(asked))
}

const KINDS = {
  /** The speed by one of the steps of the playback bar. A step up or down adds to what stands and is no kind. The store keeps the speed and nothing else of it. */
  speed: {
    sets: (action) => action.type === 'playback' && action.do === 'speed' && typeof readSpeed(action.speed) === 'number' && Object.keys(action).length === 3,
    decides: () => true,
    leaves: () => false,
  },
  /**
   * A what-if alone. One that changes what the stage holds also forgets what the last change did and ends a
   * comparison with that what-if itself: so every one is carried out while the run is compared, and so is an
   * earlier one that changes the stage where the last one would find the stage as it stands now.
   */
  whatIf: {
    sets: (action) => action.type === 'factory' && (action.whatIf === null || typeof action.whatIf === 'string') && Object.keys(action).length === 2,
    decides: (later, stage) => whatIfPut(later, stage().whatIfs) !== undefined,
    leaves: (earlier, last, stage) => {
      const { whatIf, whatIfs, compares } = stage()
      const changes = (action: Action): boolean => ![undefined, whatIf].includes(whatIfPut(action, whatIfs))
      return compares || (changes(earlier) && !changes(last))
    },
  },
} as const satisfies Record<string, Kind>

type KindId = keyof typeof KINDS
const KIND_IDS = Object.keys(KINDS) as KindId[]

/** The kind of an action, by its form alone; null for an action that has none. */
const kindOf = (action: unknown): KindId | null => (isRecord(action) ? (KIND_IDS.find((id) => KINDS[id].sets(action)) ?? null) : null)

/**
 * For the actions of one list: true for each that is not carried out, because a later action of its kind
 * decides the same thing and every action between the two has a kind too. Asked as the action comes to its
 * turn, since an action before it may have taken another scenario in hand; nothing inside one stretch of
 * such settings does, so that the last one that decides is looked for once a stretch.
 */
export function laterOfKind(actions: readonly unknown[], stage: () => StageSet): (at: number) => boolean {
  const kinds = actions.map(kindOf)
  // Where the stretch of each action ends: the last action from it on with no action without a kind before it.
  const ends = new Array<number>(actions.length)
  for (let at = actions.length - 1; at >= 0; at--) ends[at] = at + 1 < actions.length && kinds[at + 1] !== null ? ends[at + 1] : at
  const lasts = new Map<string, number>()
  return (at) => {
    const kind = kinds[at] ?? null
    if (kind === null) return false
    const row: Kind = KINDS[kind]
    const stretch = `${kind} ${ends[at]}`
    let last = lasts.get(stretch)
    if (last === undefined) {
      last = -1
      for (let later = ends[at]; later > at && last < 0; later--) if (kinds[later] === kind && row.decides(actions[later] as Action, stage)) last = later
      lasts.set(stretch, last)
    }
    return last > at && !row.leaves(actions[at] as Action, actions[last] as Action, stage)
  }
}
