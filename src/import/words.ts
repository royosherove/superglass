/**
 * THE ONE FAMILY OF SENTENCES of a file of another diagram tool: what is said where it was opened, where its
 * reader did not open it, while it is converted, and by a command. Every sentence takes the format's row, and the
 * reader where it says a kind or a refusal of the reader's own. No word from inside a file is ever in one.
 */
import { saidAlone } from '../drop/words'
import { FACTORY_LIMITS } from '../model/validate'
import { NAME } from '../name.mjs'
import { aFileOf, convertingBegins } from './firstWords'
import type { ImportFormat } from './format'
import type { SHARED_KINDS } from './leftOut'
import { IMPORT_LIMITS } from './limits'
import type { NeverRead } from './neverRead'
import type { Imported, Importer, LeftOut, Refused } from './result'

/** A reader's number as a sentence counts with it: a whole number from nought to the largest that is exact. What is no number is nought. */
const whole = (n: number): number => Math.min(Math.max(Math.trunc(n) || 0, 0), Number.MAX_SAFE_INTEGER)

const count = (n: number): string => whole(n).toLocaleString('en-US')

/** So many of one thing, as a sentence counts them: "1 shape", "41 shapes". */
const some = (n: number, one: string): string => `${count(n)} ${one}${whole(n) === 1 ? '' : 's'}`

/** What a table of a reader's own says under a key. A key is asked as the table's own alone: no word that every object answers to is one. */
const ownOf = <Value>(table: Readonly<Record<string, Value>> | undefined, key: string): Value | undefined =>
  table !== undefined && Object.hasOwn(table, key) ? table[key] : undefined

type KindWords = { one: string; several: (n: string) => string }

/** What a sentence says of each shared kind that was left out: of one thing, and of several. */
const LEFT_OUT: Record<(typeof SHARED_KINDS)[number], KindWords> = {
  icons: { one: '1 icon, now a plain box', several: (n) => `${n} icons, now plain boxes` },
  pictures: { one: '1 picture, now a plain box', several: (n) => `${n} pictures, now plain boxes` },
  otherShapes: { one: '1 other shape, now a plain box', several: (n) => `${n} other shapes, now plain boxes` },
  styles: { one: 'styles of 1 shape or label', several: (n) => `styles of ${n} shapes and labels` },
  looseConnectors: { one: '1 connector that ends on no shape', several: (n) => `${n} connectors that end on no shape` },
  links: { one: 'links and details of 1 shape', several: (n) => `links and details of ${n} shapes` },
  merged: { one: '1 layer or group, merged', several: (n) => `${n} layers or groups, merged` },
  notRead: { one: '1 other thing that was not read', several: (n) => `${n} other things that were not read` },
}

/** One kind that was left out, as a sentence counts it: in the reader's words where it has some, else in the shared ones. A kind that nobody has words for is said as what was not read. */
export function leftOutSays({ kind, count: n }: LeftOut, importer?: Pick<Importer, 'leftOut'>): string {
  const words = ownOf(importer?.leftOut, kind) ?? ownOf(LEFT_OUT, kind) ?? LEFT_OUT.notRead
  return n === 1 ? words.one : words.several(count(n))
}

/** The kinds that were left out and that are said: a kind whose count is no whole number above nought is not. */
export const leftOutSaid = (leftOut: readonly LeftOut[]): LeftOut[] => leftOut.filter(({ count: n }) => Number.isSafeInteger(n) && n > 0)

/** How many parts a file holds, and which of them was read: a file holds one part at the least, and the part is one of them. */
function partOf({ counts, part = 1 }: Pick<Opened, 'counts' | 'part'>): { parts: number; part: number } {
  const parts = Math.max(whole(counts.parts), 1)
  return { parts, part: Math.min(Math.max(whole(part), 1), parts) }
}

/** What a reader hands back of a file that it opened, the diagram aside. */
export type Opened = Pick<Extract<Imported, { doc: unknown }>, 'counts' | 'part' | 'leftOut' | 'laidOut' | 'storySteps'>

/** How many steps the story has that came with a file, as every door counts them: a whole number above nought and no more than one scenario holds. Anything else is no story: nought. */
export const storyStepsOf = ({ storySteps = 0 }: Pick<Opened, 'storySteps'>): number =>
  Number.isSafeInteger(storySteps) && storySteps > 0 ? Math.min(storySteps, FACTORY_LIMITS.steps) : 0

/** That so many steps are the story of a diagram, as every door begins to say it. */
const storyOf = (steps: number): string => (steps === 1 ? 'Its 1 step is a story' : `Its ${count(steps)} steps are a story`)

/** The story in a line of its own of a command's answer: no line where `steps` is nought. */
export const storyLines = (steps: number): string[] => (steps > 0 ? [`${storyOf(steps)}.`] : [])

/** The story as the sentence of an opened file says it, with its leading space: what walks its steps and where their words are read. Nothing where `steps` is nought. */
function storySays(steps: number): string {
  if (steps === 0) return ''
  const [them, their] = steps === 1 ? ['it', 'its'] : ['them', 'their']
  return ` ${storyOf(steps)}: press Play to walk ${them}, and open Story to read ${their} words.`
}

/** THE ONE SENTENCE of a file that was opened as a new diagram: which part of how many, who laid it out, the story that came with it, what was left out, and that the file stays. */
export function openedSays(format: ImportFormat, fileName: string, read: Opened, importer?: Pick<Importer, 'leftOut'>): string {
  const file = saidAlone(fileName, aFileOf(format))
  const [one, several] = format.part
  const { parts, part } = partOf(read)
  const leftOut = leftOutSaid(read.leftOut)
  const { laidOut } = read
  const opened = parts > 1 ? `Opened ${one} ${count(part)} of ${count(parts)} of ${file}` : `Opened ${file}`
  const colours = laidOut ? `laid out by ${NAME.display} in its own colours` : `in ${NAME.possessive} own colours`
  const others = parts > 2 ? ` The other ${count(parts - 1)} ${several} were not opened.` : parts === 2 ? ` The other ${one} was not opened.` : ''
  const left = leftOut.length > 0 ? ` Left out: ${leftOut.map((kind) => leftOutSays(kind, importer)).join('; ')}.` : ''
  return `${opened} as a new diagram, ${colours}.${storySays(storyStepsOf(read))}${others}${left} The ${format.name} file stays as it is.`
}

/** The middle of the sentence of a file that is not read, and what to do instead where there is something. */
type Why = Pick<NeverRead, 'why' | 'advice'>

/** What a file holds too many of: the count that is over the most, or both where both are. */
function tooMany({ counted }: ImportFormat, { shapes, connectors, most }: Extract<Refused, { kind: 'tooMany' }>): string {
  const ofShapes = `${count(shapes)} ${counted}`
  const ofConnectors = `${count(connectors)} connectors`
  const both = shapes > most && connectors > most
  const held = both ? `${ofShapes} and ${ofConnectors}` : shapes > most ? ofShapes : ofConnectors
  return `holds ${held}, and ${count(most)}${both ? ' of either' : ''} is the most that is opened`
}

/** So many bytes as a sentence says a bound. */
const megabytes = (bytes: number): string => `${(bytes / IMPORT_LIMITS.megabyte).toLocaleString('en-US')} MB`

/**
 * The bound that a file that is too large is over. A refusal does not say which: a file past the bound of its
 * format is over that one, and a file within it was refused by the bytes that are parsed of a JSON file.
 */
const boundOver = ({ fileBytes }: ImportFormat, bytes: number): number => (bytes > fileBytes ? fileBytes : Math.min(fileBytes, IMPORT_LIMITS.jsonParsedBytes))

/** The line of a fault, behind what the fault is: " (line 12)". Nothing where the reader names none, or what it names is no whole number from 1 that is exact. */
const lineSaid = (line: unknown): string => (typeof line === 'number' && Number.isSafeInteger(line) && line >= 1 ? ` (line ${count(line)})` : '')

/** Why a reader did not open a file of `bytes` bytes. A key of the reader's own that the reader has no words for is said as a file that is not of the format. */
function whyOf(format: ImportFormat, bytes: number, refused: Refused, importer?: Pick<Importer, 'refusals'>): Why {
  const aThing = `${format.article} ${format.name} ${format.thing}`
  const notThis = { why: `is not ${aThing}` }
  switch (refused.kind) {
    case 'tooLarge':
      return { why: `is too large to open as a diagram (over ${megabytes(boundOver(format, bytes))})` }
    case 'tooMany':
      return { why: tooMany(format, refused) }
    case 'tooDeep':
      return { why: `holds more than ${count(IMPORT_LIMITS.depth)} things inside one another, which is more than ${NAME.display} reads` }
    case 'tooManyValues':
      return { why: `holds more lists and objects than ${NAME.display} reads in one file (over ${count(IMPORT_LIMITS.jsonBrackets)})` }
    case 'tooWide':
      return { why: 'would be wider than a drawing may be once it is laid out' }
    case 'nothingDrawn':
      return { why: `has nothing drawn on it that ${NAME.display} can open` }
    case 'damaged':
      return { why: `is ${aThing}, but the file is damaged or incomplete` }
    case 'notText':
      return { why: 'is not UTF-8 text', advice: 'save it as UTF-8 and open that' }
    case 'own': {
      const own = ownOf(importer?.refusals, refused.key)
      return own ? { ...own, why: `${own.why}${lineSaid(refused.line)}` } : notThis
    }
    // `notThis`, and a kind that no sentence knows: a reader that hands one still has the sentence of its file said.
    default:
      return notThis
  }
}

/** How the sentence of a file that is not read ends, by where it is said: where a file is opened, and where a diagram is made of one. */
const NOTHING = { opened: 'so nothing was opened', made: 'so nothing was made' } as const
type Nothing = keyof typeof NOTHING

/** How it ends where a drop keeps the file as the file it is. */
const KEPT = 'so it was kept as a file'

/** THE ONE MAKER of the sentence of a file that is not read: who, why, how it ends, and after a colon what to do instead. */
const notReadSays = (who: string, { why, advice }: Why, ending: string): string => `${who} ${why}, ${ending}${advice ? `: ${advice}` : ''}.`

/** THE ONE SENTENCE of a file that its reader does not open, where nothing is kept of it. `file.bytes`: how large the file is. */
export const refusedSays = (format: ImportFormat, file: { name: string; bytes: number }, refused: Refused, nothing: Nothing, importer?: Pick<Importer, 'refusals'>): string =>
  notReadSays(saidAlone(file.name, 'This file'), whyOf(format, file.bytes, refused, importer), NOTHING[nothing])

/** The sentence of a file whose reading did not end in time: the door that waited for it says it. */
export const tookTooLongSays = (fileName: string, nothing: Nothing): string => notReadSays(saidAlone(fileName, 'This file'), { why: 'took too long to read' }, NOTHING[nothing])

/** The same of a file that a drop keeps as the file it is: a sentence about "it", which follows the sentence of its file shape. */
export const keptSays = (format: ImportFormat, bytes: number, refused: Refused, importer?: Pick<Importer, 'refusals'>): string =>
  notReadSays('It', whyOf(format, bytes, refused, importer), KEPT)

/** THE ONE SENTENCE of a file that is told and never read, where nothing is kept of it. */
export const neverReadSays = (fileName: string, row: Why, nothing: Nothing): string => notReadSays(saidAlone(fileName, 'This file'), row, NOTHING[nothing])

/** The same of such a file that a drop keeps as the file it is: about "it" after the sentence of its file shape, or about "this file" where it is said `first`. */
export const neverReadKept = (row: Why, first = false): string => notReadSays(first ? 'This file' : 'It', row, KEPT)

/** What a drop says of a file past the most that it reads as diagrams: a sentence about "it", which is kept as a file, unread. */
export const PAST_THE_READ = `It was not read: ${NAME.display} reads ${count(IMPORT_LIMITS.readOfADrop)} files of one drop as diagrams. Drop it alone.`

/** One kind as the bar counts it: nothing where there is none of it. */
const soFar = (n: number, one: string): string[] => (n === 0 ? [] : [some(n, one)])

/**
 * THE WORDS OF THE BAR while a file is converted: the file and, while it is read, the shapes and the connectors
 * that were read so far. `'drawing'`: the file is read and its diagram is being drawn, which is said with no
 * counts, since the diagram may hold fewer than were read.
 */
export function convertingSays(format: ImportFormat, fileName: string, at: { shapes: number; connectors: number } | 'drawing' = { shapes: 0, connectors: 0 }): string {
  if (at === 'drawing') return `Drawing the diagram of ${saidAlone(fileName, aFileOf(format))}`
  const read = [...soFar(at.shapes, 'shape'), ...soFar(at.connectors, 'connector')].join(', ')
  return `${convertingBegins(format, fileName)}${read && `: ${read}`}`
}

/** THE FIRST LINE of a command's answer about a file: how many shapes and connectors were made of it, and of a file of several parts which was read and how many were not. */
export function readSays(format: ImportFormat, fileName: string, read: Pick<Opened, 'counts' | 'part'>): string {
  const file = saidAlone(fileName, aFileOf(format))
  const [one, several] = format.part
  const { parts, part } = partOf(read)
  const made = `${some(read.counts.shapes, 'shape')}, ${some(read.counts.connectors, 'connector')}`
  if (parts <= 1) return `Read ${file}: 1 ${one}, ${made}.`
  const others = parts > 2 ? `${count(parts - 1)} ${several} were` : `${one} was`
  return `Read ${one} ${count(part)} of ${count(parts)} of ${file}: ${made}. The other ${others} not read.`
}

/** One kind that was left out, in a line of its own of a command's answer. */
export const leftOutLine = (one: LeftOut, importer?: Pick<Importer, 'leftOut'>): string => `Left out: ${leftOutSays(one, importer)}.`

/** THE LAST LINE of a command's answer about a file of which a diagram was made. */
export const notChangedSays = (format: ImportFormat, fileName: string): string => `${saidAlone(fileName, `The ${format.name} file`)} was not changed.`

/** THE LAST LINE of a command's answer about a file that was only looked at. */
export const DRY_RUN_MADE_NOTHING = 'Nothing was made: --dry-run reads the file and writes nothing.'
