import { produce } from 'immer'
import { alsoTooLongToSave } from '../api/tooLongSaid'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument, writtenTooLong } from '../model/validate'
import type { WrittenTooLong } from '../model/validate'
import { NAME } from '../name.mjs'
import { keptNow, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { notify, saveShortcut } from './notify'
import { canKeepPictures, keepPictures, pictureHomes, restorePictures } from './pictures'
import type { PictureSet } from './pictures'
import { asOtherVersion, identify, keepRecentText, otherVersionName, publishRecent, removeStaleCopy } from './recent'
import { adoptDocument, keptNote, sayApart, sayNoRoom } from './replace'
import { onPicturesBack, parseAutosaveMeta, setSlotFlusher } from './slot'
import type { AutosaveMeta } from './slot'
import { useKeeping } from './status'
import {
  AUTOSAVE_KEY,
  AUTOSAVE_META_KEY,
  BACKUP_KEY,
  BACKUP_UNREAD_KEY,
  canStoreAnything,
  declaredKey,
  readItem,
  RECENT_KEY,
  removeItem,
  TAB_KEY,
  wordInUse,
  writeItem,
  writeTabItem,
} from './storage'
import type { WriteResult } from './storage'
import { rememberView } from './view'
import { mainDiagramOnTop, sameContent } from './wholeDocument'

export { readAutosaveMeta } from './slot'
export type { AutosaveMeta } from './slot'

/**
 * Autosave: the open diagram is copied to browser storage shortly after every change, and again when the page
 * is hidden or left, so a closed tab, a crash or a reload costs nothing. Nothing is copied while an export runs:
 * what an export puts on the document is for its picture only, and is taken back when it ends.
 *
 * What is stored is the whole document, the diagrams inside its shapes included, with the main diagram on top.
 * Opening or closing the diagram inside a shape changes nothing that is stored, so it writes nothing.
 *
 * The copy goes into one slot that every tab of the site shares: it is what a new tab opens with. A tab never
 * writes over what another tab put there without keeping it: another diagram found in the slot is moved to the
 * recent diagrams first, and a newer version of the very diagram this tab has open is either taken over (when
 * this tab has nothing of its own to write) or kept beside this tab's version. Work done in two tabs is
 * therefore never lost to whichever of them wrote last.
 *
 * A diagram whose pictures outgrow the slot is stored there without the largest of them, which go where there
 * is room (`pictures.ts`). Such a copy is still the diagram as far as the tabs are concerned: a tab that gets
 * those pictures back after a reload has nothing new to write, and a tab that takes over another tab's version
 * gives it the pictures it has itself.
 */

/** How long things must be quiet after a change before the diagram is written. */
export const AUTOSAVE_DELAY_MS = 500
/** However busy the editing, the diagram is written at least this often. */
export const AUTOSAVE_MAX_WAIT_MS = 5000
/**
 * How long a drag in progress may hold a write back. No drag lasts this long; a gesture that was begun and never
 * ended (a bug somewhere else) must not switch autosave off for the rest of the session.
 */
export const AUTOSAVE_MAX_HOLD_MS = 30_000

/** Names this page load in what it writes, so that a tab can tell its own writes from another tab's. */
const TAB = `tab-${Math.random().toString(36).slice(2, 10)}`

/* ----------------------------------------------------------------- pictures */

/** A picture of the document that can be left out of its stored copy: where it lives (`PictureHome.key`), and the picture. */
interface Picture {
  key: string
  picture: string
}

/** Every picture of the document (given with its main diagram on top), a shape's or an explanation's, largest first. */
function picturesOf(whole: ArchDocument): Picture[] {
  const pictures: Picture[] = []
  for (const { key, picture } of pictureHomes(whole)) if (picture !== undefined) pictures.push({ key, picture })
  return pictures.sort((a, b) => b.picture.length - a.picture.length)
}

/** The document (main diagram on top) with the given pictures taken out of their places. Each place stays, empty. */
function withoutPictures(whole: ArchDocument, drop: readonly Picture[]): ArchDocument {
  const keys = new Set(drop.map((picture) => picture.key))
  return produce(whole, (draft) => {
    for (const home of pictureHomes(draft)) if (keys.has(home.key)) home.clear()
  })
}

/**
 * Gives the places of `next` (main diagram on top) that came without their picture the picture the same place
 * has in `mine` (`PictureHome.key`: an explanation whose pictures the other tab changed has other places).
 * Returns how many places are still without a picture: those come from where the tab that wrote `next` put them.
 */
function lendPictures(next: ArchDocument, mine: ArchDocument): number {
  const whole = mainDiagramOnTop(mine)
  const have = new Map<string, string>()
  for (const home of pictureHomes(whole)) if (home.picture !== undefined) have.set(home.key, home.picture)
  let missing = 0
  for (const home of pictureHomes(next)) {
    if (!home.empty && !home.wants) continue
    const picture = have.get(home.key)
    if (picture !== undefined) home.put(picture)
    else if (home.empty) missing += 1
  }
  return missing
}

/** How many versions written over (see `AutosaveMeta.instead`) are remembered: tabs open at once are few. */
const INSTEAD_LIMIT = 8

/* -------------------------------------------------------------------- store */

interface Stored {
  result: WriteResult
  /** How many pictures had to be left out for the diagram to fit. */
  picturesLeftOut: number
  /** Those pictures, by their place in the document (see `PictureHome.key`): kept elsewhere, where there is room. */
  leftOut?: PictureSet
}

/** The given pictures of the document, by their place in it. */
const pictureSet = (pictures: readonly Picture[]): PictureSet => Object.fromEntries(pictures.map(({ key, picture }) => [key, picture]))

/**
 * Writes the diagram to the slot, making room if it must. Pictures are what makes a diagram outgrow the few
 * megabytes a browser allows, and they are the one part of it that still exists elsewhere (as the files they
 * came from), so a diagram that does not fit is stored without some of them rather than not at all: the
 * largest go first, and only as many as it takes.
 */
function store(doc: ArchDocument, text: string): Stored {
  let result = writeItem(AUTOSAVE_KEY, text)
  if (result === 'full' && readItem(BACKUP_KEY) !== null) {
    // The set-aside copy of an old autosave is the least valuable thing in storage: it makes way first.
    const unread = readItem(BACKUP_UNREAD_KEY) !== null
    removeItem(BACKUP_KEY)
    removeItem(BACKUP_UNREAD_KEY)
    useKeeping.setState({ setAside: false })
    if (unread) notify('The copy that could not be opened was removed from this browser to make room for this diagram.')
    result = writeItem(AUTOSAVE_KEY, text)
  }
  if (result === 'full') {
    const whole = mainDiagramOnTop(doc)
    const pictures = picturesOf(whole)
    // The largest one, then two, four, … and at last all of them: few attempts, each a whole write.
    for (let n = Math.min(1, pictures.length); n > 0; n = n === pictures.length ? 0 : Math.min(n * 2, pictures.length)) {
      const out = pictures.slice(0, n)
      const slim = serializeDocument(withoutPictures(whole, out), { compact: true })
      if (writeItem(AUTOSAVE_KEY, slim) === 'ok') return { result: 'ok', picturesLeftOut: n, leftOut: pictureSet(out) }
    }
    // "Too large" would be the wrong thing to say about a store that takes nothing at all.
    if (!canStoreAnything()) result = 'unavailable'
  }
  return { result, picturesLeftOut: 0 }
}

type Trouble = 'pictures' | 'full' | 'unavailable'

/** A trouble in words. `tooLong`: how long the file of the drawing would be, where a save of it would be refused. */
function explain(trouble: Trouble, tooLong: WrittenTooLong | undefined): string {
  // The advice to save, or what a save would say where it would be refused.
  const save = (lest: string): string => (tooLong ? alsoTooLongToSave(tooLong) : `Save it to a file${saveShortcut()} so you do not lose ${lest}.`)
  if (trouble === 'pictures') {
    return `This diagram is too large to keep in the browser with its pictures. ${save('them')}`
  }
  if (trouble === 'full') {
    return `This diagram is too large to keep in the browser. ${save('your work')}`
  }
  return `This browser is not letting ${NAME.display} keep your work between visits. ${save('it')}`
}

let stopCurrent: (() => void) | null = null

export function stopAutosave(): void {
  stopCurrent?.()
  stopCurrent = null
}

/** What the autosave slot holds when autosaving starts, compared with the open diagram. */
export type StorageHolds =
  /** Nothing that matters to this tab yet: nothing is written until the open diagram changes. */
  | 'nothing'
  /** This very diagram, just restored from it. */
  | 'same'
  /** An older form of the open diagram (it was repaired on the way in): replaced right away. */
  | 'stale'
  /** Not the open diagram, which is to be written at the next quiet moment (and whatever the slot holds, kept). */
  | 'unwritten'

/** Starts keeping the open diagram in browser storage. Returns a function that stops it. */
export function startAutosave(holds: StorageHolds = 'nothing'): () => void {
  stopAutosave()

  // The document the stored copy was last written from. Documents are never changed in place, so "made of the
  // same objects" means "nothing to write" (see `sameContent`).
  let stored: ArchDocument | null = holds === 'stale' || holds === 'unwritten' ? null : useDoc.getState().doc
  /** The slot holds a copy of the open diagram that this tab wrote or read (so the facts about it are this tab's to keep). */
  let owned = holds === 'same' || holds === 'stale'
  const found = owned ? readItem(AUTOSAVE_META_KEY) : null
  /** The facts about the slot's copy as this tab last wrote or read them. */
  // (A copy written before ids were stored beside it is known to be this diagram's: it was just read.)
  let storedFacts = found === null ? null : factsOf({ ...parseAutosaveMeta(found), id: useDoc.getState().doc.id })
  /** Which version of the diagram the slot held when this tab last wrote or read it: any other is another tab's. */
  let seenRevision: string | undefined = found === null ? undefined : parseAutosaveMeta(found).rev
  /** The versions that the slot's copy was written over without holding their work (see `AutosaveMeta.instead`). */
  let instead: string[] = found === null ? [] : (parseAutosaveMeta(found).instead ?? [])
  // A copy that was found stored without its largest pictures stays one until this tab writes the diagram
  // anew: saying otherwise would leave nobody to fetch them after the next reload.
  let picturesLeftOut = found !== null && parseAutosaveMeta(found).withoutPictures ? 1 : 0
  /** Which pictures are kept outside the slot for this diagram (their places and sizes), as last written there. */
  let keptOutside = ''
  /** Those pictures are known to be safely kept there. */
  let picturesSafe = false
  let writes = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let waitingSince: number | null = null
  /** The trouble the person has been told about; cleared once a write goes through cleanly. */
  let told: Trouble | null = null

  useKeeping.setState({ browserCopy: 'kept' })
  if (owned) writeTabItem(TAB_KEY, useDoc.getState().doc.id)

  const tell = (trouble: Trouble): void => {
    // Once per spell of trouble: a toast after every edit would be noise, not a warning.
    if (told === trouble) return
    told = trouble
    notify(explain(trouble, writtenTooLong(useDoc.getState().doc)), 'error')
  }

  /**
   * Before this tab writes: whatever the slot holds that this tab did not put there (another tab's diagram, a
   * newer version of this one from another tab, what an earlier visit left) is kept among the recent diagrams.
   */
  const makeWay = (doc: ArchDocument, text: string): void => {
    const there = readItem(AUTOSAVE_KEY)
    if (there === null || there === text) return
    const meta = parseAutosaveMeta(readItem(AUTOSAVE_META_KEY))
    if (owned && meta.rev === seenRevision) return
    const other = identify(there)
    // Not a diagram at all: nothing to keep (startup sets unreadable copies aside).
    if (!other) return
    // Stored without its largest pictures: they stay where they are kept, under the id it was stored with.
    const pictures = meta.withoutPictures ? { withoutPictures: true, picturesOf: other.id } : {}
    if (other.id !== doc.id) {
      const moved = keepRecentText(there, { ...other, unsaved: meta.dirty, ...pictures }, { fromSlot: true })
      if (meta.dirty) sayNoRoom(moved.kept, other)
      sayApart(moved.apart, other.name)
      return
    }
    // The same diagram, changed somewhere else while this tab changed it too: both versions are kept, the
    // other one as a diagram of its own.
    const copy = asOtherVersion(there, other.name)
    const kept = keepRecentText(copy.text, { id: copy.id, name: copy.name, unsaved: true, ...pictures })
    if (kept.kept) {
      // Named by its row among the recent diagrams, which brings it wherever this window stands: "Reopen previous"
      // goes to what left the stage last, and with several diagrams open in this window that is another of them.
      notify(
        'This diagram was also changed somewhere else: in another window or tab of this browser, ' +
          'or on an earlier visit. ' +
          keptNote(kept.kept, 'That version', `File, Recent diagrams, "${copy.name}"`),
      )
    }
    // Whoever still shows that version is told, by what is written next, that this one does not hold its work.
    if (meta.rev !== undefined) instead = [...instead.filter((rev) => rev !== meta.rev), meta.rev].slice(-INSTEAD_LIMIT)
  }

  const save = (force: boolean): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    // What a drag only shows before its release is not kept: the drawing is asked as it is the person's now.
    const state = { ...keptNow(), inGesture: useDoc.getState().inGesture }
    // How long the oldest unwritten change has been waiting. Nothing waiting: nothing to hold back.
    const held = waitingSince === null ? Infinity : Date.now() - waitingSince
    // An export changes the document for as long as it lasts (the background it is drawn on, how far the layers
    // are spread) and puts it back when it ends: not a state worth keeping either, however long a recording takes.
    const exporting = useUI.getState().exporting
    if (!force && (exporting || (state.inGesture() && held < AUTOSAVE_MAX_HOLD_MS))) {
      // Mid-drag the diagram changes with every pointer move and is not in a state worth keeping.
      // Look again once this much time has passed.
      timer = setTimeout(() => save(false), AUTOSAVE_DELAY_MS)
      return
    }
    waitingSince = null

    let wrote = false
    if (stored === null || !sameContent(state.doc, stored)) {
      const text = serializeDocument(state.doc, { compact: true })
      // A copy of this diagram that another tab moved out of the slot, or put away as the slot held it in the
      // version this tab's drawing was made from, is an older version of what goes in now. Its place is free before
      // what that tab left in the slot is kept: the two swap places, and nothing makes way.
      removeStaleCopy(state.doc.id, seenRevision)
      makeWay(state.doc, text)
      const outcome = store(state.doc, text)
      if (outcome.result !== 'ok') {
        useKeeping.setState({ browserCopy: outcome.result })
        tell(outcome.result)
        return
      }
      stored = state.doc
      owned = true
      wrote = true
      // The pictures that did not fit go where there is room for them, to be put back after a reload. Written
      // again only when it is not the same pictures as last time: they are megabytes.
      const outside = outcome.leftOut
        ? `${wordInUse()}|${state.doc.id}|${Object.entries(outcome.leftOut).map(([key, value]) => `${key}:${value.length}`).join('|')}`
        : ''
      picturesLeftOut = outcome.picturesLeftOut
      seenRevision = `${TAB}:${++writes}`
      writeTabItem(TAB_KEY, state.doc.id)
      if (picturesLeftOut === 0) {
        if (keptOutside !== '') void keepPictures(state.doc.id, null)
        keptOutside = ''
        picturesSafe = false
        useKeeping.setState({ browserCopy: 'kept' })
        told = null
      } else if (!canKeepPictures()) {
        // Nowhere else to put them: the stored copy is without its largest pictures, and the person is told.
        useKeeping.setState({ browserCopy: 'withoutPictures' })
        tell('pictures')
      } else if (outside === keptOutside) {
        useKeeping.setState({ browserCopy: picturesSafe ? 'kept' : 'withoutPictures' })
      } else {
        // The same diagram, as far as anyone can tell so far; the verdict follows when the pictures are written.
        keptOutside = outside
        const id = state.doc.id
        void keepPictures(id, outcome.leftOut ?? null).then((safe) => {
          if (stopCurrent !== stop || keptOutside !== outside || useDoc.getState().doc.id !== id) return
          picturesSafe = safe
          useKeeping.setState({ browserCopy: safe ? 'kept' : 'withoutPictures' })
          if (safe) told = null
          else tell('pictures')
        })
      }
    }
    if (!owned) return
    const meta: AutosaveMeta = { dirty: state.dirty, withoutPictures: picturesLeftOut > 0, id: state.doc.id }
    if (seenRevision !== undefined) meta.rev = seenRevision
    if (instead.length > 0) meta.instead = instead
    const facts = factsOf(meta)
    if (!wrote && facts === storedFacts) return
    if (writeItem(AUTOSAVE_META_KEY, JSON.stringify(meta)) === 'ok') storedFacts = facts
  }

  const schedule = (): void => {
    const now = Date.now()
    waitingSince ??= now
    if (timer !== null) clearTimeout(timer)
    const untilForced = waitingSince + AUTOSAVE_MAX_WAIT_MS - now
    timer = setTimeout(() => save(false), Math.max(0, Math.min(AUTOSAVE_DELAY_MS, untilForced)))
  }

  const unsubscribe = useDoc.subscribe((state, previous) => {
    // Opening or closing the diagram inside a shape puts another document object in the store, with the same
    // content: there is nothing new to keep, and no reason to wake up for it.
    if (!sameContent(state.doc, previous.doc) || state.dirty !== previous.dirty) schedule()
  })

  // An export is about to change the document for a while (see `save`), and a clip turns the camera. What the
  // person changed up to this moment is written first, so that it does not wait, unwritten, for the recording
  // to end, and the view is remembered as they left it: from here until the export ends nothing more is kept,
  // not even when the page is hidden or left (`lastChance`).
  const stopWatchingExports = useUI.subscribe((ui, previous) => {
    if (!ui.exporting || previous.exporting) return
    if (waitingSince !== null) save(true)
    rememberView()
  })

  /** Another tab wrote to storage. (The browser tells every tab but the one that wrote.) */
  const onStorage = (event: StorageEvent): void => {
    const key = declaredKey(event.key)
    if (event.key === null || key === RECENT_KEY) publishRecent()
    if (key !== AUTOSAVE_META_KEY || event.newValue === null) return
    const meta = parseAutosaveMeta(event.newValue)
    const state = useDoc.getState()
    if (meta.id !== state.doc.id) return
    // A tab with changes of its own keeps them: both versions survive when it writes (`makeWay`).
    const idle = waitingSince === null && stored !== null && sameContent(state.doc, stored) && !state.inGesture()
    if (!idle || useUI.getState().editing !== null) return
    if (meta.rev === seenRevision) {
      // The same version; only what is known about it changed (it was saved to a file over there).
      if (owned && state.dirty !== meta.dirty) {
        storedFacts = factsOf(meta)
        useDoc.setState({ dirty: meta.dirty })
      }
      return
    }
    // A newer version of the diagram this tab has open, and nothing unwritten here: this tab follows.
    const text = readItem(AUTOSAVE_KEY)
    if (text === null) return
    try {
      const parsed = parseDocument(text)
      if (parsed.repairs > 0 || parsed.doc.id !== state.doc.id) return
      // A version that went into storage without its largest pictures gets them from this tab, which has
      // them on its stage; one that this tab never had comes from where the other tab put it.
      const missing = meta.withoutPictures ? lendPictures(parsed.doc, state.doc) : 0
      // That version was written over this tab's, not made from it: what was on this stage is not in it.
      const displaced = seenRevision !== undefined && meta.instead?.includes(seenRevision) === true
      const name = state.doc.name
      // The very diagram this tab has, written again by a tab that reopened it: there is nothing to take over,
      // so the document on this stage stays the object it is, and its undo history with it.
      if (text !== serializeDocument(state.doc, { compact: true })) adoptDocument(parsed.doc, meta.dirty)
      else if (state.dirty !== meta.dirty) useDoc.setState({ dirty: meta.dirty })
      // Nothing was waiting to be written before, and what was just taken over is what the slot holds: this
      // tab is at rest again at once, ready to follow that tab's next write however soon it comes.
      if (timer !== null) clearTimeout(timer)
      timer = null
      waitingSince = null
      stored = useDoc.getState().doc
      owned = true
      seenRevision = meta.rev
      instead = meta.instead ?? []
      storedFacts = factsOf(meta)
      picturesLeftOut = meta.withoutPictures ? 1 : 0
      if (missing > 0) restorePictures(parsed.doc.id, () => undefined)
      if (displaced) {
        notify(
          'This diagram was changed in another tab at the same time, and that version is on the stage now. ' +
            `What this tab had is among that tab's recent diagrams as "${otherVersionName(name).slice(0, 80)}".`,
        )
      }
    } catch {
      // Not readable (the other tab may be in the middle of writing): this tab stays as it is.
    }
  }

  // Pictures that the slot's copy was written without are back on the stage (after a reload, or lent to a
  // version taken over from another tab): the slot holds this diagram as much as it did before.
  onPicturesBack((before, after) => {
    if (owned && picturesLeftOut > 0 && stored !== null && sameContent(before, stored)) stored = after
  })

  // The last chance before a tab is closed, reloaded, or frozen in the background. A drag in progress does not
  // hold this one back: half a move is better kept than the changes made before it lost. An export does: what
  // it put on the document and where it has the camera are for its picture only, and a tab that is closed (or
  // crashes) in the middle of a long recording must come back to the diagram and the view as the person left
  // them. Those were kept the moment the export began (above), and nobody can edit while one runs.
  const lastChance = (): void => {
    if (useUI.getState().exporting) return
    save(true)
    rememberView()
  }
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') lastChance()
  }
  const onLeave = lastChance
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', onLeave)
  window.addEventListener('storage', onStorage)

  // Whoever is about to put this diagram away asks for it to be written first, so that the slot holds it as it is.
  setSlotFlusher(() => save(true))

  const stop = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    setSlotFlusher(null)
    onPicturesBack(null)
    unsubscribe()
    stopWatchingExports()
    document.removeEventListener('visibilitychange', onHidden)
    window.removeEventListener('pagehide', onLeave)
    window.removeEventListener('storage', onStorage)
    if (stopCurrent === stop) stopCurrent = null
  }
  stopCurrent = stop

  if (holds === 'stale') save(true)
  else if (holds === 'unwritten') schedule()
  return stop
}

/** What is known about the stored copy apart from which version it is: compared to decide whether to write it again. */
function factsOf(meta: AutosaveMeta): string {
  return JSON.stringify([meta.dirty, meta.withoutPictures, meta.id ?? null])
}
