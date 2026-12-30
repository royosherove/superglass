import { asRemembered, placeInWorkspace, rememberedOf, standingAgain, wasPinned, withTabAtItsPlace } from '../../docTabs/remembered'
import type { Asked, Remembered, Standing } from '../../docTabs/remembered'
import { withFront } from '../../docTabs/tabs'
import type { Strip, Tab } from '../../docTabs/tabs'
import { notOpenAgain } from '../../docTabs/words'
import type { NotAgain } from '../../docTabs/words'
import type { ArchDocument, ID } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { slotElsewhere } from '../../persistence/documents'
import { inPractice } from '../../persistence/practice'
import { hasRecent, listRecent, readRecent, recentPicturesId, usesRecentStorage } from '../../persistence/recent'
import { takeView } from '../../persistence/view'
import { readWorkspaceDiagrams } from '../../remote/sync'
import type { WorkspaceAnswer } from '../../remote/sync'
import type { RecentDiagram } from '../../persistence/status'
import { browserKey, savedFields, savedTabJson, saveJson, saveTabJson } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useDocTabs } from './store'
import type { Kept } from './store'
import { linkedAs } from './taken'

/**
 * THE OPEN TABS BEYOND THE PAGE. The browser remembers which diagrams were open in tabs, in their order, and
 * which was in front, so that a page that is loaded anew, or opened again after the browser was closed, begins
 * with them, pinned as they were, and the name of each diagram, so that a tab that does not come back is said by
 * it. Nothing else is kept here. The diagram in front comes back as the app's start brings it. Every other tab of the browser's own
 * is read from the copy the list of recent diagrams keeps of it, with its changes and without what the page
 * alone held: its Undo steps, the camera, the selection, its file. A tab of a workspace diagram is remembered by
 * the id the workspace knows the diagram by, and the workspace is asked for it as the page begins: its tab
 * stands at the place it had when the answer has come, with the diagram as the workspace has it. A tab whose
 * diagram is gone or cannot be had is left out, and one message says so when every answer has come. A name is
 * a person's words: it is kept in this browser, as the list of recent diagrams keeps it, and is sent nowhere.
 *
 * Remembered for this browser tab, so that a reload brings back its own, and for the browser, so that a window
 * opened later begins with the tabs that were written last.
 */

const KEY = browserKey('docTabs')

/** By its drawing, the name a remembered tab's diagram had. A tab that was remembered before the names were kept has none. */
type Names = ReadonlyMap<ID, string>

/** A tab that is left out: the place it had among the remembered tabs, why, and the name its diagram was remembered by, where it was. */
interface LeftOut {
  at: number
  why: NotAgain
  name: string | undefined
}

/** The tabs of workspace diagrams that a page waits for as it begins. */
interface Waiting {
  /** Where each remembered tab stands by now. */
  standing: Standing
  /** By its drawing, the place of each tab that has not come yet. */
  places: Map<ID, number>
  names: Names
  /** The tabs that are left out by now. */
  notAgain: LeftOut[]
  /** What was remembered: a tab that comes late is pinned where it was. */
  remembered: Remembered
}

/** Null: no tab is waited for. */
let waiting: Waiting | null = null

/** Whether tabs of workspace diagrams are still waited for as the page begins: they have places on the strip that it does not show yet. */
export function tabsAwaited(): boolean {
  return waiting !== null
}

/** What a tab keeps of a diagram that was read from where it is kept, and that this page never had on its stage: the document, and nothing of what a page before held. */
export function keptAsRead(doc: ArchDocument, from: Pick<Kept, 'dirty' | 'workspace' | 'picturesUnder'>): Kept {
  return {
    doc,
    past: [],
    future: [],
    // The window's flat or 3D as it is, and no camera: the stage frames the diagram as one that is opened.
    view: { ...takeView(doc), pose: null },
    stageHeight: null,
    selection: { nodeIds: [], edgeIds: [] },
    focusLayerIds: [],
    file: null,
    fileName: null,
    played: null,
    ...from,
  }
}

/** The copy the list of recent diagrams keeps of `drawing`, as what its tab keeps of it; null where it is gone or cannot be read. */
function readBack(drawing: ID, about: RecentDiagram | undefined): Kept | null {
  const text = about ? readRecent(drawing) : null
  if (!about || text === null) return null
  try {
    const { doc, repairs } = parseDocument(text)
    if (doc.id !== drawing) return null
    // As a recent diagram comes back: with changes that are not saved if it had any, or if it needed repairs.
    return keptAsRead(doc, { dirty: about.unsaved || repairs > 0, workspace: null, picturesUnder: recentPicturesId(drawing) })
  } catch {
    // It stays on the list, where reopening it says what is wrong with it.
    return null
  }
}

/** The drawings of these rows of the list, and the browser's one kept drawing while a workspace diagram has the stage. */
function withSlot(rows: readonly RecentDiagram[]): ReadonlySet<ID> {
  const slot = slotElsewhere()
  return new Set([...rows.map((row) => row.id), ...(slot ? [slot.id] : [])])
}

/**
 * The drawings that this browser keeps beyond the page: a row of the list that storage had no room for is held
 * by the page alone (`here`), and is none of them. Each asking reads the list from the browser's storage: who
 * asks of many tabs asks once for them all.
 */
export function drawingsKept(): ReadonlySet<ID> {
  return withSlot(listRecent().filter((row) => row.where === 'stored'))
}

/**
 * Whether File, Recent diagrams has a row that opens the drawing, for as long as this page is open: it is on the
 * list of recent diagrams, or it is the browser's one kept drawing while a workspace diagram has the stage (what
 * a page that is loaded anew begins on).
 */
export function browserKeeps(drawing: ID): boolean {
  return hasRecent(drawing) || slotElsewhere()?.id === drawing
}

/**
 * Writes the strip as it stands. Not in a session that keeps nothing beyond the page, and not while workspace
 * diagrams are waited for: the row holds them until each has had its answer. A tab of a workspace diagram is
 * written with the id the workspace knows the diagram by, and comes back from the workspace alone; a tab of the
 * browser's own behind the front is written where the browser keeps its diagram. Each is written with the name
 * its diagram has now.
 */
function remember(): void {
  if (!usesRecentStorage() || inPractice() || waiting !== null) return
  const { strip, kept } = useDocTabs.getState()
  const stage = useDoc.getState()
  const placeOf = (tab: Tab): string | null => (tab.key === strip.front ? linkedAs(stage) : (kept[tab.key]?.workspace ?? null))
  // A row that the page alone holds too: the next page finds it gone, and says so by its name.
  const listed = withSlot(listRecent())
  const remembered = rememberedOf(strip, (tab) => listed.has(tab.drawing), placeOf)
  const nameOf = (tab: Tab): string | undefined => (tab.key === strip.front ? stage.doc.name : kept[tab.key]?.doc.name)
  const names = Object.fromEntries(strip.tabs.filter((tab) => remembered.drawings.includes(tab.drawing)).map((tab) => [tab.drawing, nameOf(tab)]))
  const row = { ...remembered, names }
  saveTabJson(KEY, row)
  saveJson(KEY, row)
}

/** The names in a row that storage held: storage may be anybody's writing, so a name is what is text there and nothing else. */
function namesIn(held: unknown): Names {
  const names: unknown = typeof held === 'object' && held !== null && 'names' in held ? held.names : null
  const entries = typeof names === 'object' && names !== null ? Object.entries(names) : []
  return new Map(entries.filter((entry): entry is [ID, string] => typeof entry[1] === 'string'))
}

/** What storage held of the open tabs, with the names beside it; null where it is nothing of the kind. */
function rowIn(held: unknown): { remembered: Remembered; names: Names } | null {
  const remembered = asRemembered(held)
  return remembered && { remembered, names: namesIn(held) }
}

// A moment after each change of the strip: by then the diagram that left the stage is on the list of recent
// diagrams, by whatever door it left. The app's start reads the tabs back within its own turn (`standAgain`), so
// nothing is written before they are read.
useDocTabs.subscribe((state, previous) => {
  if (state.strip !== previous.strip) queueMicrotask(remember)
})

/** Says the tabs that are left out, in the order they had on the strip: the workspace's answers come in any order. */
function sayNotAgain(leftOut: readonly LeftOut[]): void {
  if (leftOut.length === 0) return
  const inOrder = [...leftOut].sort((one, other) => one.at - other.at)
  useUI.getState().toast(
    notOpenAgain(
      inOrder.map(({ why }) => why),
      inOrder.map(({ name }) => name),
    ),
  )
}

/**
 * The workspace's answer for one tab. Its diagram stands in a tab at the place it had, as the workspace has it;
 * one the workspace no longer has, or gave no answer for, is noted as left out. Nothing happens for a tab that
 * is not waited for any longer: the diagram has come onto the stage meanwhile, and its tab was laid then
 * (`inFrontAtItsPlace`).
 */
function hearAnswer(begun: Waiting, { drawing, at, place }: Asked, answer: WorkspaceAnswer): void {
  if (waiting !== begun || !begun.places.delete(drawing)) return
  if (answer === null || answer === 'gone' || answer.id !== drawing) {
    begun.notAgain.push({ at, why: answer === null ? 'unanswered' : 'workspace', name: begun.names.get(drawing) })
    return
  }
  const { strip, kept } = useDocTabs.getState()
  const laid = withTabAtItsPlace(strip, begun.standing, at, drawing, wasPinned(begun.remembered, drawing))
  begun.standing = laid.standing
  useDocTabs.setState({ strip: laid.strip, kept: { ...kept, [laid.key]: keptAsRead(answer, { dirty: false, workspace: place, picturesUnder: null }) } })
}

/**
 * How many diagrams the workspace is asked for at once. A request has a bound of time from the moment it is
 * asked for, and a browser sends only a few to one server at a time: of a hundred asked for together the last
 * would spend that time waiting for their turn.
 */
const ASKED_AT_ONCE = 4

/**
 * Asks the workspace for the tabs that show its diagrams, each once and a few at a time, left to right. When
 * every answer has come, what did not come back is said in one message, and the row is written as the strip
 * stands then.
 */
function askWorkspace(asked: readonly Asked[], begun: Waiting): void {
  waiting = begun
  const toAsk = [...asked]
  const askInTurn = async (): Promise<void> => {
    for (let tab = toAsk.shift(); tab !== undefined && waiting === begun; tab = toAsk.shift()) hearAnswer(begun, tab, await readWorkspaceDiagrams([tab.place])[0])
  }
  void Promise.all(Array.from({ length: ASKED_AT_ONCE }, askInTurn)).then(() => {
    // A page that has begun again since has its own to wait for.
    if (waiting !== begun) return
    waiting = null
    sayNotAgain(begun.notAgain)
    remember()
  })
}

/**
 * Where the drawing that has come onto the stage is a workspace diagram whose tab is still waited for (its link
 * has brought it before the workspace answered for its tab): the strip with that tab at the place it had, in
 * front. Null for any other drawing: the rule of where an opening lands has it.
 */
export function inFrontAtItsPlace(strip: Strip, drawing: ID): Strip | null {
  const at = waiting?.places.get(drawing)
  if (waiting === null || at === undefined) return null
  waiting.places.delete(drawing)
  const laid = withTabAtItsPlace(strip, waiting.standing, at, drawing, wasPinned(waiting.remembered, drawing))
  waiting.standing = laid.standing
  return withFront(laid.strip, laid.key)
}

/**
 * Begins the page with the tabs that were open before it: the strip as it was remembered, around the diagram the
 * page has started on, each other tab of the browser's own with its diagram read back, and the workspace asked
 * for each of its own. Called as the app's start has put its diagram on the stage.
 */
export function standAgain(): void {
  // What an earlier beginning of the page waited for is not this one's.
  waiting = null
  const row = rowIn(savedTabJson(KEY)) ?? rowIn(savedFields(KEY))
  if (row === null) return
  const { remembered, names } = row
  const stage = useDoc.getState().doc.id
  const read = new Map<ID, Kept>()
  const listed = new Map(listRecent().map((entry) => [entry.id, entry]))
  for (const drawing of remembered.drawings) {
    // A diagram of the workspace comes from the workspace alone: a copy this browser may hold of it never stands for it.
    const kept = drawing === stage || placeInWorkspace(remembered, drawing) !== null ? null : readBack(drawing, listed.get(drawing))
    if (kept) read.set(drawing, kept)
  }
  const { strip, leftOut, asked, standing } = standingAgain(remembered, stage, (drawing) => read.has(drawing))
  const kept: Record<string, Kept> = {}
  for (const tab of strip.tabs) {
    const mine = read.get(tab.drawing)
    if (mine) kept[tab.key] = mine
  }
  useDocTabs.setState({ strip, kept })
  const notAgain = leftOut.map((drawing): LeftOut => ({ at: remembered.drawings.indexOf(drawing), why: 'browser', name: names.get(drawing) }))
  if (asked.length === 0) sayNotAgain(notAgain)
  else askWorkspace(asked, { standing, places: new Map(asked.map(({ drawing, at }) => [drawing, at])), names, notAgain, remembered })
}
