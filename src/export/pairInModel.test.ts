import { createHash } from 'node:crypto'
import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawingOf } from '../geometry/testing/homeLoops'
import { opened } from '../geometry/testing/sankeys'
import { createEdge } from '../model/defaults'
import { withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem } from '../model/types'
import { strokeWidth, twoLines } from '../scene/edges/look'
import { pairMeasure } from './flat/connectors'
import { buildGlb, buildModel, GLB_SCALE } from './glb'
import type { GlbOptions, LabelPainter } from './glb'
import { meshPieces, readGlb, readMesh, withFileReader } from './testing/glbFile'

/*
 * A connector that means trust in the 3D model file: two thin tubes side by side, by the measures of the pair of
 * the stage, with the one arrowhead, dot or bar of its line. Every other connector, and every file of a drawing
 * without such a connector, is what it was.
 */

type More = Partial<Pick<EdgeItem, 'routing' | 'label'>> & { style?: Partial<EdgeItem['style']> }

/**
 * An orchard on two layers: connectors of every kind on the ground (bent, straight, curved, dashed, dotted, with a
 * label, with both heads, a dot, a bar), three that rise to the layer above, a loop and the bands of a Sankey.
 * No connector says a word.
 */
function orchard(): ArchDocument {
  const doc = drawingOf(
    [
      { id: 'Trees', x: 0, z: 0 },
      { id: 'Crates', x: 320, z: 0 },
      { id: 'Press', x: 640, z: 0 },
      { id: 'Barrels', x: 640, z: 260 },
      { id: 'Stall', x: 320, z: 260 },
      { id: 'Cart', x: 0, z: 260 },
      { id: 'Loft', x: 0, z: 520, layer: 'upstairs' },
      { id: 'Shelf', x: 320, z: 620, layer: 'upstairs' },
      { id: 'Jars', x: 640, z: 520, layer: 'upstairs' },
    ],
    [['Trees', 'Crates']],
  )
  const line = (id: string, source: string, target: string, more: More = {}): void => {
    doc.edges[id] = createEdge({ id, source, target, ...more })
  }
  line('bent', 'Trees', 'Stall')
  line('straight', 'Crates', 'Press', { routing: 'straight' })
  line('curved', 'Crates', 'Barrels', { routing: 'curved' })
  line('dashed', 'Press', 'Barrels', { style: { dash: 'dashed' } })
  line('dotted', 'Barrels', 'Stall', { style: { dash: 'dotted' } })
  line('named', 'Stall', 'Cart', { label: 'by the crate' })
  line('both', 'Cart', 'Trees', { style: { arrowStart: 'arrow' } })
  line('dot', 'Stall', 'Crates', { routing: 'straight', style: { arrowEnd: 'dot' } })
  line('bar', 'Cart', 'Crates', { routing: 'straight', style: { arrowEnd: 'bar' } })
  line('up bent', 'Cart', 'Shelf')
  line('up straight', 'Stall', 'Jars', { routing: 'straight' })
  line('up curved', 'Barrels', 'Loft', { routing: 'curved' })
  withSankeyOf(doc, [
    ['Apples', 'Juice', 40],
    ['Apples', 'Cider', 20],
  ])
  return opened(doc)
}

/** The length and the hash of the file of the orchard, read before the pair was built. */
const PLAIN = '292496 6812c60f09690550ea6eec4f827b57e1135d45420ff8748eb0d35843e370caef'

const bytesOf = async (doc: ArchDocument, options: GlbOptions = {}): Promise<Uint8Array> => new Uint8Array(await (await buildGlb(doc, options)).arrayBuffer())
const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

describe('a drawing with no connector that means trust', () => {
  withFileReader()

  it('is the file that it was: the same length and the same bytes', async () => {
    const bytes = await bytesOf(orchard())
    expect(`${bytes.length} ${hashOf(bytes)}`).toBe(PLAIN)
  })
})

/* ------------------------------------------------------------ one pair */

const NAME = 'Kiln to Rack'
const LINE = `${NAME} line`
type Opened = More & { sourceSide?: 'e'; targetSide?: 'n'; targetRise?: number }
interface Far {
  x: number
  z: number
  layer?: string
  lift?: number
}

/** A kiln and a rack with one connector from the first to the second that says the word. */
function pottery(more: Opened = {}, rack: Far = { x: 2000, z: 0 }): ArchDocument {
  const doc = drawingOf([{ id: 'Kiln', x: 0, z: 0 }, { id: 'Rack', ...rack }], [])
  doc.edges.line = { ...createEdge({ id: 'line', source: 'Kiln', target: 'Rack', ...more }), means: 'trusts' }
  return doc
}

/** The same drawing with no word on any connector. */
function without(doc: ArchDocument): ArchDocument {
  return { ...doc, edges: Object.fromEntries(Object.entries(doc.edges).map(([id, { means: _means, ...edge }]) => [id, edge])) }
}

type Piece = number[][]
const inUnits = (pieces: Piece[]): Piece[] => pieces.map((piece) => piece.map((place) => place.map((number) => number / GLB_SCALE)))
/** The pieces of the line of the connector as the file holds them, in the units of the drawing. */
const lineOf = async (doc: ArchDocument, options: GlbOptions = {}): Promise<Piece[]> => inUnits(meshPieces(readMesh(await bytesOf(doc, options), LINE)))

/** A painter of labels that paints nothing: a plate of `wide` letters. */
const painter = (wide: number): LabelPainter => (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * wide, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })

/** The pieces of a mesh of a model that was built with its labels, and where the label of the connector stands. */
function builtWith(doc: ArchDocument, wide: number): { line: Piece[]; label: number[]; triangles: number } {
  const model = buildModel(doc, {}, painter(wide))
  const mesh = model.root.getObjectByName(LINE) as THREE.Mesh
  const label = model.root.getObjectByName(`${NAME} label`)
  const corners = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.getIndex()!
  const positions = Array.from({ length: corners.count }, (_, at) => [corners.getX(at), corners.getY(at), corners.getZ(at)])
  const triangles = Array.from({ length: index.count / 3 }, (_, at) => [index.getX(at * 3), index.getX(at * 3 + 1), index.getX(at * 3 + 2)])
  const read = { line: inUnits(meshPieces({ positions, triangles })), label: label ? label.position.toArray() : [], triangles: model.lineTriangles }
  model.dispose()
  return read
}

const X = 0
const Y = 1
const Z = 2
const least = (piece: Piece, axis: number): number => Math.min(...piece.map((place) => place[axis]))
const most = (piece: Piece, axis: number): number => Math.max(...piece.map((place) => place[axis]))
const across = (piece: Piece, axis: number): number => most(piece, axis) - least(piece, axis)
const middle = (piece: Piece, axis: number): number => (most(piece, axis) + least(piece, axis)) / 2

/** The middle line of a tube: a cap of nine corners at each end, and between them a ring of eight at each of its points. */
function middleLine(tube: Piece): Piece {
  const rings = tube.slice(9, tube.length - 9)
  return Array.from({ length: rings.length / 8 }, (_, ring) => [X, Y, Z].map((axis) => rings.slice(ring * 8, ring * 8 + 8).reduce((sum, place) => sum + place[axis], 0) / 8))
}
const far = (a: number[], b: number[]): number => Math.hypot(a[X] - b[X], a[Y] - b[Y], a[Z] - b[Z])
const lengthOf = (line: Piece): number => line.slice(1).reduce((sum, place, at) => sum + far(line[at], place), 0)

/** The measures of the pair of a connector as the stage draws it at rest. */
function measures(doc: ArchDocument): { line: number; apart: number; whole: number } {
  const { style } = doc.edges.line
  const pair = twoLines(doc.edges.line, strokeWidth(style.dash, style.width))!
  return { ...pairMeasure(pair), whole: pair.whole }
}

/** No corner of the tubes lies outside the arrowhead where they end, seen from above; `tip`: the end of the head along x that is its tip. */
function endsInside(tubes: Piece[], head: Piece, tipAtMost: boolean): void {
  const [tip, base] = tipAtMost ? [most(head, X), least(head, X)] : [least(head, X), most(head, X)]
  const within = tubes.flat().filter((place) => (tipAtMost ? place[X] > base + 1e-3 : place[X] < base - 1e-3))
  expect(within.length).toBeGreaterThanOrEqual(16)
  for (const place of within) expect(Math.abs(place[Z] - middle(head, Z))).toBeLessThanOrEqual(((across(head, Z) / 2) * (tip - place[X])) / (tip - base) + 2e-3)
}

describe('a connector that means trust in the 3D model file', () => {
  withFileReader()

  it.each([0.1, 1, 2.5, 6, 100])('is two tubes as wide and as far apart as the pair of the stage, at the width %s', async (width) => {
    const doc = pottery({ style: { width } })
    const { line, apart } = measures(doc)
    const pieces = await lineOf(doc)
    expect(pieces).toHaveLength(3)
    const [left, right, head] = pieces
    for (const tube of [left, right]) {
      expect(across(tube, Z)).toBeCloseTo(line, 2)
      expect(across(tube, Y)).toBeCloseTo(line, 2)
    }
    expect(Math.abs(middle(left, Z) - middle(right, Z))).toBeCloseTo(apart, 2)
    expect((middle(left, Z) + middle(right, Z)) / 2).toBeCloseTo(middle(head, Z), 2)
    // Both end inside the arrowhead, and never nearer to its tip than the one line ends.
    endsInside([left, right], head, true)
    const [single, headAlone] = await lineOf(without(doc))
    expect(most(left, X)).toBeLessThanOrEqual(most(single, X) + 1e-3)
    expect(most(left, X)).toBeGreaterThanOrEqual(least(head, X) - 1e-3)
    expect(least(left, X)).toBeCloseTo(least(single, X), 2)
    expect(head).toEqual(headAlone)
  })

  it('ends inside both arrowheads of a connector that wears two, and runs as far as the one line where it wears none', async () => {
    const both = await lineOf(pottery({ style: { width: 100, arrowStart: 'arrow' } }))
    expect(both).toHaveLength(4)
    endsInside(both.slice(0, 2), both[2], false)
    endsInside(both.slice(0, 2), both[3], true)

    const bare = pottery({ style: { arrowEnd: 'none' } })
    const none = await lineOf(bare)
    const [single] = await lineOf(without(bare))
    expect(none).toHaveLength(2)
    for (const tube of none) expect([least(tube, X), most(tube, X)]).toEqual([least(single, X), most(single, X)])
  })

  it.each(['dot', 'bar'] as const)('ends at a %s as the one line ends, and the %s is the numbers that it was', async (arrowEnd) => {
    const doc = pottery({ style: { arrowEnd } })
    const [left, right, end] = await lineOf(doc)
    const [single, endAlone] = await lineOf(without(doc))
    expect(end).toEqual(endAlone)
    for (const tube of [left, right]) expect([least(tube, X), most(tube, X)]).toEqual([least(single, X), most(single, X)])
  })

  it('goes round a right angle with its outer tube the longer by about twice their distance', async () => {
    const doc = pottery({ sourceSide: 'e', targetSide: 'n' }, { x: 400, z: 300 })
    const { apart } = measures(doc)
    const pieces = await lineOf(doc)
    expect(pieces).toHaveLength(3)
    const longer = Math.abs(lengthOf(middleLine(pieces[0])) - lengthOf(middleLine(pieces[1])))
    expect(longer).toBeGreaterThan(1.4 * apart)
    expect(longer).toBeLessThan(2.1 * apart)
  })

  it('stops at the plate of its label and goes on after it; the label and the head are the numbers that they were', () => {
    const doc = pottery({ label: 'fired twice' })
    const said = builtWith(doc, 6)
    const plain = builtWith(without(doc), 6)
    expect(plain.line).toHaveLength(3)
    expect(said.line).toHaveLength(5)
    const [before, after, , , head] = said.line
    const [beforeAlone, afterAlone, headAlone] = plain.line
    expect(least(after, X) - most(before, X)).toBeGreaterThan(20)
    expect(most(before, X)).toBeCloseTo(most(beforeAlone, X), 2)
    expect(least(after, X)).toBeCloseTo(least(afterAlone, X), 2)
    expect(most(said.line[2], X)).toBeCloseTo(most(beforeAlone, X), 2)
    expect(head).toEqual(headAlone)
    expect(said.label).toEqual(plain.label)
    expect(said.label).toHaveLength(3)
  })

  it('wears the dashes of its line on each of its two lines', async () => {
    const doc = pottery({ style: { dash: 'dashed', arrowEnd: 'none' } }, { x: 700, z: 0 })
    const { line } = measures(doc)
    const dashes = await lineOf(doc)
    const single = await lineOf(without(doc))
    const sides = [dashes.filter((dash) => middle(dash, Z) > middle(single[0], Z)), dashes.filter((dash) => middle(dash, Z) < middle(single[0], Z))]
    expect(single.length).toBeGreaterThan(5)
    for (const side of sides) expect(Math.abs(side.length - single.length)).toBeLessThanOrEqual(1)
    for (const dash of dashes) expect(across(dash, Z)).toBeCloseTo(line, 2)
  })

  it('is two rows of beads where it is dotted, none wider than one of its two lines', async () => {
    const doc = pottery({ style: { dash: 'dotted', arrowEnd: 'none' } }, { x: 700, z: 0 })
    const { line, apart } = measures(doc)
    const beads = await lineOf(doc)
    const single = await lineOf(without(doc))
    const rows = new Map<number, number>()
    for (const bead of beads) {
      for (const axis of [X, Y, Z]) expect(across(bead, axis)).toBeLessThanOrEqual(line + 1e-3)
      const row = Math.round((middle(bead, Z) - middle(single[0], Z)) * 100) / 100
      rows.set(row, (rows.get(row) ?? 0) + 1)
    }
    expect([...rows.keys()].sort((a, b) => a - b)).toEqual([-apart / 2, apart / 2].map((row) => Math.round(row * 100) / 100))
    for (const count of rows.values()) expect(Math.abs(count - single.length)).toBeLessThanOrEqual(1)
  })

  it('keeps the names and the count of the meshes and of the materials of the file', async () => {
    const plain = orchard()
    const said = { ...plain, edges: Object.fromEntries(Object.entries(plain.edges).map(([id, edge]) => [id, { ...edge, means: 'trusts' as const }])) }
    const [pairs, singles] = [await bytesOf(said), await bytesOf(plain)]
    const told = (bytes: Uint8Array) => {
      const { json } = readGlb(bytes)
      return { names: json.nodes.map((node) => node.name), meshes: json.meshes.length, materials: (json as { materials?: unknown[] }).materials?.length }
    }
    expect(told(pairs)).toEqual(told(singles))
    expect(pairs.length).toBeGreaterThan(singles.length)
  })

  it('leaves a band of a Sankey that says the word its ribbon: the file of the orchard is the bytes that it was', async () => {
    const plain = orchard()
    const said = { ...plain, edges: Object.fromEntries(Object.entries(plain.edges).map(([id, edge]) => [id, edge.sankey ? { ...edge, means: 'trusts' as const } : edge])) }
    expect(Object.values(said.edges).filter((edge) => edge.means).length).toBe(2)
    const bytes = await bytesOf(said)
    expect(`${bytes.length} ${hashOf(bytes)}`).toBe(PLAIN)
  })

  it('is its one line, to the byte, where no length is left of its line between its ends or its plate covers its line', async () => {
    // Two shapes close together: the dots of the line stop short of both heads, and none is left between them.
    const close = pottery({ style: { dash: 'dotted', arrowStart: 'arrow' } }, { x: 150, z: 0 })
    expect(await lineOf(without(close))).toHaveLength(2)
    expect(await bytesOf(close)).toEqual(await bytesOf(without(close)))

    const covered = pottery({ label: 'fired twice' }, { x: 200, z: 0 })
    const [said, plain] = [builtWith(covered, 40), builtWith(without(covered), 40)]
    expect(said.line).toEqual(plain.line)
    expect(said.triangles).toBe(plain.triangles)
  })

  it('is left out with an end on a hidden layer or outside the shown shapes, as its one line is', async () => {
    const hidden = pottery({}, { x: 400, z: 0, layer: 'upstairs' })
    hidden.layers[1].visible = false
    expect(await bytesOf(hidden)).toEqual(await bytesOf(without(hidden)))

    const beside = pottery()
    expect(await bytesOf(beside, { shownNodeIds: ['Kiln'] })).toEqual(await bytesOf(without(beside), { shownNodeIds: ['Kiln'] }))
  })

  it.each([Number.NaN, 1e308, -1e308])('is built or refused as the same drawing without the word where a place of it is %s', async (place) => {
    const outcome = async (doc: ArchDocument): Promise<string> => {
      try {
        const bytes = await bytesOf(doc)
        for (const corner of readMesh(bytes, LINE).positions) expect(corner.every(Number.isFinite)).toBe(true)
        return 'built'
      } catch (error) {
        return String(error)
      }
    }
    for (const at of ['shape', 'bend'] as const) {
      const doc = pottery({}, { x: 600, z: 200 })
      if (at === 'shape') doc.nodes.Rack.position = { ...doc.nodes.Rack.position, x: place }
      else doc.edges.line.waypoints = [{ x: place, z: 100 }]
      expect(await outcome(doc)).toBe(await outcome(without(doc)))
    }
  })

  it('stays under two and a half times the bytes and the triangles of its lines for 500 connectors', async () => {
    const doc = drawingOf(
      Array.from({ length: 500 }, (_, at) => [
        { id: `Wheel ${at}`, x: (at % 10) * 900, z: Math.floor(at / 10) * 260 },
        { id: `Tray ${at}`, x: (at % 10) * 900 + 420, z: Math.floor(at / 10) * 260 + (at % 3) * 60 },
      ]).flat(),
      [],
    )
    const dashes = ['solid', 'dashed', 'dotted'] as const
    const routings = ['orthogonal', 'straight', 'curved'] as const
    for (let at = 0; at < 500; at++) {
      const more = { routing: routings[Math.floor(at / 3) % 3], label: at % 2 ? 'glazed' : '', style: { dash: dashes[at % 3] } }
      doc.edges[`line ${at}`] = { ...createEdge({ id: `line ${at}`, source: `Wheel ${at}`, target: `Tray ${at}`, ...more }), means: 'trusts' }
    }
    const [pairs, singles] = [await bytesOf(doc), await bytesOf(without(doc))]
    expect(pairs.length).toBeGreaterThan(singles.length)
    expect(pairs.length).toBeLessThan(singles.length * 2.5)
    const triangles = (drawing: ArchDocument): number => {
      const model = buildModel(drawing, {}, painter(4))
      model.dispose()
      return model.lineTriangles
    }
    expect(triangles(doc)).toBeGreaterThan(triangles(without(doc)))
    expect(triangles(doc)).toBeLessThan(triangles(without(doc)) * 2.5)
  })
})

/* ------------------------------------------------- a pair that climbs */

describe('a connector that means trust and climbs', () => {
  withFileReader()

  const upstairs = { x: 500, z: 0, layer: 'upstairs' }
  it.each([
    ['right-angled, between two layers', {}, upstairs],
    ['straight, between two layers', { routing: 'straight' as const }, upstairs],
    ['curved, between two layers', { routing: 'curved' as const }, upstairs],
    ['of one layer, to an end that says a rise', { routing: 'straight' as const, targetRise: 60 }, { x: 500, z: 0 }],
    ['of one layer, to a shape that is lifted', {}, { x: 500, z: 0, lift: 120 }],
  ])('is two tubes set apart level, on the same side all the way up: %s', async (_kind, more: Opened, rack: Far) => {
    const doc = pottery(more, rack)
    const { line, apart } = measures(doc)
    const pieces = await lineOf(doc)
    expect(pieces).toHaveLength(3)
    const [left, right] = pieces.map(middleLine)
    expect(left).toHaveLength(right.length)
    expect(most(left, Y) - least(left, Y)).toBeGreaterThan(10)
    const side = [right[0][X] - left[0][X], right[0][Z] - left[0][Z]]
    left.forEach((place, at) => {
      expect(place[Y]).toBeCloseTo(right[at][Y], 2)
      expect(Math.abs(far(place, right[at]) - apart)).toBeLessThan(apart / 100)
      expect((right[at][X] - place[X]) * side[0] + (right[at][Z] - place[Z]) * side[1]).toBeGreaterThan(0)
    })
    // Each tube is as wide as one line of the pair, and the head is the one that the single line wears.
    expect(across(pieces[0], Z)).toBeCloseTo(line, 1)
    expect(pieces[2]).toEqual((await lineOf(without(doc)))[1])
  })

  it('reaches out at a corner as seen from above, as far as twice the half distance, and stays level', async () => {
    const doc = pottery({}, { x: 500, z: 400, layer: 'upstairs' })
    const { apart } = measures(doc)
    const [left, right] = (await lineOf(doc)).map(middleLine)
    expect(left).toHaveLength(right.length)
    expect(most(left, Y) - least(left, Y)).toBeGreaterThan(10)
    left.forEach((place, at) => {
      expect(place[Y]).toBeCloseTo(right[at][Y], 2)
      expect(far(place, right[at])).toBeGreaterThan(apart * 0.99)
      expect(far(place, right[at])).toBeLessThan(apart * 2.01)
    })
  })
})
