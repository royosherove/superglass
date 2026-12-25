import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, ROOM_HELD_WORK, TOO_MUCH_WORK } from './ops'
import { FORMS } from './testing/batchForms'
import { twelveMoreEverywhere } from './testing/spotDrawings'
import type { Op } from './testing/spotDrawings'

/**
 * What a batch walked since the counts were last set to nought, heard at the doors where the walks are made: the
 * shapes and connectors looked at, the rooms held against places, how many times the batch hears each room, and
 * how many batches came to their end.
 */
const heard = vi.hoisted(() => ({ looked: 0, rooms: 0, roomTimes: 1, ended: 0 }))
/** What was heard, in the units of the bound. */
const work = (): number => heard.looked + ROOM_HELD_WORK * heard.rooms

// A count of the layers before an operation is followed by one after it: each shape is heard twice. The count itself is the real one.
vi.mock('../model/layersLeft', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layersLeft')>()
  const thingsOnLayers: typeof real.thingsOnLayers = (nodes) => {
    heard.looked += 2 * Object.keys(nodes).length
    return real.thingsOnLayers(nodes)
  }
  return { ...real, thingsOnLayers }
})

// A copyShapes asks what the document holds and looks at as much of its own diagram: in these rows every copy is made in a drawing of one diagram, so each thing is heard twice.
vi.mock('../model/held', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/held')>()
  const heldInAll: typeof real.heldInAll = (doc, sizeOf) => {
    const held = real.heldInAll(doc, sizeOf)
    heard.looked += 2 * (held.shapes + held.connectors)
    return held
  }
  return { ...real, heldInAll }
})

// The search for a place past what stands is the real one; the batch hears each room `roomTimes` times.
vi.mock('../geometry/copyBeside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../geometry/copyBeside')>()
  const placeBeyond: typeof real.placeBeyond = (copied, others, zones, anywhere, held) =>
    real.placeBeyond(copied, others, zones, anywhere, (rooms) => {
      heard.rooms += rooms
      held?.(rooms * heard.roomTimes)
    })
  return { ...real, placeBeyond }
})

// The end of a batch says the outlines of the packs once: heard so that a row knows whether an end began.
vi.mock('./packsForBatch', async (importOriginal) => {
  const real = await importOriginal<typeof import('./packsForBatch')>()
  const outlinesSaid: typeof real.outlinesSaid = (before, after) => {
    heard.ended++
    return real.outlinesSaid(before, after)
  }
  return { ...real, outlinesSaid }
})

/** Carries a batch out with the counts at nought before it; says the drawing. */
function carriedOut(doc: ArchDocument, ops: Op[]): ArchDocument {
  Object.assign(heard, { looked: 0, rooms: 0, ended: 0 })
  return applyOps(doc, ops).doc
}

/** Where a batch is refused and with what: the index, the operation and the whole sentence. */
function refusal(doc: ArchDocument, ops: Op[]): { index: number; op: string; message: string } {
  try {
    carriedOut(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, op: error.op, message: error.message }
    throw error
  }
  throw new Error('the batch was carried out')
}

/** What a refusal by the bound says at an operation. */
const said = (index: number, op: string): string => `ops[${index}] (${op}): ${TOO_MUCH_WORK}`

/** Three shapes and two connectors between them. */
const three = (): ArchDocument =>
  applyOps(createDocument('Three'), [
    { op: 'addShape', id: 'saw', label: 'Saw' },
    { op: 'addShape', id: 'drill', label: 'Drill' },
    { op: 'addShape', id: 'press', label: 'Press' },
    { op: 'connect', from: 'saw', to: 'drill' },
    { op: 'connect', from: 'drill', to: 'press' },
  ]).doc

/** `count` shapes in rows of 64, s0 and up, laid into a drawing without an operation, and so many connectors between them, each shape handing work to the ones after it. */
function standing(count: number, connectors = 0): ArchDocument {
  const doc = applyOps(createDocument('Standing'), [{ op: 'addShape', id: 's0', label: 'Step 0', position: { x: 0, z: 0 } }]).doc
  for (let nth = 1; nth < count; nth++) doc.nodes[`s${nth}`] = { ...structuredClone(doc.nodes.s0), id: `s${nth}`, label: `Step ${nth}`, position: { x: (nth % 64) * 220, z: Math.floor(nth / 64) * 140 } }
  if (connectors === 0) return doc
  const first = applyOps(doc, [{ op: 'connect', id: 'e0', from: 's0', to: 's1' }]).doc.edges.e0
  for (let nth = 0; nth < connectors; nth++) {
    const from = nth % count
    const to = (from + 1 + Math.floor(nth / count)) % count
    doc.edges[`e${nth}`] = { ...structuredClone(first), id: `e${nth}`, source: { ...first.source, nodeId: `s${from}` }, target: { ...first.target, nodeId: `s${to}` } }
  }
  return doc
}

const copiesOfThePress = (count: number): Op[] => Array.from({ length: count }, () => ({ op: 'copyShapes', shapes: ['press'] }))
/** The three shapes with twelve copies of the press beside it: the next copy finds no place beside and searches past what stands. */
const PACKED: ArchDocument = applyOps(three(), copiesOfThePress(12)).doc
const placedCopies = (count: number): Op[] => Array.from({ length: count }, (_, nth) => ({ op: 'copyShapes', shapes: ['s0'], position: { x: -5_000 - nth * 300, z: -5_000 } }))
const removals = (count: number): Op[] => Array.from({ length: count }, (_, nth) => ({ op: 'removeShape', shape: `s${nth}` }))
const relabel: Op = { op: 'updateShape', shape: 'saw', label: 'Band saw' }

beforeEach(() => {
  heard.roomTimes = 1
})

describe('the bound of the work of one batch', () => {
  it('10,000 copies of one shape beside each other on a drawing of three are refused at the 1,763rd: the drawing stays as it was, the copies before it are carried out as a batch, and the rest gets on', () => {
    const doc = three()
    const stood = JSON.stringify(doc)
    const all = copiesOfThePress(10_000)
    const { index, message } = refusal(doc, all)
    expect(message).toBe(said(1_762, 'copyShapes'))
    // The operation that is refused is the one that took the count past the number.
    expect(work()).toBeGreaterThan(BATCH_WORK_AT_MOST)
    expect(JSON.stringify(doc)).toBe(stood)
    const before = carriedOut(doc, all.slice(0, index))
    expect(work()).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(Object.keys(before.nodes)).toHaveLength(3 + index)
    expect(refusal(before, all.slice(index)).index).toBeGreaterThan(0)
  }, 240_000)

  it.each(Object.keys(FORMS))('%s: carried out, and it tells a quarter of the number at the most', (form) => {
    const { doc, ops } = FORMS[form]()
    carriedOut(doc, ops)
    expect(work()).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
  }, 240_000)

  it('every example with twelve more shapes on every layer of every diagram: carried out, and it tells a quarter of the number at the most', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      carriedOut(doc, twelveMoreEverywhere(doc))
      expect(work(), id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
  }, 240_000)

  describe('where one copy tells more than the number (the batch hears each room as often as the number says)', () => {
    beforeEach(() => {
      heard.roomTimes = BATCH_WORK_AT_MOST
    })

    it('a batch whose last operation takes the count past the number is refused before its end begins', () => {
      const stood = JSON.stringify(PACKED)
      expect(refusal(PACKED, [relabel, ...copiesOfThePress(1)]).message).toBe(said(1, 'copyShapes'))
      expect(heard.rooms).toBeGreaterThan(0)
      expect(heard.ended).toBe(0)
      expect(JSON.stringify(PACKED)).toBe(stood)
    })

    it('a batch of one operation is never refused by the count', () => {
      expect(Object.keys(carriedOut(PACKED, copiesOfThePress(1)).nodes)).toHaveLength(16)
      expect(heard.rooms).toBeGreaterThan(0)
      expect(heard.ended).toBe(1)
    })

    it('after a first operation that told more than the number, the next is refused whatever it tells', () => {
      expect(refusal(PACKED, [...copiesOfThePress(1), relabel]).message).toBe(said(1, 'updateShape'))
    })
  })

  it('10,000 operations that each change a label on a drawing of 2,000 shapes tell nothing', () => {
    const labels = Array.from({ length: 10_000 }, (_, nth) => ({ op: 'updateShape', shape: `s${nth % 2_000}`, label: `Bench ${nth}` }))
    expect(carriedOut(standing(2_000), labels).nodes.s1999.label).toBe('Bench 9999')
    expect(work()).toBe(0)
  }, 240_000)

  it('500 operations that each take a shape off a drawing of 20,000 are carried out; of 1,000 the 713th is refused', () => {
    const doc = standing(20_000)
    expect(Object.keys(carriedOut(doc, removals(500)).nodes)).toHaveLength(19_500)
    expect(work()).toBeLessThan((3 / 4) * BATCH_WORK_AT_MOST)
    expect(refusal(doc, removals(1_000)).message).toBe(said(712, 'removeShape'))
  }, 240_000)

  it('200 copies of one shape with a position on a drawing of 19,000 shapes and 38,000 connectors are carried out; the first that is refused is the one where what the copies look at passes the number', () => {
    const doc = standing(19_000, 38_000)
    expect(Object.keys(carriedOut(doc, placedCopies(200)).nodes)).toHaveLength(19_200)
    // A copy looks at each shape and connector of the drawing twice, as its diagram and as the document; each copy before it left a shape more.
    const tells = (nth: number): number => 2 * (19_000 + nth + 38_000)
    let first = 0
    for (let told = tells(0); told <= BATCH_WORK_AT_MOST; told += tells(first)) first++
    expect(first).toBeGreaterThan(200)
    expect(first).toBeLessThan(500)
    expect(refusal(doc, placedCopies(500)).message).toBe(said(first, 'copyShapes'))
  }, 240_000)
})
