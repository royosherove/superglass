import { browserKey, saveTabJson, savedTabJson } from '../../store/browserMemory'
import { useUI } from '../../store/uiStore'
import { isAwsOnly } from './aws'

/**
 * The concepts picked lately, most recent first. The library repeats them at its top, because a diagram
 * is mostly built from the same handful of concepts, reached for again and again.
 *
 * Kept for the session: in memory, and in the tab's session storage so a reload does not lose it.
 */

/** How many picks are remembered. */
export const RECENT_LIMIT = 8

/** The list after `id` was picked: `id` in front, once, and never more than `limit` entries. */
export function withRecent(list: readonly string[], id: string, limit = RECENT_LIMIT): string[] {
  return [id, ...list.filter((other) => other !== id)].slice(0, Math.max(0, limit))
}

const STORAGE_KEY = browserKey('recentConcepts')

/** What the tab kept of the list; anything there that is not ours starts it afresh. */
function load(): string[] {
  const saved = savedTabJson(STORAGE_KEY)
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string').slice(0, RECENT_LIMIT) : []
}

let recent = load()

/** Ids of the concepts picked lately, most recent first. Some may no longer be in the catalogue. */
export function recentConcepts(): readonly string[] {
  return recent
}

/** Notes that a concept was picked. */
export function rememberConcept(id: string): void {
  if (recent[0] === id) return
  recent = withRecent(recent, id)
  saveTabJson(STORAGE_KEY, recent)
}

/** Forgets every pick. */
export function forgetRecentConcepts(): void {
  if (recent.length === 0) return
  recent = []
  saveTabJson(STORAGE_KEY, recent)
}

/**
 * The concept the door "AWS" armed, for as long as it stays armed. The door remembers its own picks (the slot
 * "AWS" of lastUsed.ts), so none of them is one of the recent ones: also not AWS Bedrock, which the catalogue
 * has too and which is a recent one when it is picked anywhere else.
 */
let doorPick: string | null = null
/** True while the door is arming its pick. */
let arming = false

/** The concept the place tool is armed with, if any. */
function armedNow(state = useUI.getState()): string | undefined {
  return state.tool === 'place' ? state.placing?.concept : undefined
}

/** Runs `arm`, which arms the concept `id` for the door "AWS": that pick never enters the recent ones. */
export function armForDoor(id: string, arm: () => void): void {
  // Already in hand from somewhere else: that pick was noted when it was made, and stays noted.
  if (armedNow() !== id) doorPick = id
  arming = true
  try {
    arm()
  } finally {
    arming = false
  }
  // Nothing was armed after all (the command cannot run just now): the door holds nothing.
  if (armedNow() !== doorPick) doorPick = null
}

// Whatever arms the place tool with a concept is a pick: the library itself, the command palette, a hotkey.
useUI.subscribe((state, previous) => {
  if (state.placing === previous.placing) return
  const concept = armedNow(state)
  // What the door armed is the door's while it stays in hand: once it was put down, however that was done, the
  // same concept armed again is a pick like any other.
  if (doorPick !== null && !arming && armedNow(previous) !== doorPick) doorPick = null
  if (concept === doorPick) return
  doorPick = null
  // The library repeats concepts of its own list: a service of AWS is the door's to remember (lastUsed.ts).
  if (concept && !isAwsOnly(concept)) rememberConcept(concept)
})
