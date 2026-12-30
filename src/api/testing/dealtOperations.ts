import { createDocument } from '../../model/defaults'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument, DiagramContent } from '../../model/types'
import { applyOps, OP_NAMES } from '../ops'
import { FIELD_EXAMPLES, FIGURE } from './opExamples'

/**
 * Operations dealt by a seed, for the row that holds that what an operation writes reads back the same: an example
 * of the operation (./opExamples.ts) with other shapes, connectors, layers, texts, places and concepts in its
 * fields, of those that stand in the drawing at that moment. The same seed deals the same operations.
 */

type Sent = Record<string, unknown>

/** The drawing that every walk begins on: a thing of every sort that an operation can name. */
export const DEALT_FROM: ArchDocument = (() => {
  const { doc } = applyOps(createDocument('Dealt'), [
    { op: 'addLayer', id: 'top', name: 'Top' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'setPhase', name: 'Scale' },
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'addShape', id: 'c', label: 'C', layer: 'top' },
    { op: 'addShape', id: 'g', label: 'G', parts: FIGURE },
    { op: 'addShape', id: 'note', kind: 'note', label: 'Note' },
    { op: 'addShape', id: 'zone', kind: 'zone', label: 'Zone', position: { x: 900, z: 900 }, size: { width: 500, depth: 400 } },
    { op: 'groupShapes', id: 'team', shapes: ['b', 'g'] },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'connect', id: 'cc', from: 'c', to: 'c', logic: 'while' },
    { op: 'addLoop', id: 'hab', home: 'a', end: 'b' },
    { op: 'setSankey', id: 'flows', links: [{ from: 'Well', to: 'Tank', value: 3 }, { from: 'Tank', to: 'Yard', value: 2 }], unit: 'kg', style: 'paper' },
    { op: 'createSubDiagram', shape: 'c', name: 'Inside C' },
    { op: 'addShape', id: 'd', label: 'D', diagram: 'Inside C' },
    { op: 'addShape', id: 'e', label: 'E', diagram: 'Inside C' },
    { op: 'connect', id: 'de', from: 'd', to: 'e', diagram: 'Inside C' },
    { op: 'saveView', name: 'Front door' },
    { op: 'setWorkKind', id: 'tax-form', name: 'Tax form' },
    { op: 'setDecision', title: 'Kept', shapes: ['a'] },
    { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }], whatIfs: [{ name: 'Two at B', changes: [{ shape: 'b', set: { workers: 2 } }] }] },
    { op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' },
  ])
  Object.assign(doc.nodes.note, { labelAs: 'markdown', pictures: [PNG], label: 'Seen ![the yard](picture 1)', later: [{ from: 'p2', concept: 'database' }] })
  return doc
})()

const TEXTS = ['Lamp', 'Two\nlines', '  spaced  ', '', 'word '.repeat(80), `a\tb${String.fromCodePoint(27)}`, String.fromCodePoint(0x1f600).repeat(101)]
const PLACES = [0, 40, 333.3333333, -120, 999_990, -1_000_000]
const CONCEPTS = ['database', 'queue', 'step', 'person', 'text-blocks-title', 'cloud-account', 'aws-lambda']
const KINDS = ['box', 'zone', 'note', 'text', 'art', 'database']
const TEXT_FIELDS = new Set(['label', 'name', 'title', 'about', 'why', 'say', 'outLabel', 'backLabel', 'follows', 'by'])
const SHAPE_FIELDS = new Set(['shape', 'from', 'to', 'home', 'end', 'into'])
/** The operations whose `to` or `shape` is not a shape of the drawing in hand. */
const NAMES_NO_SHAPE = new Set(['linkSubDiagram', 'setNotation'])

/** Chance from a seed: a number from 0 up to and not `below`. */
function dealerOf(seed: number): (below: number) => number {
  let state = Math.imul(seed + 1, 0x9e3779b1) >>> 0
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000) * below)
  }
}

/** What deals the operations of a seed, each for the drawing as it stands. */
export function dealtBy(seed: number): (doc: ArchDocument) => Sent & { op: string } {
  const deal = dealerOf(seed)
  const one = <T>(of: readonly T[]): T => of[deal(of.length)]
  return (doc) => {
    const op = one(OP_NAMES)
    const inside = Object.entries(doc.diagrams ?? {})
    const [diagram, content]: [string | undefined, DiagramContent] = inside.length > 0 && deal(3) === 0 ? one(inside) : [undefined, doc]
    const { nodes, edges, layers } = content
    const [shapes, connectors] = [Object.keys(nodes), Object.keys(edges)]
    const names = (of: readonly string[]): string[] => [...new Set([one(of), one(of), one(of)].slice(deal(3)))]
    const said = (key: string, value: unknown): unknown => {
      if (key === 'shapes' && Array.isArray(value) && shapes.length > 0) return names(shapes)
      if (SHAPE_FIELDS.has(key) && typeof value === 'string' && shapes.length > 0 && !NAMES_NO_SHAPE.has(op)) return one(shapes)
      if (key === 'connector' && connectors.length > 0) return one(connectors)
      if (key === 'layer') return one(layers).id
      if (TEXT_FIELDS.has(key) && typeof value === 'string' && deal(2) === 0) return one(TEXTS)
      if (key === 'position') return { x: one(PLACES), z: one(PLACES) }
      if (key === 'waypoints') return [{ x: one(PLACES), z: one(PLACES) }, { x: one(PLACES), z: 40 }]
      return value
    }
    const { id, ...example } = one(FIELD_EXAMPLES[op])
    // A new thing gets an id of the app's own; the id of a kind of work is its name.
    if (op === 'setWorkKind' || op === 'removeWorkKind') example.id = id
    const sent: Sent & { op: string } = { ...Object.fromEntries(Object.entries(example).map(([key, value]) => [key, said(key, value)])), op, ...(diagram !== undefined && { diagram }) }
    // A shape that is made, changed or wrapped around others may be of any sort, and a connector may lead anywhere.
    if (['addShape', 'updateShape', 'wrapShapes'].includes(op) && sent.parts === undefined && deal(2) === 0) {
      delete sent.concept
      if (deal(2) === 0) sent.concept = one(CONCEPTS)
      else sent.kind = one(KINDS)
    }
    if (op === 'updateConnector' && shapes.length > 0 && deal(2) === 0) sent[one(['from', 'to'])] = one(shapes)
    if (op === 'mergeLayers' && layers.length > 1) Object.assign(sent, { layers: layers.slice(0, 2).map((layer) => layer.id), into: layers[0].id })
    if (op === 'ungroupShapes') sent.shape = Object.values(nodes).find((node) => node.groupId !== undefined)?.id ?? one(shapes)
    if (op === 'unwrapShape') sent.shape = Object.values(nodes).find((node) => node.explodesTo !== undefined)?.id ?? one(shapes)
    return sent
  }
}
