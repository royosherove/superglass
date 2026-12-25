import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import type { SpotsTold } from './nextFreeSpot'
import { applyOps } from './ops'
import { freeSpotAsItStood } from './testing/spotAsItStood'
import { pairs, run, seededDrawing, TOUCHES_FOOTPRINTS } from './testing/spotDrawings'
import type { Op, SpotDrawing } from './testing/spotDrawings'

/** Of the searches of a batch: what they told, what the search as it stood would tell for the same shapes, how many searched, how many cells of the net were told, and how many places differ from that search. */
const told = vi.hoisted(() => ({ work: 0, cell: 0, asItStood: 0, searches: 0, apart: 0 }))

// Every search for a free spot is watched and asked of the search as it stood too; the search itself is the real one.
vi.mock('./nextFreeSpot', async (importOriginal) => {
  const real = await importOriginal<typeof import('./nextFreeSpot')>()
  const { toldAsItStood } = await import('./testing/spotToldAsItStood')
  const watched =
    (count: SpotsTold): SpotsTold =>
    (units, of) => {
      told.work += units
      if (of === 'cell') told.cell += units
      count(units, of)
    }
  const spotsOfALayer: typeof real.spotsOfALayer = (footprints, read) => {
    const stand = [...footprints]
    const spots = real.spotsOfALayer(footprints, watched(read))
    return {
      join: (footprint) => {
        stand.push(footprint)
        spots.join(footprint)
      },
      keeps: (now, count) => spots.keeps(now, watched(count)),
      next: (width, depth, grid, count) => {
        const stood = toldAsItStood(stand, width, depth, grid)
        const place = spots.next(width, depth, grid, watched(count))
        told.searches++
        told.asItStood += stood.told
        if (place.x !== stood.place.x || place.z !== stood.place.z) told.apart++
        return place
      },
    }
  }
  return { ...real, spotsOfALayer }
})

/** A size of its own for each number, none wider than a cell of the net. */
const ownSize = (nth: number): Op => ({ size: { width: 100 + (nth % 100), depth: 60 + Math.floor(nth / 100), height: 40 } })
const zone = (id: string, width: number, depth: number, x: number, z: number): Op => ({ op: 'addShape', id, kind: 'zone', label: id, size: { width, depth, height: 4 }, position: { x, z } })
/** Twenty zones as large as a file holds, down one column. */
const TWENTY_ZONES = Array.from({ length: 20 }, (_, nth) => zone(`yard${nth}`, 100_000, 100_000, 50_000, -950_000 + nth * 100_000))
const on = (ops: Op[]): ArchDocument => applyOps(createDocument('Forms'), ops).doc
const empty = (ops: Op[]): SpotDrawing => ({ doc: createDocument('Forms'), ops })

/** `count` shapes of one side on a lattice, laid into a drawing without an operation, and a small one at the least corner. */
function largeOnes(count: number, side: number, step: number): ArchDocument {
  const doc = createDocument('Large')
  const layerId = doc.groundLayerId
  const across = Math.ceil(Math.sqrt(count))
  doc.nodes.corner = { ...createNode({ kind: 'box', layerId, label: 'Corner', id: 'corner' }), position: { x: -400_000, z: -400_000 } }
  for (let nth = 0; nth < count; nth++) {
    const position = { x: -230_000 + (nth % across) * step + side / 2, z: -230_000 + Math.floor(nth / across) * step + side / 2 }
    doc.nodes[`old${nth}`] = { ...createNode({ kind: 'box', layerId, label: `L${nth}`, id: `old${nth}`, size: { width: side, depth: side, height: 40 } }), position }
  }
  return doc
}

/** Carries a batch out with the counts at nought before it; says the drawing. */
function carriedOut({ doc, ops }: SpotDrawing): ArchDocument {
  Object.assign(told, { work: 0, cell: 0, asItStood: 0, searches: 0, apart: 0 })
  return applyOps(doc, ops).doc
}

/**
 * The most that the searches of a batch may tell beside what the search as it stood tells: a quarter more for the
 * net, a cell for every 4,096 units, and the cells of one footprint a search.
 */
const atMost = (): number => (1 + 1 / 4 + 1 / 4_096) * told.asItStood + CELLS_OF_ONE * told.searches
/** The cells of the largest footprint that is laid into the net. */
const CELLS_OF_ONE = 16

/** `columns` by 16 shapes of 16 cells each, the first column first in their order: a new shape meets that column alone. */
function tiled(columns: number): ArchDocument {
  const doc = createDocument('Tiled')
  const layerId = doc.groundLayerId
  for (let nth = 0; nth < columns * 16; nth++) {
    const position = { x: -960_000 + Math.floor(nth / 16) * 1_600 + 750, z: -40_000 + (nth % 16) * 1_600 + 750 }
    doc.nodes[`old${nth}`] = { ...createNode({ kind: 'box', layerId, label: `T${nth}`, id: `old${nth}`, size: { width: 1_500, depth: 1_500, height: 40 } }), position }
  }
  return doc
}

/** 32 small shapes far away, the first in their order, then 32 of 16 cells each, one below the other over the first spots. */
function farThenOverTheSpots(): ArchDocument {
  const doc = createDocument('Over the spots')
  const layerId = doc.groundLayerId
  for (let nth = 0; nth < 32; nth++) doc.nodes[`far${nth}`] = { ...createNode({ kind: 'box', layerId, label: `F${nth}`, id: `far${nth}`, size: { width: 100, depth: 60, height: 40 } }), position: { x: 300_000 + nth * 300, z: 300_000 } }
  for (let nth = 0; nth < 32; nth++) doc.nodes[`over${nth}`] = { ...createNode({ kind: 'box', layerId, label: `O${nth}`, id: `over${nth}`, size: { width: 1_560, depth: 1_560, height: 40 } }), position: { x: 780, z: nth * 1_600 + 780 } }
  return doc
}

/** Batches that the search as it stood carries out within seconds. */
const FORMS: Record<string, () => SpotDrawing> = {
  '2,150 shapes, each of a size of its own, on an empty drawing': () => empty(run('a', 2_150, () => 0, ownSize)),
  '1,750 shapes, each turned after it came': () => empty(pairs('a', 1_750, (shape) => ({ op: 'updateShape', shape, rotation: 30 }))),
  '1,350 shapes, each copied after it came': () => empty(pairs('a', 1_350, (shape) => ({ op: 'copyShapes', shapes: [shape] }))),
  '1,700 shapes on a drawing of 2,000, a shape that stood taken away after each': () => ({ doc: on(run('old', 2_000)), ops: pairs('a', 1_700, TOUCHES_FOOTPRINTS.removal) }),
  '800 shapes on a drawing of 2,000, a zone laid around each and one that stood': () => ({ doc: on(run('old', 2_000)), ops: pairs('a', 800, TOUCHES_FOOTPRINTS['zone around it and another']) }),
  'a zone 3,000 by 2,000, then 2,100 shapes of sizes of their own': () => empty([zone('yard', 3_000, 2_000, 1_500, 1_000), ...run('a', 2_100, () => 0, ownSize)]),
  'a zone 100,000 square, then 1,100 shapes of sizes of their own': () => empty([zone('yard', 100_000, 100_000, 50_000, 50_000), ...run('a', 1_100, () => 0, ownSize)]),
  'twenty zones 100,000 square, then 13 shapes of 13 sizes': () => empty([...TWENTY_ZONES, ...run('a', 13, () => 0, ownSize)]),
  'twenty zones 100,000 square stand, then 20 shapes, each moved after it came': () => ({ doc: on(TWENTY_ZONES), ops: pairs('a', 20, (shape, nth) => ({ op: 'updateShape', shape, position: { x: 500_000 + nth * 230, z: -1_000 } })) }),
}

describe('a batch that the search as it stood carries out within seconds', () => {
  it.each(Object.keys(FORMS))('%s: carried out, every place that of the search as it stood, at most a quarter more than its work', (form) => {
    carriedOut(FORMS[form]())
    expect(told.apart).toBe(0)
    expect(told.work).toBeLessThanOrEqual(atMost())
  }, 240_000)

  it('19,000 shapes of 64 cells each stand, then 40 shapes, one that stood moved after each: they stand beside the net', () => {
    const doc = largeOnes(19_000, 3_100, 3_200)
    const moved = (nth: number): Op => ({ op: 'updateShape', shape: 'old0', position: { x: doc.nodes.old0.position.x + 1 + (nth % 50), z: doc.nodes.old0.position.z } })
    carriedOut({ doc, ops: pairs('a', 40, (_shape, nth) => moved(nth)) })
    expect(told.apart).toBe(0)
    expect(told.work).toBeLessThanOrEqual(atMost())
    // The cells told are those of the small shapes: none is laid for a large one.
    expect(told.cell).toBeLessThan(19_000)
  }, 240_000)

  it('4,800 shapes of 16 cells each stand, then 10 shapes, one that stood moved after each: the walk is short and next to nothing is laid', () => {
    const doc = tiled(300)
    const moved = (nth: number): Op => ({ op: 'updateShape', shape: 'old0', position: { x: doc.nodes.old0.position.x + 1 + nth, z: doc.nodes.old0.position.z } })
    carriedOut({ doc, ops: pairs('a', 10, (_shape, nth) => moved(nth)) })
    expect(told.apart).toBe(0)
    expect(told.work).toBeLessThanOrEqual(atMost())
    expect(told.cell).toBeLessThanOrEqual(CELLS_OF_ONE * told.searches + told.work / 4_096)
  }, 240_000)

  it('32 small shapes far away stand first, then 32 of 16 cells each over the spots, then 60 of sizes of their own: the walk settles every spot, the net is asked of none', () => {
    const stands = carriedOut({ doc: farThenOverTheSpots(), ops: run('a', 60, () => 0, ownSize) })
    expect(told.searches).toBe(60)
    expect(told.apart).toBe(0)
    expect(told.work).toBeLessThanOrEqual(atMost())
    // Fewer than 128 footprints stand: the cells told are those that were laid, at most the cells of one footprint for each that stands.
    expect(told.cell).toBeLessThanOrEqual(CELLS_OF_ONE * Object.keys(stands.nodes).length)
  })

  it('a drawing in memory that stands beyond every cell of the net: every place that of the search as it stood', () => {
    const doc = createDocument('Far')
    for (let nth = 0; nth < 40; nth++) {
      const position = { x: 2e12 + (nth % 7) * 410, z: Math.floor(nth / 7) * 330 + (nth % 3) * 50 }
      doc.nodes[`far${nth}`] = { ...createNode({ kind: 'box', layerId: doc.groundLayerId, label: `F${nth}`, id: `far${nth}` }), position }
    }
    carriedOut({ doc, ops: run('a', 30, (nth) => nth % 4) })
    expect(told.searches).toBe(30)
    expect(told.apart).toBe(0)
  })
})

describe('the count of the search as it stood', () => {
  it('walks to the place of the letter copy of that search, for each shape of 40 batches made from seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let doc = seededDrawing(seed).doc
      for (const op of seededDrawing(seed).ops) {
        const before = doc
        doc = carriedOut({ doc, ops: [op] })
        const node = op.op === 'addShape' && !op.position && !op.in ? doc.nodes[op.id as string] ?? Object.values(doc.diagrams ?? {}).map((inner) => inner.nodes[op.id as string]).find(Boolean) : undefined
        if (!node) continue
        const content = before.nodes === undefined || doc.nodes[node.id] ? before : Object.values(before.diagrams ?? {}).find((inner) => inner.layers.some((layer) => layer.id === node.layerId))!
        expect(node.position, `seed ${seed}, ${node.id}`).toEqual(freeSpotAsItStood(content, node, Math.max(1, before.settings.gridSize)))
        expect(told.apart, `seed ${seed}, ${node.id}`).toBe(0)
      }
    }
  })
})
