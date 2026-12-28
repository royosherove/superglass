import { forgetPhotoHeads } from '../art/photoSize'
import type { ArchDocument, ID } from '../model/types'
import { serializeDocument } from '../model/validate'
import { bridge } from '../scene/bridge'
import { asKept, useDoc } from '../store/docStore'
import type { DocState } from '../store/docStore'
import { forgetCopiesOfExample } from './builtInExample'
import { hadAgainOf } from './hadAgain'
import { differsByMoreThanLook } from './look'
import { notify, saveShortcut } from './notify'
import { forgetFile } from './openFile'
import { linkedDocumentId, noteWorkspaceName } from './opened'
import { forgetSlotVersion, keepRecent, savedInItsPlace, usesRecentStorage } from './recent'
import type { Kept } from './recent'
import { flushSlot, releaseSlot, slotKeeps, slotVersionOf } from './slot'
import { useKeeping } from './status'
import type { RecentDiagram } from './status'
import { BACKUP_KEY, BACKUP_UNREAD_KEY, readItem } from './storage'
import { sameContent } from './wholeDocument'

/**
 * Putting a different diagram in place of the open one, safely.
 *
 * Whoever replaces the diagram (this module when it opens a file or starts a new one, the examples browser, a
 * test script) the outgoing diagram goes on the list of recent diagrams first, and the link to the file it was
 * saved in is cut.
 */

export interface Outgoing {
  /** Where the diagram that was open went (null: it was not worth keeping, or it stays open beside the new one: `staysOpenBeside`). */
  kept: Kept
  /** It had work in it that was never saved to a file (`workNeverSaved`). */
  unsaved: boolean
}

/** True while this module itself puts a document in the store, so the watcher below leaves that to it. */
let replacing = false
/** Runs just before an outgoing diagram is put away (see `onBeforeReplace`). */
let beforeReplace: (() => void) | null = null

/**
 * Asks to be called just before a diagram that is being replaced is put away. A session that keeps nothing in
 * the browser (an example opened from a link) uses it to start keeping things from that moment on.
 */
export function onBeforeReplace(listener: (() => void) | null): void {
  beforeReplace = listener
}

/** Says of an outgoing diagram that it is put on no list (see `keepOffRecent`). Null: every diagram is put away. */
let offTheList: ((doc: ArchDocument) => boolean) | null = null

/**
 * Asks to be asked, of each diagram that is being replaced, whether it is one that goes on no list: a practice
 * drawing is nobody's work (`practice.ts`). Asked after `onBeforeReplace`'s listener has run. Null stops the
 * asking, and every diagram is put away as always.
 */
export function keepOffRecent(test: ((doc: ArchDocument) => boolean) | null): void {
  offTheList = test
}

/** Says of a diagram that leaves the stage that it stays open beside the one that comes (see `staysOpenBeside`). Null: none does. */
let openBeside: ((doc: ArchDocument) => boolean) | null = null

/**
 * Asks to be asked, of a diagram that has left the stage or is about to, whether it stays open beside the one
 * that takes it: the diagrams' tabs keep it in a tab of its own. Of such a diagram nothing says "… is kept:
 * File, Reopen previous.": the tab beside is where it is, and that row would bring it back over the diagram in
 * front. Null stops the asking, and it is said of every diagram that is put away.
 */
export function staysOpenBeside(test: ((doc: ArchDocument) => boolean) | null): void {
  openBeside = test
}

/**
 * Whether `left`, a diagram that has left the stage for another, stays open beside it. One that does not is let
 * go, and what was read of its pictures with it: the readings are kept by the pictures' addresses, megabytes
 * each. A diagram that stays in a tab keeps them, and its pictures are not read again when its tab comes back.
 */
function staysOrIsLetGo(left: ArchDocument): boolean {
  const stays = openBeside?.(left) === true
  if (!stays) forgetPhotoHeads()
  return stays
}

/** How many of the diagrams the browser has no room for a message names before it says "and {n} more". */
const NAMED = 3

/** `"One"`, `"One" and "Two"`, `"One", "Two", "Three" and 2 more`. */
function namesOf(diagrams: readonly string[]): string {
  const names = diagrams.map((name) => `"${name.slice(0, 60)}"`)
  const said = names.length > NAMED ? [...names.slice(0, NAMED), `${names.length - NAMED} more`] : names
  return said.length === 1 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said.slice(-1).join('')}`
}

/** How the message about diagrams the browser has no room for begins: what tells it from every other message. */
const NO_ROOM_BEGINS = 'This browser has no room left to keep '

/** The names of the diagrams the browser had no room for since the message that names them was last closed, newest first. */
let unread: readonly string[] = []
/** That message as it was last said; null while none is to be read. */
let unreadSaid: string | null = null
/** The diagrams it was said of on this page: a switch between tabs does not say it of the same diagram again. */
const toldNoRoom = new Set<ID>()

/**
 * Says that the browser's storage had no room for a diagram with work that was never saved, when it is so and
 * before anything is lost: the diagram is held in the page's memory (`kept` is `'here'`), and the sentence names
 * it and says what keeps it. The list itself never gives such a diagram up. Said once of a diagram on a page;
 * an error, so that it stays until it is read (rather than many messages that went by themselves and
 * said nothing a person could do). There is one such message at a time: while it has not been closed, the next
 * diagram is said in its place together with all it named, newest first (the screen puts it there: `saysAnew`).
 */
export function sayNoRoom(kept: Kept, diagram: { id: ID; name: string }): void {
  if (kept !== 'here' || !usesRecentStorage() || toldNoRoom.has(diagram.id)) return
  toldNoRoom.add(diagram.id)
  unread = [diagram.name, ...unread]
  const one = unread.length === 1
  unreadSaid =
    `${NO_ROOM_BEGINS}${namesOf(unread)} once this window is closed: to keep ${one ? 'it' : 'them'}, ` +
    `open ${one ? 'it' : 'each'} (File, Recent diagrams) and save it to a file${saveShortcut()}.`
  notify(unreadSaid, 'error')
}

/** The message that says several things together as it was last said, how many it says, and the one it took the place of. */
let together: { message: string; says: number; inPlaceOf: string | null } | null = null

/**
 * Says a thing that is said together with the like of it (a tab closed with changes): while the message of the
 * one before still stands on the screen, `sentence` says them all in its place and its reading time begins
 * anew (the screen puts it there: `saysAnew`); once that message has left the screen, the next begins anew.
 */
export function sayTogether(sentence: (things: number) => string): void {
  const says = (together?.says ?? 0) + 1
  together = { message: sentence(says), says, inPlaceOf: together?.message ?? null }
  notify(together.message)
}

/**
 * Whether a message says anew, with more in it, what a message that is still up said: then it takes that one's
 * place on the screen and among the messages that can be read again. True of two messages about diagrams the
 * browser has no room for (`sayNoRoom`), and of what is said together and the message it is said in the place
 * of (`sayTogether`).
 */
export function saysAnew(message: string, up: string): boolean {
  if (message === up) return false
  return (message.startsWith(NO_ROOM_BEGINS) && up.startsWith(NO_ROOM_BEGINS)) || (message === together?.message && up === together.inPlaceOf)
}

/**
 * The screen says that a message has left it. Was it the one about diagrams the browser has no room for, as it
 * was last said, it has been read: the next one starts anew. So does what is said together, once its message
 * as last said has left (`sayTogether`).
 */
export function messageLeft(message: string): void {
  if (message === together?.message) together = null
  if (message !== unreadSaid) return
  unread = []
  unreadSaid = null
}

/**
 * Says that another version of a diagram that was just put away is on the list too, and under which name. Two
 * versions of one diagram with unsaved changes in each is rare, and the one moment a second entry needs a word.
 */
export function sayApart(apart: readonly RecentDiagram[], name: string): void {
  for (const other of apart) {
    notify(
      `Two versions of "${name.slice(0, 60)}" have changes that were never saved to a file, so both are kept` +
        `${other.where === 'here' ? ', the earlier one until this tab is closed' : ''}: File, Recent diagrams. ` +
        `The earlier one is "${other.name.slice(0, 80)}".`,
    )
  }
}

/**
 * What was published about the diagram that was on the stage goes with it: that it came from the browser's
 * copy, that the page started with nothing to bring back and on which example, that this tab's view of it was put back, the list of what was repaired
 * in it, and the copy as it was found that goes with that list (once another diagram is on the stage only a
 * copy that could not be opened still waits).
 */
function forgetRepairs(): void {
  const keeping = useKeeping.getState()
  if (keeping.restored) useKeeping.setState({ restored: false })
  if (keeping.firstRunSample !== null) useKeeping.setState({ firstRunSample: null })
  if (keeping.nothingToBringBack) useKeeping.setState({ nothingToBringBack: false })
  if (keeping.viewRestored) useKeeping.setState({ viewRestored: false })
  if (!keeping.repairs) return
  useKeeping.setState({ repairs: null, setAside: readItem(BACKUP_KEY) !== null && readItem(BACKUP_UNREAD_KEY) !== null })
}

/** The diagrams the link said the workspace holds exactly as they left the stage (`workspaceHolds`). */
const heldByWorkspace = new WeakSet<ArchDocument>()

/**
 * The link to the local server says that the workspace holds a diagram, at `place`, exactly as it left this
 * tab's stage (src/remote): the change that still waited as the tab let go has arrived, or none did. From here on
 * it is no work that was never saved: not the copy that was put away of it while the change was on its way
 * (`savedInItsPlace`), nor one that is put away after this. And its row in File, Recent diagrams says the name
 * it left under.
 */
export function workspaceHolds(place: string, doc: ArchDocument): void {
  heldByWorkspace.add(doc)
  savedInItsPlace(doc.id, serializeDocument(doc, { compact: true }))
  noteWorkspaceName(place, doc.name)
}

/** Whether the link said of this very diagram, as it stands, that the workspace holds it (`workspaceHolds`). */
export function isHeldByWorkspace(doc: ArchDocument): boolean {
  return heldByWorkspace.has(doc)
}

/**
 * Whether a diagram that the stage marks as changed holds work that was never saved: it differs from what can be
 * had again of it by more than its look (`differsByMoreThanLook`). Where what can be had again is not known,
 * every change is taken as work. The one answer for the list of recent diagrams and for what is said of it; the
 * stage's own mark (`dirty`) counts every change and is not touched.
 */
function workNeverSaved(doc: ArchDocument, dirty: boolean): boolean {
  if (!dirty) return false
  const hadAgain = hadAgainOf(doc)
  return hadAgain === null || differsByMoreThanLook(doc, hadAgain)
}

/**
 * Puts the outgoing diagram on the list of recent diagrams, and says where it went and whether it held work
 * that was never saved.
 *
 * @param dirty it was changed and never saved to a file since, as far as the stage knew
 */
function putAway(doc: ArchDocument, dirty: boolean): Outgoing {
  beforeReplace?.()
  const work = workNeverSaved(doc, dirty)
  return { kept: listOutgoing(doc, work), unsaved: work }
}

/**
 * @param work the diagram holds work that was never saved to a file (`workNeverSaved`)
 */
function listOutgoing(doc: ArchDocument, work: boolean): Kept {
  // A drawing that is nobody's work goes on no list, and nothing is said to be kept (`keepOffRecent`).
  if (offTheList?.(doc)) return null
  // One drawing, one place. The browser's own drawing that the slot keeps as it is (a workspace diagram is taking
  // its stage) is kept already, and "Reopen previous diagram" finds it there: a second copy among the recent
  // diagrams would cost the oldest of them its place. A workspace diagram is another matter: the slot may hold
  // what it was before the tab was linked to it, which is told apart when the tab lets go (`settleSlot`).
  if (doc.id !== linkedDocumentId() && slotKeeps(doc)) return 'stored'
  const unsaved = work && !heldByWorkspace.has(doc)
  // An example that nobody changed takes the place of the copies of it that are kept: one is enough to come back to.
  if (!unsaved) forgetCopiesOfExample(doc)
  // The autosaved copy of this very diagram is what fills storage when it is large: it is moved, not copied.
  // And a diagram too large for storage even alone goes there as its autosaved copy was: without its largest
  // pictures, which are kept where there is room for them.
  let slim: string | null = null
  const { kept, apart } = keepRecent(doc, unsaved, {
    slotVersion: slotVersionOf,
    makeRoom: () => {
      const released = releaseSlot(doc.id)
      if (released?.withoutPictures) slim = released.text
      return released !== null
    },
    slimmer: () => slim,
  })
  if (unsaved) sayNoRoom(kept, doc)
  sayApart(apart, doc.name)
  return kept
}

/**
 * Makes `next` the open diagram. Every replacement this module performs goes through here.
 *
 * @param options.unsaved the new diagram exists nowhere but here (it was recovered or repaired), so it starts
 *   out with unsaved changes
 */
export function replaceDocument(next: ArchDocument, options: { unsaved?: boolean } = {}): Outgoing {
  const { doc: stage, dirty } = useDoc.getState()
  const doc = asKept(stage)
  // Written to the autosave slot first: should the diagram be too large to be kept twice, the slot's copy is
  // what is moved to the recent diagrams, and it must be the diagram as it is now.
  flushSlot()
  const outgoing = putAway(doc, dirty)
  forgetSlotVersion(next.id)
  replacing = true
  try {
    useDoc.getState().setDocument(next)
  } finally {
    replacing = false
  }
  // The stage frames a diagram anew when its id changes. Opening the file of the diagram that is already open
  // (or a recent copy of it) keeps the id, so the stage is told: the person asked for this diagram, show it.
  if (next.id === doc.id) bridge.camera?.fit('all', { animate: false })
  forgetFile()
  forgetRepairs()
  // The store marks every loaded document as saved, and has no action that says otherwise.
  if (options.unsaved) useDoc.setState({ dirty: true })
  // Asked now that the next diagram is on the stage: whoever keeps the outgoing one open beside it has heard.
  return staysOrIsLetGo(doc) ? { ...outgoing, kept: null } : outgoing
}

/**
 * Puts a newer version of the diagram that is already open on the stage: the same diagram as another tab left
 * it. Nothing is put away and the link to its file stays.
 */
export function adoptDocument(next: ArchDocument, unsaved: boolean): void {
  replacing = true
  try {
    useDoc.getState().setDocument(next)
  } finally {
    replacing = false
  }
  if (unsaved) useDoc.setState({ dirty: true })
}

/**
 * "…is kept: File, Reopen previous." for the given subject, or an empty string when nothing was kept. `door` is
 * where it is found when it is not the previous diagram: a sentence names the door that brings what it speaks of.
 */
export function keptNote(kept: Kept, subject = 'The previous one', door = 'File, Reopen previous'): string {
  if (kept === null) return ''
  return `${subject} is kept${kept === 'here' ? ' until this tab is closed' : ''}: ${door}.`
}

/**
 * Whether going from `previous` to `state` put another diagram in place. Loading a document is the only change
 * that leaves the store with different content, no undo history and no unsaved changes: every edit, undo and
 * redo marks the document as changed, and opening or closing the diagram inside a shape changes which part of
 * the document is on the stage, not what is in it.
 */
function wasReplaced(state: DocState, previous: DocState): boolean {
  if (state.doc === previous.doc || state.dirty || state.past.length > 0 || state.future.length > 0) return false
  return !sameContent(state.doc, previous.doc)
}

/**
 * Gives a replacement that was made elsewhere the same protection, once the other diagram is on the stage: the
 * one that was there goes on the list and the link to its file is cut. Says so only when unsaved work was
 * replaced: browsing examples should not chatter.
 *
 * @param dirty the diagram that was replaced was changed and never saved to a file since
 */
function putAwayReplaced(doc: ArchDocument, dirty: boolean): void {
  forgetFile()
  forgetRepairs()
  const { kept, unsaved } = putAway(doc, dirty)
  if (!staysOrIsLetGo(doc) && kept && unsaved) notify(keptNote(kept, 'The diagram you were working on'))
}

/**
 * Gives the diagram on the stage that protection the moment before a diagram that nobody here puts there takes
 * its place: a workspace diagram, which the link to the local server puts on the stage once the server has
 * answered. The link says when; what is put away is the stage as it is then, whatever it held when the diagram
 * was asked for.
 */
export function putAwayStage(): void {
  const { doc, dirty } = useDoc.getState()
  putAwayReplaced(asKept(doc), dirty)
}

/**
 * Watches for replacements made elsewhere (`useDoc.setDocument` called directly) and gives them the same
 * protection (`putAwayReplaced`). Returns a function that stops watching.
 */
export function watchReplacements(): () => void {
  return useDoc.subscribe((state, previous) => {
    if (replacing || !wasReplaced(state, previous)) return
    putAwayReplaced(asKept(previous.doc), previous.dirty)
    forgetSlotVersion(state.doc.id)
  })
}
