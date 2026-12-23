/**
 * The files a document uses: ONE table, by id (`f1`, `f2`, …). A shape names an entry by its id (`file`), and so
 * do a style (`picture`) and the settings (`backgroundPicture`) (`refs.ts`). An entry says what the file is; its
 * bytes lie in the workspace's store under its hash (no `data`) or inside the entry (`data`, a base64 data URL).
 * The same bytes twice are one entry.
 *
 * Nothing of an entry is trusted when a document is read: the name is made plain text, and where the bytes are
 * inside, the type, the size and the hash are reckoned from them and written over what the entry claimed,
 * whatever their size: every place that finds "the same bytes" reads that hash, so it is never a file's own word.
 */

import { bytesIn, bytesOfPayload, payloadOf } from './base64'
import { HEAD_BYTES, isFileType, typeOfBytes, UNKNOWN_TYPE, type FileType } from './kinds'
import { FILE_LIMITS } from './limits'
import { isHash, sha256 } from './sha256'

/** What is known of a stored 3D model without reading it. */
export interface FileSolid {
  triangles: number
  /** Its width, depth and height, in the model's own units. */
  box: [number, number, number]
  /** It has no colour of its own (a printer's model): it is painted in the shape's fill. */
  plain?: true
}

export interface DocFile {
  /** The file's name as text: no path, no control character. */
  name: string
  /** From the app's own list, by the file's first bytes. */
  type: FileType
  bytes: number
  /** SHA-256 of the bytes, 64 hex characters: the file's name in the workspace's store. */
  hash: string
  /** The bytes themselves as a base64 data URL, where they are kept inside the document. */
  data?: string
  /** A small picture of the file: a PNG data URL. */
  preview?: string
  solid?: FileSolid
}

export type FileTable = Record<string, DocFile>

type Raw = Record<string, unknown>
type Warn = (note: string) => void

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)

const ENTRY_ID = /^[A-Za-z0-9_.:-]{1,80}$/
const NUMBERED_ID = /^f([1-9][0-9]{0,8})$/
const UNNAMED = 'file'
/** Control characters, and the two separators a browser breaks a line at. */
const NOT_PLAIN = /[\p{Cc}\u2028\u2029]/gu
const PNG_PREVIEW = 'data:image/png;base64,iVBORw0KGgo'
const LONGEST_SIDE = 1_000_000
/**
 * The shortest side a model's box may say: the least number above nothing that a 32-bit float holds, which is the
 * least a form can say. What a drawing claims below it would fit no scale (src/solid/solid.ts).
 */
const SHORTEST_SIDE = 2 ** -149

const named = (plain: string): string => (plain === '' || plain === '.' || plain === '..' ? UNNAMED : plain)

/** A file's name as plain text, however long: what follows its last slash, without control characters. What judges a file by its name reads this one. */
export function wholeName(value: unknown): string {
  if (typeof value !== 'string') return UNNAMED
  const last = value.slice(Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\')) + 1)
  return named(last.replace(NOT_PLAIN, '').trim())
}

/** A file's name as it is said and stored: its whole name, at most 120 characters. */
export function cleanName(value: unknown): string {
  return named(Array.from(wholeName(value)).slice(0, FILE_LIMITS.name).join('').trim())
}

/** The facts of bytes in hand: what they are, how many, and their hash. */
export function factsOf(bytes: Uint8Array): Pick<DocFile, 'type' | 'bytes' | 'hash'> {
  return { type: typeOfBytes(bytes.subarray(0, HEAD_BYTES)), bytes: bytes.length, hash: sha256(bytes) }
}

/** An entry with its fields in the order a file holds them, and nothing that is absent. */
export function entry(name: string, facts: Pick<DocFile, 'type' | 'bytes' | 'hash'>, more: Pick<DocFile, 'data' | 'preview' | 'solid'> = {}): DocFile {
  const made: DocFile = { name: cleanName(name), type: facts.type, bytes: facts.bytes, hash: facts.hash }
  if (more.data !== undefined) made.data = more.data
  if (more.preview !== undefined) made.preview = more.preview
  if (more.solid !== undefined) made.solid = more.solid
  return made
}

function readPreview(value: unknown): string | undefined {
  const sound = typeof value === 'string' && value.length <= FILE_LIMITS.preview && value.startsWith(PNG_PREVIEW) && payloadOf(value) !== null
  return sound ? value : undefined
}

function readSolid(value: unknown): FileSolid | undefined {
  if (!isRecord(value)) return undefined
  const { triangles, box, plain } = value
  const counted = Number.isInteger(triangles) && (triangles as number) >= 1 && (triangles as number) <= FILE_LIMITS.triangles
  const side = (length: unknown): length is number => typeof length === 'number' && Number.isFinite(length) && length >= SHORTEST_SIDE && length <= LONGEST_SIDE
  if (!counted || !Array.isArray(box) || box.length !== 3 || !box.every(side)) return undefined
  const solid: FileSolid = { triangles: triangles as number, box: [box[0], box[1], box[2]] }
  if (plain === true) solid.plain = true
  return solid
}

/** What an entry with no bytes inside claims of a file in the store, or null where it names no file. */
function factsClaimed(raw: Raw): Pick<DocFile, 'type' | 'bytes' | 'hash'> | null {
  const { hash, bytes, type } = raw
  const sized = Number.isInteger(bytes) && (bytes as number) >= 0 && (bytes as number) <= FILE_LIMITS.file
  if (!isHash(hash) || !sized) return null
  return { type: isFileType(type) ? type : UNKNOWN_TYPE, bytes: bytes as number, hash }
}

function readEntry(raw: unknown, at: string, warn: Warn): DocFile | undefined {
  if (!isRecord(raw)) {
    warn(`${at} was not an object; left out.`)
    return undefined
  }
  let payload = raw.data === undefined ? null : payloadOf(raw.data)
  if (raw.data !== undefined && payload === null) warn(`${at}: its "data" was not bytes as base64; left out.`)
  if (payload !== null && bytesIn(payload) > FILE_LIMITS.file) {
    warn(`${at}: its "data" is larger than a file may be; left out.`)
    payload = null
  }
  const facts = payload === null ? factsClaimed(raw) : factsOf(bytesOfPayload(payload))
  if (facts === null) {
    warn(`${at} names no file (it has neither bytes inside nor a hash and a size); left out.`)
    return undefined
  }
  const preview = readPreview(raw.preview)
  if (raw.preview !== undefined && preview === undefined) warn(`${at}: its small picture was not a PNG of at most ${FILE_LIMITS.preview} characters; left out.`)
  const solid = readSolid(raw.solid)
  if (raw.solid !== undefined && solid === undefined) warn(`${at}: what it says of its 3D model could not be read; left out.`)
  const data = payload === null ? undefined : `data:${facts.type};base64,${payload}`
  return entry(cleanName(raw.name), facts, { data, preview, solid })
}

/**
 * Reads a document's table of files with nothing trusted. No table is no table (the document is then written
 * as it always was); an entry that names no file is left out, and what a shape says of it goes with it.
 */
export function readFiles(value: unknown, warn: Warn): FileTable | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    warn('"files" was not an object; ignored.')
    return undefined
  }
  const files: FileTable = {}
  const ids = Object.keys(value)
  if (ids.length > FILE_LIMITS.entries) warn(`"files" has ${ids.length} entries; the first ${FILE_LIMITS.entries} were kept.`)
  for (const id of ids.slice(0, FILE_LIMITS.entries)) {
    if (!ENTRY_ID.test(id) || id in Object.prototype) {
      warn(`"files" has an entry whose id (${JSON.stringify(id.slice(0, 80))}) is no id; left out.`)
      continue
    }
    const read = readEntry(value[id], `File ${JSON.stringify(id)}`, warn)
    if (read) files[id] = read
  }
  return files
}

/** The entry a reference names, or undefined where the table has none. */
export function entryOf(doc: { files?: FileTable }, id: string | undefined): DocFile | undefined {
  return id !== undefined && doc.files !== undefined && Object.hasOwn(doc.files, id) ? doc.files[id] : undefined
}

/** How many bytes of files a document keeps inside itself. */
export function insideBytes(files: FileTable | undefined): number {
  return Object.values(files ?? {}).reduce((sum, file) => sum + (file.data === undefined ? 0 : file.bytes), 0)
}

/**
 * Whether a file's bytes, kept inside, would take a document past all that it keeps inside itself. The same bytes
 * are never kept twice: a file that the table holds already takes nothing.
 */
export function pastInside(files: FileTable | undefined, file: Pick<DocFile, 'hash' | 'bytes'>): boolean {
  return idOfHash(files, file.hash) === undefined && insideBytes(files) + file.bytes > FILE_LIMITS.insideAll
}

/** The id of the entry that holds these bytes, told by their hash; undefined where the table has none. */
export function idOfHash(files: FileTable | undefined, hash: string): string | undefined {
  return Object.keys(files ?? {}).find((id) => files?.[id].hash === hash)
}

/**
 * Whether a table takes no entry more: it holds every entry that a document's reader keeps (one more would be
 * lost when the document is read again), or it can number no further one (`nextId`). `above`: as `addEntry`'s.
 */
export function isFull(files: FileTable | undefined, above?: FileTable): boolean {
  return nextId(files ?? {}, above) === undefined
}

/** The highest number that an id of the table's own making holds ("f12": 12); 0 where it made none. */
function highestNumber(files: FileTable): number {
  return Math.max(0, ...Object.keys(files).map((id) => Number(NUMBERED_ID.exec(id)?.[1] ?? 0)))
}

/**
 * The id of the table's next entry: the number after the highest, of the table and of `above`, the table that it
 * was made of by letting entries go: ids only rise, so no letting go gives one a second time. Undefined where
 * the table takes no entry more: it holds its bound of entries, or that number is past what an id of the table's
 * own making holds, so that the table would not read the id as its own and would give it to every file that
 * follows.
 */
function nextId(files: FileTable, above: FileTable = files): string | undefined {
  if (Object.keys(files).length >= FILE_LIMITS.entries) return undefined
  const id = `f${Math.max(highestNumber(files), highestNumber(above)) + 1}`
  return NUMBERED_ID.test(id) ? id : undefined
}

/**
 * The table that a door lays a new file in: the table itself, unless it cannot take the file: it is full, or
 * the file's bytes are kept inside (`inside`) and with them the drawing would keep more inside itself than it
 * may (`pastInside`). Then the same table with room made (`roomy`: src/files/refs.ts `withRoom`), which is
 * reckoned only then. A file that the table holds takes no room and asks for none.
 */
export function tableThatTakes(files: FileTable | undefined, file: Pick<DocFile, 'hash' | 'bytes'>, inside: boolean, roomy: () => FileTable | undefined): FileTable | undefined {
  const fits = idOfHash(files, file.hash) !== undefined || (!isFull(files) && !(inside && pastInside(files, file)))
  return fits ? files : roomy()
}

/**
 * The table with this file in it, and the id it has there. The same bytes are never a second entry: an entry
 * with the same hash is found and kept as it is (`known`). Null where the table takes no entry more (`isFull`):
 * every door to the table then adds nothing and says why (`fileWords.tableFullNamed`). `above`: the table that
 * `files` was made of by letting entries go (`withRoom` of refs.ts): the new id is above every id of it too.
 */
export function addEntry(files: FileTable | undefined, added: DocFile, above?: FileTable): { files: FileTable; id: string; known: boolean } | null {
  const table = files ?? {}
  const found = idOfHash(table, added.hash)
  if (found !== undefined) return { files: table, id: found, known: true }
  const id = nextId(table, above)
  return id === undefined ? null : { files: { ...table, [id]: added }, id, known: false }
}
