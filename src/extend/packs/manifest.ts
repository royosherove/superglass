import { isMark, markWritten } from '../../model/formatMarks'
import { cutTo, jsonOf, oneLine, withoutLoneHalves } from '../../model/line'
import { NAME, TECH } from '../../name.mjs'
import { isShapeId } from '../../packs/shape'
import { describe, EXTENSION_LIMITS, isRecord } from '../format'
import { boundedTo } from './sentence'
import type { PackSource } from './source'
import { drawnWithin } from './whatDraws'
import type { Cut } from './whatDraws'

/**
 * A pack: a folder a person copies into `packs/` of their workspace (docs/api.md, "Packs"). Its one small
 * file, `superglass-pack.json`, says what the pack is called and which kinds of things it brings; the things
 * themselves lie in the folder of their kind's name (`icons/*.svg`, `shapes/*.json`, `iconSet/*.svg` with
 * `iconSet/grammar.json`).
 *
 * - The file holds NO PATH AND NO ID: the folder's name is the pack's id, so no pack can take another's.
 * - A pack is data, never code: a kind this app does not know is left and said, and the rest is taken.
 * - What is read here is a stranger's text: every word of it is one line, cut to a bound, before it is said.
 *
 * Pure: the server reads a pack's folder with it (server/packs.ts), and so may whatever reads one later.
 */

/** The names under which a pack's small file is read, today's first. */
export const PACK_FILES_READ: readonly string[] = TECH.packFile.read
/** The small file's name as it is written: what a pack that comes with the app has, and what is said of a folder that has none. */
export const PACK_FILE = TECH.packFile.written
const PACK_FORMAT = markWritten('pack')
const PACK_VERSION = 1

/** What a folder with no small file says of itself: it is taken as a folder of pictures under its folder's name. */
export const NO_MANIFEST = `no ${PACK_FILE}: taken as a folder of pictures`

/** How an icon set is said among the things a pack brings: the one wording, on a card at a terminal and in a row of the app. */
export const AN_ICON_SET = 'an icon set'

export const PACK_LIMITS = {
  /** Packs read in one workspace. */
  packs: 20,
  /** Pictures one pack brings. */
  icons: 2_000,
  /** Shapes one pack brings: so many files of its shapes are read. */
  shapes: 200,
  /** Names of one folder that are looked at at all: past them a folder is not read on, so that a question has an end whatever a folder holds. */
  names: 10_000,
  /** Characters of a picture's name (its file's, without ".svg") and of a pack's folder's. */
  fileName: 80,
  /** Bytes of one picture. */
  svgBytes: 200_000,
  /** Bytes of one shape's file. */
  shapeBytes: 8_000,
  /** Bytes of one pack's pictures in all. */
  packBytes: 16 * 1024 * 1024,
  /** Bytes of the small file. */
  manifestBytes: 20_000,
  /** Pictures handed by one request. */
  asked: 24,
  /** A pack's own name: one line. */
  name: 40,
  /** Its release: a word such as "1.0.0". */
  release: 20,
  /** When to use the pack: one line. */
  use: 160,
  /** How its shapes go together: one line. */
  together: 240,
  /** Who the pack says made it: one line. */
  author: 60,
  /** The licence the pack says it has, as a word such as "MIT": one line. */
  license: 40,
  /** Shapes a pack names as the ones that a list shows of it. */
  samples: 6,
  /** Characters of one sentence a pack's row says: a longer one is cut there, and says so. */
  sentence: 1_000,
  /** What a pack that comes with the app owes the owners of the names it uses: one line. */
  notice: 600,
  /** Files of extensions that are counted in one pack's folder of them. */
  extensionFiles: 12,
  /** Bytes of one such file. */
  extensionBytes: 200_000,
} as const

/** What a pack may bring, with the contract of each kind that this app reads: one row a kind. */
const BRINGS = { icons: 1, shapes: 1, iconSet: 1, extensions: 1 } as const
export type PackKind = keyof typeof BRINGS

/**
 * The kinds read of a pack that a person copied into a workspace. Which kinds are read of a pack is its reader's
 * to say, by the road the pack came by, and never the pack's own: a kind the reader does not hand is left, as
 * one this app does not know.
 */
export const COPIED_KINDS: readonly PackKind[] = ['icons']

/**
 * The kinds that an install writes into a workspace and that the server hands to the page as text for it to lay:
 * what is read of a pack by a road that hands no folder of extensions.
 * The loader (src/packs/take.ts) takes a kind of a copied pack once the app lays it where it belongs.
 */
export const SERVED_KINDS: readonly PackKind[] = ['icons', 'shapes', 'iconSet']

/**
 * The kinds read of a pack whose folder of extensions is at hand: one that lies in a folder of this computer
 * (in `packs/` of a workspace, where a check is pointed at, and where an install is handed a folder), and one
 * of the zip of a repository. They are what an install writes, and the files of extensions, which are counted
 * by their names and never written.
 */
export const FOLDER_KINDS: readonly PackKind[] = [...SERVED_KINDS, 'extensions']

function isPackKind(kind: string, kinds: readonly PackKind[]): kind is PackKind {
  return kinds.some((known) => known === kind)
}

/** What a pack says of itself, as far as this app takes it. */
export interface PackSaid {
  /** Its own name; empty where it gives none, and its folder's name stands. */
  name: string
  /** One sentence. */
  about: string
  release: string
  /** The kinds it brings that this app takes. */
  brings: PackKind[]
  /** What of it was left, and why: a sentence each. */
  left: string[]
  /** When to use it: one line. Not there where the file gives none. */
  use?: string
  /** How its shapes go together: one line. Not there where the file gives none. */
  together?: string
  /** Who the pack says made it: one line, the pack's own word. Not there where the file gives none. */
  author?: string
  /** The licence the pack says it has: one line. Not there where the file gives none. */
  license?: string
  /** The ids of its shapes that it wants a list to show, `PACK_LIMITS.samples` at the most. Not there where the file names none. */
  samples?: string[]
  /** False where a pack that comes with the app says that it stays off the left bar until a person ticks it. Not there in any other pack. */
  bar?: false
  /** What a pack that comes with the app owes the owners of the names it uses: one line, which its page ends with. Not there in any other pack. */
  notice?: string
}

export type ManifestRead = { ok: true; said: PackSaid } | { ok: false; faults: string[] }

/** The name a pack goes by: its own, or its folder's where it gives none; one line of `PACK_LIMITS.name` characters either way. */
export function nameOf(said: Pick<PackSaid, 'name'>, id: string): string {
  return said.name || cutTo(seenLine(id), PACK_LIMITS.name)
}

/** Where a pack came from, as the note that an install from an address keeps beside the packs says it. */
export interface PackFrom {
  host: PackSource['host']
  owner: string
  repo: string
  /** The folder of the repository that the address named. */
  folder: string
  /** What the address named after "@": a branch, a tag or a commit; null where it named none. */
  asked: string | null
  /** The commit that was read, by all its digits. */
  commit: string
  /** When it was installed, as `Date.prototype.toISOString` writes a time. */
  at: string
}

/** One pack, as `GET /api/packs` answers it. */
export interface PackRow {
  /** Its folder's name. */
  id: string
  name: string
  about: string
  release: string
  /** Where it came from; null for a pack that was copied in or installed from a folder, and for one whose files are no longer the ones that were installed. */
  from: PackFrom | null
  /** Moves when a file of the pack changes. */
  mark: string
  /** The names of its pictures: `GET /api/packs/<id>/icons?name=` hands their text. */
  icons: string[]
  /** The ids of its shapes, each read and taken by the app's reader of a shape's file: `GET /api/packs/<id>/shapes?name=` hands their text. */
  shapes: string[]
  /** What its icon set holds, in a sentence: `GET /api/packs/<id>/iconSet` hands the set. Not there where the pack brings none, or its set was left. */
  iconSet?: string
  /** What became of the words in the pictures of its icon set, in a sentence. Only where the files of the set hold words: the set that an install writes holds none. */
  iconSetWords?: string
  /** What was left, and why. */
  left: string[]
  /** Why nothing of it was taken: a pack with a fault brings nothing. */
  faults: string[]
}

export interface PackListing {
  /** The full path of the folder a pack is copied into. */
  folder: string
  /** The full path of the folder that holds the packs and icon sets the app comes with; null where the installation has none. */
  shipped: string | null
  /** The full path of the folder that the workspace keeps extensions in: an icon set that a person added lies there. */
  extensions: string
  packs: PackRow[]
  /** What of the folder itself is no pack, a sentence each: pictures that lie loose in it, names past the bound. */
  left: string[]
  /** Why no pack is read, ending with what to do: the folder is a link or a file, or cannot be listed. Null where it is read, or is not there. */
  unread: string | null
}

export interface PackIcons {
  icons: { name: string; svg: string }[]
}

/**
 * The files of a pack's icon set, as text: what `packIconSet` (./packIconSet.ts) reads as the set's content. The
 * server reads them from the pack's folder; what it hands of a set that passed is each as the app writes it out,
 * which reads as the same content.
 */
export interface PackSetFiles {
  /** The text of `iconSet/grammar.json`; null where the set has none. */
  grammar: string | null
  /** Each picture by its file's name without ".svg", which is the id of the concept that it draws. */
  pictures: { name: string; svg: string }[]
}

export interface PackIconSet {
  /** The pack's icon set that passed the check of an icon set, as the app writes its files out; null where the pack brings none, or its set was left. */
  iconSet: PackSetFiles | null
}

export interface PackShapes {
  /**
   * Each shape asked for that the pack brings: the text of its file `shapes/<id>.json`, and whether it has a
   * picture of its own, `shapes/<id>.svg`. A picture's text is handed only to a request that asks for it
   * (`svg=1`): `svg` is then that text, or null where the file cannot be read. To any other request a shape with
   * a picture says no `svg`. A shape with no picture says null either way.
   */
  shapes: { id: string; text: string; picture: boolean; svg?: string | null }[]
}

const SAID: readonly string[] = ['format', 'version', 'name', 'about', 'release', 'brings', 'use', 'together', 'author', 'license', 'samples']
/** What only a pack that comes with the app may say. In a pack that a person copied each is a property that the app does not know. */
const SAID_HERE_ONLY: readonly string[] = ['bar', 'notice']

/** An example names the kinds whose files an install writes. */
function bringsLike(kinds: readonly PackKind[]): string {
  return `{ ${kinds.filter((kind) => SERVED_KINDS.includes(kind)).map((kind) => `"${kind}": { "contract": ${BRINGS[kind]} }`).join(', ')} }`
}

function looksLike(kinds: readonly PackKind[]): string {
  return `It looks like { "format": "${PACK_FORMAT}", "version": ${PACK_VERSION}, "name": "Hello pack", "brings": ${bringsLike(kinds)} }.`
}

function refused(fault: string): ManifestRead {
  return { ok: false, faults: [fault] }
}

/** Rows the server's list of packs has at the most: the packs that are read, and as many again that say why they are not. */
export const PACK_ROWS_MOST = 2 * PACK_LIMITS.packs

/**
 * The letters of a line that nobody sees: the second set of control characters, the soft hyphen, the zero-width
 * space and non-joiner, the line and paragraph separators, the word joiner and the byte order mark. Not the
 * zero-width joiner (U+200D): it makes one sign of several in a person's own text. The non-joiner (U+200C)
 * stands apart from the rest: a pack's name and its sentence keep it between two letters, as Persian writes it.
 */
const UNSEEN_BUT_NON_JOINER = String.raw`\u0080-\u009f\u00ad\u200b\u2028\u2029\u2060\ufeff`
const UNSEEN = new RegExp(String.raw`[${UNSEEN_BUT_NON_JOINER}\u200c]`, 'g')
const UNSEEN_WHEREVER_IT_STANDS = new RegExp(`[${UNSEEN_BUT_NON_JOINER}]`, 'g')

/** A text of a pack as one line of what a person sees: no name looks empty, or like another, by letters that do not show. */
export function seenLine(text: string): string {
  return oneLine(text.replace(UNSEEN, ''))
}

/**
 * A pack's name or its sentence as one line of what a person sees and of what draws, `most` characters at the
 * most: half of a pair of surrogates, the letters that nobody sees and the signs that draw nothing are out before
 * it is measured. A joiner stays where the signs beside it are drawn otherwise without it: between two letters
 * and between the pictures of one emoji. `cut` says how a longer one is cut.
 */
export function wordsShown(text: string, most: number, cut: Cut): string {
  return drawnWithin(oneLine(withoutLoneHalves(text).replace(UNSEEN_WHEREVER_IT_STANDS, '')), most, cut)
}

/** The text a file gives under `key`; empty where it gives none, and where what it gives is no text, which is a fault. */
function textOf(raw: Record<string, unknown>, key: string, faults: string[]): string {
  const value = raw[key]
  if (value === undefined) return ''
  if (typeof value !== 'string') {
    faults.push(`"${key}" must be a text; it is ${describe(value)}.`)
    return ''
  }
  return value
}

/** A text a file gives under `key`, as one line of `most` characters; empty where it gives none. */
export function lineOf(raw: Record<string, unknown>, key: string, most: number, faults: string[]): string {
  return cutTo(seenLine(textOf(raw, key, faults)), most).trim()
}

/**
 * A text a file may give under `key` and need not, as `lineOf` reads it. One that is no text is left and said, and
 * is no fault: a pack whose file said such a key before the app read it is taken as it was.
 */
function lineOrLeft(raw: Record<string, unknown>, key: string, most: number, left: string[]): string {
  const faults: string[] = []
  const line = lineOf(raw, key, most, faults)
  left.push(...faults.map((fault) => `${fault} It was left.`))
  return line
}

/**
 * The shapes a file names under "samples": each an id that a shape's file can have, once, `PACK_LIMITS.samples` of
 * them at the most. What is no such id, and what is past the most, is left and said, and is no fault. Whether
 * the pack brings a shape of that id is for whoever has read its shapes to say (`packCard`).
 */
function samplesOrLeft(raw: unknown, left: string[]): string[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    left.push(`"samples" must be a list of ids of this pack's shapes; it is ${describe(raw)}. It was left.`)
    return []
  }
  const ids = [...new Set(raw.filter((id): id is string => typeof id === 'string' && isShapeId(id)))]
  const noIds = raw.filter((id) => typeof id !== 'string' || !isShapeId(id)).length
  if (noIds > 0) left.push(`${noIds} ${noIds === 1 ? 'entry of "samples" is not an id of a shape: it was' : 'entries of "samples" are not ids of shapes: they were'} left.`)
  if (ids.length > PACK_LIMITS.samples) left.push(`"samples" names ${ids.length} shapes; ${PACK_LIMITS.samples} is the most. The rest was left.`)
  return ids.slice(0, PACK_LIMITS.samples)
}

/** Whether a file says that its pack stays off the left bar: `"bar": false`. Anything else under that key is left and said. */
function staysOffBar(raw: Record<string, unknown>, left: string[]): boolean {
  if (raw.bar !== undefined && raw.bar !== false) left.push(`"bar" can only be false, for a pack that stays off the left bar until it is ticked; it is ${describe(raw.bar)}. It was left.`)
  return raw.bar === false
}

/** What the small file of a set that comes with the app says of the set beside its contract: its place in a chooser, and how its lines are drawn. */
const SAID_OF_SHIPPED_SET: readonly string[] = ['order', 'lines']

/** The keys under "brings" that a pack may say for its views and rules and that are not read: both come under `extensions`. */
const COME_AS_EXTENSIONS: readonly string[] = ['views', 'rules']

/** The key under "brings" for the folder of views and rules, as a file writes it. */
export const EXTENSIONS_WRITTEN = `"extensions": { "contract": ${BRINGS.extensions} }`

/** Said once of a file that names such a key, in fixed words: the folder that the files go into, and the key that is read. */
const GO_INTO_EXTENSIONS = `Views and rules go into the pack's folder "extensions": put ${EXTENSIONS_WRITTEN} under "brings" in place of "views" and "rules".`

/**
 * What a word under "brings" says beside its contract: its first such key, and how many more there are. The keys
 * are walked once, and nothing under a key is read. Null where the word says its contract alone.
 */
export function saidBesideContract(said: Record<string, unknown>): { first: string; others: number } | null {
  let first: string | undefined
  let others = 0
  for (const key of Object.keys(said)) {
    if (key === 'contract') continue
    if (first === undefined) first = key
    else others += 1
  }
  return first === undefined ? null : { first, others }
}

/** Said once of a pack whose word under "extensions" holds more than its contract, in fixed words: the first such key as a stranger's text is shown (`describe`), and the others by their count. */
const besideContract = ({ first, others }: { first: string; others: number }): string =>
  `Beside "contract", "brings.extensions" says ${describe(first)}${others > 0 ? ` and ${others.toLocaleString('en-US')} other key${others === 1 ? '' : 's'}` : ''}: this app reads the contract alone there, and the rest was left.`

/** The kinds the file names that this app takes; what it leaves is said in `left`, what is written wrongly in `faults`. */
function bringsOf(raw: unknown, kinds: readonly PackKind[], shipped: boolean, faults: string[], left: string[]): PackKind[] {
  if (!isRecord(raw)) {
    faults.push(`"brings" must say what the pack brings, like "brings": ${bringsLike(kinds)}; it is ${describe(raw)}.`)
    return []
  }
  const taken: PackKind[] = []
  for (const [kind, said] of Object.entries(raw)) {
    if (COME_AS_EXTENSIONS.includes(kind)) {
      if (!left.includes(GO_INTO_EXTENSIONS)) left.push(GO_INTO_EXTENSIONS)
      continue
    }
    const contract = isRecord(said) ? said.contract : undefined
    const noContract = typeof contract !== 'number' || !Number.isInteger(contract) || contract < 1
    // A file that said "extensions" before the key was read is taken as it was: what is no contract under it is no fault.
    if (!isPackKind(kind, kinds) || (kind === 'extensions' && noContract)) {
      left.push(`This pack brings ${describe(kind)}, which this ${NAME.display} does not know: it was left. Update ${NAME.display} to take it.`)
      continue
    }
    if (noContract) {
      faults.push(`"brings.${kind}" must name the contract its files were written for, like { "contract": ${BRINGS[kind]} }; it is ${describe(said)}.`)
    } else if (contract > BRINGS[kind]) {
      left.push(`The ${kind} of this pack were written for contract ${contract}; this app reads contract ${BRINGS[kind]} of a pack's ${kind}: they were left. Update ${NAME.display} to take them.`)
    } else {
      taken.push(kind)
      const beside = kind === 'extensions' && isRecord(said) ? saidBesideContract(said) : null
      if (beside) left.push(besideContract(beside))
      if (kind === 'iconSet' && !shipped && isRecord(said)) {
        for (const key of SAID_OF_SHIPPED_SET.filter((key) => Object.hasOwn(said, key))) left.push(`"brings.${kind}" says "${key}": only an icon set that comes with ${NAME.display} says it. It was left.`)
      }
    }
  }
  return taken
}

/**
 * Reads the text of a pack's small file, taking the `kinds` its caller reads; `file` is the name of the file that
 * the text came from. A file with a fault says each in a sentence, and its pack brings nothing. `shipped` is true
 * for a pack that comes with the app: only its reader says so, and only then are `bar` and `notice` read.
 */
export function readManifest(text: string, kinds: readonly PackKind[] = COPIED_KINDS, file: string = PACK_FILE, shipped = false): ManifestRead {
  let raw: unknown
  try {
    raw = jsonOf(text)
  } catch {
    return refused(`${file} is not JSON, so nothing of this pack was read. ${looksLike(kinds)}`)
  }
  if (!isRecord(raw)) return refused(`${file} must be one JSON object; it is ${describe(raw)}. ${looksLike(kinds)}`)
  if (!isMark('pack', raw.format)) return refused(`This is not a pack's file: "format" must be "${PACK_FORMAT}"; it is ${describe(raw.format)}.`)
  const version = raw.version
  if (typeof version === 'number' && Number.isInteger(version) && version > PACK_VERSION) {
    return refused(`This pack is version ${version} of ${file}; this app reads version ${PACK_VERSION}. Update ${NAME.display} to take it.`)
  }

  const faults: string[] = []
  const left: string[] = []
  if (version !== PACK_VERSION) faults.push(`"version" must be ${PACK_VERSION}; it is ${describe(version)}.`)
  const name = wordsShown(textOf(raw, 'name', faults), PACK_LIMITS.name, cutTo)
  const about = wordsShown(textOf(raw, 'about', faults), EXTENSION_LIMITS.about, boundedTo)
  const release = lineOf(raw, 'release', PACK_LIMITS.release, faults)
  const use = lineOrLeft(raw, 'use', PACK_LIMITS.use, left)
  const together = lineOrLeft(raw, 'together', PACK_LIMITS.together, left)
  const author = lineOrLeft(raw, 'author', PACK_LIMITS.author, left)
  const license = lineOrLeft(raw, 'license', PACK_LIMITS.license, left)
  const samples = samplesOrLeft(raw.samples, left)
  const brings = bringsOf(raw.brings, kinds, shipped, faults, left)
  const offBar = shipped && staysOffBar(raw, left)
  const notice = shipped ? lineOrLeft(raw, 'notice', PACK_LIMITS.notice, left) : ''
  const known = shipped ? [...SAID, ...SAID_HERE_ONLY] : SAID
  for (const key of Object.keys(raw)) {
    if (!known.includes(key)) left.push(`Ignored the unknown property ${describe(key)}.`)
  }
  if (faults.length > 0) return { ok: false, faults }
  const more = { ...(use && { use }), ...(together && { together }), ...(author && { author }), ...(license && { license }), ...(samples.length > 0 && { samples }) }
  const hereOnly = { ...(offBar && { bar: false as const }), ...(notice && { notice }) }
  return { ok: true, said: { name, about, release, brings, left, ...more, ...hereOnly } }
}
