import type { Refused } from '../../result'
import { readText, type Read } from '../drawn'

/** The drawing of a DOT text that must open. */
export function opened(text: string): Read {
  const read = readText(text)
  if ('kind' in read) throw new Error(`refused: ${read.kind}`)
  return read
}

/** Why a DOT text is not opened; null where it opens. */
export function refusalOf(text: string): Refused | null {
  const read = readText(text)
  return 'kind' in read ? read : null
}

/** The labels of the shapes, in their order. */
export const labelsOf = (read: Read): string[] => read.drawn.shapes.map((shape) => shape.label)

/** Each connector as the labels of its two ends with a sign between them. */
export const joinsOf = (read: Read): string[] =>
  read.drawn.connectors.map((connector) =>
    [connector.from, connector.to].map((end) => ('shape' in end ? read.drawn.shapes[end.shape].label : `zone ${end.zone}`)).join('>'),
  )

/** How many things of one kind were left out. */
export const leftOutOf = (read: Read, kind: string): number => read.leftOut.find((one) => one.kind === kind)?.count ?? 0
