import { describe, expect, it } from 'vitest'
import { laidSize } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import { parseDocument } from '../../model/validate'
import { DOT_LIMITS } from './limits'
import { nodeSays, type NodeLook } from './looks'
import { standOf } from './nodePlaces'
import { cluster, defaults, digraph, edge, node } from './testing/file'
import { diagramOf as opened, laidOf, leftOutOf, opened as drawing, shapesOf, type Diagram as Opened } from './testing/read'

/** A DOT file whose nodes say where they stand: the shapes of the diagram stand there, at the sizes of the file. */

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

/** The place that a `pos` reads as, by what is kept of it, before any drawing is made of it: null where it does not read. */
const placeOf = (pos: string): { x: number; z: number } | null => {
  const look: NodeLook = {}
  nodeSays(look, 'pos', { is: 'id', text: pos, how: 'quoted' })
  const stand = standOf(look)
  return stand && { x: stand.x, z: stand.z }
}
const SIGNS = DOT_LIMITS.numberSigns

/** The most signs of a place that are kept. */
const STRETCH = 2 * (SIGNS + 1) + 1
const blanks = (count: number): string => ' '.repeat(count)
/** The numbers 123 and 457 with noughts in front: as long as the longest number that is read, and one sign shorter. */
const [FULL_X, FULL_Y] = ['123', '457'].map((number) => number.padStart(SIGNS, '0'))
const [LONG_X, LONG_Y] = [FULL_X.slice(1), FULL_Y.slice(1)]
/** A third number, far longer than any that is read. */
const THIRD = '9'.repeat(500)

/** How many places the middles of the shapes take. */
const spotsOf = (read: Opened): number => new Set(shapesOf(read).map((shape) => `${shape.position.x} ${shape.position.z}`)).size
/** How a diagram came to stand: who laid it out, what it says was left out, and how many repairs it needs as it is written. */
const stoodBy = (read: Opened) => ({ laidOut: read.laidOut, leftOut: read.leftOut, repairs: parseDocument(JSON.parse(JSON.stringify(read.doc))).repairs })
/** A graph that the app laid out, that says that the places of its file were left out, and that is valid as it is written. */
const LAID_AND_SAID = { laidOut: true, leftOut: [{ kind: 'places', count: 1 }], repairs: 0 }
/** Points of a file from the middle of a drawing to its bound. */
const REACH = IMPORT_LIMITS.place / POINT
/** A node of one inch each way at a place in points. */
const inchAt = ([x, y]: readonly (number | string)[], at: number): string => node(`p${at}`, { pos: `${x},${y}`, width: '1', height: '1' })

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
    ['a cluster with a node in it', cluster('bay', 'Bay', node('hoist', { pos: '90,90' })), 1],
    ['an empty cluster', 'subgraph cluster_bare { }', 0],
  ])('keeps the places where the graph holds %s that says no box: no zone is made of it, and it is counted once', async (_what, more, inIt) => {
    const read = await opened(yard(more))
    expect(read.laidOut).toBe(false)
    expect(shapesOf(read).map((shape) => shape.kind)).toEqual(Array.from({ length: YARD.length + inIt }, () => 'box').fill('ellipse', YARD.length))
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
    expect(read.counts.shapes).toBe(YARD.length + inIt)
  })

  it.each([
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

  it.each([
    ['61 blanks before both numbers', `${blanks(61)}1,2345`],
    ['61 blanks before the comma', `1${blanks(61)},2345`],
    ['61 blanks behind the comma', `1,${blanks(61)}2345`],
  ])('reads a place of as many signs as are kept to the numbers that its file writes: %s', (_what, pos) => {
    expect(pos).toHaveLength(STRETCH)
    expect(placeOf(pos)).toEqual({ x: 1 * POINT, z: -2345 * POINT })
  })

  it.each([
    ['62 blanks before both numbers', `${blanks(62)}1,2345`],
    ['62 blanks before the comma', `1${blanks(62)},2345`],
    ['62 blanks behind the comma', `1,${blanks(62)}2345`],
    ['two numbers of the most signs, a blank before each, and a third number', ` ${FULL_X}, ${FULL_Y},7`],
  ])('reads no number from a place that is cut inside its second number: %s', (_what, pos) => {
    expect(placeOf(pos)).toBeNull()
  })

  it('lays out a graph that holds a place that is cut inside a number, and says that the places were left out', async () => {
    const read = await opened(digraph(node('a', { pos: `${blanks(62)}1,2345` }), node('b', { pos: '0,0' })))
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
  })

  it.each([
    ['two numbers of the most signs', `${FULL_X},${FULL_Y}`],
    ['two numbers of the most signs and a mark', `${FULL_X},${FULL_Y}!`],
    ['two numbers of the most signs and a third number', `${FULL_X},${FULL_Y},${THIRD}`],
    ['two numbers of the most signs with a blank before each', ` ${FULL_X}, ${FULL_Y}`],
    ['a blank, two numbers of the most signs and a comma right behind them', ` ${FULL_X},${FULL_Y},`],
    ['a blank, two numbers of the most signs and a mark right behind them', ` ${FULL_X},${FULL_Y}!`],
    ['a blank, two numbers of the most signs and a third number', ` ${FULL_X},${FULL_Y},${THIRD}`],
    ['two numbers of one sign less with a blank before each', ` ${LONG_X}, ${LONG_Y}`],
    ['two numbers of one sign less with a blank before each, and a mark', ` ${LONG_X}, ${LONG_Y}!`],
    ['two numbers of one sign less with a blank before each, and a third number', ` ${LONG_X}, ${LONG_Y},${THIRD}`],
    ['two numbers of one sign less and a third number, 70 signs', `${LONG_X},${LONG_Y},987654`],
  ])('reads a long place to the numbers that its file writes: %s', (_what, pos) => {
    expect(placeOf(pos)).toEqual({ x: 123 * POINT, z: -457 * POINT })
  })

  it('reads a place with blanks behind its second number where the whole value is kept, and not where it is one sign longer', () => {
    expect(placeOf(`5,7${blanks(STRETCH - 3)}`)).toEqual({ x: 5 * POINT, z: -7 * POINT })
    expect(placeOf(`5,7${blanks(STRETCH - 2)}`)).toBeNull()
  })

  it('keeps of a place no more signs than two numbers, their comma, the sign that ends them and one sign more, however long it is', () => {
    const long = 'k'.repeat(1 << 20)
    const look: NodeLook = {}
    for (const key of ['pos', 'width', 'height']) nodeSays(look, key, { is: 'id', text: ','.repeat(1 << 20), how: 'quoted' })
    expect([look.pos?.length, look.width?.length, look.height?.length]).toEqual([STRETCH, SIGNS + 1, SIGNS + 1])
    expect(placeOf(`5,7!${long}`)).toEqual({ x: 5 * POINT, z: -7 * POINT })
    expect(placeOf(`5,7,${long}`)).toEqual({ x: 5 * POINT, z: -7 * POINT })
    // A comma or a sign that ends the second number past the stretch is never met.
    expect(placeOf(`${'5'.repeat(1 << 20)},7`)).toBeNull()
    expect(placeOf(`5,${'7'.repeat(1 << 20)}`)).toBeNull()
    expect(placeOf(`${' '.repeat(STRETCH)}5,7`)).toBeNull()
  })

  it.each([
    ['both sides', '2', '0.5', 2 * INCH, 0.5 * INCH, 0],
    ['a width alone', '2', undefined, 2 * INCH, null, 0],
    ['a height alone', undefined, '1.25', null, 1.25 * INCH, 0],
    ['a width in words', 'wide', '1', null, INCH, 1],
    ['nought and less', '0', '-1', null, null, 1],
    ['a width under the least side', '0.001', '1', null, INCH, 1],
    ['a width over the most side', String(IMPORT_LIMITS.mostSide), '1', null, INCH, 1],
    ['sides that are not finite', '1e309', 'NaN', null, null, 1],
    ['a width of a megabyte of digits', '7'.repeat(1 << 20), '1', null, INCH, 1],
    ['a width of one sign more than is read', `${'0'.repeat(SIGNS)}1`, '1', null, INCH, 1],
    ['a width behind blanks that is kept whole', `${blanks(SIGNS - 3)}12.5`, '1', 12.5 * INCH, INCH, 0],
    ['a width before blanks that is kept whole', `12.5${blanks(SIGNS - 3)}`, '1', 12.5 * INCH, INCH, 0],
    ['a width behind 30 blanks, which is cut inside its number', `${blanks(30)}12.5`, '1', null, INCH, 1],
    ['a height behind 30 blanks, which is cut inside its number', '1', `${blanks(30)}12.5`, INCH, null, 1],
  ])('takes each side by itself, and counts once a shape that says a side that is not kept: %s', async (_what, width, height, wide, deep, lost) => {
    const label = 'Weighbridge\nnorth'
    const read = await opened(digraph(node('a', { shape: 'box', label: label.replace('\n', '\\n'), pos: '1,2', ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) })))
    const usual = laidSize('box', label)
    expect(shapesOf(read)[0].size).toMatchObject({ width: wide ?? usual.width, depth: deep ?? usual.depth })
    expect(read).toMatchObject({ laidOut: false, leftOut: lost ? [{ kind: 'notRead', count: lost }] : [] })
  })

  it('does not grow a size of the file for a label that is longer than it', async () => {
    const read = await opened(digraph(node('a', { shape: 'box', label: 'A weighbridge with a long name that no small box holds', pos: '1,2', width: '0.75', height: '0.5' })))
    expect(shapesOf(read)[0].size).toMatchObject({ width: 0.75 * INCH, depth: 0.5 * INCH })
  })

  it('lays out the most nodes that are opened where each says the one place: every shape at a place of its own, and the places said as left out', async () => {
    const read = await opened(digraph(...Array.from({ length: IMPORT_LIMITS.ofEach }, (_, at) => node(`n${at}`, { pos: '33,44' }))))
    expect(spotsOf(read)).toBe(IMPORT_LIMITS.ofEach)
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
  })

  it.each([
    ['two nodes', { pos: '5,5' }, 2],
    ['two nodes of the same said sides', { pos: '5,5', width: '2', height: '1' }, 2],
    ['a thousand nodes', { pos: '5,5' }, 1000],
  ])('lays out a graph whose default place is the place of all its nodes, %s: as many shapes as nodes, no two at one middle', async (_what, says, count) => {
    const read = await opened(digraph(defaults('node', says), ...Array.from({ length: count }, (_, at) => node(`p${at}`))))
    expect(spotsOf(read)).toBe(count)
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
  })

  it.each([
    ['one node far from the rest', [[0, 0], [200, 0], [200, 100], [50000000, 0]]],
    ['one node alone at the far end of what a number says', [['8.9e307', '-8.9e307']]],
    ['three close nodes far off', [['8.9e307', 0], ['8.9e307', 100], ['8.9e307', 200]]],
    ['two nodes whose middles would stand one unit past the bound', [[-REACH - 1 / POINT, 0], [REACH + 1 / POINT, 0]]],
  ])('lays out a graph that cannot stand inside the bounds as its file places it, %s: every shape at a place of its own', async (_what, places) => {
    const read = await opened(digraph(...places.map(inchAt)))
    expect(spotsOf(read)).toBe(places.length)
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
  })

  it.each([
    ['two nodes whose middles stand at the bound: a drawing two million units wide from middle to middle', [[-REACH, 0], [REACH, 0]]],
    ['two nodes whose middles stand one unit inside the bound', [[-REACH + 1 / POINT, 0], [REACH - 1 / POINT, 0]]],
    ['a drawing as wide and as deep as the bounds that lies far off whole', [[3 * REACH, 7 * REACH], [5 * REACH, 7 * REACH], [4 * REACH, 9 * REACH]]],
  ])('holds no shape of a placed graph at a bound, %s: each middle is the place of the file less the middle of the outline', async (_what, places) => {
    const read = await opened(digraph(...places.map(inchAt)))
    // Every node has the same sides, so the middle of the outline is the middle between the outermost middles.
    const between = (all: number[]): number => (Math.min(...all) + Math.max(...all)) / 2
    const [xs, zs] = [places.map(([x]) => x * POINT), places.map(([, y]) => 0 - y * POINT)]
    expect(shapesOf(read).map((shape) => [shape.position.x, shape.position.z])).toEqual(places.map((_, at) => [xs[at] - between(xs), zs[at] - between(zs)]))
    expect(stoodBy(read)).toEqual({ laidOut: false, leftOut: [], repairs: 0 })
  })

  it('lays out the most nodes that are opened where one of them stands far from the rest', async () => {
    const near = Array.from({ length: IMPORT_LIMITS.ofEach - 1 }, (_, at) => node(`n${at}`, { pos: `${(at % 30) * 100},${Math.floor(at / 30) * 100}` }))
    const read = await opened(digraph(...near, node('far', { pos: '50000000,0' })))
    expect(spotsOf(read)).toBe(IMPORT_LIMITS.ofEach)
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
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

  it('lays out a graph whose places lie at the two ends of what a number can say: every shape at a place of its own, and the places said as left out', async () => {
    const read = await opened(digraph(node('a', { pos: '-8e307,8e307' }), node('b', { pos: '8e307,-8e307' }), node('c', { pos: '0,0' })))
    expect(spotsOf(read)).toBe(3)
    expect(stoodBy(read)).toEqual(LAID_AND_SAID)
  })

  it('gives a plain name of a file the same name of the diagram whether its places are kept or not', async () => {
    const [kept, laid] = [await opened(yard(), 'yard plan.gv'), await opened(yard(node('loose')), 'yard plan.gv')]
    expect([kept.laidOut, laid.laidOut]).toEqual([false, true])
    expect([kept.doc.name, laid.doc.name]).toEqual(['yard plan', 'yard plan'])
  })
})
