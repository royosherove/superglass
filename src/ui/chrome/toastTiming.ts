/**
 * How long a message stays on screen (finding a11y-11). The store that raises messages lets go of each after
 * a fixed 3.2 seconds (6 for an error) whatever its length; the chrome keeps showing it for as long as it takes
 * to read, and an error for as long as it takes to be dealt with. Pure, so the rule can be tested.
 */

export type ToastTone = 'info' | 'success' | 'error'

/** No message is up for less than this. */
export const MIN_READING_MS = 4000
/** About 200 words a minute, with room to find the message first. */
export const MS_PER_CHARACTER = 60
/** A message that needs longer than this is not a toast; it still goes after this long (it can be read again). */
export const MAX_READING_MS = 20_000
/** After the pointer or the keyboard lets go of the messages, they stay at least this much longer. */
export const GRACE_MS = 1500
/** The most messages on screen at once. */
export const MAX_SHOWN = 4

/**
 * The shortest time the store itself keeps any message. One that leaves the store sooner was taken back on
 * purpose (replaced by a newer one, or dismissed), so it goes at once instead of staying to be read.
 */
export const STORE_SHORTEST_MS = 3200
/** The least time of a message that offers a command: as long as the store keeps it (`messageLife`). */
export const OFFER_READING_MS = 12000

/**
 * How long the message stays, in milliseconds; null for one that stays until it is dismissed. Errors do: they
 * say that something went wrong, sometimes that work is at risk, and must not slip by unread.
 */
export function readingTime(message: string, tone: ToastTone, offers = false): number | null {
  if (tone === 'error') return null
  return Math.min(MAX_READING_MS, Math.max(offers ? OFFER_READING_MS : MIN_READING_MS, message.trim().length * MS_PER_CHARACTER))
}

/**
 * Whether a message that has just left the store was taken back on purpose (replaced, dismissed, said of
 * something that is over) rather than let go of by the store's own timer. One taken back goes at once, however
 * long it stood; one whose time ran out there stays to be read.
 *
 * `ranOut` is the store's own word for it (`toastsRunningOut` of the store, noted as the message left:
 * `StoreTimes` of toastList.ts), and that alone tells: a message said again and again in the store (the stop of
 * a run, for as long as the run stands there) is held for many lives and is taken back all the same. Where
 * nobody heard the store as the message left, how long the store held it tells: less than it keeps any message.
 */
export function wasTakenBack(shownForMs: number, ranOut?: boolean): boolean {
  if (ranOut !== undefined) return !ranOut
  // Timers are never early, but allow for one that fires within the same frame as its deadline.
  return shownForMs < STORE_SHORTEST_MS - 50
}

/** The most messages the store holds at once: one more pushes the oldest out (`toasts.slice(-3)` in uiStore.ts). */
export const STORE_HOLDS = 4

/**
 * Whether a message that has just left the store only made way for newer ones, which is not being taken
 * back: new messages arrived with the same change, the store is full, and everything in it is newer.
 * `storeIds` are the ids the store holds now (it numbers messages upwards), `arrived` how many are new.
 */
export function wasPushedOut(id: number, storeIds: readonly number[], arrived: number): boolean {
  return arrived > 0 && storeIds.length >= STORE_HOLDS && storeIds.every((other) => other > id)
}

export interface Lingering {
  /** Leaving: fading out, about to be removed. */
  leaving: boolean
  /** Stays until dismissed. */
  sticky: boolean
  /** Says that something went wrong: the last to make way. */
  error?: boolean
}

/**
 * Which of the messages on screen must make way so that no more than `MAX_SHOWN` stay: the oldest first,
 * one that goes by itself before one that waits to be dismissed, and an error last of all (it must not slip
 * by unread because other things were said after it). Returns the indexes to let go of.
 */
export function overflow(shown: readonly Lingering[], max = MAX_SHOWN): number[] {
  const staying = shown.map((s, index) => ({ ...s, index })).filter((s) => !s.leaving)
  let excess = staying.length - max
  if (excess <= 0) return []
  const out: number[] = []
  const waiting = staying.filter((s) => s.sticky)
  for (const group of [staying.filter((s) => !s.sticky), waiting.filter((s) => !s.error), waiting.filter((s) => s.error)]) {
    for (const s of group) {
      if (excess === 0) break
      out.push(s.index)
      excess--
    }
  }
  return out.sort((a, b) => a - b)
}
