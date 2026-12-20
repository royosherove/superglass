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
import { endsIn } from './endsIn'
import type { ImportFormat } from './format'
import { endsNeverRead } from './neverRead'
import type { NeverRead } from './neverRead'
import { leftOutLine, leftOutSays, neverReadSays, notChangedSays, readSays, refusedSays, storyLines, storyStepsOf } from './words'

/** Several things as a sentence lists them: "a", "a and b", "a, b and c". */
const listed = (things: readonly string[], last: 'and' | 'or'): string => (things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} ${last} ${things.at(-1)}`)

/** The formats that a door reads, each with what its files end in: "draw.io files (.drawio, .dio)". */
export const readsSaid = (lists: Lists = LISTS): string => listed(lists.formats.filter(opensAPath).map((row) => `${row.name} files (${row.endings.join(', ')})`), 'and')

/** The formats that a door reads, by their names alone. */
export const namesSaid = (lists: Lists = LISTS): string => listed(lists.formats.filter(opensAPath).map((row) => row.name), 'and')

/**
 * THE GENERAL ENDINGS OF A TEXT FILE: what any folder of a machine holds many of, written by no one diagram tool.
 * Notes and logs; data; pages; settings and keys. A file of such an ending is never one that a door reads by its
 * name, whatever a row of the lists holds.
 */
export const GENERAL_ENDINGS: readonly string[] = [
  '.md', '.markdown', '.txt', '.text', '.log',
  '.json', '.jsonl', '.ndjson', '.xml', '.yaml', '.yml', '.toml', '.csv', '.tsv',
  '.html', '.htm',
  '.ini', '.cfg', '.conf', '.env', '.pem', '.key',
]

/** Whether an ending is a format's own: a dot, something after it, and no general ending of text. Only such an ending opens a path or lets a name tell a format. */
export const isOwnEnding = (ending: string): boolean => ending.length > 1 && ending.startsWith('.') && !GENERAL_ENDINGS.includes(ending.toLowerCase())

/** The endings of a row that are its own. */
const ownEndings = (row: { endings: readonly string[] }): readonly string[] => row.endings.filter(isOwnEnding)

/** Whether a door that is handed a path reads the files of a row: the row has an ending of its own. A row whose files end only as any text does is read by no such door, and no sentence of a door names it. */
export const opensAPath = (row: { endings: readonly string[] }): boolean => ownEndings(row).length > 0

/** The lists as a door hands them to the teller: each format with its own endings alone, so that no name tells a row by an ending that any text has or by an empty one. */
const withOwnEndings = (lists: Lists): Lists => ({
  ...lists,
  formats: lists.formats.map((row) => ({ ...row, endings: ownEndings(row), toldAlso: (row.toldAlso ?? []).filter(isOwnEnding) })),
})

/** What a path may end in that an agent names: the own endings of the formats, and of the files that are told and never read, so that their sentence is said. */
const pathEndings = (lists: Lists): readonly string[] => [...lists.formats, ...lists.neverRead].flatMap(ownEndings)

/** Those endings as a sentence lists them: ".drawio or .dio". */
export const endsSaid = (lists: Lists = LISTS): string => listed(pathEndings(lists), 'or')

/** Whether a path ends as a file of the lists may (`endsIn`). */
export const endsAsListed = (wanted: string, lists: Lists = LISTS): boolean => endsIn(wanted, pathEndings(lists))

/** The row that reads the largest file. A larger file is refused before a byte of it is read, and a pipe, which has no size, is read no further. */
export const largestOf = (lists: Lists = LISTS): ImportFormat => lists.formats.reduce((largest, row) => (row.fileBytes > largest.fileBytes ? row : largest))

/**
 * Whether a file is held unread whatever it holds: the name that was given, or the real one where the path is a
 * link, ends as a file that is told and never read ends. Its head is read once and no byte more, no diagram is
 * made of it, and it is not refused by its size: what is said of it promises nothing of a smaller file.
 */
export const heldUnread = (names: readonly string[], lists: Lists = LISTS): boolean => names.some((name) => endsNeverRead(name, lists.neverRead))

/** A file as a sentence names it, and how many bytes it holds. */
type Said = { name: string; bytes: number }

/** THE SENTENCE of a file that holds more than the row reads, which is said before the file is read. */
export const tooLargeSays = (format: ImportFormat, file: Said): string => refusedSays(format, file, { kind: 'tooLarge' }, 'made')

/**
 * Where a told file goes: to the reader of its row; to the sentence of a file that is told and never read; or
 * nowhere, with the row whose ending its name has where there is one.
 */
export type Road = { to: 'reader'; format: ImportFormat } | { to: 'neverRead'; row: NeverRead } | { to: 'nowhere'; named?: ImportFormat }

/**
 * THE ROAD OF A FILE, by the one teller: its first bytes speak before its name, so a head of one format under the
 * ending of another is read as the head says. A file of which the teller knows nothing goes by its name to the
 * one row that ends so, whether or not that row's name tells its format elsewhere: a first element may begin
 * after the bytes that the teller is handed. `real`: the name of the file that a link leads to. A file that is
 * held unread (`heldUnread`) goes to no reader: it is asked by the name that ends so.
 */
export function roadOf(head: Uint8Array, size: number, name: string, lists: Lists = LISTS, real: string = name): Road {
  const asked = [name, real].find((one) => heldUnread([one], lists)) ?? name
  const lower = asked.toLowerCase()
  // A name that ends as any text does, or in nothing, tells no format: the teller is handed the bytes alone, and of each row its own endings.
  const told = tell(head.subarray(0, TELL_BYTES), size, isOwnEnding(lower.slice(lower.lastIndexOf('.'))) ? asked : '', withOwnEndings(lists))
  const named = lists.formats.filter((one) => ownEndings(one).some((ending) => lower.endsWith(ending)))
  // Whoever hands a door a path names a diagram file: where the bytes tell nothing, the one row of that name reads it, and its reader says where it is none.
  const format = lists.formats.find((row) => row.word === told) ?? (told === 'unknown' && named.length === 1 ? named[0] : undefined)
  if (format !== undefined) return { to: 'reader', format }
  const row = lists.neverRead.find((one) => one.word === told)
  if (row !== undefined) return { to: 'neverRead', row }
  return { to: 'nowhere', named: named[0] }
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
  /** What was read, then the story that came with the file, then each kind that was left out, a sentence a line. */
  lines: string[]
  /** That the file was not changed: the last line where a diagram was made. */
  notChanged: string
  /** The same in keys: the row's word, the part that was read with its counts, how many parts were not read, each kind that was left out with its line, and how many steps the story has where one came with the file. */
  json: { format: string; parts: Array<{ number: number; shapes: number; connectors: number }>; partsNotRead: number; leftOut: unknown[]; story?: { steps: number } }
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
  const steps = storyStepsOf(read)
  return {
    doc,
    lines: [readSays(format, said, read), ...storyLines(steps), ...leftOut.map((one) => leftOutLine(one, importer))],
    notChanged: notChangedSays(format, said),
    json: {
      format: format.word,
      parts: [{ number: part, shapes: counts.shapes, connectors: counts.connectors }],
      partsNotRead: counts.parts - 1,
      leftOut: leftOut.map((one) => ({ ...one, says: leftOutSays(one, importer) })),
      ...(steps > 0 ? { story: { steps } } : {}),
    },
  }
}
