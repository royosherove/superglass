import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import type { SpotsTold } from './nextFreeSpot'
import { OpError } from './fields'
import { applyOps, CARD_BY_ITS_ID, MAX_OPS, OP_NAMES, SPOT_WORK_AT_MOST, TOO_MUCH_SEARCHING, TOO_MUCH_SEARCHING_FOR_ONE, TOO_MUCH_SEARCHING_TO_LEAVE, TOO_MUCH_WORK } from './ops'
import { LEAVES_FOOTPRINTS, TOUCHES_FOOTPRINTS, noPlace, pairs, run, twelveMoreEverywhere } from './testing/spotDrawings'
import type { Op } from './testing/spotDrawings'

/** What the searches for a free spot told since it was last set to nought, how many nets of footprints were made, the work past which the row itself ends a search, and how many times the batch hears each unit. */
const told = vi.hoisted(() => ({ footprint: 0, spot: 0, cell: 0, rectangle: 0, nets: 0, endsPast: Infinity, times: 1 }))
const work = (): number => told.footprint + told.spot + told.cell + told.rectangle

// Every search for a free spot is watched; the search itself is the real one.
vi.mock('./nextFreeSpot', async (importOriginal) => {
  const real = await importOriginal<typeof import('./nextFreeSpot')>()
  const watched =
    (count: SpotsTold): SpotsTold =>
    (units, of) => {
      told[of] += units
      if (told.footprint + told.spot + told.cell + told.rectangle > told.endsPast) throw new Error('a search told more work than its row lets it')
      count(units * told.times, of)
    }
  const spotsOfALayer: typeof real.spotsOfALayer = (footprints, read) => {
    told.nets++
    const spots = real.spotsOfALayer(footprints, watched(read))
    return { ...spots, next: (width, depth, grid, count) => spots.next(width, depth, grid, watched(count)), keeps: (now, count) => spots.keeps(now, watched(count)) }
  }
  return { ...real, spotsOfALayer }
})

/** `count` shapes that stand in rows of five, laid into a drawing without an operation; in one zone around them all where `zoned`. */
function standing(count: number, zoned = false): ArchDocument {
  const doc = createDocument('Standing')
  const layerId = doc.groundLayerId
  const rows = Math.ceil(count / 5)
  if (zoned) doc.nodes.yard = { ...createNode({ kind: 'zone', layerId, label: 'Yard', id: 'yard', size: { width: 1_300, depth: rows * 140 + 200, height: 4 } }), position: { x: 440, z: (rows * 140) / 2 - 20 } }
  for (let nth = 0; nth < count; nth++) doc.nodes[`s${nth}`] = { ...createNode({ kind: 'box', layerId, label: `S${nth}`, id: `s${nth}` }), position: { x: (nth % 5) * 220, z: Math.floor(nth / 5) * 140 } }
  return doc
}

/** A size of its own for each number: no two shapes of a run share a lattice of spots. */
const ownSize = (nth: number): Op => ({ size: { width: 100 + 2 * nth, depth: 60 + (nth % 97), height: 40 } })
/** Forty sizes in turn. */
const oneOfForty = (nth: number): Op => ({ size: { width: 100 + 20 * (nth % 40), depth: 60 + 10 * (nth % 40), height: 40 } })

/** `count` shapes with no place, each followed by a connector to it from a shape that stands. */
const paired = (count: number): Op[] => pairs('a', count, (shape) => ({ op: 'connect', from: 's0', to: shape }))

/** Carries a batch out with the count at nought before it, in Basic where the row says so. */
function carriedOut(doc: ArchDocument, ops: Op[], endsPast = Infinity, basic = false): ArchDocument {
  Object.assign(told, { footprint: 0, spot: 0, cell: 0, rectangle: 0, nets: 0, endsPast })
  return applyOps(doc, ops, basic ? { interface: 'basic' } : undefined).doc
}

/** The refusal of a batch: the operation that was refused and its sentence. */
function refusal(doc: ArchDocument, ops: Op[]): { index: number; message: string } {
  try {
    carriedOut(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message.slice(error.message.indexOf('): ') + 3) }
    throw error
  }
  throw new Error('the batch was carried out')
}

describe('what the search for a free spot costs', () => {
  beforeEach(() => {
    told.endsPast = Infinity
  })

  it.each([2_000, 10_000])('%i shapes of one size on an empty drawing tell at most 3 spots and 350 rectangles a shape', (count) => {
    carriedOut(createDocument(), run('a', count), 360 * count)
    expect(told.spot).toBeLessThanOrEqual(3 * count)
    expect(told.rectangle).toBeLessThanOrEqual(350 * count)
  })

  it.each([2_000, 10_000])('%i shapes, every seventh of another size, tell under 4 spots and 440 rectangles a shape on the average', (count) => {
    carriedOut(createDocument(), run('a', count, (nth) => (nth % 7 === 6 ? 1 : 0)), 450 * count)
    expect(told.spot).toBeLessThan(4 * count)
    expect(told.rectangle).toBeLessThan(440 * count)
  })

  it.each([2_000, 10_000])('%i shapes of forty sizes in turn tell under 60 spots and 6,800 rectangles a shape on the average', (count) => {
    carriedOut(createDocument(), run('a', count, () => 0, oneOfForty), 7_000 * count)
    expect(told.spot).toBeLessThan(60 * count)
    expect(told.rectangle).toBeLessThan(6_800 * count)
  })

  it('one shape on a drawing of 2,000 is held against the footprints in their order: no more rectangles than the walk alone holds', () => {
    carriedOut(standing(2_000), run('a', 1), 2_100_000)
    expect(told.spot).toBeGreaterThan(2_000)
    // The spot of the nth shape that stands meets that shape as the nth footprint, and the free one all 2,000.
    expect(told.rectangle).toBeLessThanOrEqual((2_000 * 2_001) / 2 + 2_000)
  })

  it('a run of 2,000 shapes on a drawing of 2,000 reads each footprint that stood once', () => {
    carriedOut(standing(2_000), run('a', 2_000), 4_000_000)
    expect(told.footprint).toBe(2_000)
  })

  it('2,000 shapes, each followed by a connector to it, read each footprint that stood once and tell at most 3 spots a shape', () => {
    carriedOut(standing(5), paired(2_000), 700_000)
    expect(told.footprint).toBe(5)
    expect(told.spot).toBeLessThanOrEqual(3 * 2_000)
  })

  it.each(Object.keys(LEAVES_FOOTPRINTS))('2,000 shapes, each followed by a %s: one net, and each search after the first reads once the footprints that stand', (kind) => {
    expect(Object.keys(carriedOut(createDocument('Pairs'), pairs('a', 2_000, LEAVES_FOOTPRINTS[kind]), 2_700_000).nodes)).toHaveLength(2_000)
    expect(told.nets).toBe(1)
    expect(told.footprint).toBe((1_999 * 2_000) / 2)
    expect(told.spot).toBeLessThanOrEqual(3 * 2_000)
  })

  it.each(Object.keys(TOUCHES_FOOTPRINTS))('500 shapes on a drawing of 500, each followed by a %s: the net is made anew for each shape', (kind) => {
    carriedOut(applyOps(createDocument('Stands'), run('old', 500)).doc, pairs('a', 500, TOUCHES_FOOTPRINTS[kind]))
    expect(told.nets).toBe(500)
  })

  it('a run on two layers and in two diagrams reads the footprints of each layer once', () => {
    const doc = applyOps(standing(40), [{ op: 'addLayer', id: 'l2', name: 'Second' }, { op: 'createSubDiagram', shape: 's0', name: 'Inside' }, noPlace('deep', 0, { diagram: 'Inside' })]).doc
    carriedOut(doc, run('a', 30, () => 0, (nth) => [{}, { layer: 'l2' }, { diagram: 'Inside' }][nth % 3]))
    expect(told.footprint).toBe(40 + 0 + 1)
  })
})

describe('the bound of the searches for a free spot of one batch', () => {
  const SEARCHING = 'this batch asks for more searching for free spots than one batch may do. Give the shapes a "position", or send the operations before this one as one batch and the rest after it.'
  const FOR_ONE = 'looking for a free spot for this shape asks for more searching than one batch may do. Give the shape a "position".'
  const TO_LEAVE = 'taking these shapes out of their zone asks for more searching for free spots than one batch may do. Name fewer shapes at a time.'
  /** The work at which these rows meet the bound: the batch hears each unit so many times that it does. */
  const MET_AT = 20_000_000

  beforeEach(() => {
    told.times = SPOT_WORK_AT_MOST / MET_AT
  })
  afterEach(() => {
    told.times = 1
  })

  it('each sentence is the one that is said, on one line and under 260 letters', () => {
    expect([TOO_MUCH_SEARCHING, TOO_MUCH_SEARCHING_FOR_ONE, TOO_MUCH_SEARCHING_TO_LEAVE]).toEqual([SEARCHING, FOR_ONE, TO_LEAVE])
    for (const sentence of [SEARCHING, FOR_ONE, TO_LEAVE]) {
      expect(sentence).not.toMatch(/\n/)
      expect(sentence.length).toBeLessThan(260)
    }
  })

  it('the sentence of the work of one batch is the one that is said, on one line and under 260 letters after the longest head of an operation', () => {
    expect(TOO_MUCH_WORK).toBe('this batch asks for more work than one batch may do. Send the operations before this one as one batch, and the rest after it.')
    expect(CARD_BY_ITS_ID).toBe('A picture that the drawing holds already can be sent by its id.')
    expect(TOO_MUCH_WORK).not.toMatch(/\n/)
    const longestHead = Math.max(...OP_NAMES.map((name) => `ops[${MAX_OPS - 1}] (${name}): `.length))
    expect(longestHead + `${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}`.length).toBeLessThan(260)
  })

  it('a batch whose shapes each have a size of their own is refused where it passes the bound, the drawing stays as it was, and its two halves are carried out', () => {
    const doc = standing(2_000)
    const stood = JSON.stringify(doc)
    const { index, message } = refusal(doc, run('a', 400, () => 0, ownSize))
    expect(message).toBe(SEARCHING)
    expect(index).toBeGreaterThan(1)
    expect(JSON.stringify(doc)).toBe(stood)
    // The batch cut at the operation that was refused: the shapes before it, then three after it.
    const after = 3
    const ops = run('a', index + after, () => 0, ownSize)
    const half = carriedOut(doc, ops.slice(0, index))
    expect(work()).toBeLessThanOrEqual(MET_AT)
    expect(Object.keys(carriedOut(half, ops.slice(index)).nodes)).toHaveLength(2_000 + index + after)
  })

  it('one addShape on a drawing with a footprint without end says its own way out', () => {
    const doc = standing(3)
    doc.nodes.s1.position = { x: 5e299, z: 5e299 }
    doc.nodes.s1.size = { ...doc.nodes.s1.size, width: 1e300, depth: 1e300 }
    expect(refusal(doc, run('a', 1))).toEqual({ index: 0, message: FOR_ONE })
  })

  it('one updateShape that takes too many shapes out of a zone says its own way out, and the sentence of a batch after an operation that searched', () => {
    const doc = standing(2_000, true)
    const leave = { op: 'updateShape', shapes: Object.keys(doc.nodes).filter((id) => id !== 'yard'), in: null }
    expect(refusal(doc, [leave])).toEqual({ index: 0, message: TO_LEAVE })
    expect(refusal(doc, [noPlace('first'), leave])).toEqual({ index: 1, message: SEARCHING })
  })
})

describe('what was carried out before the bound is carried out with it', () => {
  it('10,000 shapes of one size on an empty drawing: a hundredth of the bound', () => {
    expect(Object.keys(carriedOut(createDocument(), run('a', 10_000)).nodes)).toHaveLength(10_000)
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 100)
  })

  it('10,000 shapes of one size on a drawing of 10,000: a fiftieth of the bound', () => {
    expect(Object.keys(carriedOut(standing(10_000), run('a', 10_000)).nodes)).toHaveLength(20_000)
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 50)
  })

  it('2,000 shapes of forty sizes in turn on a drawing of 2,000: a twentieth of the bound', () => {
    carriedOut(standing(2_000), run('a', 2_000, () => 0, oneOfForty))
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 20)
  })

  // Sent in Basic: the search for a free spot is the same in both interfaces, and the row of 2,000 pairs holds AI factory with its exact counts.
  it('5,000 shapes, each followed by a connector to it, on a drawing of 5: a hundredth of the bound', () => {
    expect(Object.keys(carriedOut(standing(5), paired(5_000), undefined, true).edges)).toHaveLength(5_000)
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 100)
  })

  it('5,000 shapes, each followed by a rename, on an empty drawing: under two thirds of the bound', () => {
    expect(Object.keys(carriedOut(createDocument('Pairs'), pairs('a', 5_000, LEAVES_FOOTPRINTS.rename)).nodes)).toHaveLength(5_000)
    expect(told.footprint).toBe((4_999 * 5_000) / 2)
    expect(work()).toBeLessThan((2 / 3) * SPOT_WORK_AT_MOST)
  })

  it('300 shapes with no place, their connectors and one layout in one batch: the layout is carried out', () => {
    const connectors = Array.from({ length: 299 }, (_, nth) => ({ op: 'connect', from: `a${nth}`, to: `a${nth + 1}` }))
    const out = carriedOut(createDocument(), [...run('a', 300), ...connectors, { op: 'layout' }])
    expect(Object.keys(out.edges)).toHaveLength(299)
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 1_000)
  })

  it('one updateShape that takes 500 shapes out of one zone on a drawing of 2,000: a third of the bound', () => {
    const doc = standing(2_000, true)
    const out = carriedOut(doc, [{ op: 'updateShape', shapes: Array.from({ length: 500 }, (_, nth) => `s${nth}`), in: null }])
    expect(out.nodes.s0.position).not.toEqual(doc.nodes.s0.position)
    expect(work()).toBeLessThan(SPOT_WORK_AT_MOST / 3)
  })

  it('every example with twelve more shapes on every layer of every diagram: a thousandth of the bound', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      carriedOut(doc, twelveMoreEverywhere(doc))
      expect(work(), id).toBeLessThan(SPOT_WORK_AT_MOST / 1_000)
    }
  })
})
