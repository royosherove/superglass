import type { WelcomePlace } from '../factory/welcomeOnce'
import type { Ringed } from './placeByRing'
import type { Pressed } from './pressKept'

/** What a card of the tutorials remembers from one placing to the next. */
export interface Remembered {
  /** Where it was last put, and how low its foot, with its buttons, then reached. */
  stands: WelcomePlace | null
  foot: number
  /** The task it was last placed for, by the engine's own word for it (./cardPage.ts); null with none. */
  task: string | null
  /** The ring it was last placed by, and the stage's size then. */
  by: Ringed | null
  size: string
  /** A placing that was put off while the card stayed where it stood. */
  owed: boolean
  /** Where the pointer was last seen in the window, and whether it was on the card then: it came there by its own move. */
  pointer: { x: number; y: number } | null
  onCard: boolean
  /** The last press on one of its buttons, while the pointer rests where it pressed (./pressKept.ts). */
  pressed: Pressed | null
}

export const nothingYet = (): Remembered => ({ stands: null, foot: 0, task: null, by: null, size: '', owed: false, pointer: null, onCard: false, pressed: null })

/**
 * Whether the pointer rests on the card: it came onto the card by its own move, and was last seen inside the box
 * the card was last put in. A card that comes to stand under a pointer at rest is not held by it, and neither is
 * one the pointer has left. `stage`: the corner of the stage in the window, which the card's place is counted from.
 */
export function pointerRestsOn({ onCard, stands, foot, pointer }: Remembered, stage: { left: number; top: number }): boolean {
  if (!onCard || stands === null || pointer === null) return false
  const across = pointer.x - stage.left
  const down = pointer.y - stage.top
  return across >= stands.left && across <= stands.left + stands.width && down >= stands.top && down <= foot
}

/**
 * Whether the card stands for this task: it was last placed for it. A CARD THAT COMES BACK FOR THE TASK IT STOOD
 * AT TAKES THE PLACE IT STOOD AT, WHILE THAT PLACE HOLDS: the interface was hidden, or
 * "Present" was on, the card was not on the page meanwhile, and a person looks for it where they left it. So no
 * task began for such a card: it is a standing card, which stays while its place holds (./placeByRing.ts) and is
 * placed anew as one is (./placedAnew.ts). `task`: the engine's word for the task in hand; null with none (a
 * tutorial that has ended or was left has another card).
 */
export function standsFor({ task, stands }: Remembered, taskNow: string | null): boolean {
  return taskNow !== null && task === taskNow && stands !== null
}
