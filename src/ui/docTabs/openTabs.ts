import { findsEveryTabTaken, landingOf, landsBeside, wordForOwnDiagram } from '../../docTabs/landing'
import type { Word } from '../../docTabs/landing'
import { afterClosing, hasOtherTabs, tabOf, withDrawingInFront, withFront, withNewTab, withoutTab } from '../../docTabs/tabs'
import { closedWithChanges, EVERY_TAB_TAKEN } from '../../docTabs/words'
import type { ArchDocument, ID } from '../../model/types'
import { inPractice } from '../../persistence/practice'
import { takesNoPlace } from '../../persistence/recent'
import { keptNote, sayTogether, staysOpenBeside } from '../../persistence/replace'
import { whenStarted } from '../../persistence/startup'
import { sayNothingOf, tellOfSaved } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { browserKeeps, inFrontAtItsPlace, standAgain } from './remembered'
import { useDocTabs } from './store'
import type { Kept } from './store'
import { arriveAt, bringToFront, handIsBusy, isSwapping } from './swap'
import { hasChangesToLose, isBlank, leftPractice, noteArrival, takeOf } from './taken'
import type { Stood } from './taken'

/**
 * THE KEEPER OF THE OPEN TABS. It hears every opening it did not make: another drawing on the stage that a
 * switch of tabs did not put there is an opening, by whatever door (File's rows, an example, a dropped file, a
 * pasted document, the agent). The one rule says where it lands (src/docTabs/landing.ts), and where the diagram
 * that left keeps a tab, everything that tab keeps is taken here, at once.
 *
 * The listener is subscribed as this module loads, which is before the app starts its own listeners: the one
 * that forgets the file, the one that fits the selection and the layers to the new diagram, the stage that
 * frames it. So what it reads of the window, the file and the camera is still the old diagram's.
 */

useDoc.subscribe((state, previous) => {
  if (state.doc.id === previous.doc.id) return
  if (!isSwapping() && !inPractice()) hearOpening(previous)
  noteArrival()
})

// A workspace diagram that keeps its tab is linked again when its tab comes back to the front: the link says nothing of letting it go.
sayNothingOf((documentId) => tabOf(useDocTabs.getState().strip, documentId) !== undefined)

// A drawing that was saved into the workspace and waits in a tab behind the stage is the workspace's own from then
// on: its tab comes back linked, as the workspace has it. Only as it was sent: a tab that holds later work keeps it.
tellOfSaved((sent, place) => {
  const { strip, kept } = useDocTabs.getState()
  const key = tabOf(strip, sent.id)?.key
  if (key === undefined || kept[key]?.doc !== sent) return
  // The strip anew, so that the row of the open tabs is written again, with the place (./remembered.ts).
  useDocTabs.setState({ strip: { ...strip }, kept: { ...kept, [key]: { ...kept[key], workspace: place, dirty: false } } })
})

/**
 * Whether the diagram `left`, which has left the stage or is about to, keeps a tab of its own beside the one that
 * takes the stage. The doors ask before they say "… is kept: File, Reopen previous.", which is never said of such
 * a diagram (`staysOpenBeside`). After the opening the strip has the answer; before it (a workspace diagram is
 * on its way) the rule of where an opening lands has it; and at a switch every diagram keeps its tab.
 */
function keepsItsTab(left: ArchDocument): boolean {
  if (isSwapping()) return true
  const { strip, next } = useDocTabs.getState()
  const stage = useDoc.getState()
  if (stage.doc === left) {
    return landsBeside(strip, { word: next, frontHasChanges: hasChangesToLose(stage), frontIsPractice: leftPractice(), wasClosed: false })
  }
  const tab = tabOf(strip, left.id)
  return tab !== undefined && tab.key !== strip.front
}

staysOpenBeside(keepsItsTab)

/**
 * Whether the drawing is open in a tab and stays so: it is then no put-away copy, and takes none of the places of
 * the list of recent diagrams. Of the one on the stage it is so only where it keeps its tab at the next opening.
 */
function staysInATab(drawing: ID): boolean {
  const stage = useDoc.getState().doc
  return stage.id === drawing ? keepsItsTab(stage) : tabOf(useDocTabs.getState().strip, drawing) !== undefined
}

takesNoPlace(staysInATab)

// A page begins with the tabs that were open before it was loaded anew.
whenStarted(standAgain)

/** A door's word for the NEXT opening alone: `'tab'` makes it a new tab whatever the tab in front holds. */
export function landNext(word: Word): void {
  useDocTabs.setState({ next: word })
}

/**
 * An opening of a diagram of the person's own (a file, a recent diagram, a pasted one): what `open` puts on the
 * stage lands in a tab of its own beside the one in front, or takes that one's tab where it is blank. The word
 * is for this opening alone: it is taken back where nothing was opened (a dialog closed with nothing picked).
 */
export async function inNewTab(open: () => Promise<void> | void): Promise<void> {
  landNext(wordForOwnDiagram(isBlank(useDoc.getState())))
  try {
    await open()
  } finally {
    landNext(null)
  }
}

/** How a door ends its sentence of where a replaced diagram is kept, whatever the sentence's subject. */
const KEPT_AND_WHERE = keptNote('stored', '')

/**
 * Says why an opening that asked for a tab of its own took the tab in front. Where this browser keeps the
 * diagram that was there, and the app's line does not say so already, that is said with it.
 */
function sayEveryTabTaken(left: ID): void {
  const { toasts, toast } = useUI.getState()
  const saidAlready = toasts.some((said) => said.message.includes(KEPT_AND_WHERE))
  const kept = saidAlready || !browserKeeps(left) ? '' : ` ${keptNote('stored', 'The one that was there')}`
  toast(`${EVERY_TAB_TAKEN}${kept}`)
}

function hearOpening(left: Stood): void {
  const { strip, kept, closed, next } = useDocTabs.getState()
  const drawing = useDoc.getState().doc.id
  const opening = {
    drawing,
    word: next,
    frontHasChanges: hasChangesToLose(left),
    frontIsPractice: leftPractice(),
    wasClosed: closed.includes(drawing),
  }
  const landing = landingOf(strip, opening)
  const heard = { next: null, closed: closed.filter((id) => id !== drawing) }
  /** What the tabs keep once the diagram that left the stage has a tab of its own behind the front. */
  const keptWithFront = (): Record<string, Kept> => ({ ...kept, [strip.front]: takeOf(left) })
  // A workspace diagram that had a tab before the page was loaded anew, and that its link has brought before the
  // workspace answered for that tab, takes the place it had: the rule is for a diagram that is opened, not for
  // one that comes back.
  const again = inFrontAtItsPlace(strip, drawing)
  if (again !== null) {
    useDocTabs.setState({ ...heard, kept: keptWithFront(), strip: again })
    return
  }
  if (landing.at === 'front') {
    useDocTabs.setState({ ...heard, strip: withDrawingInFront(strip, drawing) })
    // A moment later: the door says its own first, and with it where the diagram that left is kept.
    if (findsEveryTabTaken(strip, opening)) queueMicrotask(() => sayEveryTabTaken(left.doc.id))
    return
  }
  if (landing.at === 'new') {
    useDocTabs.setState({ ...heard, kept: keptWithFront(), strip: withNewTab(strip, drawing) })
  } else {
    const { key } = landing
    useDocTabs.setState({ ...heard, kept: keptWithFront(), strip: withFront(strip, key) })
    // Not inside the store's own telling: the tab's document takes the door's copy's place a moment later.
    queueMicrotask(() => arriveAt(key))
  }
}

/** Whether a kept tab's changes are in the page's memory alone: not saved, and nowhere this browser keeps a drawing. */
export function keptOnPageOnly(kept: Kept): boolean {
  return hasChangesToLose(kept) && !browserKeeps(kept.doc.id)
}

/** The tab `key` leaves the strip, and its drawing is remembered as closed. */
function forget(key: string, drawing: string): void {
  const { strip, kept, closed } = useDocTabs.getState()
  useDocTabs.setState({
    strip: withoutTab(strip, key),
    kept: Object.fromEntries(Object.entries(kept).filter(([other]) => other !== key)),
    closed: [...closed.filter((id) => id !== drawing), drawing],
  })
}

/**
 * Closes the tab `key`. Nothing is asked and nothing is lost: a tab that is not in front has its diagram on the
 * list of recent diagrams already; the tab in front closes by a switch to its neighbour, which puts its diagram
 * there as any replacement does; and a tab whose changes are in the page's memory alone is brought to the front
 * first and closed from there. Where the diagram had changes, one message says where they are kept. The last
 * tab does not close.
 */
export async function closeTab(key: string): Promise<void> {
  const before = useDocTabs.getState()
  if (!hasOtherTabs(before.strip) || handIsBusy()) return
  const waiting = before.kept[key]
  if (waiting && keptOnPageOnly(waiting) && !(await bringToFront(key))) return
  const { strip, kept } = useDocTabs.getState()
  const closing: Stood & { workspace?: string | null } = key === strip.front ? useDoc.getState() : kept[key]
  if (!closing) return
  if (key === strip.front) {
    const neighbour = afterClosing(strip, key)
    if (neighbour === null || !(await bringToFront(neighbour))) return
  }
  forget(key, closing.doc.id)
  // Said only where it is so: a full list may leave off a diagram that differs from its file or its example by its look alone.
  if (hasChangesToLose(closing) && browserKeeps(closing.doc.id)) sayTogether((closed) => closedWithChanges(closing.doc.name, closed))
}
