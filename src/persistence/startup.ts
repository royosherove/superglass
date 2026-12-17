import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import type { ParsedDocument } from '../model/validate'
import { FIRST_RUN_SAMPLE, loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { startAutosave } from './autosave'
import type { StorageHolds } from './autosave'
import { blankDocument } from './documents'
import { forgetHadAgain } from './hadAgain'
import { guardUnkeptWork } from './leaving'
import { isNotADiagram, logRefusal, notify, reason, repairNote, reportRepairs, saveShortcut, SET_ASIDE_ROW } from './notify'
import { linkedDocumentId, noteWorkspaceLeft } from './opened'
import { fileNameBeforeReload, forgetFile, rememberFileName } from './openFile'
import { PICTURES_MISSING, restorePictures } from './pictures'
import { beginPractice, runPractice } from './practice'
import { asOtherVersion, hasRecent, keepRecentText, listRecent, publishRecent, readRecent, recentLacksPictures, removeRecent, setRecentStorage, usesRecentStorage } from './recent'
import { onBeforeReplace, sayNoRoom, watchReplacements } from './replace'
import { flushSlot, noteSlotLeftStage, readAutosaveMeta, releaseSlot, slotHolds } from './slot'
import { startsEmpty } from './startsEmpty'
import type { StartFacts } from './startsEmpty'
import { useKeeping } from './status'
import {
  AUTOSAVE_KEY,
  AUTOSAVE_META_KEY,
  BACKUP_KEY,
  BACKUP_UNREAD_KEY,
  readItem,
  readTabItem,
  removeItem,
  TAB_KEY,
  writeItem,
} from './storage'
import { restoreView } from './view'

/** Startup: deciding which diagram the app opens with, and switching the safety nets on. */

interface Start {
  doc: ArchDocument
  /** Opened from an example link: nothing is kept in the browser until another diagram takes the example's place. */
  throwaway: boolean
  /** The diagram has changes that were never saved to a file. */
  unsaved: boolean
  holds: StorageHolds
  /** What was repaired on the way in, to be reported once the diagram is on the stage. */
  repaired?: { parsed: ParsedDocument; label: string; asFound?: boolean }
  /** The stored copy was written without some of its pictures: they are fetched from where they were put. */
  withoutPictures?: boolean
  /** The diagram is the person's own, as this browser kept it (see `KeepingStatus.restored`). */
  restored?: boolean
  /** The first-run example this start fell back to, by its id (see `KeepingStatus.firstRunSample`). */
  firstRunSample?: string
  /** This browser had nothing to bring back (see `KeepingStatus.nothingToBringBack`). */
  nothingToBringBack?: boolean
  /** A practice session (`practice.ts`): the address asked for one, and the diagram is its blank practice drawing. */
  practice?: boolean
}

/** A built-in example, or null when there is none by that name (or it failed to build). */
function example(id: string): ArchDocument | null {
  try {
    return loadSample(id)
  } catch (error) {
    console.error(`The example "${id}" could not be loaded`, error)
    return null
  }
}

function exampleFromLink(): ArchDocument | null {
  const id = new URLSearchParams(window.location.search).get('sample')
  if (!id) return null
  const doc = example(id)
  if (!doc) notify(`There is no example called "${id.slice(0, 40)}".`, 'error')
  return doc
}

/**
 * Moves an autosaved copy out of the way, exactly as it was found. Moved rather than copied: two copies of a
 * large diagram may not fit in storage, and where it is the next autosave would overwrite it.
 *
 * @param unread the copy could not be opened at all (it stays downloadable, and is tried again at the next start)
 */
function setAside(text: string, unread: boolean): boolean {
  removeItem(AUTOSAVE_KEY)
  removeItem(AUTOSAVE_META_KEY)
  // If it cannot go to the backup key it goes back where it was, to be found again next time.
  if (writeItem(BACKUP_KEY, text) !== 'ok') {
    writeItem(AUTOSAVE_KEY, text)
    return false
  }
  if (unread) writeItem(BACKUP_UNREAD_KEY, '1')
  else removeItem(BACKUP_UNREAD_KEY)
  return true
}

/**
 * The diagram this tab had open before it was reloaded, when another tab has since put a different one in the
 * autosave slot: that tab moved this one to the recent diagrams, and a reload must not swap the two.
 */
function restoreOwnDiagram(): Start | null {
  const mine = readTabItem(TAB_KEY)
  if (mine === null || slotHolds()?.id === mine) return null
  const entry = listRecent().find((candidate) => candidate.id === mine)
  const text = entry ? readRecent(mine) : null
  if (!entry || text === null) return null
  let parsed: ParsedDocument
  try {
    parsed = parseDocument(text)
  } catch {
    // It stays on the list, where reopening it says what is wrong with it.
    return null
  }
  const withoutPictures = recentLacksPictures(mine)
  removeRecent(mine)
  const repaired = parsed.repairs > 0 ? { parsed, label: 'your diagram' } : undefined
  return { doc: parsed.doc, throwaway: false, unsaved: entry.unsaved || parsed.repairs > 0, holds: 'unwritten', repaired, withoutPictures }
}

/**
 * A copy that an earlier start could not open is tried again when there is nothing else to open: a diagram
 * written by a newer version of Superglass opens once this one has caught up.
 */
function retrySetAside(): Start | null {
  const text = readItem(BACKUP_KEY)
  if (text === null || readItem(BACKUP_UNREAD_KEY) === null) return null
  let parsed: ParsedDocument
  try {
    parsed = parseDocument(text)
  } catch {
    return null
  }
  removeItem(BACKUP_KEY)
  removeItem(BACKUP_UNREAD_KEY)
  notify(`The diagram that could not be opened before opens now.${repairNote(parsed.repairs, parsed.warnings)}`, 'success')
  const repaired = parsed.repairs > 0 ? { parsed, label: 'the diagram kept in this browser' } : undefined
  return { doc: parsed.doc, throwaway: false, unsaved: true, holds: 'unwritten', repaired }
}

function restoreAutosave(): Start | null {
  const own = restoreOwnDiagram()
  if (own) return own
  const text = readItem(AUTOSAVE_KEY)
  if (text === null) return retrySetAside()

  let parsed: ParsedDocument
  try {
    parsed = parseDocument(text)
  } catch (error) {
    const downloadable = setAside(text, true)
    if (isNotADiagram(error)) {
      // What the parser made of it is for the console; the person is told what happened and how to get the copy.
      logRefusal('the diagram kept in this browser', error)
      notify(
        'The diagram kept in this browser is damaged and could not be opened, so it was set aside.' +
          (downloadable ? ` To get it as it is: ${SET_ASIDE_ROW}.` : ''),
        'error',
      )
    } else {
      notify(`The diagram kept in this browser could not be opened, so it was set aside. ${reason(error)}`, 'error')
    }
    return null
  }

  const meta = readAutosaveMeta()
  const repaired = parsed.repairs > 0
  let asFound = false
  if (repaired) {
    // A repair can drop things. Keep the copy as it was found, if there is room, in case one of them mattered.
    asFound = writeItem(BACKUP_KEY, text) === 'ok'
    if (asFound) removeItem(BACKUP_UNREAD_KEY)
    notify(`Restored your diagram.${repairNote(parsed.repairs, parsed.warnings)}`)
  }
  return {
    doc: parsed.doc,
    throwaway: false,
    unsaved: meta.dirty || repaired,
    holds: repaired ? 'stale' : 'same',
    repaired: repaired ? { parsed, label: 'the diagram kept in this browser', asFound } : undefined,
    withoutPictures: meta.withoutPictures,
  }
}

/** Who is told that a page has started on a diagram this browser keeps. Null: nobody. */
let started: (() => void) | null = null

/**
 * Asks to be told when a page has started with its diagram on the stage and this browser keeping it (the
 * diagrams' tabs, which stand again then). A session that keeps nothing is not told of: an example from a link,
 * a tutorial's practice. Null stops the telling.
 */
export function whenStarted(told: (() => void) | null): void {
  started = told
}

/** What a page knows of itself before its drawing is chosen: the facts of `startsEmpty` that the start cannot see. */
export type PageFacts = Omit<StartFacts, 'nothingCameBack'>

function chooseStart(page: PageFacts | null): Start {
  // A practice session comes before everything else the address or the browser holds (`practice.ts`).
  const practice = beginPractice()
  if (practice) return { doc: practice, throwaway: true, unsaved: false, holds: 'nothing', practice: true }
  const linked = exampleFromLink()
  if (linked) return { doc: linked, throwaway: true, unsaved: false, holds: 'nothing' }
  const restored = restoreAutosave()
  if (restored) return { ...restored, restored: true }
  // A browser with nothing of its own. Where the page starts empty (`startsEmpty`) it opens a blank diagram of
  // the person's own, as "New diagram" lays one. Everywhere else the first-run example, and the start says which
  // one it is, so that the app can open it the way the example asks to be opened; the blank diagram when the
  // example cannot be had. Neither is kept in this browser until it is changed.
  const first = page !== null && startsEmpty({ ...page, nothingCameBack: true }) ? null : example(FIRST_RUN_SAMPLE)
  if (first) return { doc: first, throwaway: false, unsaved: false, holds: 'nothing', nothingToBringBack: true, firstRunSample: FIRST_RUN_SAMPLE }
  return { doc: blankDocument(), throwaway: false, unsaved: false, holds: 'nothing', nothingToBringBack: true }
}

/**
 * While the example from a link is on the stage nothing is autosaved, which the person has no way to know. They
 * are told once, at the moment it starts to matter: their first change. Returns a function that stops waiting
 * for that moment.
 */
function warnOfThrowawayChanges(): () => void {
  // A scripted browser has no work to lose, and a toast in every screenshot taken of an example would be noise.
  if (navigator.webdriver) return () => undefined
  const stopWaiting = useDoc.subscribe((state, previous) => {
    // An edit, not another diagram being opened: only edits set the unsaved mark.
    if (!state.dirty || previous.dirty) return
    stopWaiting()
    notify(
      'Changes to this example are not kept in the browser, because it was opened from a link. ' +
        `Save it to a file${saveShortcut()} to keep them.`,
    )
  })
  return stopWaiting
}

/** Takes `?sample=` out of the address, so that a reload brings back the diagram on the stage, not the example. */
function dropSampleFromAddress(): void {
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('sample')) return
    url.searchParams.delete('sample')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // The address is a convenience; the session carries on with it as it is.
  }
}

let stop: (() => void) | null = null

/** Stops autosaving and watching. Starting again (or a test) begins from a clean slate. */
export function shutdownPersistence(): void {
  stop?.()
  stop = null
}

/**
 * Keeps the open diagram in the browser as any session does, from this moment: a replacement made elsewhere is
 * given its protection, leaving the page asks first when it would lose work, and the diagram is autosaved.
 */
function keepInBrowser(holds: StorageHolds): void {
  const stopWatching = watchReplacements()
  const stopGuard = guardUnkeptWork()
  const stopSession = startAutosave(holds)
  publishRecent()
  stop = () => {
    stopGuard()
    stopWatching()
    stopSession()
  }
}

/**
 * A workspace diagram takes the stage (the link to the local server, src/remote): the workspace keeps it from
 * here on, so the browser's own keeping steps aside until the tab lets go (`resumePersistence`). What still
 * waits to be written is written first; after that the autosaved diagram is neither overwritten by the
 * workspace's nor comes back in its place. The lists stay in sight: what was opened lately is listed wherever
 * the tab stands, and so is the drawing the slot keeps, from the moment it leaves this stage (`noteSlotLeftStage`).
 * A session that kept nothing (an example from a link, a practice session) ends here.
 */
export function pausePersistence(): void {
  flushSlot()
  noteSlotLeftStage(useDoc.getState().doc.id)
  shutdownPersistence()
  if (!usesRecentStorage()) setRecentStorage(true)
}

/**
 * Before the browser's keeping begins again: a copy in the slot of a diagram that is on the list already, or of
 * the workspace diagram the tab lets go of, is taken out of the slot, and kept beside the listed one as a
 * diagram of its own ("<name> (other version)") unless it is the very text that is listed. The autosave takes a
 * diagram it finds in the slot for another tab's newer version and lays it over the listed one; this copy is
 * from before the tab was linked, and the listed one may hold work that exists nowhere else.
 *
 * @param stage the diagram on the stage, which the autosave tells from the slot's by itself
 * @param left the workspace diagram the tab lets go of
 */
function settleSlot(stage: ID, left: ID | null): void {
  const slot = slotHolds()
  if (!slot || slot.id === stage || !(slot.id === left || hasRecent(slot.id))) return
  if (readRecent(slot.id) !== slot.text) {
    const other = asOtherVersion(slot.text, slot.name)
    const pictures = slot.meta.withoutPictures ? { withoutPictures: true, picturesOf: slot.id } : {}
    sayNoRoom(keepRecentText(other.text, { id: other.id, name: other.name, unsaved: true, ...pictures }).kept, other)
  }
  releaseSlot(slot.id)
}

/**
 * The tab let go of the workspace diagram it was linked to (src/remote): whatever is on the stage is the
 * browser's own diagram from this moment, however it came there, and is kept as in any session. It is written
 * to the slot at once, so that what the top bar says of keeping is true the moment it says it; what the slot
 * held goes among the recent diagrams, not under it. Where the slot's text is the stage's already (the browser's
 * own drawing, back by its row) nothing is written: the autosave begins as holding that copy.
 *
 * @returns whether the browser holds the diagram on the stage now (it may have no room, or store nothing)
 */
export function resumePersistence(): boolean {
  shutdownPersistence()
  const stage = useDoc.getState().doc.id
  const left = linkedDocumentId()
  // The workspace no longer has the very diagram on the stage: what could be had again of it is gone with its file.
  if (noteWorkspaceLeft(stage)) forgetHadAgain(stage)
  settleSlot(stage, left)
  // Written anew in this moment, the slot's copy of the drawing it keeps already would be said to have its
  // pictures and to be saved for the half second in which the stage has the drawing and neither of them back yet:
  // a tab that dies meanwhile would come back without the pictures, and with work that looks saved.
  if (slotHolds()?.text === serializeDocument(useDoc.getState().doc, { compact: true })) keepInBrowser('same')
  else {
    keepInBrowser('unwritten')
    flushSlot()
  }
  const { browserCopy } = useKeeping.getState()
  return browserCopy === 'kept' || browserCopy === 'withoutPictures'
}

/**
 * Synchronous startup, before the first render. Opens, in this order of preference: the example named by
 * `?sample=<id>`, the diagram this tab had open before a reload, the diagram autosaved in this browser, and
 * then a blank diagram where the page says of itself what makes it start empty (`startsEmpty`: the simple UI
 * is this browser's own and the address asks for nothing), else the first-run example, else a blank diagram.
 * A caller that hands no facts of a page starts on the example. Then starts autosaving. Where one of the last
 * three starts the page it says that this browser had nothing to bring back
 * (`useKeeping.nothingToBringBack`). When it started on the first-run
 * example it says which one (`useKeeping.firstRunSample`) and sets no view mode: how an example opens is the
 * app's to honour.
 *
 * A page opened with `?sample=` shows the example whatever is stored, and keeps nothing in the browser while
 * that example is on the stage: looking at an example (or scripting one) leaves the stored work alone. The
 * moment another diagram takes its place (New, Open, a dropped file, another example, a recent diagram) the
 * tab becomes a session like any other: the link's `?sample=` leaves the address, autosave starts, and what the
 * autosave slot held goes to the recent diagrams rather than being written over.
 *
 * A page opened with `?tutorial=<x>` is a practice session, before all of the above (`practice.ts`): it starts on
 * a blank diagram named "Practice drawing", keeps nothing, and neither reads nor changes what this browser
 * remembers while it lasts. It ends as the example's session ends, with the practice drawing on no list.
 */
export function initPersistence(page: PageFacts | null = null): void {
  shutdownPersistence()
  // A page load starts with the stored list of recent diagrams in view; a throwaway session switches it off below.
  setRecentStorage(true)
  const start = chooseStart(page)

  useDoc.getState().setDocument(start.doc)
  // A reload must not make unsaved work look saved. The store marks every loaded document as saved, and has no
  // action that says otherwise.
  if (start.unsaved) useDoc.setState({ dirty: true })

  // A reload brings this tab's diagram back, and what was true of its file still is: the name is published
  // again (read before the link to whatever was open is cut). The file handle is gone with the old page.
  const fileName = start.restored ? fileNameBeforeReload(start.doc.id) : null
  forgetFile()
  if (fileName !== null) rememberFileName(fileName)
  useKeeping.setState({
    repairs: null,
    setAside: readItem(BACKUP_KEY) !== null && readItem(BACKUP_UNREAD_KEY) !== null,
    restored: start.restored === true,
    firstRunSample: start.firstRunSample ?? null,
    nothingToBringBack: start.nothingToBringBack === true,
  })
  if (start.repaired) {
    reportRepairs(start.repaired.parsed, start.repaired.label)
    // The copy as it was found is on hand beside the list of repairs, for as long as this diagram is on the stage.
    const report = useKeeping.getState().repairs
    if (start.repaired.asFound && report) useKeeping.setState({ repairs: { ...report, asFound: true }, setAside: true })
  }
  useKeeping.setState({ viewRestored: !start.throwaway && restoreView() })
  if (start.withoutPictures) {
    // The pictures that did not fit beside the diagram were kept where there is room. Only when they cannot be
    // had from there either is there something to explain.
    restorePictures(start.doc.id, () => notify(PICTURES_MISSING, 'error'))
  }

  if (!start.throwaway) {
    keepInBrowser(start.holds)
    started?.()
    return
  }
  const stopWatching = watchReplacements()
  // Whatever kind of session this is or becomes: when leaving the page would lose work, the browser asks first.
  const stopGuard = guardUnkeptWork()

  if (start.practice) {
    // A practice session keeps nothing and says what it is, without the example's toast at a first change. It
    // ends as the example's session below ends, or with `shutdownPersistence()` (`practice.ts`).
    const endPractice = runPractice()
    stop = () => {
      stopGuard()
      stopWatching()
      endPractice()
    }
    return
  }

  setRecentStorage(false)
  useKeeping.setState({ browserCopy: 'example' })
  let stopSession = warnOfThrowawayChanges()
  onBeforeReplace(() => {
    onBeforeReplace(null)
    stopSession()
    dropSampleFromAddress()
    setRecentStorage(true)
    stopSession = startAutosave('unwritten')
  })
  stop = () => {
    onBeforeReplace(null)
    stopGuard()
    stopWatching()
    stopSession()
  }
}
