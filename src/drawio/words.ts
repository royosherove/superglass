import { saidAlone } from '../drop/words'
import { NAME } from '../name.mjs'
import { FORMAT } from './firstElement'
import { convertingBegins } from './firstWords'
import type { LeftOut, LeftOutKind } from './kinds'
import { DRAWIO_LIMITS } from './limits'

/** Why a file is not read into a diagram. Of one that holds too many, `shapes` counts every cell that is no connector, the first layer aside. */
export type Refused = { kind: 'tooLarge' | 'unpacksTooLarge' | 'noUnpacking' | 'nothingDrawn' | 'damaged' | 'notDrawio' } | { kind: 'tooMany'; shapes: number; connectors: number }

const count = (n: number): string => n.toLocaleString('en-US')

/** What a message says of each kind that was left out: of one thing, and of several. */
const LEFT_OUT: Record<LeftOutKind, { one: string; several: (n: string) => string }> = {
  icons: { one: '1 icon, now a plain box', several: (n) => `${n} icons, now plain boxes` },
  pictures: { one: '1 picture, now a plain box', several: (n) => `${n} pictures, now plain boxes` },
  otherShapes: { one: '1 other shape, now a plain box', several: (n) => `${n} other shapes, now plain boxes` },
  styles: { one: 'styles of 1 shape or label', several: (n) => `styles of ${n} shapes and labels` },
  looseConnectors: { one: '1 connector that ends on no shape', several: (n) => `${n} connectors that end on no shape` },
  links: { one: 'links and details of 1 shape', several: (n) => `links and details of ${n} shapes` },
  merged: { one: '1 layer or group, merged', several: (n) => `${n} layers or groups, merged` },
  notRead: { one: '1 other thing that was not read', several: (n) => `${n} other things that were not read` },
}

/** One kind that was left out, as a message counts it. */
export const leftOutSays = ({ kind, count: n }: LeftOut): string => (n === 1 ? LEFT_OUT[kind].one : LEFT_OUT[kind].several(count(n)))

/** THE ONE SENTENCE of a file that was opened as a new diagram: which page of how many, what was left out, and that the file stays. */
export function openedSays(fileName: string, pages: number, leftOut: readonly LeftOut[]): string {
  const file = saidAlone(fileName, `a ${FORMAT} file`)
  const opened = pages > 1 ? `Opened page 1 of ${count(pages)} of ${file}` : `Opened ${file}`
  const others = pages > 2 ? ` The other ${count(pages - 1)} pages were not opened.` : pages === 2 ? ' The other page was not opened.' : ''
  const left = leftOut.length > 0 ? ` Left out: ${leftOut.map(leftOutSays).join('; ')}.` : ''
  return `${opened} as a new diagram, in ${NAME.possessive} own colours.${others}${left} The ${FORMAT} file stays as it is.`
}

/** One kind as the bar counts it: nothing where there is none of it. */
const soFar = (n: number, one: string): string[] => (n === 0 ? [] : [`${count(n)} ${one}${n === 1 ? '' : 's'}`])

/**
 * THE WORDS OF THE BAR while a file is converted: the file and, while it is read, the shapes and the connectors
 * that were read so far. `'drawing'`: the file is read and its diagram is being drawn, which is said with no
 * counts, since the diagram may hold fewer than were read.
 */
export function convertingSays(fileName: string, at: { shapes: number; connectors: number } | 'drawing' = { shapes: 0, connectors: 0 }): string {
  if (at === 'drawing') return `Drawing the diagram of ${saidAlone(fileName, `a ${FORMAT} file`)}`
  const read = [...soFar(at.shapes, 'shape'), ...soFar(at.connectors, 'connector')].join(', ')
  return `${convertingBegins(fileName)}${read && `: ${read}`}`
}

/** How the one sentence of a refusal ends, by where it is said: where a file is opened, and where a diagram is made of one. */
const NOTHING = { opened: 'so nothing was opened', made: 'so nothing was made' }

/**
 * What a file holds too many of: the count that is over the most, or both where both are. The cells that are no
 * connectors are one count: the shapes, the groups and every layer after the first.
 */
function tooMany(others: number, connectors: number): string {
  const most = DRAWIO_LIMITS.ofEach
  const ofOthers = `${count(others)} shapes, groups and extra layers together`
  const ofConnectors = `${count(connectors)} connectors`
  const both = others > most && connectors > most
  const held = both ? `${ofOthers} and ${ofConnectors}` : others > most ? ofOthers : ofConnectors
  return `holds ${held}, and ${count(most)}${both ? ' of either' : ''} is the most that is opened`
}

/** So many bytes as a sentence says a bound. */
const megabytes = (bytes: number): string => `${count(bytes / DRAWIO_LIMITS.megabyte)} MB`

function why(refused: Refused): string {
  switch (refused.kind) {
    case 'tooLarge':
      return `is too large to open as a diagram (over ${megabytes(DRAWIO_LIMITS.fileBytes)})`
    case 'tooMany':
      return tooMany(refused.shapes, refused.connectors)
    case 'unpacksTooLarge':
      return `is saved in ${FORMAT}'s compressed form and unpacks to over ${megabytes(DRAWIO_LIMITS.unpackedBytes)}, too large to open as a diagram`
    case 'noUnpacking':
      return `is saved in ${FORMAT}'s compressed form, which this browser cannot unpack`
    case 'nothingDrawn':
      return `has nothing drawn on it that ${NAME.display} can open`
    case 'damaged':
      return `is a ${FORMAT} diagram, but the file is damaged or incomplete`
    case 'notDrawio':
      return `is not a ${FORMAT} diagram`
  }
}

/** THE ONE SENTENCE of a file that is not read into a diagram. */
export const refusedSays = (fileName: string, refused: Refused, nothing: keyof typeof NOTHING): string => `${saidAlone(fileName, 'This file')} ${why(refused)}, ${NOTHING[nothing]}.`

/** So many of one thing, as a line counts them: "1 shape", "41 shapes". */
const some = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? '' : 's'}`

/**
 * THE FIRST LINE of a command's answer about a file: how many shapes and connectors were made of it. Of a file of
 * several pages the first is read, and the line says how many were not.
 */
export function readSays(fileName: string, { pages, shapes, connectors }: { pages: number; shapes: number; connectors: number }): string {
  const file = saidAlone(fileName, `a ${FORMAT} file`)
  const made = `${some(shapes, 'shape')}, ${some(connectors, 'connector')}`
  if (pages <= 1) return `Read ${file}: 1 page, ${made}.`
  return `Read page 1 of ${count(pages)} of ${file}: ${made}. The other ${pages > 2 ? `${count(pages - 1)} pages were` : 'page was'} not read.`
}

/** One kind that was left out, in a line of its own of a command's answer. */
export const leftOutLine = (one: LeftOut): string => `Left out: ${leftOutSays(one)}.`

/** THE LAST LINE of a command's answer about a file of which a diagram was made. */
export const notChangedSays = (fileName: string): string => `${saidAlone(fileName, `The ${FORMAT} file`)} was not changed.`

/** THE LAST LINE of a command's answer about a file that was only looked at. */
export const DRY_RUN_MADE_NOTHING = 'Nothing was made: --dry-run reads the file and writes nothing.'

/** Said where the file that a diagram is to be written to is the file that it is made of. */
export const WRITES_THE_FILE_READ = `--file names the ${FORMAT} file itself. A ${FORMAT} file is read and never written: give another path.`
