import { useDoc } from '../store/docStore'
import { hadAgainOf } from './hadAgain'
import { useKeeping } from './status'
import type { BrowserCopy } from './status'
import { sameContent } from './wholeDocument'

/**
 * Asking before the page is left, in the one situation where leaving loses work.
 *
 * Superglass keeps the open diagram in the browser as it changes, so closing a tab or reloading costs nothing and
 * nothing here ever asks "are you sure?". That stops being true when the browser is not keeping the diagram (an
 * example opened from a link, a diagram too large for it, storage that is blocked) or keeps it without its
 * pictures, and the diagram has changes that are in no file either. Then, and only then, the browser is asked
 * to check with the person before the page goes: its own "Leave site?" question, which is all a page may show
 * at that moment.
 */

/**
 * Whether leaving the page now would lose something: changes that are in no file and not (wholly) in the browser.
 *
 * @param dirty the diagram is marked as changed (`useDoc.dirty`)
 * @param asKept it is nevertheless exactly as it was last loaded or saved: the store marks every step through
 *   the history as a change, also the step that takes the last change back
 */
export function wouldLoseWork(dirty: boolean, browserCopy: BrowserCopy, asKept: () => boolean = () => false): boolean {
  // A practice drawing is nobody's work: leaving it loses nothing, whatever was changed in it.
  if (browserCopy === 'practice') return false
  return dirty && browserCopy !== 'kept' && !asKept()
}

function ask(event: BeforeUnloadEvent): void {
  event.preventDefault()
  // What browsers that predate `preventDefault` here go by.
  event.returnValue = true
}

/**
 * Has the browser ask before the page is left for as long as leaving would lose work (see `wouldLoseWork`).
 * Returns a function that stops it.
 */
export function guardUnkeptWork(): () => void {
  // A scripted browser has no work to lose, and nobody there to answer the question.
  if (typeof window === 'undefined' || navigator.webdriver) return () => undefined

  // The listener is there only while it has something to ask about: some browsers keep a page that listens
  // for this out of their back and forward cache.
  let asking = false
  const update = (): void => {
    const { doc, dirty } = useDoc.getState()
    // Undone all the way back to what was loaded, or redone up to what was saved: it is what can be had again
    // (from the file, the examples, a blank sheet) whatever becomes of this page, and nothing would be lost.
    // Looked at only when the answer hangs on it. (Documents are never changed in place, so it costs a
    // handful of comparisons.)
    const needed = wouldLoseWork(dirty, useKeeping.getState().browserCopy, () => {
      const hadAgain = hadAgainOf(doc)
      return hadAgain !== null && sameContent(doc, hadAgain)
    })
    if (needed === asking) return
    asking = needed
    if (needed) window.addEventListener('beforeunload', ask)
    else window.removeEventListener('beforeunload', ask)
  }
  // Later than the keeper's own watch of the stage (hadAgain.ts, from the moment it is imported): it has turned
  // by the time this asks.
  const stopDoc = useDoc.subscribe((state, previous) => {
    if (state.dirty !== previous.dirty || state.doc !== previous.doc) update()
  })
  const stopKeeping = useKeeping.subscribe((state, previous) => {
    if (state.browserCopy !== previous.browserCopy) update()
  })
  update()

  return () => {
    stopDoc()
    stopKeeping()
    if (asking) window.removeEventListener('beforeunload', ask)
    asking = false
  }
}
