import { describe, expect, it } from 'vitest'
import { laidSize } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import { DOT_LIMITS } from './limits'
import { box, cluster, defaults, digraph, edge, node } from './testing/file'
import { answerOf, diagramOf, shapesOf, type Diagram } from './testing/read'

/**
 * A DOT file that opens where it places its nodes and says a width or a height that is not kept: the shape stands
 * at the usual size, and it is counted once among the other things that were not read.
 */

const INCH = DOT_LIMITS.pointsAnInch * DOT_LIMITS.unitsAPoint
const NOT_READ = (count: number) => [{ kind: 'notRead', count }]
const PLACES_LEFT = [{ kind: 'places', count: 1 }]
/** Inches that make so many units of a drawing. */
const inches = (units: number): string => String(units / INCH)
const middlesOf = (read: Diagram): number[][] => shapesOf(read).map((shape) => [shape.position.x, shape.position.z])

const ACROSS = 40
/** Where a node stands on a grid, as a layout program writes it. */
const onGrid = (at: number): string => `${(at % ACROSS) * 200},${Math.floor(at / ACROSS) * 80}`
const vats = (count: number): string[] => Array.from({ length: count }, (_, at) => node(`vat${at}`, { pos: onGrid(at) }))

/** So many nodes with long names, in zones inside one another, are too wide to lay out. */
const CELLAR = 800
const FILE = 'brew.gv'
const KEPT_SIDES = { width: '1.5', height: '0.5' }
/** A graph that says every place, the last one far from the rest, and that is too wide to lay out. `sides`: what each node says of its sides. */
function cellar(sides: (at: number) => Record<string, string>): string {
  const casks = Array.from({ length: CELLAR }, (_, at) => node(`cask${at}`, { label: `fermenting-cellar-${at}-brewer`, pos: at === CELLAR - 1 ? '3000000,0' : onGrid(at), ...sides(at) }))
  const hall = (level: number, ...inside: string[]): string => cluster(`hall${level}`, `Hall ${level}`, box('-100,-100,8200,1600'), ...casks.filter((_, at) => at % 2 === level), ...inside)
  return digraph(hall(0, hall(1)), edge(Array.from({ length: CELLAR }, (_, at) => `cask${at}`)))
}

/** The places that the cellar holds at a bound where it opens as written: every cask and both halls. */
const HELD_IN_THE_CELLAR = CELLAR + 2

/** Two graphs that the app lays out, and what the reader answered of each before a side that is not kept was counted. */
const ANSWERED_BEFORE = ['laid out; graphs 1, shapes 3, connectors 2; left out: places 1; named "brew"', '3 shapes, their middles summed: 0 and 0; 2 connectors', 'the whole: 4c628791']
const LAID_AS_BEFORE = {
  loose: digraph(node('malt', { pos: '10,10', width: 'broad' }), node('hops', { pos: '200,10', height: '0' }), node('yeast'), edge(['malt', 'hops', 'yeast'])),
  far: digraph(node('malt', { pos: '10,10', width: 'broad' }), node('hops', { pos: '200,10', height: '0' }), node('yeast', { pos: '50000000,0' }), edge(['malt', 'hops', 'yeast'])),
}

describe('a DOT file that opens at its places and says a side that is not kept', () => {
  it('counts a shape once that says two such sides', async () => {
    const read = await diagramOf(digraph(node('kettle', { shape: 'box', pos: '1,2', width: 'broad', height: '-3' })))
    expect(read).toMatchObject({ laidOut: false, leftOut: NOT_READ(1) })
    expect(shapesOf(read)[0].size).toMatchObject(laidSize('box', 'kettle'))
  })

  it('counts each shape that says one, and not the shape beside them whose sides are kept', async () => {
    const read = await diagramOf(digraph(node('malt', { pos: '10,10', width: 'broad' }), node('hops', { pos: '200,10', width: '1', height: '1' }), node('yeast', { pos: '400,10', height: '0' })))
    expect(read).toMatchObject({ laidOut: false, leftOut: NOT_READ(2) })
  })

  it('counts every node that a default of nought reaches, and moves none of them', async () => {
    const count = IMPORT_LIMITS.ofEach
    const [plain, nought] = [await diagramOf(digraph(...vats(count))), await diagramOf(digraph(defaults('node', { width: '0' }), ...vats(count)))]
    expect([plain.laidOut, plain.leftOut]).toEqual([false, []])
    expect([nought.laidOut, nought.leftOut]).toEqual([false, NOT_READ(count)])
    expect(middlesOf(nought)).toEqual(middlesOf(plain))
    expect(nought.doc.nodes).toEqual(plain.doc.nodes)
  })

  it('counts a side that is said empty', async () => {
    const read = await diagramOf(digraph(node('kettle', { pos: '1,2', width: '' })))
    expect(read).toMatchObject({ laidOut: false, leftOut: NOT_READ(1) })
  })

  it('counts nothing for a point as Graphviz writes it', async () => {
    const read = await diagramOf(digraph(node('joint', { shape: 'point', pos: '50,50', width: '0.05', height: '0.05' }), node('kettle', { pos: '250,50' }), edge(['joint', 'kettle'])))
    expect(read).toMatchObject({ laidOut: false, leftOut: [] })
    expect(shapesOf(read)[0].size).toMatchObject({ width: 0.05 * INCH, depth: 0.05 * INCH })
  })

  it.each([
    ['just inside the least side', IMPORT_LIMITS.leastSide * 1.01, 0],
    ['just under the least side', IMPORT_LIMITS.leastSide * 0.99, 1],
    ['just inside the most side', IMPORT_LIMITS.mostSide * 0.99, 0],
    ['just over the most side', IMPORT_LIMITS.mostSide * 1.01, 1],
  ])('counts a side by the bounds of a shape: %s', async (_what, units, lost) => {
    const read = await diagramOf(digraph(node('kettle', { pos: '1,2', width: inches(units) })))
    expect(read).toMatchObject({ laidOut: false, leftOut: lost ? NOT_READ(lost) : [] })
    expect(shapesOf(read)[0].size.width).toBeCloseTo(lost ? laidSize('ellipse', 'kettle').width : units, 6)
  })

  it('counts no side of an invisible node: it is no shape', async () => {
    const read = await diagramOf(digraph(node('kettle', { pos: '1,2', width: '1', height: '1' }), node('ghost', { style: 'invis', pos: '90,2', width: 'broad', height: '0' })))
    expect(read).toMatchObject({ laidOut: false, leftOut: [{ kind: 'hidden', count: 1 }] })
  })

  it('counts a cluster with no box and a side that is not kept as one number', async () => {
    const read = await diagramOf(digraph(cluster('hall', 'Hall', node('mash', { pos: '90,90', width: 'broad' })), node('tap', { pos: '300,90' })))
    expect(read).toMatchObject({ laidOut: false, leftOut: NOT_READ(2) })
  })

  it('counts the sides of a graph that opens as written because it is too wide to lay out, beside the places that are held there', async () => {
    const lostAt = new Map([
      [3, { width: '1.5', height: '0' }],
      [4, { width: '', height: '0.5' }],
      [CELLAR - 1, { width: 'broad', height: '0.5' }],
    ])
    const [kept, lost] = [await diagramOf(cellar(() => KEPT_SIDES), FILE), await diagramOf(cellar((at) => lostAt.get(at) ?? KEPT_SIDES), FILE)]
    expect([kept.laidOut, lost.laidOut]).toEqual([false, false])
    expect(kept.leftOut).toEqual(NOT_READ(HELD_IN_THE_CELLAR))
    expect(lost.leftOut).toEqual(NOT_READ(HELD_IN_THE_CELLAR + lostAt.size))
    expect(middlesOf(lost)).toEqual(middlesOf(kept))
  })
})

describe('a DOT file that the app lays out and that says a side that is not kept', () => {
  it('lays out two nodes at one place, one with a width in words and one with none, and counts no side', async () => {
    const read = await diagramOf(digraph(node('malt', { pos: '5,5', width: 'broad' }), node('hops', { pos: '5,5' })))
    expect(read).toMatchObject({ laidOut: true, leftOut: PLACES_LEFT })
  })

  it.each([
    ['a node with no place beside nodes whose sides are not kept', LAID_AS_BEFORE.loose],
    ['a far node beside nodes whose sides are not kept', LAID_AS_BEFORE.far],
  ])('answers what it answered before for %s', async (_what, text) => {
    const read = await diagramOf(text, FILE)
    expect(read).toMatchObject({ laidOut: true, leftOut: PLACES_LEFT })
    expect(answerOf(read, true)).toEqual(ANSWERED_BEFORE)
  })
})
