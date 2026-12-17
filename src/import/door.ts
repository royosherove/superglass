/**
 * THE PURE HALF OF THE DOORS THAT ARE HANDED A PATH: the command `new --from <file>` and the key "fromFile" of the
 * tool `create_diagram`. Which road a file takes once the one teller told it, what the list reads as a sentence
 * says it, and the answer about a file that a reader of the list read. It reads no file: each door reads, in one
 * order: the size, the first bytes, the teller with the name, the bound of the row that was told, one read within
 * that bound.
 */
import { LISTS, tell, TELL_BYTES } from '../drop/tell'
import type { Lists } from '../drop/tell'
import type { ArchDocument } from '../model/types'
import { NAME } from '../name.mjs'
import type { ImportFormat } from './format'
import type { NeverRead } from './neverRead'
import { leftOutLine, leftOutSays, neverReadSays, notChangedSays, readSays, refusedSays } from './words'

/** Several things as a sentence lists them: "a", "a and b", "a, b and c". */
const listed = (things: readonly string[], last: 'and' | 'or'): string => (things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} ${last} ${things.at(-1)}`)

/** The formats that are read, each with what its files end in: "draw.io files (.drawio, .dio)". */
export const readsSaid = (lists: Lists = LISTS): string => listed(lists.formats.map((row) => `${row.name} files (${row.endings.join(', ')})`), 'and')

/** The formats that are read, by their names alone. */
export const namesSaid = (lists: Lists = LISTS): string => listed(lists.formats.map((row) => row.name), 'and')

/** What a path may end in that an agent names: the endings of the formats, and of the files that are told and never read, so that their sentence is said. */
const pathEndings = (lists: Lists): readonly string[] => [...lists.formats, ...lists.neverRead].flatMap((row) => row.endings)

/** Those endings as a sentence lists them: ".drawio or .dio". */
export const endsSaid = (lists: Lists = LISTS): string => listed(pathEndings(lists), 'or')

/** Whether a path ends as a file of the lists may, in any case, with a name before the ending. */
export function endsAsListed(wanted: string, lists: Lists = LISTS): boolean {
  const lower = wanted.trim().toLowerCase()
  return pathEndings(lists).some((ending) => lower.endsWith(ending) && lower.length > ending.length)
}

/** The row that reads the largest file. A larger file is refused before a byte of it is read, and a pipe, which has no size, is read no further. */
export const largestOf = (lists: Lists = LISTS): ImportFormat => lists.formats.reduce((largest, row) => (row.fileBytes > largest.fileBytes ? row : largest))

/** A file as a sentence names it, and how many bytes it holds. */
type Said = { name: string; bytes: number }

/** THE SENTENCE of a file that holds more than the row reads, which is said before the file is read. */
export const tooLargeSays = (format: ImportFormat, file: Said): string => refusedSays(format, file, { kind: 'tooLarge' }, 'made')

/**
 * Where a told file goes: to the reader of its row; to the sentence of a file that is told and never read; or
 * nowhere, with the row whose ending its name has where there is one.
 */
export type Road = { to: 'reader'; format: ImportFormat } | { to: 'neverRead'; row: NeverRead } | { to: 'nowhere'; named?: ImportFormat }

/** THE ROAD OF A FILE, by the one teller: its first bytes speak before its name, so a head of one format under the ending of another is read as the head says. */
export function roadOf(head: Uint8Array, size: number, name: string, lists: Lists = LISTS): Road {
  const told = tell(head.subarray(0, TELL_BYTES), size, name, lists)
  const format = lists.formats.find((row) => row.word === told)
  if (format !== undefined) return { to: 'reader', format }
  const row = lists.neverRead.find((one) => one.word === told)
  if (row !== undefined) return { to: 'neverRead', row }
  const lower = name.toLowerCase()
  return { to: 'nowhere', named: lists.formats.find((one) => one.endings.some((ending) => lower.endsWith(ending))) }
}

/**
 * THE SENTENCE of a file that goes to no reader: of one that is never read its own; of one whose name ends as a
 * format's files do, that it is none; of any other, what is read.
 */
export function notMadeSays(road: Exclude<Road, { to: 'reader' }>, file: Said, lists: Lists = LISTS): string {
  if (road.to === 'neverRead') return neverReadSays(file.name, road.row, 'made')
  if (road.named !== undefined) return refusedSays(road.named, file, { kind: 'notThis' }, 'made')
  return neverReadSays(file.name, { why: `is not a file that ${NAME.display} makes a diagram from`, advice: `${NAME.display} reads ${readsSaid(lists)}` }, 'made')
}

/** What a door answers about a file of which a reader of the list made a diagram. */
export interface ReadByARow {
  doc: ArchDocument
  /** What was read, then each kind that was left out, a sentence a line. */
  lines: string[]
  /** That the file was not changed: the last line where a diagram was made. */
  notChanged: string
  /** The same in keys: the row's word, the part that was read with its counts, how many parts were not read, and each kind that was left out with its line. */
  json: { format: string; parts: Array<{ number: number; shapes: number; connectors: number }>; partsNotRead: number; leftOut: unknown[] }
}

/**
 * Reads a file by the reader of its row, which is loaded here. `name`: the file's own name, which the reader
 * takes; `said`: the name as a sentence shows it. No sentence and no key holds a word from inside the file.
 */
export async function readByRow(format: ImportFormat, load: NonNullable<ImportFormat['load']>, bytes: Uint8Array, name: string, said: string): Promise<ReadByARow | { refused: string }> {
  const { importer } = await load()
  const read = await importer.read(bytes, name)
  if ('refused' in read) return { refused: refusedSays(format, { name: said, bytes: bytes.length }, read.refused, 'made', importer) }
  const { counts, part = 1, leftOut, doc } = read
  return {
    doc,
    lines: [readSays(format, said, read), ...leftOut.map((one) => leftOutLine(one, importer))],
    notChanged: notChangedSays(format, said),
    json: {
      format: format.word,
      parts: [{ number: part, shapes: counts.shapes, connectors: counts.connectors }],
      partsNotRead: counts.parts - 1,
      leftOut: leftOut.map((one) => ({ ...one, says: leftOutSays(one, importer) })),
    },
  }
}
