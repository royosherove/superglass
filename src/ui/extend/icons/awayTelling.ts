import { shapeThemeOf } from '../../../model/themes'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { lookAtEveryChange } from './atEveryChange'
import { awayNotice } from './away'

/**
 * A person is told, once for a diagram, that Icon tiles stand in for the pictures of a set that is away, and
 * the sentence is taken down the moment it is no longer true. The sentence itself is ./away.ts.
 */

/** The diagrams a person was told of, by document and set: once for a diagram. */
const told = new Set<string>()
/** The sentence that was said last: taken down when it is no longer true of the diagram. */
let said: string | null = null
/** What the notice waits for (`holdAwayNotice`); settled when nobody holds it. */
let held: Promise<void> = Promise.resolve()
let waiting = false

/**
 * Holds the notice until `until` settles: the tab's start gives the moment the first taking is over, so that
 * nothing is said of a set that is on its way. From then on a set that is found away is said a tick later, and
 * so never one that is given back and taken in again in one tick (a change).
 */
export function holdAwayNotice(until: Promise<void>): void {
  held = until
}

function tell(): void {
  waiting = false
  const doc = useDoc.getState().doc
  const notice = awayNotice(doc)
  if (notice === null) return
  const key = `${doc.id} ${shapeThemeOf(doc)}`
  if (told.has(key)) return
  told.add(key)
  said = notice
  useUI.getState().toast(notice)
}

/** Takes the sentence down when it stopped being true while it was still on the page (the set is back, or is away another way). */
function takeDownWhatIsNoLongerTrue(notice: string | null): void {
  if (said === null || said === notice) return
  const ui = useUI.getState()
  const up = ui.toasts.find((toast) => toast.message === said)
  if (up) ui.dismissToast(up.id)
  said = null
}

function look(): void {
  const notice = awayNotice(useDoc.getState().doc)
  takeDownWhatIsNoLongerTrue(notice)
  if (waiting || notice === null) return
  waiting = true
  void held.then(tell, tell)
}

/** For tests: forgets which diagrams a person was told of, who holds the notice, and a notice that is on its way. */
export function forgetAwayNotices(): void {
  told.clear()
  said = null
  held = Promise.resolve()
  waiting = false
}

/** Begins to look, and looks once. */
export function startAwayTelling(): void {
  lookAtEveryChange(look)
}
