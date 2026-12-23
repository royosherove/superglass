import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { startAutosave } from './autosave'
import { blankDiagramBackground } from './documents'
import { forgetFile } from './openFile'
import { setRecentStorage } from './recent'
import { adoptDocument, keepOffRecent, onBeforeReplace } from './replace'
import { useKeeping } from './status'
import {
  AUTOSAVE_KEY,
  AUTOSAVE_META_KEY,
  BACKUP_KEY,
  BACKUP_UNREAD_KEY,
  browserKey,
  declaredKey,
  FILE_KEY,
  OPENED_KEY,
  OPENED_WORKSPACE_KEY,
  PREVIOUS_KEY,
  PREVIOUS_META_KEY,
  RECENT_KEY,
  TAB_KEY,
  VIEW_KEY,
} from './storage'

/**
 * The practice session: the session a tutorial runs in. It keeps nothing, and it never holds a person's drawing.
 *
 * A page whose address has `?tutorial=<x>` (and no `?doc=`) starts on a blank diagram named "Practice drawing",
 * as a session of its own. While it lasts:
 *
 * - nothing of it is kept in the browser: no autosave, no recent diagram, no view. The copy of the person's own
 *   diagram, their recent diagrams and what their other tabs write there are neither read nor changed;
 * - the switches this browser remembers (the interface, the view, the docks, the signs, the scenario in hand…)
 *   are neither read nor changed either: `localStorage` is answered from a map of this module's own for every
 *   key of the app that is not on the short list below. The map starts empty, so every store starts as
 *   in a browser that remembers nothing and reads back what the session itself wrote; nothing is written, so
 *   nothing has to be put back, and a crash leaves nothing behind. **The map answers for the page's life, not
 *   only while the session lasts**: a store that read its switches during the session
 *   holds them in memory and writes its whole key at its next change, so a tab that was a practice session
 *   goes on keeping its switches to itself, and the browser's are read and written again by a page that is
 *   loaded anew. The tab's own storage (`sessionStorage`) is the browser's, but for the one key that says
 *   which file the tab's diagram is in (`FILE_KEY`), and that one only while the session lasts: saving a
 *   practice drawing to a file works, and what the tab remembered before stays as it was;
 * - `putPractice` puts a practice drawing on its stage. In every other session it answers false and changes
 *   nothing, which is what makes it impossible to put anything over a person's drawing through here.
 *
 * It ends as the session of an example from a link ends: the moment another diagram is put on the stage (New,
 * Open, an example, a dropped file) the tab becomes a session like any other to persistence: the person's
 * diagram is kept, listed and saved as any. The practice drawing itself goes on no list (`keepOffRecent`), so
 * nothing is said to be kept of it. It also ends with `shutdownPersistence()`, which is how a tab is linked to
 * a workspace diagram.
 *
 * No session lasts over a drawing that is not its own. Whoever puts another diagram in the store without asking
 * here first (the examples browser does), `inPractice()` and `putPractice` answer false from the moment that
 * diagram is there: also to a store that listens to the document since before persistence did, and so is told
 * of it first.
 *
 * Persistence knows no tutorial's name: whether what the address asks for is one is the caller's to say.
 *
 * Nothing happens as this module is loaded: no storage is read, no listener is added and the address is not
 * looked at. Whoever needs `practiceAsked`, `inPractice` or `putPractice` imports them from this file itself.
 */

/** The name of the blank diagram a practice session starts on. */
export const PRACTICE_NAME = 'Practice drawing'

/** The longest answer of `practiceAsked`. */
const ASKED_LIMIT = 40

/**
 * What the address asks to practise: the value of `?tutorial=`, trimmed and 40 characters at the most. Null when
 * the address has none, an empty one or `offer`, and whenever it has `?doc=`: an address that names a workspace
 * diagram is that diagram's, whatever else it says.
 */
export function practiceAsked(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const address = new URLSearchParams(window.location.search)
    if (address.has('doc')) return null
    const asked = (address.get('tutorial') ?? '').trim().slice(0, ASKED_LIMIT).trim()
    return asked === '' || asked === 'offer' ? null : asked
  } catch {
    return null
  }
}

/* ------------------------------------------------------- what the browser remembers */

/**
 * The keys of `localStorage` that a practice session reads and writes for real, as every session does. Every
 * other key of the app is the session's own, and stays the page's own after it for the page's life.
 */
const THROUGH: ReadonlySet<string> = new Set([
  // Every key `storage.ts` names. A practice session leaves them as they are by writing none of them.
  AUTOSAVE_KEY,
  AUTOSAVE_META_KEY,
  BACKUP_KEY,
  BACKUP_UNREAD_KEY,
  RECENT_KEY,
  PREVIOUS_KEY,
  PREVIOUS_META_KEY,
  TAB_KEY,
  VIEW_KEY,
  FILE_KEY,
  OPENED_KEY,
  OPENED_WORKSPACE_KEY,
  browserKey('probe'),
  // The person's own choices, wherever they make them.
  browserKey('theme'),
  browserKey('singleKeys'),
  browserKey('keyboardLayout'),
  browserKey('pointer'),
  browserKey('scroll'),
  browserKey('scrollSaid'),
  browserKey('scrollPanSaid'),
  browserKey('scrollWheelSaid'),
  browserKey('marker'),
  browserKey('textSize'),
  browserKey('startEnd'),
  browserKey('names'),
  browserKey('offers'),
  browserKey('roomLight'),
  browserKey('sidePanelWidth'),
  browserKey('sheetSliders'),
  browserKey('liveFeedUrl'),
  // What a tutorial is meant to change, and whether the welcome card was shown.
  browserKey('tutorials'),
  browserKey('factoryWelcome'),
])

/** The same for whole families of keys: each recent diagram's text, the chat's own, the tutorials' own. */
const THROUGH_FAMILIES: readonly string[] = [`${RECENT_KEY}.`, browserKey('agent.'), browserKey('tutorial.')]

/**
 * Whether a key of `localStorage`, as it is stored, is the session's own: answered from the page's map, never
 * from the browser. The door says whose key it is.
 */
function isSessionKey(stored: string): boolean {
  const key = declaredKey(stored)
  if (key === null || THROUGH.has(key)) return false
  return !THROUGH_FAMILIES.some((family) => key.startsWith(family))
}

interface Session {
  /**
   * What it wrote under the one key of `sessionStorage` that is its own: the file this tab's diagram was saved
   * to (`FILE_KEY`). Saving a practice drawing to a file works, and what the tab remembered before stays.
   */
  tab: Map<string, string>
  /** The ids of the drawings that were on its stage: the blank one it started on and every practice drawing since. */
  drawings: Set<string>
  /** Its first drawing is on the stage (`runPractice`): from then on it lasts only over a drawing of its own. */
  onStage: boolean
}

/** The practice session of this tab until it is ended; null in every other session. */
let session: Session | null = null

/**
 * What a page in which a practice session began answers its own keys of `localStorage` from, for the page's
 * life: also after the session has ended, since the stores of the page still hold what they read from here.
 */
interface OwnSwitches {
  /** What the page wrote under those keys. */
  written: Map<string, string>
  /** Takes the wrappers off `Storage.prototype`. */
  unwrap: () => void
}

/** Null in a page in which no practice session has begun. */
let page: OwnSwitches | null = null

/**
 * The session while it LASTS: null in every other session, and from the moment a drawing that is not the
 * session's own is on its stage, whoever put it there. `endSession` follows within that same change of the
 * document (`runPractice`); this is what everybody who asks before it has run is told.
 */
function lasting(): Session | null {
  if (session === null) return null
  return session.onStage && !session.drawings.has(useDoc.getState().doc.id) ? null : session
}

/** Which map of this page answers for this key of this storage; null when the browser itself does. */
function ownMap(storage: unknown, key: string): Map<string, string> | null {
  if (page === null) return null
  try {
    if (storage === window.localStorage) return isSessionKey(key) ? page.written : null
    if (storage === window.sessionStorage) return declaredKey(key) === FILE_KEY ? (lasting()?.tab ?? null) : null
  } catch {
    // Storage is blocked for the site: the browser's own function says so, as always.
  }
  return null
}

/**
 * Lays the page's three functions over `getItem`, `setItem` and `removeItem` of `Storage.prototype`. Each asks
 * whose storage it was called on and whose key it was given, and else calls the browser's own. Returns a
 * function that puts the browser's own back.
 */
function wrapStorage(): () => void {
  if (typeof Storage === 'undefined') return () => undefined
  const proto = Storage.prototype
  const browsers = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem }
  const own = {
    getItem(this: Storage, key: string): string | null {
      const map = ownMap(this, String(key))
      return map ? (map.get(String(key)) ?? null) : browsers.getItem.call(this, key)
    },
    setItem(this: Storage, key: string, value: string): void {
      const map = ownMap(this, String(key))
      if (map) map.set(String(key), String(value))
      else browsers.setItem.call(this, key, value)
    },
    removeItem(this: Storage, key: string): void {
      const map = ownMap(this, String(key))
      if (map) map.delete(String(key))
      else browsers.removeItem.call(this, key)
    },
  }
  proto.getItem = own.getItem
  proto.setItem = own.setItem
  proto.removeItem = own.removeItem
  return () => {
    // Each is put back only where it is still this module's: one that somebody laid something over since stays
    // under it, and answers nothing of its own any more.
    if (proto.getItem === own.getItem) proto.getItem = browsers.getItem
    if (proto.setItem === own.setItem) proto.setItem = browsers.setItem
    if (proto.removeItem === own.removeItem) proto.removeItem = browsers.removeItem
  }
}

/* ------------------------------------------------------------------ the session */

/**
 * Whether this tab is a practice session now. False from the moment another diagram is asked onto its stage, and
 * whenever a drawing that is not the session's own is on it.
 */
export function inPractice(): boolean {
  return lasting() !== null
}

/**
 * Puts a practice drawing on the stage of a practice session, as a newer version of the same diagram is put
 * there: nothing is put away, nothing is kept and the session stays what it is. Answers true.
 *
 * In every other session it answers false and changes nothing: the document, its undo history and its unsaved
 * mark are the very same objects afterwards.
 */
export function putPractice(drawing: ArchDocument): boolean {
  const now = lasting()
  if (now === null) return false
  now.drawings.add(drawing.id)
  adoptDocument(drawing, false)
  // The file the drawing before this one was saved to is not this one's.
  forgetFile()
  return true
}

/** A blank diagram that goes with the interface it is started in, as File, New gives one. */
function blankPractice(): ArchDocument {
  const doc = createDocument(PRACTICE_NAME)
  doc.settings.background = blankDiagramBackground(useUI.getState().theme)
  return doc
}

/** Takes what a practice session put in the address out of it, so that a reload brings back what is on the stage. */
function leaveAddress(): void {
  try {
    const url = new URL(window.location.href)
    const before = url.search
    for (const name of ['tutorial', 'task', 'sample']) url.searchParams.delete(name)
    if (url.search === before) return
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // The address is a convenience; the session carries on with it as it is.
  }
}

/**
 * Ends the session for persistence: `inPractice()` is false first, then the address. The page goes on answering
 * its switches from its own map (`page`).
 */
function endSession(): void {
  if (session === null) return
  session = null
  leaveAddress()
}

/**
 * The end of a page in which a practice session began: its map goes, and the three functions are what they
 * were before it. In the app a page ends with the page and nothing calls this. `beginPractice` does, as a page
 * load begins, and so do tests, where one page stands for many.
 */
export function leavePracticePage(): void {
  endSession()
  page?.unwrap()
  page = null
}

/**
 * For startup, before anything else is looked at: where the address asks for a practice session, the session
 * begins here (from this moment the browser's switches are neither read nor changed) and the answer is the blank
 * practice drawing it starts on. Null in every other page load. What an earlier start left goes first.
 */
export function beginPractice(): ArchDocument | null {
  leavePracticePage()
  if (practiceAsked() === null) return null
  const blank = blankPractice()
  page = { written: new Map(), unwrap: wrapStorage() }
  session = { tab: new Map(), drawings: new Set([blank.id]), onStage: false }
  return blank
}

/**
 * For startup, once the practice drawing is on the stage: nothing is kept and the session says what it is, until
 * another diagram takes the practice drawing's place. Returns a function that ends the session, or stops what
 * it became.
 */
export function runPractice(): () => void {
  setRecentStorage(false)
  useKeeping.setState({ browserCopy: 'practice' })
  if (session !== null) session.onStage = true

  // The session's own drawings go on no list as they are replaced. Asked once, right after the session has
  // ended, of the drawing that is leaving; then every diagram is put away as always.
  const drawings = session?.drawings ?? new Set<string>()
  keepOffRecent((doc) => {
    if (session === null) keepOffRecent(null)
    return drawings.has(doc.id)
  })

  let stopKeeping: (() => void) | null = null
  /** A session like any other from here, as the session of an example from a link becomes one. */
  const becomeOrdinary = (): void => {
    onBeforeReplace(null)
    endSession()
    // The recent diagrams are the browser's again, and what the slot holds goes among them, not under this
    // tab's diagram.
    setRecentStorage(true)
    stopKeeping = startAutosave('unwritten')
  }
  onBeforeReplace(becomeOrdinary)

  // Told of the document after the watcher of replacements (`startup.ts` starts that one first). Where a drawing
  // that is not the session's is on the stage and the watcher saw no replacement in it (it came with unsaved
  // changes or a history), the session ends here all the same: it lasts over no drawing but its own.
  const stopWatching = useDoc.subscribe(() => {
    if (session === null) return stopWatching()
    if (lasting() !== null) return
    keepOffRecent(null)
    forgetFile()
    becomeOrdinary()
  })

  return () => {
    stopWatching()
    onBeforeReplace(null)
    if (session !== null) {
      keepOffRecent(null)
      endSession()
      // No longer a practice drawing to anyone who asks where the diagram is kept.
      if (useKeeping.getState().browserCopy === 'practice') useKeeping.setState({ browserCopy: 'kept' })
    }
    stopKeeping?.()
    stopKeeping = null
  }
}
