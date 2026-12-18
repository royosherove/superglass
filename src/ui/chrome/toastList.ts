import type { Toast } from '../../store/uiStore'
import { overflow, readingTime, wasPushedOut, wasTakenBack } from './toastTiming'

/**
 * The messages on screen, and how that list follows the store's (finding a11y-11).
 *
 * The store raises a message and lets go of it after a fixed few seconds; what is on screen follows its own
 * clock (`toastTiming.ts`). The two must still agree on one thing, which is the store's own rule: the same
 * thing said again while it is still up is not said twice, it stays up for as long again. The store keeps that
 * rule for as long as it holds the message; this keeps it for as long as the message is on screen.
 *
 * Pure, so every rule can be tested.
 */

export interface ShownToast {
  /** The message as it was first said. Its id is its key on screen, and never changes. */
  toast: Toast
  /**
   * The id the store holds this message under. It moves on when the message is said again after the store let
   * go of it. Zero once the store holds it no longer, and for one brought back ("Show recent messages").
   */
  storeId: number
  /** When it came on screen (milliseconds since 1970). */
  since: number
  /** When it was last said, as far as the list knows: when the store raised it, where that was noted. */
  saidAt: number
  /** When it is due to go; null for one that stays until it is dismissed. */
  until: number | null
  /**
   * It is the message that says how to bring a hidden interface back (`saysInterfaceIsHidden`), raised while
   * the interface is hidden: the one thing on screen that says so, and it stays for as long as that lasts.
   */
  whileHidden?: boolean
  /**
   * It says the keys of presenting (`saysPresentingKeys`), raised while someone presents: it is on screen for
   * three seconds from when it is drawn, whatever the store does with it meanwhile, and goes the moment
   * presenting is over.
   */
  whilePresenting?: boolean
  leaving: boolean
}

/**
 * True for the message that says the interface is hidden and how to bring it back ("The interface is hidden.
 * Press ⌘\\ to bring it back.", from the command that hides it). It is told by what it says and not by when it
 * came: presenting hides the interface too and says its keys in the same moment, and those keep their own
 * reading time (docs/design/ai-factory-spec.md, 2.8), as does anything else raised just then.
 */
export function saysInterfaceIsHidden(toast: Pick<Toast, 'message'>): boolean {
  return /^The interface is hidden\b/.test(toast.message.trim())
}

/**
 * How long the keys of presenting are on screen, in milliseconds, counted from when they are drawn: "says the
 * keys in a toast for three seconds" (docs/design/ai-factory-spec.md, 2.8). Left to its length the sentence
 * would stay nearly six, on a stage that is meant to be bare.
 */
export const PRESENTING_KEYS_MS = 3000

/**
 * True for the message that says the keys of presenting ("Presenting. Right click or → for the next step, …":
 * `presentingKeys` of src/ui/modes/words.ts, for the slides of the interface that is presented). Told by what it
 * says, like the one about the hidden interface, so that its three seconds are the chrome's own to keep and lean
 * on nobody's timer.
 */
export function saysPresentingKeys(toast: Pick<Toast, 'message'>): boolean {
  return /^Presenting\.\s/.test(toast.message.trim())
}

/**
 * When the store raised each of its messages and when it let go of them (milliseconds since 1970), noted at
 * the moment the store changed.
 *
 * The screen learns of a change to the store a little later, once the app has been drawn again, and on a busy
 * page (a large diagram, a stage drawn in software) that is a tenth of a second or more. Counted from then, a
 * message the store let go of when its own time was up looked as if the app had taken it back early, and went
 * at once: the one about the hidden interface with it. So the two moments are noted as they happen.
 */
export interface StoreTimes {
  raised: Map<number, number>
  left: Map<number, number>
  /** Of each message that left the store: whether its own timer let go of it, its time there being up. */
  ranOut: Map<number, boolean>
}

/** The times of a store that has raised nothing yet. */
export function noStoreTimes(): StoreTimes {
  return { raised: new Map(), left: new Map(), ranOut: new Map() }
}

/** How many messages' times are kept: far more than are ever on screen or in the store at once. */
const TIMES_KEPT = 48

function note<Noted>(notes: Map<number, Noted>, id: number, noted: Noted): void {
  notes.set(id, noted)
  // A Map keeps the order its keys were added in: the oldest goes first.
  for (const oldest of notes.keys()) {
    if (notes.size <= TIMES_KEPT) break
    notes.delete(oldest)
  }
}

/**
 * Notes what a change of the store's messages did, at `now`: a message that is new was raised, one that is
 * gone was let go of, and by the store's own timer if it is among `runningOut` (the store's
 * `toastsRunningOut`: the messages whose time is up at this moment). Called as the store changes (it tells its
 * listeners in the same breath), not when the screen gets round to it.
 */
export function noteStoreChange(times: StoreTimes, before: readonly Toast[], after: readonly Toast[], now: number, runningOut: ReadonlySet<number> = new Set()): void {
  for (const toast of after) {
    if (!times.raised.has(toast.id) && !before.some((t) => t.id === toast.id)) note(times.raised, toast.id, now)
  }
  for (const toast of before) {
    if (after.some((t) => t.id === toast.id)) continue
    note(times.left, toast.id, now)
    note(times.ranOut, toast.id, runningOut.has(toast.id))
  }
}

/** The same thing said in the same way. */
export function sameMessage(a: Toast, b: Toast): boolean {
  return a.message === b.message && a.tone === b.tone
}

/** Starts the listed messages (by key) on their way out. */
export function letGo(list: ShownToast[], keys: ReadonlySet<number>): ShownToast[] {
  if (keys.size === 0) return list
  return list.map((s) => (keys.has(s.toast.id) && !s.leaving ? { ...s, leaving: true } : s))
}

/**
 * The keys of the messages on screen that say `message` though the store holds them no longer: its time for
 * them ran out and they stay to be read, so the app, taking the message back by its words, finds nothing of
 * them in the store. Not a message brought back to be read again, whose key is below zero, nor the keys of
 * presenting, whose time is told by `dueAt` alone.
 */
export function leftToRead(list: readonly ShownToast[], message: string): Set<number> {
  return new Set(list.filter((s) => s.storeId === 0 && s.toast.id > 0 && !s.whilePresenting && s.toast.message === message).map((s) => s.toast.id))
}

/** No more than a handful at once: the oldest make way, an error last of all (see `overflow`). */
export function capped(list: ShownToast[]): ShownToast[] {
  const out = overflow(list.map((s) => ({ leaving: s.leaving, sticky: s.until === null, error: s.toast.tone === 'error' })))
  return letGo(list, new Set(out.map((index) => list[index].toast.id)))
}

/**
 * The list after the store's messages changed. `store` is everything the store holds now, `fresh` the ones
 * in it that were not seen before, and `hidden` says the interface is hidden now: then the message that says
 * how to bring it back stays until it is back. `presenting` says someone presents now: then the message that
 * says the keys of presenting has three seconds (`PRESENTING_KEYS_MS`). Every other message keeps its own
 * time, hidden or not.
 *
 * New in the store: it comes on screen, unless the same message is still there, which then stays up for as
 * long again. Gone from the store by the app's doing: it was taken back, so it goes now, however long it
 * stood; gone by the store's own timer, it stays to be read (`wasTakenBack`). Except a message that waits to
 * be dismissed and only made way in the store for newer ones, and the keys of presenting, whose time is told
 * by `dueAt` alone (the app lets go of them in the store a little before their three seconds are up).
 *
 * `times` says when the store raised a message, when it let go of it and whether its own timer did
 * (`StoreTimes`). Without them, or for a message they do not know, how long the store held it tells, counted
 * to and from `now`, the moment the screen heard.
 */
export function takeIn(
  list: ShownToast[],
  store: readonly Toast[],
  fresh: readonly Toast[],
  now: number,
  hidden = false,
  times?: StoreTimes,
  presenting = false,
): ShownToast[] {
  const held = store.map((t) => t.id)
  const gone = list.filter((s) => !s.leaving && s.storeId > 0 && !held.includes(s.storeId))
  if (fresh.length === 0 && gone.length === 0) return list

  const heldFor = (s: ShownToast): number => (times?.left.get(s.storeId) ?? now) - s.saidAt
  const takenBack = new Set(
    gone
      .filter((s) => !s.whilePresenting && wasTakenBack(heldFor(s), times?.ranOut.get(s.storeId)) && !(s.until === null && wasPushedOut(s.storeId, held, fresh.length)))
      .map((s) => s.toast.id),
  )
  // Whether it was taken back is decided once, as it leaves the store: from here on it stands for nothing
  // there, so a later change to the store (which says nothing about it) cannot be read as taking it back.
  const left = new Set(gone.map((s) => s.toast.id))
  let next = letGo(
    list.map((s) => (left.has(s.toast.id) ? { ...s, storeId: 0 } : s)),
    takenBack,
  )
  for (const toast of fresh) {
    if (next.some((s) => s.toast.id === toast.id)) continue
    const keys = presenting && saysPresentingKeys(toast)
    const time = keys ? PRESENTING_KEYS_MS : readingTime(toast.message, toast.tone, toast.action !== undefined)
    // When the store raised it: what its own clock for the message counts from. It is read from now.
    const saidAt = times?.raised.get(toast.id) ?? now
    const up = next.find((s) => !s.leaving && sameMessage(s.toast, toast))
    if (up) {
      const again: ShownToast = { ...up, storeId: toast.id, saidAt, until: up.until === null || time === null ? null : Math.max(up.until, now + time) }
      next = next.map((s) => (s === up ? again : s))
    } else {
      const whileHidden = hidden && saysInterfaceIsHidden(toast)
      const shown: ShownToast = { toast, storeId: toast.id, since: now, saidAt, until: time === null || whileHidden ? null : now + time, whileHidden, leaving: false }
      next = [...next, keys ? { ...shown, whilePresenting: true } : shown]
    }
  }
  return capped(next)
}

/**
 * When a message is due to go by itself (milliseconds since 1970); Infinity while it must stay.
 * `soonest` is the earliest anything may go (the messages were being held a moment ago).
 *
 * `drawnAt` is when the message was first drawn, where that is known: the list takes a message in a moment
 * before the screen shows it (a third of a second on a busy page), and its reading time is time on screen, so
 * it goes that much later.
 *
 * `presenting` says someone presents now: the keys of presenting go when that is over.
 */
export function dueAt(shown: ShownToast, store: readonly Toast[], soonest: number, showUI: boolean, drawnAt?: number, presenting = false): number {
  // The message about the hidden interface has done its work the moment the interface is back.
  if (shown.whileHidden) return showUI ? 0 : Infinity
  if (shown.until === null) return Infinity
  const late = drawnAt === undefined ? 0 : Math.max(0, drawnAt - shown.since)
  // The keys of presenting have done theirs the moment presenting is over. Until then they have their three
  // seconds on screen and no more, whether or not the store still holds them: the stage is meant to be bare.
  if (shown.whilePresenting) return presenting ? Math.max(shown.until + late, soonest) : 0
  // The store lets go of a message sooner than the screen does, so one it still holds was said again there
  // (it tells nobody): it stays up for as long again, which is until the store lets go of it.
  if (store.some((t) => t.id === shown.storeId)) return Infinity
  return Math.max(shown.until + late, soonest)
}

/**
 * The ids of messages the store still holds though they have left the screen, or are leaving it. The store
 * must forget them: to it they are "still up", and the same thing said again would never be shown.
 */
export function forgotten(list: readonly ShownToast[], store: readonly Toast[]): number[] {
  return list.filter((s) => s.leaving && store.some((t) => t.id === s.storeId)).map((s) => s.storeId)
}

/** A message from the past put back on screen under a key of its own, to stay until it is dismissed. */
export function broughtBack(toast: Toast, key: number, now: number): ShownToast {
  return { toast: { ...toast, id: key }, storeId: 0, since: now, saidAt: now, until: null, leaving: false }
}
