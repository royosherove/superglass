import { saidAlone } from '../drop/words'
import { NAME } from '../name.mjs'
import type { LeftOut, LeftOutKind } from './kinds'
import { DRAWIO_LIMITS } from './limits'

/** Why a file is not read into a diagram. */
export type Refused = { kind: 'tooLarge' | 'compressed' | 'nothingDrawn' | 'damaged' | 'notDrawio' } | { kind: 'tooMany'; shapes: number; connectors: number }

const FORMAT = 'draw.io'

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
const leftOutSays = ({ kind, count: n }: LeftOut): string => (n === 1 ? LEFT_OUT[kind].one : LEFT_OUT[kind].several(count(n)))

/** THE ONE SENTENCE of a file that was opened as a new diagram: which page of how many, what was left out, and that the file stays. */
export function openedSays(fileName: string, pages: number, leftOut: readonly LeftOut[]): string {
  const file = saidAlone(fileName, `a ${FORMAT} file`)
  const opened = pages > 1 ? `Opened page 1 of ${count(pages)} of ${file}` : `Opened ${file}`
  const others = pages > 2 ? ` The other ${count(pages - 1)} pages were not opened.` : pages === 2 ? ' The other page was not opened.' : ''
  const left = leftOut.length > 0 ? ` Left out: ${leftOut.map(leftOutSays).join('; ')}.` : ''
  return `${opened} as a new diagram, in ${NAME.possessive} own colours.${others}${left} The ${FORMAT} file stays as it is.`
}

/** How the one sentence of a refusal ends, by where it is said: where a file is opened, and where a diagram is made of one. */
const NOTHING = { opened: 'so nothing was opened', made: 'so nothing was made' }

const counted = (n: number, thing: string): string => `${count(n)} ${thing}${n === 1 ? '' : 's'}`

function why(refused: Refused): string {
  switch (refused.kind) {
    case 'tooLarge':
      return `is too large to open as a diagram (over ${count(DRAWIO_LIMITS.fileBytes / DRAWIO_LIMITS.megabyte)} MB)`
    case 'tooMany':
      return `holds ${counted(refused.shapes, 'shape')} and ${counted(refused.connectors, 'connector')}, and ${count(DRAWIO_LIMITS.ofEach)} of each is the most that is opened`
    case 'compressed':
      return `is saved in ${FORMAT}'s compressed form, which ${NAME.display} does not open`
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
