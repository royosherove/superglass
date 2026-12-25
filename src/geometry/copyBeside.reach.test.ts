import { describe, expect, it } from 'vitest'
import { CLEARANCE } from '../commands/connected'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../model/types'
import { WORLD } from '../model/validate'
import { copyOffsetAmong, placeBeyond } from './copyBeside'
import type { Asked, RoomsHeld, SearchBeyond } from './copyBeside'
import { beyondAsItStood } from './testing/beyondAsItStood'
import { seeded } from './testing/sankeysByHand'

/**
 * The search for a place past what stands holds each place against the rooms that can reach it. These rows hold
 * every place that it finds to the place of the search as it stood (./testing/beyondAsItStood.ts), in seeded
 * fields that reach the search, and count the rooms that it holds against places. No row holds a time.
 */

const asItStood = beyondAsItStood(CLEARANCE)

/** A field: what is copied, what is in sight, and the place that was asked for where one was. */
interface Field {
  doc: ArchDocument
  nodes: NodeItem[]
  inSight: NodeItem[]
  asked?: Asked
}

/** The clear space between two neighbours of a lattice: none, less than a copy keeps, that to the small number, and wider. */
const AIRS = [0, 4, CLEARANCE - 1e-7, CLEARANCE, CLEARANCE + 1e-7, CLEARANCE + 2e-6, 12, 24, 40]
const NAMES = ['', '', 'Kiln', 'Glaze and fire', 'A name that is far wider than the shape it is written under']
const FORMS = 8

/**
 * A lattice of shapes at seeded places, by the form of its seed: 0 an even lattice, 1 shapes of many sizes,
 * 2 shapes strewn on each other, 3 a zone that holds what is copied and one that does not, 4 a row that runs to
 * the end of what a position may be, 5 turned shapes, 6 a zone in a zone, 7 a block of several. Every second
 * seed asks for a place: on the originals, or a little off them.
 */
function field(seed: number): Field {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const pick = <T>(of: readonly T[]): T => of[whole(0, of.length - 1)]
  const form = seed % FORMS
  const doc = createDocument('Field')
  const layerId = doc.layers[0].id
  const columns = whole(3, 14)
  const rows = whole(3, 9)
  const width = pick([60, 100, 120, 180])
  const depth = pick([40, 60, 90])
  const pitch = { x: width + pick(AIRS), z: depth + pick(AIRS) }
  const holes = pick([0, 0, 0.05, 0.2])
  const named = pick([0, 0, 0.3, 1])
  const strewn = form === 2 ? pitch.x : 0
  const last = { x: (columns - 1) * pitch.x, z: (rows - 1) * pitch.z }
  const origin: Vec2 = form === 4 ? { x: WORLD - last.x - whole(0, width), z: next() < 0.5 ? WORLD - last.z - whole(0, depth) : whole(-300, 300) } : { x: whole(-400, 400) + pick([0, 0.37]), z: whole(-400, 400) + pick([0, 0.61]) }
  const at = (column: number, row: number): Vec2 => ({ x: origin.x + column * pitch.x, z: origin.z + row * pitch.z })
  const cells: NodeItem[][] = []
  for (let column = 0; column < columns; column++) {
    cells.push([])
    for (let row = 0; row < rows; row++) {
      if (next() < holes) continue
      const id: ID = `s${column}_${row}`
      const place = at(column, row)
      const size = form === 1 || form === 7 ? { width: width - whole(0, width / 3), depth: depth - whole(0, depth / 3) } : { width, depth }
      const node = createNode({ kind: 'box', layerId, id, label: next() < named ? pick(NAMES) : '', x: Math.min(WORLD, place.x + (next() - 0.5) * strewn), z: Math.min(WORLD, place.z + (next() - 0.5) * strewn), size, rotation: form === 5 && next() < 0.3 ? pick([30, 45, 90]) : 0 })
      doc.nodes[id] = node
      cells[column][row] = node
    }
  }
  const zone = (id: ID, from: Vec2, to: Vec2, margin: number): void => {
    const size = { width: to.x - from.x + width + 2 * margin, depth: to.z - from.z + depth + 2 * margin + 30 }
    doc.nodes[id] = createNode({ kind: 'zone', layerId, id, label: 'Yard', x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 - 15, size })
  }
  // What is copied: one shape, or a block of neighbours, as near the middle as the holes leave one.
  const middle = { column: whole(1, columns - 2), row: whole(1, rows - 2) }
  const span = form === 7 ? { columns: whole(1, 3), rows: whole(1, 2) } : { columns: 1, rows: 1 }
  const nodes: NodeItem[] = []
  for (let column = middle.column; column < Math.min(columns, middle.column + span.columns); column++) {
    for (let row = middle.row; row < Math.min(rows, middle.row + span.rows); row++) if (cells[column][row]) nodes.push(cells[column][row])
  }
  if (nodes.length === 0) {
    const first = Object.values(doc.nodes)[0] ?? (doc.nodes.lone = createNode({ kind: 'box', layerId, id: 'lone', x: origin.x, z: origin.z, size: { width, depth } }))
    nodes.push(first)
  }
  if (form === 3 || form === 6) {
    const reach = whole(0, 2)
    zone('home', at(Math.max(0, middle.column - reach), Math.max(0, middle.row - reach)), at(Math.min(columns - 1, middle.column + reach), Math.min(rows - 1, middle.row + reach)), pick([10, 20, 40]))
    if (form === 6) zone('yard', at(0, 0), at(columns - 1, rows - 1), 80)
    else if (middle.column + 3 < columns) zone('other', at(middle.column + 3, 0), at(columns - 1, rows - 1), 12)
  }
  const copied = new Set(nodes.map((node) => node.id))
  const all = Object.values(doc.nodes)
  if (seed % 2 === 0) return { doc, nodes, inSight: all.filter((node) => !copied.has(node.id)) }
  // A paste: the copies wear the ids of their originals and are asked for on them, or a little off them.
  const by: Vec2 = next() < 0.5 ? { x: 0, z: 0 } : { x: pick([-1, 1]) * whole(1, 2) * pitch.x + whole(-9, 9), z: whole(-1, 1) * pitch.z }
  const pasted = nodes.map((node) => ({ ...node, position: { x: Math.max(-WORLD, Math.min(WORLD, node.position.x + by.x)), z: Math.max(-WORLD, Math.min(WORLD, node.position.z + by.z)) } }))
  return { doc, nodes: pasted, inSight: all, asked: next() < 0.5 ? {} : { turns: (other) => other.kind !== 'zone' } }
}

/** The place of the copies of a field by a search, and what was asked of that search: at all, and to the end of a row or a column. */
function placed({ doc, nodes, inSight, asked }: Field, search: SearchBeyond): { by: Vec2; sought: boolean; toTheEnd: boolean } {
  let sought = false
  let toTheEnd = false
  const watched: SearchBeyond = (copied, others, zones, anywhere) => {
    sought = true
    if (anywhere) toTheEnd = true
    return search(copied, others, zones, anywhere)
  }
  return { by: copyOffsetAmong(doc, nodes, inSight, asked, watched), sought, toTheEnd }
}

const FIELDS = 480

describe('the search past what stands, held to the search as it stood', () => {
  it(`in ${FIELDS} seeded fields every copy stands at the place of the search as it stood, to the number, with a place asked for and without`, () => {
    const apart: number[] = []
    const count = { sought: 0, toTheEnd: 0, asked: 0, soughtOfAsked: 0 }
    const byForm = Array.from({ length: FORMS }, () => 0)
    for (let seed = 1; seed <= FIELDS; seed++) {
      const made = field(seed)
      const now = placed(made, placeBeyond)
      const stood = placed(made, asItStood)
      if (!Object.is(now.by.x, stood.by.x) || !Object.is(now.by.z, stood.by.z)) apart.push(seed)
      if (now.sought) count.sought++
      if (now.sought) byForm[seed % FORMS]++
      if (now.toTheEnd) count.toTheEnd++
      if (made.asked) count.asked++
      if (made.asked && now.sought) count.soughtOfAsked++
      expect([now.sought, now.toTheEnd]).toEqual([stood.sought, stood.toTheEnd])
    }
    expect(apart).toEqual([])
    // A field in which nothing asks the search holds nothing: more than half of them ask it, of every form, and many go to the end of a row or a column.
    expect(count.asked).toBe(FIELDS / 2)
    expect(count.sought).toBeGreaterThan(FIELDS / 2)
    expect(count.soughtOfAsked).toBeGreaterThan(FIELDS / 8)
    expect(count.toTheEnd).toBeGreaterThan(FIELDS / 5)
    expect(Math.min(...byForm)).toBeGreaterThan(FIELDS / FORMS / 4)
  })

  it('in the middle of a lattice of 3,600 shapes that touch a copy stands past the nearer end of its column, as by the search as it stood, and each place is held against the few rooms round it', () => {
    const doc = createDocument('Lattice')
    const layerId = doc.layers[0].id
    for (let column = 0; column < 60; column++) {
      for (let row = 0; row < 60; row++) doc.nodes[`c${column}_${row}`] = createNode({ kind: 'box', layerId, id: `c${column}_${row}`, label: '', x: column * 100, z: row * 60, size: { width: 100, depth: 60 } })
    }
    const original = doc.nodes.c30_30
    const inSight = Object.values(doc.nodes).filter((node) => node !== original)
    const held = { places: 0, rooms: 0 }
    const count: RoomsHeld = (rooms) => {
      held.places++
      held.rooms += rooms
    }
    const now = copyOffsetAmong(doc, [original], inSight, undefined, (copied, others, zones, anywhere) => placeBeyond(copied, others, zones, anywhere, count))
    expect(now).toEqual(copyOffsetAmong(doc, [original], inSight, undefined, asItStood))
    // Under it stand 29 shapes of its column, over it 30: the copy stands past the 29, the clear space on.
    expect(now).toEqual({ x: 0, z: 30 * 60 + CLEARANCE })
    expect(held.places).toBeGreaterThan(100)
    // A place is held against the rooms round it, never against all that stand in the row and the column.
    expect(held.rooms / held.places).toBeLessThan(12)
  })
})
