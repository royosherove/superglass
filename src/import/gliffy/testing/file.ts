import type { ArchDocument, EdgeItem, NodeItem } from '../../../model/types'
import type { ImportListener, Imported, LeftOut, Refused } from '../../result'
import { importer } from '../index'
import { MARK } from '../mark'

/** An object of a Gliffy file as the file writes it. */
export type Drawn = Record<string, unknown>

/** Where an end of a line is bound: the id of an object, or the place where a loose end lies. */
type End = number | readonly [x: number, y: number]

/** The corner of every line of these files: an end lies at the corner plus a point of its path. */
const LINE_CORNER = [40, 30] as const

/** A text of HTML, as the label of what it stands under or as a text of its own. */
export const text = (html: unknown, more: Drawn = {}): Drawn => ({ x: 0, y: 0, width: 100, height: 14, rotation: 0, graphic: { type: 'Text', Text: { html } }, children: [], ...more })

/** A shape of 120 by 60 whose kind is said by the last word of its `uid`, with its corner at the place. */
export const shape = (id: number, word: string, x: number, y: number, label = '', more: Drawn = {}): Drawn => ({
  id,
  x,
  y,
  width: 120,
  height: 60,
  rotation: 0,
  uid: `gliffy.shape.basic.${word}`,
  graphic: { type: 'Shape', Shape: {} },
  children: label ? [text(label)] : [],
  ...more,
})

/** A box of 120 by 60 with its corner at the place. */
export const box = (id: number, x: number, y: number, label = '', more: Drawn = {}): Drawn => shape(id, 'rectangle', x, y, label, more)

/** What binds one end of a line to an object. */
const bound = (type: string, end: End): Drawn | undefined => (typeof end === 'number' ? { type, [type]: { nodeId: end, px: 0.5, py: 0.5 } } : undefined)

/** Where the path of a line says that an end lies, counted from the corner of the line: a bound end says a place far from every shape. */
const pathPoint = (end: End): number[] => (typeof end === 'number' ? [-9_000, -9_000] : [end[0] - LINE_CORNER[0], end[1] - LINE_CORNER[1]])

/** A line from one end to the other: no head at its start, an arrow at its end, not dashed. */
export const line = (id: number, from: End, to: End, more: Drawn = {}, graphic: Drawn = {}): Drawn => ({
  id,
  x: LINE_CORNER[0],
  y: LINE_CORNER[1],
  width: 100,
  height: 100,
  rotation: 0,
  uid: 'gliffy.shape.basic.line',
  graphic: { type: 'Line', Line: { startArrow: 0, endArrow: 1, dashStyle: null, controlPath: [pathPoint(from), pathPoint(to)], ...graphic } },
  constraints: { constraints: [], startConstraint: bound('StartPositionConstraint', from), endConstraint: bound('EndPositionConstraint', to) },
  children: [],
  ...more,
})

/** A group: no graphic of its own, and what it holds at places counted from its corner. */
export const group = (id: number, x: number, y: number, children: Drawn[]): Drawn => ({ id, x, y, width: 300, height: 200, rotation: 0, uid: 'gliffy.shape.basic.group', children })

/** A class or an entity: a parent with no graphic and a row for each text, one under the other, 18 units each. */
export const rowsOf = (id: number, x: number, y: number, texts: readonly string[], firstRow = id * 100): Drawn => ({
  id,
  x,
  y,
  width: 170,
  height: 18 * texts.length,
  rotation: 0,
  uid: 'gliffy.shape.uml.entity',
  children: texts.map((html, at) => ({ id: firstRow + at, x: 0, y: 18 * at, width: 170, height: 18, rotation: 0, graphic: { type: 'Shape', Shape: {} }, children: [text(html)] })),
})

/** A layer of a file. */
export const layer = (guid: string, order: number, name: string, more: Drawn = {}): Drawn => ({ guid, order, name, visible: true, locked: false, ...more })

/** A Gliffy file of objects, with what else its stage and its top say. */
export const file = (objects: unknown, stage: Drawn = {}, top: Drawn = {}): Drawn => ({
  contentType: MARK,
  version: '1.3',
  embeddedResources: { index: 0, resources: [] },
  stage: { objects, ...stage },
  ...top,
})

/** The bytes of a value written as JSON, or of a text as it is. */
export const bytesOf = (value: unknown): Uint8Array => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value))

/** What the reader makes of a file. */
export const read = (value: unknown, name = 'plan.gliffy', progress?: ImportListener): Promise<Imported> => importer.read(bytesOf(value), name, { progress })

/** A file that was opened: its diagram, its shapes and its connectors in their order, and the count of each kind that was left out. */
interface Opened {
  doc: ArchDocument
  counts: { parts: number; shapes: number; connectors: number }
  leftOut: LeftOut[]
  nodes: NodeItem[]
  edges: EdgeItem[]
  /** The ids of the two shapes that each connector joins, from its start to its end. */
  ends: Array<[from: string, to: string]>
  /** How many of a kind were left out: 0 where none. */
  out: (kind: string) => number
}

/** The diagram of a file that must open. */
export async function opened(value: unknown, name?: string): Promise<Opened> {
  const answer = await read(value, name)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  const { doc, counts, leftOut } = answer
  const edges = Object.values(doc.edges)
  return { doc, counts, leftOut, nodes: Object.values(doc.nodes), edges, ends: edges.map(({ source, target }) => [source.nodeId, target.nodeId]), out: (kind) => leftOut.find((one) => one.kind === kind)?.count ?? 0 }
}

/** Why a file that must not open was refused. */
export async function refused(value: unknown, name?: string): Promise<Refused> {
  const answer = await read(value, name)
  if (!('refused' in answer)) throw new Error('opened')
  return answer.refused
}
