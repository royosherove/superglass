/**
 * The one door to what the browser remembers between visits (its local storage) and for one tab (its session
 * storage), and the typed readers over it. Every file of the page that keeps something in the browser asks this
 * file: none names the browser's storage itself. Persistence passes the door on beside its keys
 * (src/persistence/storage.ts).
 *
 * A key is declared in the file that keeps something under it, and made here (`browserKey`): no file types what
 * a key begins with. It is declared with the word that the name's declaration writes and stored under the word
 * that the browser is on (`storedKey`). The door says whose key a stored key is: a listener of the storage's
 * event and a row that names a key ask it, and compare no key by its letters; and it names the words that are
 * not in use (`wordsNotInUse`). What the browser keeps for the app beside its two storages is named with the
 * word that the browser is on (`wordInUse`), and the door tells the word of a stored key (`wordOf`).
 *
 * Storage can be blocked for the site, full, or missing altogether, and every one of those shows up as an
 * exception from a different call. Nothing in this file throws: reads come back empty and writes say how they went.
 * The browser's storage is asked for anew at every call and never kept, and so is the word that the browser is
 * on: a test puts its own storage in its place, and a practice session answers for it.
 *
 * It imports the name's declaration and nothing else, so that anything may read it: the stores, which lie under
 * persistence, as well.
 */
import { TECH } from '../name.mjs'

/* ------------------------------------- a key of the app, and whose key a stored key is */

/** What every key of the app begins with as it is declared: the name's declaration writes it. */
const APP_PREFIX = TECH.browserPrefix.written
/** Every prefix that a key of the app is read under: today's word first, then each earlier one. */
const PREFIXES = TECH.browserPrefix.read
/** Every technical word, each where its prefix stands in `PREFIXES`. */
const WORDS = [TECH.word, ...TECH.earlier]

/**
 * A key of what the browser keeps for the app: the prefix that the name's declaration writes, and the key's own
 * part. Every key is made here. It asks nothing of the storage.
 */
export const browserKey = (rest: string): string => `${APP_PREFIX}${rest}`

/**
 * The prefix of the newest word that a key of a storage begins with; null where none begins with any. It reads
 * how many keys the storage holds and their names, and nothing else of it: no value, and none of the calls that
 * read, write or remove one. A storage that is not there, or that cannot be listed, holds no key.
 */
function newestPrefixIn(store: Storage | null): string | null {
  try {
    const count = store?.length ?? 0
    let newest = PREFIXES.length
    // A key of today's word settles it.
    for (let nth = 0; nth < count && newest > 0; nth++) {
      const name = store?.key(nth) ?? ''
      const word = PREFIXES.findIndex((prefix) => name.startsWith(prefix))
      if (word !== -1 && word < newest) newest = word
    }
    return newest < PREFIXES.length ? PREFIXES[newest] : null
  } catch {
    // The storage is blocked, or does not list its keys.
    return null
  }
}

/**
 * What a key of the app begins with in this browser: the prefix of the newest word that a key of its local
 * storage begins with. Where the local storage holds no key of the app the tab's own keys tell it, the same
 * way: the app can take a browser's last key off by itself (a kept drawing that is put away where there is no
 * room for two copies of it), and a tab that keeps a drawing holds a key of its own under the browser's word.
 * Where neither storage holds a key of the app it is the prefix that the declaration writes. Asked anew at
 * every call, and nothing is kept between two: every tab of a browser answers alike wherever the local storage
 * holds a key of the app.
 */
function prefixInUse(): string {
  return newestPrefixIn(storage()) ?? newestPrefixIn(session()) ?? APP_PREFIX
}

/**
 * Whether this browser keeps nothing of the app between visits: its local storage holds no key of the app,
 * under today's word or an earlier one. So it is where the app never ran, where what it kept was cleared, and
 * where the storage is blocked or cannot be listed. What one tab keeps is not asked: it ends with the tab. It
 * reads the names of the keys alone, as the prefix in use does.
 */
export function keepsNothingOfTheApp(): boolean {
  return newestPrefixIn(storage()) === null
}

/**
 * The key under which this browser holds a key of the app: the key's own part behind the prefix in use. A key
 * that is not the app's is handed back as it is.
 */
export function storedKey(key: string): string {
  return key.startsWith(APP_PREFIX) ? `${prefixInUse()}${key.slice(APP_PREFIX.length)}` : key
}

/**
 * The key, as the app declares it, of a key as the browser stores it under the word in use; null for a key of
 * another word, for a key that is not the app's, and for no key. It reads the names of the storage's keys
 * alone: a practice session asks it from inside the storage's own functions.
 */
export function declaredKey(stored: string | null): string | null {
  return stored === null ? null : keysDeclared()(stored)
}

/**
 * `declaredKey` for many stored keys at once: the word in use is asked here, once, and what is handed back
 * answers for each key by it. For one reading of a list, never to be kept: the next reading asks again.
 */
export function keysDeclared(): (stored: string) => string | null {
  const prefix = prefixInUse()
  return (stored) => (stored.startsWith(prefix) ? `${APP_PREFIX}${stored.slice(prefix.length)}` : null)
}

/**
 * The technical word that this browser is on: the word that the prefix in use is made of. What the browser
 * keeps for the app beside its two storages is named with it. Asked anew at every call, as the prefix is.
 */
export function wordInUse(): string {
  return WORDS[PREFIXES.indexOf(prefixInUse())]
}

/**
 * The technical word that a stored key lies under: the word that the key's prefix is made of; null for a key
 * that is not the app's. It asks nothing of the storage.
 */
export function wordOf(stored: string): string | null {
  const word = PREFIXES.findIndex((prefix) => stored.startsWith(prefix))
  return word === -1 ? null : WORDS[word]
}

/** A word of the declaration that is not in use in this browser, and of which its local storage holds a key. */
export interface WordNotInUse {
  /** The key under which that word holds a key of the app. A key that is not the app's is handed back as it is. */
  under: (key: string) => string
  /** Whether the storage holds a key of that name under that word. */
  holds: (stored: string) => boolean
}

/**
 * Each word of the declaration that is not in use here and of which the local storage holds a key, the newest
 * first: what another copy of the app, which was on that word, keeps in this browser. None in a browser that
 * holds keys of one word or of none, and none where the storage is not there or cannot be listed. It makes one
 * pass over how many keys the storage holds and their names, to the end: no value is read, and nothing is kept
 * between two calls.
 */
export function wordsNotInUse(): WordNotInUse[] {
  try {
    const store = storage()
    const count = store?.length ?? 0
    /** The names of the keys that each word holds, by the word's place in `PREFIXES`. */
    const held = new Map<number, Set<string>>()
    for (let nth = 0; nth < count; nth++) {
      const name = store?.key(nth) ?? ''
      const word = PREFIXES.findIndex((prefix) => name.startsWith(prefix))
      if (word !== -1) held.set(word, (held.get(word) ?? new Set<string>()).add(name))
    }
    // The newest word that holds a key is the one in use.
    const [, ...others] = PREFIXES.flatMap((prefix, word) => {
      const names = held.get(word)
      return names ? [{ prefix, names }] : []
    })
    return others.map(({ prefix, names }) => ({
      under: (key) => (key.startsWith(APP_PREFIX) ? `${prefix}${key.slice(APP_PREFIX.length)}` : key),
      holds: (stored) => names.has(stored),
    }))
  } catch {
    // The storage is blocked, or does not list its keys.
    return []
  }
}

/* -------------------------------------------------------------- local storage */

/** `full`: the value does not fit in what the browser allows this site. `unavailable`: storage cannot be used at all. */
export type WriteResult = 'ok' | 'full' | 'unavailable'

function storage(): Storage | null {
  try {
    // Merely touching `localStorage` throws when the browser blocks storage for this site.
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { name, code } = error as { name?: unknown; code?: unknown }
  // Firefox has its own name for it; the numeric codes are what older engines set.
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014
}

/**
 * Whether the browser has a storage for this site at all: false where merely touching it throws, or where there
 * is none; true wherever it can be touched, also where it is full or refuses every call. It asks nothing of the
 * storage.
 */
export function storageIsThere(): boolean {
  return storage() !== null
}

/*
 * By a key as it is stored: for a value that names a key (a row of the recent diagrams names the key of its
 * text). Each answers as its sister by a declared key does.
 */

export function readStoredItem(stored: string): string | null {
  try {
    return storage()?.getItem(stored) ?? null
  } catch {
    return null
  }
}

export function writeStoredItem(stored: string, value: string): WriteResult {
  const store = storage()
  if (!store) return 'unavailable'
  try {
    store.setItem(stored, value)
    return 'ok'
  } catch (error) {
    return isQuotaError(error) ? 'full' : 'unavailable'
  }
}

export function removeStoredItem(stored: string): void {
  try {
    storage()?.removeItem(stored)
  } catch {
    // Nothing to do: what cannot be reached cannot be removed, and reads of it come back empty anyway.
  }
}

/* By a key as it is declared: it is read, written and removed where the word in use stores it. */

export function readItem(key: string): string | null {
  return readStoredItem(storedKey(key))
}

export function writeItem(key: string, value: string): WriteResult {
  return writeStoredItem(storedKey(key), value)
}

export function removeItem(key: string): void {
  removeStoredItem(storedKey(key))
}

const PROBE_KEY = browserKey('probe')

/**
 * Whether anything at all can be stored right now. Tells a store that is blocked or full to the brim (some
 * private modes report a quota of nothing) from a value that is merely too big for it.
 */
export function canStoreAnything(): boolean {
  const ok = writeItem(PROBE_KEY, '1') === 'ok'
  removeItem(PROBE_KEY)
  return ok
}

/* ------------------------------------------------------------ session storage */

function session(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

/*
 * By a key as it is declared: a tab's key is stored under the word that the browser is on, which the keys kept
 * between visits tell, and the tab's own keys where none is kept.
 */

/** A value kept for this tab only (it survives a reload, not the tab). Null when there is none or it cannot be read. */
export function readTabItem(key: string): string | null {
  try {
    return session()?.getItem(storedKey(key)) ?? null
  } catch {
    return null
  }
}

/** Keeps a value for this tab; null removes it. Says nothing when it cannot: the tab then simply has no memory. */
export function writeTabItem(key: string, value: string | null): void {
  const stored = storedKey(key)
  try {
    if (value === null) session()?.removeItem(stored)
    else session()?.setItem(stored, value)
  } catch {
    // Session storage blocked or full: a reload falls back to what every tab shares.
  }
}

/* ------------------------------------------------- the two storages, in a storage's shape */

/** What a store that takes a storage is handed. */
type Memory = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** What the browser remembers between visits, through this door: nothing in it throws. */
export const localMemory: Memory = {
  getItem: readItem,
  setItem: (key, value) => void writeItem(key, value),
  removeItem,
}

/** What one tab remembers, through this door: nothing in it throws. */
export const tabMemory: Memory = {
  getItem: readTabItem,
  setItem: writeTabItem,
  removeItem: (key) => writeTabItem(key, null),
}

/* ------------------------------------------------------- what a choice is kept as */

/*
 * A choice of the interface is kept as a word, a number or JSON. A read answers the fallback when nothing is
 * kept, storage cannot be read, or what is kept is not what was asked for; a write that cannot be made is
 * silent: the choice then lasts until the page is closed.
 */

/** A switch, kept as 'on' or 'off'. */
export function savedSwitch(key: string, fallback: boolean): boolean {
  const saved = readItem(key)
  if (saved === 'on') return true
  if (saved === 'off') return false
  return fallback
}

export function saveSwitch(key: string, on: boolean): void {
  saveText(key, on ? 'on' : 'off')
}

/** One of a list of words, kept as that word. */
export function savedChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const saved = readItem(key)
  return saved !== null && (allowed as readonly string[]).includes(saved) ? (saved as T) : fallback
}

export function saveText(key: string, value: string): void {
  writeItem(key, value)
}

/** A number, kept as text and read by its leading digits ('420px' is 420); what is not finite is the fallback. */
export function savedNumber(key: string, fallback: number): number {
  const saved = Number.parseFloat(readItem(key) ?? '')
  return Number.isFinite(saved) ? saved : fallback
}

/** Text that was kept, read as JSON; null when there is none or it is not JSON. */
function asJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return null
  }
}

/** A value as the JSON text it is kept as; null for one JSON has no text for. */
function asText(value: unknown): string | null {
  try {
    // JSON refuses a ring, and answers nothing at all for a function, a symbol or `undefined`, whatever its typing says.
    const text: string | undefined = JSON.stringify(value)
    return text ?? null
  } catch {
    return null
  }
}

/**
 * The fields kept under a key as one JSON object, as they were kept: each reader takes the ones it knows, one by
 * one. Null when nothing is kept, it cannot be read, or it is no object (a list is one, as JSON has it).
 */
export function savedFields(key: string): Record<string, unknown> | null {
  const saved = asJson(readItem(key))
  return typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : null
}

/**
 * Keeps a value as JSON. One that JSON cannot write is not kept, as silently as one the browser refuses: what
 * was kept before it stays.
 */
export function saveJson(key: string, value: unknown): void {
  const text = asText(value)
  if (text !== null) writeItem(key, text)
}

/** What this tab keeps under a key, read as JSON, whatever JSON it is; null when there is none, it cannot be read, or it is not JSON. */
export function savedTabJson(key: string): unknown {
  return asJson(readTabItem(key))
}

/** `saveJson` for this tab only. */
export function saveTabJson(key: string, value: unknown): void {
  const text = asText(value)
  if (text !== null) writeTabItem(key, text)
}
