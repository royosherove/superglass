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
 *
 * It is asked for the diagram on the stage (`guardUnkeptWork`) and for the tabs behind it (`askForTabsBehind`).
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

/** A scripted browser has no work to lose, and nobody there to answer the question. */
const nobodyToAsk = (): boolean => typeof window === 'undefined' || navigator.webdriver

/** What answers for the tabs behind the stage: null where leaving loses nothing of them, else what to say to a person who stays. */
type AnswerForTabs = () => (() => void) | null

/** The strip's own answer (`askForTabsBehind`); null while no tab behind has a change. */
let answerForTabs: AnswerForTabs | null = null

function askForThoseBehind(event: BeforeUnloadEvent): void {
  const sayToWhoStays = answerForTabs?.()
  if (!sayToWhoStays) return
  ask(event)
  // The page stands still while the question is up, and is gone with a person who leaves: this runs for one who stays.
  setTimeout(sayToWhoStays)
}

/**
 * Has the browser ask before the page is left where the tabs behind the stage would lose work: `answer` is
 * called once, as the page is left, since another window may take a diagram out of the browser's storage at any
 * time. Null while no tab behind has a change: nothing listens then (see `guardUnkeptWork`). It holds whatever
 * keeps the diagram on the stage, so also while that one is the workspace's and the browser's own keeping rests.
 */
export function askForTabsBehind(answer: AnswerForTabs | null): void {
  if (nobodyToAsk()) return
  answerForTabs = answer
  if (answer) window.addEventListener('beforeunload', askForThoseBehind)
  else window.removeEventListener('beforeunload', askForThoseBehind)
}

/**
 * Has the browser ask before the page is left for as long as leaving would lose work on the stage (see
 * `wouldLoseWork`). Returns a function that stops it.
 */
export function guardUnkeptWork(): () => void {
  if (nobodyToAsk()) return () => undefined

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
