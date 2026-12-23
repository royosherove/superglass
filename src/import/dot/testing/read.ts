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

/** A short sum of a text, so that a whole diagram is held without being written out. */
function sumOf(text: string): string {
  let sum = 0x811c9dc5
  for (let at = 0; at < text.length; at++) sum = Math.imul(sum ^ text.charCodeAt(at), 0x01000193)
  return (sum >>> 0).toString(16).padStart(8, '0')
}

/** What the reader answers of one file, a line for each thing: how it stands, the counts, what was left out, the name, the shapes, the connectors, and a sum of the whole answer but for the id of the diagram. */
export function answerOf(read: Diagram, brief: boolean): string[] {
  const shapes = Object.values(read.doc.nodes)
  const lines = Object.values(read.doc.edges)
  const numberOf = new Map(shapes.map((shape, at) => [shape.id, at + 1]))
  const leftOut = read.leftOut.map((one) => `${one.kind} ${one.count}`).join(', ') || 'nothing'
  return [
    `${read.laidOut ? 'laid out' : 'placed'}; graphs ${read.counts.parts}, shapes ${read.counts.shapes}, connectors ${read.counts.connectors}; left out: ${leftOut}; named ${JSON.stringify(read.doc.name)}`,
    ...(brief
      ? [`${shapes.length} shapes, their middles summed: ${shapes.reduce((sum, shape) => sum + shape.position.x, 0)} and ${shapes.reduce((sum, shape) => sum + shape.position.z, 0)}; ${lines.length} connectors`]
      : [
          ...shapes.map((shape) => `shape ${shape.kind} ${JSON.stringify(shape.label)} at ${shape.position.x}, ${shape.position.z} sides ${shape.size.width} by ${shape.size.depth}`),
          ...lines.map((line) => `connector ${numberOf.get(line.source.nodeId)} to ${numberOf.get(line.target.nodeId)} ${JSON.stringify(line.label)} heads ${line.style.arrowStart} and ${line.style.arrowEnd} ${line.style.dash}`),
        ]),
    `the whole: ${sumOf(JSON.stringify({ ...read, doc: { ...read.doc, id: '' } }))}`,
  ]
}
