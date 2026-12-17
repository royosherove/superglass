import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { matchShapes } from '../model/shapeFilter'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'
import { itByTheClock, quickestOf, roomFor, steadyMs } from '../testing/time'
import { OpError } from './fields'
import { layoutDiagram } from './layout'
import { placeShapes, ROOM_WORK_AT_MOST, tooLong } from './layoutShapes'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { wideOverSmall } from './testing/yard'

// The walks of a drawing for one id or label are watched; the walk itself is the real one.
vi.mock('../model/shapeFilter', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/shapeFilter')>()
  return { ...real, matchShapes: vi.fn(real.matchShapes) }
})

/**
 * A drawing of so many shapes f0, f1, … in rows of 200, 300 apart. The first `joined` of them are a chain, each
 * handing work to the next: the check of a drawing reads every connector against every other, so a row that
 * times a whole operation joins only a few.
 */
function rows(count: number, joined: number): ArchDocument {
  const doc = createDocument('Rows')
  const first = createNode({ id: 'f0', layerId: doc.layers[0].id, x: 0, z: 0, label: 'F0' })
  for (let at = 0; at < count; at++) {
    doc.nodes[`f${at}`] = { ...structuredClone(first), id: `f${at}`, label: `F${at}`, position: { x: (at % 200) * 300, z: Math.floor(at / 200) * 300 } }
    if (at > 0 && at < joined) doc.edges[`g${at}`] = createEdge({ id: `g${at}`, source: `f${at - 1}`, target: `f${at}` })
  }
  return doc
}

const times = <T>(count: number, entry: T): T[] => Array.from({ length: count }, () => entry)

/** A zone of the first layer; `read` counts every reading of its place. */
function zoneRead(doc: ArchDocument, read: { places: number }, id: ID, x: number, z: number, width: number, depth = width): void {
  const made: NodeItem = createNode({ id, layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: id, size: { width, depth } })
  const position = { x, z }
  Object.defineProperty(made, 'position', {
    enumerable: true,
    get: () => {
      read.places++
      return position
    },
  })
  doc.nodes[id] = made
}

/**
 * The rows of so many loose shapes, and as many square zones of one width far from them, in rows of their own.
 * One more shape, `last`, stands in the first zone: the shapes are not all in one zone, so the block has no
 * place and the search for room goes to its last step. With `around`, one more zone lies around all of it: every
 * shape then stands in a zone at every step. `read` counts every reading of the place of a zone.
 */
function amongZones(count: number, width: number, around: boolean, read: { places: number }): ArchDocument {
  const doc = rows(count, 0)
  const inRow = Math.ceil(Math.sqrt(count))
  for (let at = 0; at < count; at++) zoneRead(doc, read, `z${at}`, 400_000 + (at % inRow) * (width + 100), 400_000 + Math.floor(at / inRow) * (width + 100), width)
  if (around) zoneRead(doc, read, 'around', 0, 0, 2_000_000)
  doc.nodes.last = createNode({ id: 'last', layerId: doc.layers[0].id, x: 400_000, z: 400_000, label: 'Last' })
  return doc
}

/**
 * The rows of so many loose shapes beside as many zones 2 wide and 100,000 deep, 4 apart: a zone is kept by its
 * longer side, so every shape is held against every one of them. One more shape, `last`, stands in the first.
 */
function amongThinZones(count: number, read: { places: number }): ArchDocument {
  const doc = rows(count, 0)
  for (let at = 0; at < count; at++) zoneRead(doc, read, `z${at}`, 31_002 + at * 4, 0, 2, 100_000)
  doc.nodes.last = createNode({ id: 'last', layerId: doc.layers[0].id, x: 31_002, z: 0, label: 'Last' })
  return doc
}

/**
 * The rows of so many loose shapes in as many zones one in another, each 2 smaller than the one around it: every
 * shape is held against every one of them. One more shape, `last`, stands outside them all.
 */
function inZonesInZones(count: number, read: { places: number }): ArchDocument {
  const doc = rows(count, 0)
  for (let at = 0; at < count; at++) zoneRead(doc, read, `z${at}`, 30_000, 0, 900_000 - 2 * at)
  doc.nodes.last = createNode({ id: 'last', layerId: doc.layers[0].id, x: 800_000, z: 800_000, label: 'Last' })
  return doc
}

/** What `run` answers, and how many cells of a net were asked meanwhile: every asking of a map by a key like "3,-2". */
function cellsAsked<T>(run: () => T): { answer: T; cells: number } {
  const get = Map.prototype.get
  let cells = 0
  Map.prototype.get = function (this: Map<unknown, unknown>, key: unknown): unknown {
    if (typeof key === 'string' && key.includes(',')) cells++
    return get.call(this, key)
  }
  try {
    return { answer: run(), cells }
  } finally {
    Map.prototype.get = get
  }
}

// The times are read on the processor's clock, as the least of several runs, and held against each other
// (src/testing/time.ts): no row waits on a clock for a bound.
describe('what a layout of some shapes costs', () => {
  it('in a drawing of 4,000 shapes, a layout of every layer moves all 4,000, and one label 10,000 times before another shape moves the one shape of that label', () => {
    const drawing = rows(4_000, 3)
    const moved = (fields: Record<string, unknown>): ID[] | undefined => applyOps(drawing, [{ op: 'layout', ...fields }]).results[0].ids
    expect(moved({ force: true })).toHaveLength(4_000)
    expect(moved({ shapes: [...times(10_000, ' f0 '), 'f1'] })).toEqual(['f0'])
  })

  itByTheClock('in a drawing of 4,000 shapes, a list of 2,000 shapes, one id 10,000 times and one label 10,000 times each take at most four times a layout of every layer', () => {
    const runs = 2
    const drawing = rows(4_000, 3)
    const half = Object.keys(drawing.nodes).slice(0, 2_000)
    const arranging = (fields: Record<string, unknown>): number => quickestOf(runs, () => void applyOps(drawing, [{ op: 'layout', ...fields }]), steadyMs)
    const everyLayer = arranging({ force: true })
    const thousands = arranging({ shapes: half })
    const oneId = arranging({ shapes: [...times(10_000, 'f0'), 'f1'] })
    const oneLabel = arranging({ shapes: [...times(10_000, ' f0 '), 'f1'] })
    const said = `${everyLayer.toFixed(0)} ms for every layer; ${thousands.toFixed(0)} ms for 2,000 shapes, ${oneId.toFixed(0)} ms for one id, ${oneLabel.toFixed(0)} ms for one label`
    expect(Math.max(thousands, oneId, oneLabel) / everyLayer, said).toBeLessThan(4)
  }, 120_000)

  it('a layout of 400 shapes named by their 400 labels walks the drawing for none of them, and arranges what the same list by ids arranges', () => {
    const drawing = rows(400, 0)
    const walks = vi.mocked(matchShapes)
    const byIds = applyOps(drawing, [{ op: 'layout', shapes: Object.keys(drawing.nodes) }])
    walks.mockClear()
    const byLabels = applyOps(drawing, [{ op: 'layout', shapes: Object.values(drawing.nodes).map((node) => node.label) }])
    expect(walks).not.toHaveBeenCalled()
    expect(byLabels.results[0]).toMatchObject({ say: 'Arranged 400 shapes.' })
    expect(byLabels).toEqual(byIds)
  })

  /** A drawing of 19,000 shapes in one chain, and the first 9,000 of them, which are asked to be placed beside the 10,000 that stay. */
  const besideThoseThatStay = (): { drawing: ArchDocument; asked: ID[]; movable: Set<ID> } => {
    const drawing = rows(19_000, 19_000)
    const asked = Object.keys(drawing.nodes).slice(0, 9_000)
    return { drawing, asked, movable: new Set(asked) }
  }

  it('in a drawing of 19,000 shapes, placing 9,000 of them beside the 10,000 that stay finds no room, and says so of all 9,000', () => {
    const { drawing, asked, movable } = besideThoseThatStay()
    // The block is tried in every place of the search: among the rows that stay there is no room for it.
    expect(placeShapes(drawing, { shapes: asked, movable, grid: drawing.settings.gridSize }).noRoom?.shapes).toBe(9_000)
  })

  itByTheClock('in a drawing of 19,000 shapes, placing 9,000 of them beside the 10,000 that stay takes at most twelve times what arranging those 9,000 alone takes', () => {
    const runs = 3
    const { drawing, asked, movable } = besideThoseThatStay()
    const alone = (): DiagramContent => {
      const copy: DiagramContent = { layers: drawing.layers, groundLayerId: drawing.groundLayerId, nodes: {}, edges: {}, views: [] }
      for (const id of asked) copy.nodes[id] = structuredClone(drawing.nodes[id])
      for (const edge of Object.values(drawing.edges)) if (movable.has(edge.source.nodeId) && movable.has(edge.target.nodeId)) copy.edges[edge.id] = structuredClone(edge)
      return copy
    }
    const placing = quickestOf(runs, () => void placeShapes(drawing, { shapes: asked, movable, grid: drawing.settings.gridSize }), steadyMs)
    const arranging = quickestOf(runs, () => void layoutDiagram(alone(), { layerIds: [drawing.layers[0].id], grid: drawing.settings.gridSize }), steadyMs)
    expect(placing / arranging, `${placing.toFixed(0)} ms for the placing, ${arranging.toFixed(0)} ms for the arrangement alone`).toBeLessThan(12)
  }, 120_000)

  // Held by a count and by no clock: how often the place of a zone is read while the shapes are placed.
  it('placing 2,400 shapes in a drawing of 2,400 zones reads the places of the zones under five times as often as placing 600 among 600: small zones, wide zones, and one zone around them all', () => {
    const drawings = [
      { zones: 'zones 200 wide', width: 200, around: false },
      { zones: 'zones 6,000 wide', width: 6_000, around: false },
      { zones: 'zones 200 wide in one zone around everything', width: 200, around: true },
    ]
    const said: string[] = []
    const growth = drawings.map(({ zones, width, around }) => {
      const [few, many] = [600, 2_400].map((count) => {
        const read = { places: 0 }
        const drawing = amongZones(count, width, around, read)
        const asked = Object.keys(drawing.nodes).filter((id) => drawing.nodes[id].kind !== 'zone')
        const placed = placeShapes(drawing, { shapes: asked, movable: new Set(asked), grid: drawing.settings.gridSize })
        // Every step of the search was tried: the shapes stand apart, and nothing is placed.
        expect(placed).toEqual({ nodes: {}, stayed: 0, noRoom: { shapes: count + 1, apart: true } })
        return read.places
      })
      said.push(`${zones}: their places are read ${few} times among 600 and ${many} times among 2,400`)
      return many / few
    })
    expect(Math.max(...growth), said.join('; ')).toBeLessThan(5)
  }, 300_000)
})

// Held by counts and by no clock: the search for room ends at its bound of work, whatever the size of the drawing.
describe('the search for room ends at its bound of work', () => {
  const placing = (drawing: ArchDocument, asked: ID[]) => placeShapes(drawing, { shapes: asked, movable: new Set(asked), grid: drawing.settings.gridSize })

  it.each([
    { zones: 'zones 2 wide and 100,000 deep', among: amongThinZones },
    { zones: 'zones one in another', among: inZonesInZones },
  ])('900 shapes and 900 $zones: nothing is placed, the places of the zones are read at most twice for each unit of the bound, and no more often with 1,800 of each', ({ among }) => {
    const [few, many] = [900, 1_800].map((count) => {
      const read = { places: 0 }
      const drawing = among(count, read)
      const asked = Object.keys(drawing.nodes).filter((id) => drawing.nodes[id].kind !== 'zone')
      expect(placing(drawing, asked)).toEqual({ nodes: {}, stayed: 0, tooLong: { shapes: count + 1 } })
      const places = read.places
      // What the sentence advises works: a tenth of the 900 shapes is under the bound.
      if (count === 900) expect(placing(drawing, asked.slice(0, 90)).tooLong).toBeUndefined()
      return places
    })
    // A shape held against a zone reads its place twice; making the nets reads it a few times a zone.
    expect(few).toBeLessThanOrEqual(2 * ROOM_WORK_AT_MOST + 10 * 900)
    expect(many / few, `their places are read ${few} times with 900 and ${many} times with 1,800`).toBeLessThan(1.1)
  }, roomFor(66))

  it('900 wide shapes that move over 900 small ones that stay: nothing is placed, at most one cell of the net is asked for each unit of the bound, and no more with 1,800 of each', () => {
    const [few, many] = [900, 1_800].map((count) => {
      const { drawing, wide } = wideOverSmall(count)
      const { answer, cells } = cellsAsked(() => placing(drawing, wide))
      expect(answer).toEqual({ nodes: {}, stayed: 0, tooLong: { shapes: count } })
      if (count === 900) expect(placing(drawing, wide.slice(0, 90)).tooLong).toBeUndefined()
      return cells
    })
    // Making the net asks at most 64 cells for each shape that stays.
    expect(few).toBeLessThanOrEqual(ROOM_WORK_AT_MOST + 64 * 900)
    expect(many / few, `cells are asked ${few} times with 900 and ${many} times with 1,800`).toBeLessThan(1.1)
  }, 60_000)
})

// Held by counts and by no clock: what the layouts of one batch do between them ends at one budget of work.
describe('the layouts of one batch share one budget of work', () => {
  // A layout of the 900 wide shapes ends its search at its bound: so many of them begin before the budget is used up.
  const begin = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / ROOM_WORK_AT_MOST)
  const { drawing, wide } = wideOverSmall(900)
  const layouts = (count: number): Array<Record<string, unknown>> => times(count, { op: 'layout', shapes: wide })
  const left = { op: 'layout', ids: [], say: 'Left the 900 shapes where they are.' }
  /** What refused the batch; nothing where it was carried out. */
  const refusal = (ops: unknown[], standing = drawing): unknown => {
    try {
      applyOps(standing, ops)
      return undefined
    } catch (error) {
      return error
    }
  }

  it('one layout more than the budget lets begin refuses the batch by one sentence behind its name, with its place in the list, and the drawing handed in is the same bytes', () => {
    const before = JSON.stringify(drawing)
    const refused = refusal(layouts(begin + 1))
    expect(refused).toBeInstanceOf(OpError)
    expect(refused).toMatchObject({ index: begin, op: 'layout', message: `ops[${begin}] (layout): ${TOO_MUCH_ARRANGING}` })
    expect(TOO_MUCH_ARRANGING).toBe('this batch asks for more arranging than one batch may do. Send the operations before this one as one batch, and the rest after it.')
    expect(JSON.stringify(drawing)).toBe(before)
  }, 60_000)

  it('what the sentence advises works: the operations before the layout refused are carried out as one batch, and the rest, sent after it, is refused at a later layout of the list or carried out', () => {
    const all = layouts(2 * begin + 1)
    const said = { index: begin, message: `ops[${begin}] (layout): ${TOO_MUCH_ARRANGING}` }
    expect(refusal(all)).toMatchObject(said)
    const first = applyOps(drawing, all.slice(0, begin))
    expect(first.results).toMatchObject(times(begin, left))
    // The rest still holds a layout more than one batch lets begin: it is refused in its turn, further down the list.
    expect(refusal(all.slice(begin), first.doc)).toMatchObject(said)
    const second = applyOps(first.doc, all.slice(begin, 2 * begin))
    expect(second.results).toMatchObject(times(begin, left))
    expect(applyOps(second.doc, all.slice(2 * begin)).results).toMatchObject([left])
  }, roomFor(27))

  it('a refused batch asks at most one cell of a net for each unit of the budget and of one search more, and a batch of twice the layouts asks no more', () => {
    const [few, many] = [begin + 1, 2 * (begin + 1)].map((count) => cellsAsked(() => refusal(layouts(count))).cells)
    // Making the net asks at most 64 cells for each shape that stays, in each layout that begins.
    expect(few).toBeLessThanOrEqual(BATCH_LAYOUT_WORK_AT_MOST + ROOM_WORK_AT_MOST + begin * 64 * 900)
    expect(many, `cells are asked ${few} times by ${begin + 1} layouts and ${many} times by ${2 * (begin + 1)}`).toBe(few)
  }, 60_000)

  it('the same layouts, each in a batch of its own, are all carried out, and a batch of one layout fewer is not refused: each says the sentence of its bound', () => {
    for (const one of layouts(begin + 1)) expect(applyOps(drawing, [one]).results).toMatchObject([left])
    const { results, warnings } = applyOps(drawing, layouts(begin))
    expect(results).toMatchObject(times(begin, left))
    expect(warnings).toEqual(expect.arrayContaining(Array.from({ length: begin }, (_, at) => `ops[${at}] (layout): ${tooLong(900)}`)))
  }, 60_000)
})
