import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { band, sankeyRecord, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { withSankeysSettled } from './sankeySettle'
import { opened } from './testing/sankeys'
import { seeded } from './testing/sankeysByHand'

/**
 * Bars that a hand made taller or less tall stand that tall through whatever lays their Sankey again: 300
 * Sankeys that follow from their seeds, each with heights by hand on some of its bars, taken through every
 * kind of edit that lays a Sankey, through its file, and through a second settling.
 */

const SEEDS = 300
/** The two styles in which a Sankey is drawn. */
const STYLES = ['ribbons', 'paper'] as const

interface Seeded {
  doc: ArchDocument
  /** The bars by their columns, as the links were made. */
  columns: ID[][]
  /** How tall the hand made each bar that it set. */
  tall: Map<ID, number>
  below: (count: number) => number
}

/** A step of a hand: the drawing settled as after a drag that was let go. */
const byHand = (prev: ArchDocument, next: ArchDocument): ArchDocument => withSankeysSettled(prev, next, true)
/** A step that is no hand's: a command, a sheet, an operation of an agent. */
const laid = (prev: ArchDocument, next: ArchDocument): ArchDocument => withSankeysSettled(prev, next)

const withNode = (doc: ArchDocument, id: ID, change: (node: ArchDocument['nodes'][ID]) => ArchDocument['nodes'][ID]): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [id]: change(doc.nodes[id]) } })
const withHeight = (doc: ArchDocument, id: ID, height: number): ArchDocument => withNode(doc, id, (node) => ({ ...node, size: { ...node.size, height } }))
const movedBy = (doc: ArchDocument, ids: readonly ID[], x: number, z: number): ArchDocument =>
  ids.reduce((made, id) => withNode(made, id, (node) => ({ ...node, position: { x: node.position.x + x, z: node.position.z + z } })), doc)

/** A Sankey of two to five columns of one to five bars, every bar after the first column fed by one or two of the column before, with one to all of its bars made 2 to 300 tall by hand. */
function seededSankey(seed: number): Seeded {
  const next = seeded(seed)
  const below = (count: number): number => Math.floor(next() * count)
  const columns = Array.from({ length: 2 + below(4) }, (_, column) => Array.from({ length: 1 + below(5) }, (_, nth) => `b${column}-${nth}`))
  const links: Link[] = []
  columns.forEach((bars, column) => {
    if (column === 0) return
    const before = columns[column - 1]
    for (const bar of bars) {
      const first = below(before.length)
      links.push([before[first], bar, 1 + below(50)])
      if (before.length > 1 && below(2) === 0) links.push([before[(first + 1) % before.length], bar, 1 + below(50)])
    }
    // No bar of the column before is left without a band.
    for (const feeder of before) if (!links.some(([from]) => from === feeder)) links.push([feeder, bars[below(bars.length)], 1 + below(50)])
  })
  let doc = withSankeyOf(createDocument('Seeded'), links)
  doc.sankeys = { sk1: { ...sankeyRecord(), fall: [0, 8, 20][below(3)], style: STYLES[below(STYLES.length)] } }
  doc = opened(doc)
  const bars = columns.flat().sort(() => next() - 0.5)
  const tall = new Map<ID, number>()
  for (const bar of bars.slice(0, 1 + below(bars.length))) {
    const height = 2 + below(597) / 2
    if (height === doc.nodes[bar].size.height) continue
    tall.set(bar, height)
    doc = byHand(doc, withHeight(doc, bar, height))
  }
  return { doc, columns, tall, below }
}

/** Every bar that the hand set stands as tall as it was made, and the record says that height. */
function expectKept(doc: ArchDocument, tall: ReadonlyMap<ID, number>, after: string): void {
  const hand = doc.sankeys?.sk1?.hand ?? {}
  const stands = [...tall.keys()].map((bar) => [bar, doc.nodes[bar].size.height, hand[bar]?.height])
  expect(stands, after).toEqual([...tall].map(([bar, height]) => [bar, height, height]))
}

/** The edits that lay a Sankey again, each from the drawing that the one before left. */
const LAYINGS: ReadonlyArray<[name: string, lay: (doc: ArchDocument, seed: Seeded) => ArchDocument]> = [
  [
    'an amount changed',
    (doc, { below }) => {
      const bands = Object.keys(doc.edges)
      const id = bands[below(bands.length)]
      return laid(doc, { ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], value: doc.edges[id].value! * 3 + 1 } } })
    },
  ],
  [
    'a band between two bars added',
    (doc, { columns, below }) => {
      const from = columns[0][below(columns[0].length)]
      const to = columns[1][below(columns[1].length)]
      const one = band('sk1', [from, to, 7], `more-${from}-${to}`)
      return laid(doc, { ...doc, edges: { ...doc.edges, [one.id]: one } })
    },
  ],
  [
    'a band with a new bar added',
    (doc, { columns }) => {
      const node = createNode({ id: 'new', layerId: doc.layers[0].id, x: 0, z: 0, label: 'New' })
      const one = band('sk1', [columns[0][0], 'new', 9])
      return laid(doc, { ...doc, nodes: { ...doc.nodes, new: node }, edges: { ...doc.edges, [one.id]: one } })
    },
  ],
  ['that band and its bar removed', (doc) => laid(doc, { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => id !== 'new')), edges: Object.fromEntries(Object.entries(doc.edges).filter(([, edge]) => edge.target.nodeId !== 'new')) })],
  ['the frame, the fall and the style of the record changed', (doc) => laid(doc, { ...doc, sankeys: { sk1: { ...doc.sankeys!.sk1, along: 900, across: 520, fall: 14, style: STYLES[1] } } })],
  ['a bar that the hand made tall moved by hand', (doc, { tall }) => byHand(doc, movedBy(doc, [[...tall.keys()][0]], -130, 45))],
  ['a bar of the last column moved by hand', (doc, { columns }) => byHand(doc, movedBy(doc, [columns[columns.length - 1][0]], 60, -220))],
  ['every bar moved one same step by hand', (doc, { columns }) => byHand(doc, movedBy(doc, columns.flat(), 240, 160))],
  ['a height written by a step that is no hand’s', (doc, { tall }) => laid(doc, withHeight(doc, [...tall.keys()][0], 999))],
  ['a width, a depth and a turn written onto a tall bar', (doc, { tall }) => laid(doc, withNode(doc, [...tall.keys()][0], (node) => ({ ...node, rotation: 30, size: { ...node.size, width: 300, depth: 7 } })))],
  ['the file written, read and opened', (doc) => opened(parseDocument(serializeDocument(doc)).doc)],
]

describe('the heights that a hand gave bars of a Sankey', () => {
  it(`are kept by every laying of ${SEEDS} seeded Sankeys, one after another, and by a second settling of each`, () => {
    let bars = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const made = seededSankey(seed)
      if (made.tall.size === 0) continue
      bars += made.tall.size
      expectKept(made.doc, made.tall, `seed ${seed}, as made`)
      let doc = made.doc
      for (const [name, lay] of LAYINGS) {
        doc = lay(doc, made)
        expectKept(doc, made.tall, `seed ${seed}, after ${name}`)
        expect(laid(doc, doc), `seed ${seed}, settled again after ${name}`).toBe(doc)
      }
    }
    // The seeds do set heights: a row that set none would hold nothing.
    expect(bars).toBeGreaterThan(SEEDS)
  })

  it(`are written to the file of each of ${SEEDS} seeded Sankeys and read back to the byte, with nothing repaired and nothing left out`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { doc, tall } = seededSankey(seed)
      const text = serializeDocument(doc)
      const read = parseDocument(JSON.parse(text))
      expect([read.warnings, read.kept], `seed ${seed}`).toEqual([[], []])
      expect(serializeDocument(read.doc), `seed ${seed}, written again`).toBe(text)
      expect(serializeDocument(opened(read.doc)), `seed ${seed}, opened`).toBe(text)
      expectKept(read.doc, tall, `seed ${seed}, read`)
    }
  })

  it('leave every bar that the hand did not set on the staircase of its Sankey', () => {
    const { doc, tall } = seededSankey(7)
    const plain = opened({ ...doc, sankeys: { sk1: (({ hand: _hand, ...rest }) => rest)(doc.sankeys!.sk1) } })
    for (const [id, node] of Object.entries(doc.nodes)) if (!tall.has(id)) expect(node.size.height, id).toBe(plain.nodes[id].size.height)
  })
})
