import { describe, expect, it } from 'vitest'
import { laidOut } from '../laid'
import { laidSize } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import type { Imported } from '../result'
import { parseDocument } from '../../model/validate'
import { importer } from './index'
import { DOT_LIMITS } from './limits'
import { nodeSays, type NodeLook } from './looks'
import { bytesOf, cluster, defaults, digraph, edge, node } from './testing/file'
import { leftOutOf, opened as drawing } from './testing/read'

/** A DOT file whose nodes say where they stand: the shapes of the diagram stand there, at the sizes of the file. */

type Opened = Extract<Imported, { doc: unknown }>

async function opened(text: string, name = 'yard.gv'): Promise<Opened> {
  const read = await importer.read(bytesOf(text), name)
  if ('refused' in read) throw new Error(`refused: ${read.refused.kind}`)
  return read
}

const POINT = DOT_LIMITS.unitsAPoint
const INCH = DOT_LIMITS.pointsAnInch * POINT

/** Five nodes of a yard, each with its middle in points and its sides in inches. */
const YARD = [
  { name: 'gate', at: [20, 310], sides: [1.5, 0.75] },
  { name: 'crane', at: [260, 310], sides: [1, 1] },
  { name: 'shed', at: [140.5, 190.25], sides: [2.25, 0.5] },
  { name: 'scale', at: [20, 40], sides: [0.75, 0.5] },
  { name: 'quay', at: [300, -12], sides: [3, 1.25] },
] as const
const yardNode = ({ name, at, sides }: (typeof YARD)[number]): string => node(name, { shape: 'box', pos: at.join(','), width: String(sides[0]), height: String(sides[1]) })
const yard = (...more: string[]): string => digraph(...YARD.map(yardNode), edge(['gate', 'shed', 'quay'], { label: 'haul', style: 'dashed' }), edge(['crane', 'shed']), ...more)

/** Where the yard stands in the units of a drawing, before it is moved round its middle. */
const stood = YARD.map(({ at, sides }) => ({ x: at[0] * POINT, z: -at[1] * POINT, width: sides[0] * INCH, depth: sides[1] * INCH }))
const least = (pick: (one: (typeof stood)[number]) => number): number => Math.min(...stood.map(pick))
const most = (pick: (one: (typeof stood)[number]) => number): number => Math.max(...stood.map(pick))
const middle = {
  x: (least((one) => one.x - one.width / 2) + most((one) => one.x + one.width / 2)) / 2,
  z: (least((one) => one.z - one.depth / 2) + most((one) => one.z + one.depth / 2)) / 2,
}

const shapesOf = (read: Opened) => Object.values(read.doc.nodes)
/** The diagram that the app lays out of the same text, as it does of a file that says no places. */
const laidOf = (text: string, name = 'yard.gv') => {
  const laid = laidOut(name, drawing(text).drawn)
  if ('refused' in laid) throw new Error('refused')
  return laid.doc
}
/** The first place that a text of one node reads, before the drawing is moved: null where the node is not placed. */
const placeOf = (pos: string): { x: number; z: number } | null => {
  const shape = drawing(digraph(node('a', { pos }))).placed?.shapes[0]
  return shape ? { x: shape.x, z: shape.z } : null
}
const SIGNS = DOT_LIMITS.numberSigns

describe('a DOT file whose nodes say where they stand', () => {
  it('puts each shape at the place of the file, y turned, round the middle of the whole drawing, and at the size of the file', async () => {
    const read = await opened(yard())
    const shapes = shapesOf(read)
    expect(shapes.map((shape) => shape.label)).toEqual(YARD.map(({ name }) => name))
    shapes.forEach((shape, at) => {
      expect(shape.position.x).toBeCloseTo(stood[at].x - middle.x, 3)
      expect(shape.position.z).toBeCloseTo(stood[at].z - middle.z, 3)
      expect(shape.size.width).toBeCloseTo(stood[at].width, 3)
      expect(shape.size.depth).toBeCloseTo(stood[at].depth, 3)
      expect(shape.kind).toBe('box')
    })
    expect(read.laidOut).toBe(false)
    expect(read.leftOut).toEqual([])
    expect(read.counts).toEqual({ parts: 1, shapes: 5, connectors: 3 })
  })

  it('draws the connectors between the same shapes with their labels, heads and dashes, as a laid graph does', async () => {
    const read = await opened(yard())
    const lines = (doc: Opened['doc']) => Object.values(doc.edges).map((line) => [line.source.nodeId, line.target.nodeId, line.label, line.style.arrowStart, line.style.arrowEnd, line.style.dash, line.routing])
    expect(lines(read.doc)).toEqual(lines(laidOf(yard())))
    expect(lines(read.doc)).toHaveLength(3)
  })

  it.each([
    ['a cluster with a node in it', cluster('bay', 'Bay', node('hoist', { pos: '90,90' }))],
    ['an empty cluster', 'subgraph cluster_bare { }'],
    ['one visible node that says no place', node('hoist')],
    ['one visible node whose place does not read', node('hoist', { pos: 'ninety,90' })],
  ])('lays the whole graph out as before where it holds %s, and says that the places were left out', async (_what, more) => {
    const read = await opened(yard(more))
    const laid = laidOf(yard(more))
    expect(read.doc.nodes).toEqual(laid.nodes)
    expect(read.doc.edges).toEqual(laid.edges)
    expect(read.laidOut).toBe(true)
    expect(read.leftOut).toContainEqual({ kind: 'places', count: 1 })
  })

  it('keeps the places where a node without one is invisible: it is left out and counted as before', async () => {
    const read = await opened(yard(node('ghost', { style: 'invis' })))
    expect(read.laidOut).toBe(false)
    expect(shapesOf(read)).toHaveLength(YARD.length)
    expect(read.leftOut).toEqual([{ kind: 'hidden', count: 1 }])
  })

  it.each([
    ['10,20', 10, 20],
    ['10,20!', 10, 20],
    ['10,20,30', 10, 20],
    ['10,20!,30', 10, 20],
    [' 10 , 20 ', 10, 20],
    ['-0,-0', 0, 0],
    ['+3.,.5', 3, 0.5],
    ['1e2,4E-1', 100, 0.4],
    ['-7.25,-8', -7.25, -8],
    ['8e307,1', 8e307, 1],
    [`${'1'.repeat(SIGNS)},${'2'.repeat(SIGNS)}!`, Number('1'.repeat(SIGNS)), Number('2'.repeat(SIGNS))],
  ])('reads the place %j', (pos, x, y) => {
    const place = placeOf(pos)
    expect(place).toEqual({ x: x * POINT, z: 0 - y * POINT })
    expect(Object.is(place?.x, -0) || Object.is(place?.z, -0)).toBe(false)
  })

  it.each([
    [''],
    ['7'],
    ['here,there'],
    ['NaN,NaN'],
    ['Infinity,1'],
    ['1,-Infinity'],
    ['1e309,1'],
    ['1e308,1'],
    ['1,1e308'],
    [`${'1'.repeat(SIGNS + 1)},2`],
    [`1,${'2'.repeat(SIGNS + 1)}`],
    [','.repeat(10_000)],
    ['1;2'],
    ['0x10,1'],
    ['1,2e'],
    ['1 2'],
    ['1,2 3'],
  ])('does not read the place %j', (pos) => {
    expect(placeOf(pos)).toBeNull()
  })

  it('keeps of a place no more signs than two numbers, their comma and the sign that ends them, however long it is', () => {
    const stretch = 2 * (SIGNS + 1)
    const long = 'k'.repeat(1 << 20)
    const look: NodeLook = {}
    for (const key of ['pos', 'width', 'height']) nodeSays(look, key, { is: 'id', text: `5,7!${long}`, how: 'quoted' })
    expect([look.pos?.length, look.width?.length, look.height?.length]).toEqual([stretch, SIGNS + 1, SIGNS + 1])
    expect(placeOf(`5,7!${long}`)).toEqual({ x: 5 * POINT, z: -7 * POINT })
    expect(placeOf(`5,7,${long}`)).toEqual({ x: 5 * POINT, z: -7 * POINT })
    // A comma or a sign that ends the second number past the stretch is never met.
    expect(placeOf(`${'5'.repeat(1 << 20)},7`)).toBeNull()
    expect(placeOf(`5,${'7'.repeat(1 << 20)}`)).toBeNull()
    expect(placeOf(`${' '.repeat(stretch)}5,7`)).toBeNull()
  })

  it.each([
    ['both sides', '2', '0.5', 2 * INCH, 0.5 * INCH],
    ['a width alone', '2', undefined, 2 * INCH, null],
    ['a height alone', undefined, '1.25', null, 1.25 * INCH],
    ['a width in words', 'wide', '1', null, INCH],
    ['nought and less', '0', '-1', null, null],
    ['a width under the least side', '0.001', '1', null, INCH],
    ['a width over the most side', String(IMPORT_LIMITS.mostSide), '1', null, INCH],
    ['sides that are not finite', '1e309', 'NaN', null, null],
    ['a width of a megabyte of digits', '7'.repeat(1 << 20), '1', null, INCH],
    ['a width of one sign more than is read', `${'0'.repeat(SIGNS)}1`, '1', null, INCH],
  ])('takes each side by itself: %s', async (_what, width, height, wide, deep) => {
    const label = 'Weighbridge\nnorth'
    const read = await opened(digraph(node('a', { shape: 'box', label: label.replace('\n', '\\n'), pos: '1,2', ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) })))
    const usual = laidSize('box', label)
    expect(shapesOf(read)[0].size).toMatchObject({ width: wide ?? usual.width, depth: deep ?? usual.depth })
    expect(read).toMatchObject({ laidOut: false, leftOut: [] })
  })

  it('does not grow a size of the file for a label that is longer than it', async () => {
    const read = await opened(digraph(node('a', { shape: 'box', label: 'A weighbridge with a long name that no small box holds', pos: '1,2', width: '0.75', height: '0.5' })))
    expect(shapesOf(read)[0].size).toMatchObject({ width: 0.75 * INCH, depth: 0.5 * INCH })
  })

  it('opens the most nodes that are opened at one place, each a shape there', async () => {
    const read = await opened(digraph(...Array.from({ length: IMPORT_LIMITS.ofEach }, (_, at) => node(`n${at}`, { pos: '33,44' }))))
    const shapes = shapesOf(read)
    expect(shapes).toHaveLength(IMPORT_LIMITS.ofEach)
    expect(new Set(shapes.map((shape) => `${shape.kind} ${shape.position.x} ${shape.position.z}`))).toEqual(new Set(['ellipse 0 0']))
    expect(read.laidOut).toBe(false)
  })

  it('places every node after a default place there, as the file says, and a node named as a key of an object', async () => {
    const read = await opened(digraph(defaults('node', { pos: '40,40', shape: 'box', width: '1', height: '1' }), node('a'), node('__proto__'), node('c', { pos: '140,40' })))
    expect(shapesOf(read).map((shape) => [shape.label, shape.position.x, shape.position.z])).toEqual([
      ['a', -50 * POINT, 0],
      ['__proto__', -50 * POINT, 0],
      ['c', 50 * POINT, 0],
    ])
    expect(read.laidOut).toBe(false)
  })

  it('makes no zone of a box that another shape lies on', async () => {
    const read = await opened(digraph(node('floor', { shape: 'box', pos: '100,100', width: '6', height: '4' }), node('desk', { shape: 'box', pos: '100,100', width: '1', height: '1' })))
    expect(shapesOf(read).map((shape) => shape.kind)).toEqual(['box', 'box'])
  })

  it('reads no place of an edge and counts none, and turns and counts no direction of a placed graph', async () => {
    const placed = (...more: string[]): string => digraph(...more, node('a', { pos: '0,0' }), node('b', { pos: '200,0' }), edge(['a', 'b'], { pos: 'e,173,0 27,0', lp: '100,8' }))
    const [plain, turned] = [await opened(placed()), await opened(placed('rankdir=RL;'))]
    expect(plain.leftOut).toEqual([])
    expect(turned.leftOut).toEqual([])
    expect(turned.doc.nodes).toEqual(plain.doc.nodes)
    expect(leftOutOf(drawing(digraph('rankdir=BT;', node('a', { pos: '0,0' }), node('b'))), 'notRead')).toBe(1)
  })

  it.each([
    ['placed', []],
    ['laid out', [node('loose')]],
  ])('keeps no word of a place or a size in a %s diagram or in what it says was left out', async (_how, more) => {
    const read = await opened(digraph(node('a', { pos: '12,34!,plover', width: '2zebra', height: 'xyzzy' }), node('b', { pos: '56,78,quince', width: '1', height: '1' }), ...more))
    const written = JSON.stringify(read)
    for (const word of ['plover', 'zebra', 'xyzzy', 'quince']) expect(written).not.toContain(word)
    expect(read.laidOut).toBe(more.length > 0)
  })

  it('makes the same diagram of the same file read twice, but for its id, and one that is valid as it is written', async () => {
    const [first, second] = [await opened(yard()), await opened(yard())]
    expect({ ...second, doc: { ...second.doc, id: first.doc.id } }).toEqual(first)
    const written = JSON.parse(JSON.stringify(first.doc))
    const read = parseDocument(written)
    expect([read.repairs, read.warnings, read.kept]).toEqual([0, [], []])
    expect(JSON.parse(JSON.stringify(read.doc))).toEqual(written)
  })

  it('holds places at the two ends of what a number can say within the bounds of a diagram, and counts them as not read', async () => {
    const read = await opened(digraph(node('a', { pos: '-8e307,8e307' }), node('b', { pos: '8e307,-8e307' }), node('c', { pos: '0,0' })))
    const written = JSON.parse(JSON.stringify(read.doc))
    expect(parseDocument(written).repairs).toBe(0)
    for (const shape of shapesOf(read)) expect(Math.max(Math.abs(shape.position.x), Math.abs(shape.position.z))).toBeLessThanOrEqual(IMPORT_LIMITS.place)
    expect(read.leftOut.map((one) => one.kind)).toEqual(['notRead'])
  })

  it('gives a plain name of a file the same name of the diagram whether its places are kept or not', async () => {
    const [kept, laid] = [await opened(yard(), 'yard plan.gv'), await opened(yard(node('loose')), 'yard plan.gv')]
    expect([kept.laidOut, laid.laidOut]).toEqual([false, true])
    expect([kept.doc.name, laid.doc.name]).toEqual(['yard plan', 'yard plan'])
  })
})
