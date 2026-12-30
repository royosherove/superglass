import { forgetPhotoHeads } from '../../art/photoSize'
import { findsEveryTabTaken, landingOf, landsBeside, wordForOwnDiagram } from '../../docTabs/landing'
import type { Word } from '../../docTabs/landing'
import { afterClosing, hasOtherTabs, tabOf, withDrawingInFront, withFront, withNewTab, withoutTab } from '../../docTabs/tabs'
import { closedSeveral, closedWithChanges, EVERY_TAB_TAKEN, onlyOnThisPage } from '../../docTabs/words'
import type { ArchDocument, ID } from '../../model/types'
import { opensInTabs } from '../../persistence/documents'
import { keepsOthersOf } from '../../persistence/drawioAsShapes'
import { askForTabsBehind } from '../../persistence/leaving'
import { saveShortcut } from '../../persistence/notify'
import { inPractice } from '../../persistence/practice'
import { takesNoPlace } from '../../persistence/recent'
import { keptNote, replaceDocument, sayTogether, staysOpenBeside } from '../../persistence/replace'
import { whenStarted } from '../../persistence/startup'
import { sayNothingOf, tellOfSaved } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { browserKeeps, drawingsKept, inFrontAtItsPlace, standAgain } from './remembered'
import { everyTabIsTaken, placesStanding } from './room'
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

// The other reading of a draw.io page goes with the tab of the diagram that the page opened as.
useDocTabs.subscribe(({ strip }, previous) => {
  if (strip !== previous.strip) keepsOthersOf((diagram) => tabOf(strip, diagram) !== undefined)
})

// Leaving the page asks first where a tab behind the stage wears the warning that only this page keeps its changes.
useDocTabs.subscribe(({ kept }, previous) => {
  if (kept !== previous.kept) askForTabsBehind(Object.values(kept).some(hasChangesToLose) ? sayKeptOnPageOnly : null)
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
    return landsBeside(strip, { word: next, frontHasChanges: hasChangesToLose(stage), frontIsPractice: leftPractice(), wasClosed: false, places: placesStanding() })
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

/** The openings by `inNewTab` that have not ended. */
let underWay = 0

/**
 * An opening of a diagram of the person's own (a file, a recent diagram, a pasted one): what `open` puts on the
 * stage lands in a tab of its own beside the one in front, or takes that one's tab where it is blank. The word
 * is for this opening alone: it is taken back where nothing was opened (a dialog closed with nothing picked),
 * once no opening is under way.
 */
export async function inNewTab(open: () => Promise<void> | void): Promise<void> {
  landNext(wordForOwnDiagram(isBlank(useDoc.getState())))
  underWay += 1
  try {
    await open()
  } finally {
    underWay -= 1
    // One that ends first leaves the word to the one that is still on its way: a file that is being converted.
    if (underWay === 0) landNext(null)
  }
}

/** Where one of several diagrams lands: in a tab as asked, nowhere because its diagram has a tab already, or nowhere because every tab is taken. */
export type LandsAs = 'tab' | 'open' | 'full'

/** The tabs of the diagrams of one drop, as whoever opens them one after another asks for them. */
export interface TabsForSeveral {
  /** Asked the moment before the diagram `drawing` is put on the stage: where it lands. Only for `'tab'` may it be put there. */
  lands: (drawing: ID) => LandsAs
  /** Told once a file was opened: answers how many diagrams stand in tabs since the first. */
  stood: () => number
  /** Brings the tab that the diagram `drawing` has to the front. */
  comesToFront: (drawing: ID) => Promise<void>
}

/**
 * SEVERAL FILES THAT ARE OPENED TOGETHER, each diagram in a tab of its own right of the one before it. The first
 * that opens takes the tab in front where that is blank, as any diagram of the person's own does; every other gets
 * a new tab. None takes the place of a diagram that is open: with every tab taken none is opened, where a file
 * that is opened by itself lands in front, and one that has a tab is not put over it.
 */
export function tabsForSeveral(): TabsForSeveral {
  const before = new Set(useDocTabs.getState().strip.tabs.map((tab) => tab.drawing))
  const ours = new Set<ID>()
  /** The tab of the last further page of the file before, where it had some: its first page is in front. */
  let lastPage: string | null = null
  return {
    lands: (drawing) => {
      const { strip, closed } = useDocTabs.getState()
      if (tabOf(strip, drawing)) return 'open'
      const stage = useDoc.getState()
      const word = ours.size === 0 ? wordForOwnDiagram(isBlank(stage)) : 'tab'
      const opening = { drawing, word, frontHasChanges: hasChangesToLose(stage), frontIsPractice: leftPractice(), wasClosed: closed.includes(drawing), places: placesStanding() }
      if (findsEveryTabTaken(strip, opening)) return 'full'
      if (lastPage !== null) void bringToFront(lastPage)
      landNext(word)
      return 'tab'
    },
    stood: () => {
      const { strip } = useDocTabs.getState()
      const fresh = strip.tabs.filter((tab) => !before.has(tab.drawing) && !ours.has(tab.drawing))
      for (const tab of fresh) ours.add(tab.drawing)
      lastPage = fresh.length > 1 ? fresh[fresh.length - 1].key : null
      return ours.size
    },
    comesToFront: async (drawing) => {
      const tab = tabOf(useDocTabs.getState().strip, drawing)
      if (tab) await bringToFront(tab.key)
      lastPage = null
    },
  }
}

/**
 * SEVERAL DIAGRAMS THAT CAME AS ONE (the further pages of a file): each opens as any diagram of the person's own
 * does, with changes that are not saved, in a tab of its own right of the one before it, for as long as the strip
 * has a free place; then the tab that was in front comes back there. A practice drawing has no tabs: none opens.
 *
 * @returns how many were opened
 */
function openInTabs(docs: readonly ArchDocument[]): number {
  if (inPractice()) return 0
  const front = useDocTabs.getState().strip.front
  let opened = 0
  for (const doc of docs) {
    if (everyTabIsTaken()) break
    landNext('tab')
    replaceDocument(doc, { unsaved: true })
    opened += 1
  }
  if (opened > 0) void bringToFront(front)
  return opened
}

opensInTabs(openInTabs)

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
    places: placesStanding(left.doc),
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

/** Whether a kept tab's changes last only as long as the page: not saved, and not among the drawings that this browser keeps beyond it (`drawingsKept`). */
export function keptOnPageOnly(kept: Kept, here: ReadonlySet<ID> = drawingsKept()): boolean {
  return hasChangesToLose(kept) && !here.has(kept.doc.id)
}

/** Says which tabs behind the stage are such ones, in the strip's order; null where none is. The list is read once for them all. */
function sayKeptOnPageOnly(): (() => void) | null {
  const { strip, kept } = useDocTabs.getState()
  const here = drawingsKept()
  const names = strip.tabs.flatMap(({ key }) => (kept[key] && keptOnPageOnly(kept[key], here) ? [kept[key].doc.name] : []))
  return names.length === 0 ? null : () => useUI.getState().toast(onlyOnThisPage(names, saveShortcut()), 'error')
}

/**
 * The tab `key` leaves the strip, and its drawing is remembered as closed. What was read of pictures is let go
 * with it: the readings are kept by the pictures' addresses, and those of a drawing that stays open are read
 * once more when they are next asked.
 */
function forget(key: string, drawing: string): void {
  forgetPhotoHeads()
  const { strip, kept, closed } = useDocTabs.getState()
  useDocTabs.setState({
    strip: withoutTab(strip, key),
    kept: Object.fromEntries(Object.entries(kept).filter(([other]) => other !== key)),
    closed: [...closed.filter((id) => id !== drawing), drawing],
  })
}

/** A tab that was closed: its diagram's name, and whether it had changes, which this browser keeps. */
interface Closed {
  name: string
  changed: boolean
}

/**
 * The one road by which a tab leaves the strip. Nothing is asked and nothing is lost: a tab that is not in front
 * has its diagram on the list of recent diagrams already; the tab in front closes by a switch to its neighbour,
 * which puts its diagram there as any replacement does; and a tab whose changes no row of that list holds is
 * brought to the front first and closed from there. The last tab does not close. Null where the tab stays open.
 */
async function closeOne(key: string): Promise<Closed | null> {
  const before = useDocTabs.getState()
  if (!hasOtherTabs(before.strip) || handIsBusy()) return null
  const waiting = before.kept[key]
  if (waiting && hasChangesToLose(waiting) && !browserKeeps(waiting.doc.id) && !(await bringToFront(key))) return null
  const { strip, kept } = useDocTabs.getState()
  const closing: Stood & { workspace?: string | null } = key === strip.front ? useDoc.getState() : kept[key]
  if (!closing) return null
  if (key === strip.front) {
    const neighbour = afterClosing(strip, key)
    if (neighbour === null || !(await bringToFront(neighbour))) return null
  }
  forget(key, closing.doc.id)
  // Changed only where it is so: a full list may leave off a diagram that differs from its file or its example by its look alone.
  return { name: closing.doc.name, changed: hasChangesToLose(closing) && browserKeeps(closing.doc.id) }
}

/**
 * One message for one press, where a closed diagram had changes: where they are kept. Of one tab by its
 * diagram's name, said together with the closings before it; of several by how many they are.
 */
function sayClosed(closed: readonly Closed[]): void {
  const changed = closed.filter((one) => one.changed)
  if (changed.length === 0) return
  if (closed.length === 1) sayTogether((together) => closedWithChanges(changed[0].name, together))
  else useUI.getState().toast(closedSeveral(closed.length, changed.length))
}

/** Closes the tab `key`, and says where its diagram's changes are kept where it had some. */
export async function closeTab(key: string): Promise<void> {
  const closed = await closeOne(key)
  if (closed) sayClosed([closed])
}

/**
 * Closes the tabs `keys` for the tab `beside`, which stays open: each by the road that closes one, so that
 * closing several loses nothing that closing one does not. Where the tab in front is among them, `beside` comes
 * to the front first and the others close behind it; else the one in front is in front when all have closed. A
 * tab that does not close stays open and is not counted.
 */
export async function closeTabs(keys: readonly string[], beside: string): Promise<void> {
  if (handIsBusy()) return
  const front = useDocTabs.getState().strip.front
  const stays = keys.includes(front) ? beside : front
  if (stays !== front && !(await bringToFront(stays))) return
  const closed: Closed[] = []
  for (const key of keys) {
    const one = await closeOne(key)
    if (one) closed.push(one)
  }
  // A tab whose changes the page alone kept came to the front to close, and left its neighbour there.
  if (useDocTabs.getState().strip.front !== stays) await bringToFront(stays)
  sayClosed(closed)
}
