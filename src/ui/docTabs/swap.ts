import { withFront } from '../../docTabs/tabs'
import { shownAsKept, shownAsWorkspaceHas, undoStartsAgain } from '../../docTabs/words'
import type { ArchDocument } from '../../model/types'
import { notify } from '../../persistence/notify'
import { linkedDocumentId } from '../../persistence/opened'
import { PICTURES_MISSING, restorePictures } from '../../persistence/pictures'
import { keepRecent, removeRecent } from '../../persistence/recent'
import { adoptDocument, putAwayStage, replaceDocument, sayNoRoom } from '../../persistence/replace'
import { heldInFile, openWorkspaceDiagram } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { noteOutsideChange } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { neverShown } from './made'
import { browserKeeps } from './remembered'
import { useDocTabs } from './store'
import type { Kept } from './store'
import { giveBack, hasChangesToLose, takeOf } from './taken'

/**
 * THE ONE PLACE THAT BRINGS A KEPT TAB TO THE FRONT. The app has one set of stores: the diagram of the tab in
 * front is on the stage, and a switch puts the kept tab's document there with everything its tab kept, after
 * noting the same of the one that leaves. A switch says nothing and asks nothing.
 *
 * Three roads, each named once here: the plain one (`plainRoad`); a diagram of the workspace, which comes back
 * as the workspace has it now and linked again (`workspaceRoad`), with its Undo steps where that is the diagram
 * as its tab left it (`stepsComeBack`); and a tab whose diagram some door has put on the stage already
 * (`arriveAt`), where nothing is put away a second time. On the last two, what others changed in the
 * workspace's diagram while its tab was behind comes back flagged (`flagChangedBehind`).
 */

/** True while a switch has the stage: another diagram that arrives meanwhile is the switch's own and no opening. */
let swapping = false

export function isSwapping(): boolean {
  return swapping
}

/** Whether a shape is in hand or a label is typed: nothing of the tabs happens then. */
export function handIsBusy(): boolean {
  return useDoc.getState().inGesture() || useUI.getState().editing !== null
}

/** Notes what the tab in front keeps of its diagram, as it stands on the stage now. */
function keepFront(): void {
  const { strip, kept } = useDocTabs.getState()
  useDocTabs.setState({ kept: { ...kept, [strip.front]: takeOf(useDoc.getState()) } })
}

/**
 * What others changed in a workspace diagram while its tab was behind: every item of `now`, the diagram as the
 * workspace has it, that differs from the copy that its tab `kept` wears a flag. Nobody is named: the page heard
 * nothing of the diagram meanwhile. Nothing is flagged for a tab of the browser's own, where the workspace
 * holds another drawing by now, or for a tab that came by itself and that the person sees for the first time
 * (./made.ts): they saw no earlier state of its diagram.
 */
function flagChangedBehind(kept: Kept, now: ArchDocument): void {
  if (kept.workspace !== null && now.id === kept.doc.id && !neverShown(kept)) noteOutsideChange(kept.doc, now, { by: null })
}

/** The tab `key` is the one in front from here on, and keeps nothing beside the stage. */
function settle(key: string, coming: Kept): void {
  const { strip, kept } = useDocTabs.getState()
  useDocTabs.setState({
    strip: withFront(strip, key),
    kept: Object.fromEntries(Object.entries(kept).filter(([other]) => other !== key)),
  })
  giveBack(coming)
  // Asked once the selection is back, which takes the flag of whatever comes into it, and only where the stage
  // holds the workspace's own diagram, linked: the kept copy that came by the plain road is no news.
  const { doc } = useDoc.getState()
  if (linkedDocumentId() === doc.id) flagChangedBehind(coming, doc)
}

/** The kept document with its Undo and Redo steps; the diagram that leaves goes where every replaced one goes. */
function plainRoad(coming: Kept): void {
  keepFront()
  replaceDocument(coming.doc, { unsaved: coming.dirty })
  useDoc.setState({ past: coming.past, future: coming.future })
  if (coming.picturesUnder !== null) restorePictures(coming.doc.id, () => notify(PICTURES_MISSING, 'error'), coming.picturesUnder)
}

/**
 * The Undo and Redo steps that the tab kept, for the workspace's diagram as the link has just laid it on the
 * stage. They come back where that is, to the letter, the diagram as the tab left it: a person who only looked
 * at another tab has not given up their Undo. Where the file holds another drawing by now they do not, for they
 * would undo into a drawing that is no longer there, and that is said once. A tab that kept no step lost none.
 */
function stepsComeBack(coming: Kept): void {
  if (coming.past.length + coming.future.length === 0) return
  const { doc } = useDoc.getState()
  if (heldInFile([coming.doc], doc) !== undefined) useDoc.setState({ past: coming.past, future: coming.future })
  else useUI.getState().toast(undoStartsAgain(doc.name))
}

/**
 * The diagram as the workspace has it now, linked again, with the Undo steps that are still its own
 * (`stepsComeBack`). Where the workspace does not answer, the kept copy comes by the plain road and the app says so.
 *
 * @returns whether the diagram has the stage: false where the person put another drawing there before the
 *   workspace answered, which leaves the stage theirs and the tab where it was, and says nothing
 */
async function workspaceRoad(coming: Kept, place: string): Promise<boolean> {
  const linked = await openWorkspaceDiagram(place, () => {
    keepFront()
    // Nothing is said of where the diagram that leaves went: it keeps its tab (`staysOpenBeside`).
    putAwayStage()
  })
  if (linked === null) return false
  if (linked) {
    stepsComeBack(coming)
    return true
  }
  plainRoad(coming)
  useUI.getState().toast(shownAsKept(coming.doc.name))
  return true
}

/**
 * Brings the kept tab `key` to the front. Nothing happens while a shape is in hand or a label is typed, while
 * another switch is under way, or for a tab that is in front already. Never call it from a listener of the
 * store: a store that is telling its listeners of one diagram cannot be given another.
 *
 * @returns whether that tab is in front now
 */
export async function bringToFront(key: string): Promise<boolean> {
  const { strip, kept } = useDocTabs.getState()
  if (key === strip.front) return true
  const coming = kept[key]
  if (!coming || swapping || handIsBusy()) return false
  swapping = true
  try {
    // Off the list of recent diagrams first, as a recent diagram that is reopened is: the tab in front has its
    // diagram on the stage, and the list holds no second copy of it.
    removeRecent(coming.doc.id)
    if (coming.workspace === null) plainRoad(coming)
    else if (!(await workspaceRoad(coming, coming.workspace))) return false
    settle(key, coming)
  } finally {
    swapping = false
  }
  return true
}

/**
 * Whether the tab's own version is a later version of the drawing as its file in the workspace holds it (`file`,
 * as a door has just laid it on the stage): what the file holds is, to the letter, the tab's document or a step
 * of its Undo or Redo history. Laid over it, the tab's version takes nothing from the file that the tab does not
 * hold. A tab that stood again after the page was loaded anew has no steps: the page cannot tell, and it is not so.
 */
function grewFrom(file: ArchDocument, coming: Kept): boolean {
  return heldInFile([coming.doc, ...[...coming.past].reverse(), ...coming.future], file) !== undefined
}

/**
 * The stage stays as a door of the workspace brought it. Changes that the tab held stay where this browser keeps
 * them, and that is said: where the list of recent diagrams has no copy of the tab's version, it goes there
 * first, so that the row that the sentence names is there.
 */
function staysAsBrought(coming: Kept): void {
  if (!hasChangesToLose(coming)) return
  if (!browserKeeps(coming.doc.id)) sayNoRoom(keepRecent(coming.doc, true).kept, coming.doc)
  useUI.getState().toast(shownAsWorkspaceHas(coming.doc.name))
}

/**
 * The tab `key` comes to the front after the fact: a door has put its diagram on the stage already, without Undo
 * steps. Where that is the browser's copy (its row of File, Recent diagrams, "Reopen previous diagram", Back),
 * the tab's own document takes its place as a newer version of the same diagram, so nothing is put away twice.
 * Where it is the workspace's own, linked to its file, a tab of the workspace stays as the door brought it, and so
 * does a tab of the browser's own unless its version grew from what the file holds (`grewFrom`): what another
 * hand wrote into the file since is not written over.
 */
export function arriveAt(key: string): void {
  const coming = useDocTabs.getState().kept[key]
  const brought = useDoc.getState().doc
  if (!coming || brought.id !== coming.doc.id) return
  if (coming.workspace === null) {
    if (linkedDocumentId() !== brought.id || grewFrom(brought, coming)) {
      adoptDocument(coming.doc, coming.dirty)
      useDoc.setState({ past: coming.past, future: coming.future })
    } else {
      staysAsBrought(coming)
    }
  }
  settle(key, coming)
}
