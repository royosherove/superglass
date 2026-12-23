import { describe, expect, it } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { parseDocument } from '../../model/validate'
import { DOT_LIMITS } from './limits'
import { graphSays, type GraphLook } from './looks'
import { box, cluster, defaults, digraph, edge, node, subgraph } from './testing/file'
import { diagramOf, laidOf, opened as drawing, shapesOf, type Diagram } from './testing/read'

/** A DOT file that places its nodes and holds clusters: a cluster that says a box of its own is a zone at that box. */

const POINT = DOT_LIMITS.unitsAPoint
const INCH = DOT_LIMITS.pointsAnInch * POINT
const SIGNS = DOT_LIMITS.numberSigns

/** Where a thing stands in the units of a drawing: its middle and its two sides. */
interface Stood {
  x: number
  z: number
  width: number
  depth: number
}

/** Five nodes of a mill, each with its middle in points and its sides in inches. The first two stand in the intake. */
const MILL = [
  { name: 'silo', at: [40, 200], sides: [1, 1] },
  { name: 'hopper', at: [150, 200], sides: [1, 0.5] },
  { name: 'kiln', at: [300, 210], sides: [1.5, 1] },
  { name: 'press', at: [300, 60], sides: [1, 1] },
  { name: 'dock', at: [60, 40], sides: [2, 0.75] },
] as const
/** The box of the intake in points: its lower left corner, then its upper right. */
const INTAKE = [0, 150, 195, 250] as const

const millNode = ({ name, at, sides }: (typeof MILL)[number]): string => node(name, { shape: 'box', pos: at.join(','), width: String(sides[0]), height: String(sides[1]) })
const [silo, hopper, ...others] = MILL.map(millNode)
/** The cluster of the intake with its two nodes, after what it says of itself. */
const intake = (...says: string[]): string => cluster('intake', 'Intake', ...says, silo, hopper)
const mill = (...more: string[]): string => digraph(...more, ...others, edge(['silo', 'hopper', 'kiln']))

/** Where a box of the file stands in the units of a drawing, y turned. */
const boxed = ([left, low, right, high]: readonly number[]): Stood => ({ x: ((left + right) / 2) * POINT, z: 0 - ((low + high) / 2) * POINT, width: (right - left) * POINT, depth: (high - low) * POINT })
const millStood: Stood[] = MILL.map(({ at, sides }) => ({ x: at[0] * POINT, z: -at[1] * POINT, width: sides[0] * INCH, depth: sides[1] * INCH }))
/** The middle of the outline round everything that stands. */
const middleOf = (all: readonly Stood[]): { x: number; z: number } => {
  const xs = all.flatMap((one) => [one.x - one.width / 2, one.x + one.width / 2])
  const zs = all.flatMap((one) => [one.z - one.depth / 2, one.z + one.depth / 2])
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}
const stoodOf = (shape: ReturnType<typeof shapesOf>[number]): Stood => ({ x: shape.position.x, z: shape.position.z, width: shape.size.width, depth: shape.size.depth })
const within = (inner: Stood, outer: Stood): boolean => Math.abs(inner.x - outer.x) + inner.width / 2 <= outer.width / 2 && Math.abs(inner.z - outer.z) + inner.depth / 2 <= outer.depth / 2
const zonesOf = (read: Diagram) => shapesOf(read).filter((shape) => shape.kind === 'zone')
const withoutRepair = (read: Diagram): boolean => {
  const written = JSON.parse(JSON.stringify(read.doc))
  const parsed = parseDocument(written)
  return parsed.repairs === 0 && JSON.stringify(parsed.doc) === JSON.stringify(written)
}

/** Two placed nodes of a workshop, 200 points apart and 120 points above one another. */
const lathe = node('lathe', { pos: '100,80' })
const saw = node('saw', { pos: '300,200' })
const ROOM = '0,0,500,400'

/** The box of one empty cluster beside one placed node as the reader hands it on, before the drawing is moved. Null: the cluster makes no zone. */
const zoneOf = (bb: string): Stood | null => {
  const zone = drawing(digraph(node('a', { pos: '0,0' }), subgraph('cluster_c', box(bb)))).placed?.shapes.find((shape) => shape.zone)
  return zone ? { x: zone.x, z: zone.z, width: zone.width, depth: zone.depth } : null
}

describe('a placed DOT file that holds clusters', () => {
  it('makes a zone of a cluster that says a box: under its title, at that box, y turned, round the middle of everything that stands', async () => {
    const read = await diagramOf(mill(intake(box(INTAKE.join(',')))))
    const shapes = shapesOf(read)
    const middle = middleOf([...millStood, boxed(INTAKE)])
    expect(shapes.map((shape) => `${shape.kind} ${shape.label}`)).toEqual([...MILL.map(({ name }) => `box ${name}`), 'zone Intake'])
    const zone = stoodOf(shapes[MILL.length])
    expect(zone.x).toBeCloseTo(boxed(INTAKE).x - middle.x, 3)
    expect(zone.z).toBeCloseTo(boxed(INTAKE).z - middle.z, 3)
    expect(zone.width).toBeCloseTo(boxed(INTAKE).width, 3)
    expect(zone.depth).toBeCloseTo(boxed(INTAKE).depth, 3)
    millStood.forEach((stood, at) => {
      expect(shapes[at].position.x).toBeCloseTo(stood.x - middle.x, 3)
      expect(shapes[at].position.z).toBeCloseTo(stood.z - middle.z, 3)
    })
    expect(shapes.slice(0, MILL.length).map((shape) => within(stoodOf(shape), zone))).toEqual([true, true, false, false, false])
    expect(read.laidOut).toBe(false)
    expect(read.leftOut).toEqual([])
    expect(read.counts).toEqual({ parts: 1, shapes: MILL.length + 1, connectors: 2 })
  })

  it('makes two zones of a cluster in a cluster that each say a box, the inner inside the outer', async () => {
    const read = await diagramOf(digraph(cluster('works', 'Works', box(ROOM), cluster('bay', 'Bay', box('20,20,200,150'), lathe), saw)))
    const [works, bay] = zonesOf(read)
    expect([works.label, bay.label]).toEqual(['Works', 'Bay'])
    expect(within(stoodOf(bay), stoodOf(works))).toBe(true)
    expect(read.leftOut).toEqual([])
    expect(read.counts.shapes).toBe(4)
  })

  it('makes a zone of a cluster that says a box inside a cluster that says none, and counts the outer one once', async () => {
    const read = await diagramOf(digraph(cluster('works', 'Works', cluster('bay', 'Bay', box('20,20,200,150'), lathe), saw)))
    const [first] = shapesOf(read)
    expect(zonesOf(read).map((zone) => zone.label)).toEqual(['Bay'])
    expect([first.label, within(stoodOf(first), stoodOf(zonesOf(read)[0]))]).toEqual(['lathe', true])
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
    expect(read.counts.shapes).toBe(3)
  })

  it.each([
    ['under a graph that says one', digraph(box(ROOM), cluster('bay', 'Bay', lathe), saw), []],
    ['under a graph that says one in a list', digraph(defaults('graph', { bb: ROOM }), cluster('bay', 'Bay', lathe), saw), []],
    ['under a cluster that says one', digraph(cluster('works', 'Works', box(ROOM), cluster('bay', 'Bay', lathe)), saw), ['Works']],
    ['inside plain braces that say one', digraph(`{ ${box(ROOM)} ${cluster('bay', 'Bay', lathe)} }`, saw), []],
    ['inside a subgraph that is no cluster and says one', digraph(subgraph('row', box(ROOM), cluster('bay', 'Bay', lathe)), saw), []],
  ])('makes no zone of a cluster that says no box of its own %s: its nodes stand at their places and it is counted once', async (_where, text, zones) => {
    const read = await diagramOf(text)
    const shapes = shapesOf(read)
    expect(zonesOf(read).map((zone) => zone.label)).toEqual(zones)
    expect(shapes.slice(0, 2).map((shape) => shape.label)).toEqual(['lathe', 'saw'])
    expect(shapes[1].position.x - shapes[0].position.x).toBeCloseTo(200 * POINT, 3)
    expect(shapes[1].position.z - shapes[0].position.z).toBeCloseTo(-120 * POINT, 3)
    expect(read.laidOut).toBe(false)
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
    expect(read.counts.shapes).toBe(2 + zones.length)
    expect(read.counts.shapes).toBe(shapes.length)
  })

  it.each([
    ['10,20,110,220', [10, 20, 110, 220]],
    [' 10 , 20 , 110 , 220 ', [10, 20, 110, 220]],
    ['-30,-40,+50,+60', [-30, -40, 50, 60]],
    ['-0,-0,1e2,2E2', [0, 0, 100, 200]],
    ['-50,-50,50,50', [-50, -50, 50, 50]],
    ['.5,1.,3.5,4', [0.5, 1, 3.5, 4]],
    ['-1e3,-1e3,-9e2,-9.5e2', [-1000, -1000, -900, -950]],
    [`0,0,${'0'.repeat(SIGNS - 1)}9,10`, [0, 0, 9, 10]],
    [`0,0,${IMPORT_LIMITS.mostSide / POINT},50`, [0, 0, IMPORT_LIMITS.mostSide / POINT, 50]],
  ])('reads the box %j', (bb, corners) => {
    const zone = zoneOf(bb)
    expect(zone).toEqual(boxed(corners))
    expect(Object.is(zone?.x, -0) || Object.is(zone?.z, -0)).toBe(false)
  })

  it.each([
    [''],
    ['10,20,110'],
    ['10,20,110,220,330'],
    ['10,20,110,220,'],
    ['left,low,right,high'],
    ['NaN,NaN,NaN,NaN'],
    ['0,0,Infinity,10'],
    ['0,0,1e309,10'],
    [`0,0,${'0'.repeat(SIGNS)}9,10`],
    [','.repeat(10_000)],
    ['10 20 110 220'],
    ['10,20;110,220'],
    ['0x10,0,0x80,90'],
    ['10,20,110,220!'],
  ])('does not read the box %j', (bb) => {
    expect(zoneOf(bb)).toBeNull()
  })

  it('keeps of a box no more signs than four numbers and the sign after each, however long it is', () => {
    const long = 'k'.repeat(1 << 20)
    const look: GraphLook = {}
    graphSays(look, 'bb', { is: 'id', text: ','.repeat(1 << 20), how: 'quoted' })
    expect(look.bb?.length).toBe(4 * (SIGNS + 1))
    expect(zoneOf(`10,20,110,220${long}`)).toBeNull()
    expect(zoneOf(`10,20,110,${'7'.repeat(1 << 20)}`)).toBeNull()
    // Four numbers of the most signs: a fifth after them is still seen, by its comma.
    const full = '0'.repeat(SIGNS - 3)
    const four = [100, 100, 300, 400].map((number) => full + number).join(',')
    expect(zoneOf(four)).toEqual(boxed([100, 100, 300, 400]))
    expect(zoneOf(`${four},5`)).toBeNull()
    expect(zoneOf(`${four}5`)).toBeNull()
    // A blank before them fills what is kept: the box reads. One sign more and the fourth number may go on past the cut.
    expect(zoneOf(` ${four}`)).toEqual(boxed([100, 100, 300, 400]))
    expect(zoneOf(`${four}  `)).toBeNull()
  })

  it.each([
    ['120 blanks and then four numbers', `${' '.repeat(120)}0,0,100,123456`],
    ['four numbers with 41 blanks behind each, and a fifth', `${[0, 0, 100, 100].map((number) => number + ' '.repeat(41)).join(',')},5`],
  ])('makes no zone of a box that is cut inside its fourth number, and counts its cluster once: %s', async (_what, bb) => {
    const read = await diagramOf(digraph(lathe, saw, cluster('bay', 'Bay', box(bb))))
    expect(shapesOf(read).map((shape) => shape.kind)).toEqual(['ellipse', 'ellipse'])
    expect(read).toMatchObject({ laidOut: false, leftOut: [{ kind: 'notRead', count: 1 }] })
  })

  it.each([
    ['turned inside out', '300,200,100,50'],
    ['of no width', '100,50,100,200'],
    ['of no height', '100,50,300,50'],
    ['with a side under the least side of a shape', `0,0,${(IMPORT_LIMITS.leastSide / POINT) * 0.9},50`],
    ['with a side over the most side of a shape', `0,0,${IMPORT_LIMITS.mostSide},50`],
    ['whose corners stand at the two ends of what a number says', '-8e307,-8e307,8e307,8e307'],
  ])('makes no zone of a box %s, and counts its cluster once', async (_what, bb) => {
    const read = await diagramOf(digraph(lathe, saw, cluster('bay', 'Bay', box(bb))))
    expect(shapesOf(read).map((shape) => shape.kind)).toEqual(['ellipse', 'ellipse'])
    expect(read.laidOut).toBe(false)
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
    expect(withoutRepair(read)).toBe(true)
  })

  it('lays out a graph whose cluster says a box far from everything: its zone stands as a laid graph has it, and the places are said as left out', async () => {
    const far = IMPORT_LIMITS.place * 4
    const text = digraph(lathe, cluster('bay', 'Bay', box(`${far},0,${far + 100},50`)))
    const read = await diagramOf(text)
    expect(read.doc.nodes).toEqual(laidOf(text).nodes)
    expect(zonesOf(read)).toHaveLength(1)
    expect(read).toMatchObject({ laidOut: true, leftOut: [{ kind: 'places', count: 1 }] })
    expect(withoutRepair(read)).toBe(true)
  })

  it('lays out a graph whose cluster says a box far from its nodes, which stood apart: no two of them on one spot', async () => {
    const read = await diagramOf(digraph(node('a', { pos: '50,50' }), node('b', { pos: '400,300' }), cluster('bay', 'Bay', box('50000000,50000000,50000100,50000100'))))
    const [a, b] = shapesOf(read).map(stoodOf)
    expect([a.x, a.z]).not.toEqual([b.x, b.z])
    expect(read).toMatchObject({ laidOut: true, leftOut: [{ kind: 'places', count: 1 }] })
    expect(withoutRepair(read)).toBe(true)
  })

  it('lays out the most clusters that are opened beside one node that stands at the far end of what a number says', async () => {
    const clusters = Array.from({ length: IMPORT_LIMITS.laidOfEach - 1 }, (_, at) => subgraph(`cluster_${at}`, box('10,10,90,90')))
    const read = await diagramOf(digraph(node('a', { pos: '8.9e307,-8.9e307' }), ...clusters))
    expect(read.counts.shapes).toBe(IMPORT_LIMITS.laidOfEach)
    expect(read).toMatchObject({ laidOut: true, leftOut: [{ kind: 'places', count: 1 }] })
    expect(withoutRepair(read)).toBe(true)
  })

  it('makes a zone of an empty cluster that says a box, and none of an empty one that says no box', async () => {
    const read = await diagramOf(digraph(lathe, subgraph('cluster_full', box('10,10,90,90')), 'subgraph cluster_bare { }'))
    expect(shapesOf(read).map((shape) => shape.kind)).toEqual(['ellipse', 'zone'])
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
    expect(read.counts.shapes).toBe(2)
  })

  it('opens the most clusters that are opened beside one placed node, each a zone at the one box', async () => {
    const clusters = Array.from({ length: IMPORT_LIMITS.laidOfEach - 1 }, (_, at) => subgraph(`cluster_${at}`, box('10,10,90,90')))
    const read = await diagramOf(digraph(node('a', { shape: 'box', pos: '50,50', width: '0.5', height: '0.5' }), ...clusters))
    const zones = zonesOf(read)
    expect(zones).toHaveLength(IMPORT_LIMITS.laidOfEach - 1)
    expect(new Set(zones.map((zone) => Object.values(stoodOf(zone)).join(' ')))).toEqual(new Set([`0 0 ${80 * POINT} ${80 * POINT}`]))
    expect(read.counts.shapes).toBe(IMPORT_LIMITS.laidOfEach)
    expect(read.leftOut).toEqual([])
    expect(withoutRepair(read)).toBe(true)
  })

  it('makes a zone of a cluster whose name and title are a key of an object, beside a key of that name', async () => {
    const read = await diagramOf(digraph(lathe, subgraph('cluster__proto__', 'label=__proto__;', '__proto__="1,2,3,4";', 'constructor=5;', box('10,10,90,90'))))
    expect(zonesOf(read).map((zone) => [zone.label, zone.size.width, zone.size.depth])).toEqual([['__proto__', 80 * POINT, 80 * POINT]])
    expect(read.leftOut).toEqual([])
  })

  it.each([
    ['placed', []],
    ['laid out', [node('loose')]],
  ])('keeps no word of a box in a %s diagram or in what it says was left out', async (_how, more) => {
    const read = await diagramOf(digraph(lathe, cluster('one', 'One', box('10,20,300,400plover')), cluster('two', 'Two', box('10,20,300,400,quince')), cluster('three', 'Three', box('zebra')), cluster('four', 'Four', box('10,20,300,400 xyzzy')), ...more))
    const written = JSON.stringify(read)
    for (const word of ['plover', 'quince', 'zebra', 'xyzzy']) expect(written).not.toContain(word)
    expect(zonesOf(read)).toHaveLength(more.length > 0 ? 4 : 0)
    expect(read.laidOut).toBe(more.length > 0)
  })

  it('lays the whole graph out as before where one visible node says no place, and reads no box into it', async () => {
    const text = mill(intake(box(INTAKE.join(','))), node('loose'))
    const read = await diagramOf(text)
    const laid = laidOf(text)
    expect(read.doc.nodes).toEqual(laid.nodes)
    expect(read.doc.edges).toEqual(laid.edges)
    expect(read.doc.nodes).toEqual((await diagramOf(mill(intake(), node('loose')))).doc.nodes)
    expect(read.laidOut).toBe(true)
    expect(read.leftOut).toEqual([{ kind: 'places', count: 1 }])
    expect(read.counts.shapes).toBe(MILL.length + 2)
  })

  it.each([
    ['clusters alone that say boxes', digraph(subgraph('cluster_a', box('0,0,100,100')), subgraph('cluster_b', box('200,0,300,100')))],
    ['clusters alone, with a box and without', digraph(subgraph('cluster_a', box('0,0,100,100')), 'subgraph cluster_b { }')],
    ['clusters whose every node is invisible', digraph(cluster('bay', 'Bay', box('0,0,100,100'), node('ghost', { pos: '50,50', style: 'invis' })))],
  ])('lays out as before a graph of %s: no node says a place there', async (_what, text) => {
    const read = await diagramOf(text)
    expect(read.doc.nodes).toEqual(laidOf(text).nodes)
    expect(shapesOf(read).length).toBeGreaterThan(0)
    expect(shapesOf(read).every((shape) => shape.kind === 'zone')).toBe(true)
    expect(read.laidOut).toBe(true)
  })

  it('makes the same diagram of the same file read twice, but for its id, and one that is valid as it is written', async () => {
    const text = mill(intake(box(INTAKE.join(','))))
    const [first, second] = [await diagramOf(text), await diagramOf(text)]
    expect({ ...second, doc: { ...second.doc, id: first.doc.id } }).toEqual(first)
    expect(withoutRepair(first)).toBe(true)
  })
})
