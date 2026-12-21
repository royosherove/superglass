import { laidOut } from '../../laid'
import type { Imported, Refused } from '../../result'
import { readText, type Read } from '../drawn'
import { importer } from '../index'
import { bytesOf } from './file'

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

/** What the reader answers of a file that opens. */
export type Diagram = Extract<Imported, { doc: unknown }>

/** The answer of the reader for a DOT text that must open as a diagram. */
export async function diagramOf(text: string, name = 'yard.gv'): Promise<Diagram> {
  const read = await importer.read(bytesOf(text), name)
  if ('refused' in read) throw new Error(`refused: ${read.refused.kind}`)
  return read
}

/** The shapes of the diagram, zones among them, in their order. */
export const shapesOf = (read: Diagram) => Object.values(read.doc.nodes)

/** The diagram that the app lays out of the same text, as it does of a file that says no places. */
export function laidOf(text: string, name = 'yard.gv') {
  const laid = laidOut(name, opened(text).drawn)
  if ('refused' in laid) throw new Error(`refused: ${laid.refused.kind}`)
  return laid.doc
}
