import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import * as geometry from '../model/geometry'
import type { ArchDocument } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { OpError } from './fields'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING, TOO_MUCH_LINING_UP } from './ops'
import type { Op } from './ops'

// Every frame of a shape that is read is counted; the reading itself is the real one.
vi.mock('../model/geometry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/geometry')>()
  return { ...real, footprintBounds: vi.fn(real.footprintBounds), pointInFootprint: vi.fn(real.pointInFootprint) }
})

const zone = (label: string, into?: string) => ({ op: 'addShape', concept: 'c4-deployment-node', label, ...(into && { in: into }) })
const boxes = (count: number, into: string) => Array.from({ length: count }, (_, at) => ({ op: 'addShape', concept: 'c4-container', label: `Box ${at + 1}`, in: into }))

/** So many zones of the usual size, each put in the one before by an operation: a shape that makes the innermost grow moves an edge of every zone around. */
function tightNest(deep: number): ArchDocument {
  const ops = Array.from({ length: deep }, (_, at) => zone(`Zone ${at + 1}`, at > 0 ? `Zone ${at}` : undefined))
  return applyOps(createDocument('Nest'), ops as Op[]).doc
}

/** How many frames are read while so many boxes are put in the innermost of so many zones. */
function framesRead(deep: number, count: number): number {
  const nest = tightNest(deep)
  const [bounds, points] = [vi.mocked(geometry.footprintBounds), vi.mocked(geometry.pointInFootprint)]
  bounds.mockClear()
  points.mockClear()
  const { doc } = applyOps(nest, boxes(count, `Zone ${deep}`) as Op[])
  const read = bounds.mock.calls.length + points.mock.calls.length
  const last = Object.values(doc.nodes).find((node) => node.label === `Box ${count}`)
  expect(last && zoneOfNode(doc, last)?.label, `${count} boxes in zones ${deep} deep`).toBe(`Zone ${deep}`)
  return read
}

/** How many frames are read while these operations are carried out on the drawing. */
function framesOf(doc: ArchDocument, ops: unknown[]): number {
  const [bounds, points] = [vi.mocked(geometry.footprintBounds), vi.mocked(geometry.pointInFootprint)]
  bounds.mockClear()
  points.mockClear()
  applyOps(doc, ops as Op[])
  return bounds.mock.calls.length + points.mock.calls.length
}

/**
 * A zone with room for hundreds of boxes inside so many zones about the same middle, each 200 larger than the one
 * in it, and a thousand zones of another layer on the same place. `apart`: the same zones in rows of ten, none in another.
 */
function roomyNest(deep: number, apart = false): ArchDocument {
  const doc = createDocument('Roomy')
  const under = { ...doc.layers[0], id: 'under', name: 'Under' }
  doc.layers.push(under)
  const add = (id: string, layerId: string, side: number, x = 0, z = 0): void => {
    doc.nodes[id] = createNode({ id, layerId, kind: 'zone', x, z, label: id, size: { width: side, depth: side } })
  }
  for (let at = 0; at < deep; at++) add(`z${at}`, doc.layers[0].id, 20_000 + (deep - 1 - at) * 200, apart ? (at % 10) * 45_000 : 0, apart ? Math.floor(at / 10) * 45_000 : 0)
  for (let at = 0; at < 1_000; at++) add(`u${at}`, under.id, 300 + at * 20)
  return doc
}

// Held by counts and by no clock.
describe('what putting shapes in a zone that stands in zones reads', () => {
  it('200 boxes put at a place where nothing grows read at most twice the frames in the innermost of 100 zones that they read in a zone that stands in none', () => {
    const at = (count: number, into: string) => Array.from({ length: count }, (_, n) => ({ op: 'addShape', concept: 'c4-container', label: `Box ${n}`, in: into, position: { x: 0, z: 0 } }))
    const [alone, deep] = [framesOf(roomyNest(1), at(200, 'z0')), framesOf(roomyNest(100), at(200, 'z99'))]
    expect(deep, `${alone} frames in a zone that stands in none, ${deep} in the innermost of 100`).toBeLessThanOrEqual(2 * alone)
  })

  it('60 boxes that look for a spot where nothing grows read at most twice the frames in the innermost of 100 zones that they read in the same zone with the other 99 beside it', () => {
    const [apart, deep] = [framesOf(roomyNest(100, true), boxes(60, 'z99')), framesOf(roomyNest(100), boxes(60, 'z99'))]
    expect(deep, `${apart} frames with the zones side by side, ${deep} in the innermost of 100`).toBeLessThanOrEqual(2 * apart)
  })

  it('40 boxes that make the innermost of 100 zones grow read frames at most four times as often as in the innermost of 32, and at most three times as often as of 50', () => {
    const [thirtyTwo, fifty, hundred] = [32, 50, 100].map((deep) => framesRead(deep, 40))
    const said = `${thirtyTwo} frames read 32 deep, ${fifty} at 50 deep, ${hundred} at 100 deep`
    expect(hundred / thirtyTwo, said).toBeLessThan(4)
    expect(hundred / fifty, said).toBeLessThan(3)
  }, 120_000)

  it('40 boxes put in the innermost of 8 zones read frames at most four times as often as in the innermost of 2, and at most twice as often as of 4', () => {
    const [two, four, eight] = [2, 4, 8].map((deep) => framesRead(deep, 40))
    const said = `${two} frames read 2 deep, ${four} at 4 deep, ${eight} at 8 deep`
    expect(eight / two, said).toBeLessThan(4)
    expect(eight / four, said).toBeLessThan(2)
  })

  it('twice the boxes in the innermost of 8 zones read at most half as much more than twice the boxes in a zone that stands in none', () => {
    const [alone, twiceAlone, deep, twiceDeep] = [framesRead(1, 40), framesRead(1, 80), framesRead(8, 40), framesRead(8, 80)]
    const said = `in a zone that stands in none ${alone} frames for 40 and ${twiceAlone} for 80; 8 deep ${deep} for 40 and ${twiceDeep} for 80`
    expect(twiceDeep / deep, said).toBeLessThan(1.5 * (twiceAlone / alone))
  })

  itByTheClock('400 boxes put in the innermost of 8 zones take at most three times the same 400 in a zone that stands in none', () => {
    const putting = (deep: number): number => {
      const nest = tightNest(deep)
      const ops = boxes(400, `Zone ${deep}`) as Op[]
      return quickestOf(3, () => void applyOps(nest, ops), steadyMs)
    }
    const [alone, deep] = [putting(1), putting(8)]
    expect(deep / alone, `${alone.toFixed(0)} ms in a zone that stands in none, ${deep.toFixed(0)} ms 8 deep`).toBeLessThan(3)
  }, 120_000)
})

/** A region as wide as can be needed, a server at its top and so many small zones in rows south of the server: each gives way when the server grows. */
function crowdedRegion(zones: number): ArchDocument {
  const doc = createDocument('Crowd')
  const add = (id: string, label: string, x: number, z: number, width: number, depth: number): void => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind: 'zone', x, z, label, size: { width, depth } })
  }
  add('region', 'Region', 0, 0, 40_000, 40_000)
  add('server', 'Server', 0, -19_000, 440, 300)
  for (let at = 0; at < zones; at++) add(`s${at}`, `Small ${at}`, -19_000 + (at % 200) * 100, -18_000 + Math.floor(at / 200) * 100, 60, 60)
  return doc
}

function refusal(doc: ArchDocument, ops: unknown[]): string {
  try {
    applyOps(doc, ops as Op[])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return 'not refused'
}

// Held by what is told and by no clock: the zones that give way count towards the arranging of their batch.
describe('growing the zones around a zone tells the budget of arranging of the batch', () => {
  it('a server that grows twice beside 3,000 zones is carried out, and one that grows three times is refused in the sentence of the batch, the drawing as it was', () => {
    const doc = crowdedRegion(3_000)
    const was = structuredClone(doc)
    const grown = applyOps(doc, boxes(3, 'Server') as Op[]).doc
    expect(grown.nodes.s0.position.z - was.nodes.s0.position.z).toBe(grown.nodes.server.size.depth - was.nodes.server.size.depth)
    expect(grown.nodes.s0.position.z).toBeGreaterThan(was.nodes.s0.position.z)
    expect(refusal(doc, boxes(4, 'Server'))).toBe(`ops[3] (addShape): ${TOO_MUCH_ARRANGING}`)
    expect(doc).toEqual(was)
  }, 120_000)

  it('a server that grows once beside 4,000 zones is carried out, and its second growth in the batch is refused', () => {
    const doc = crowdedRegion(4_000)
    expect(applyOps(doc, boxes(2, 'Server') as Op[]).doc.nodes.s0.position.z).toBeGreaterThan(doc.nodes.s0.position.z)
    expect(refusal(doc, boxes(6, 'Server'))).toBe(`ops[2] (addShape): ${TOO_MUCH_ARRANGING}`)
  }, 120_000)

  it('300 boxes put in one batch into a server beside 50 zones and 500 shapes are carried out', () => {
    const doc = crowdedRegion(50)
    for (let at = 0; at < 500; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, layerId: doc.layers[0].id, x: -19_000 + (at % 200) * 100, z: -17_000 + Math.floor(at / 200) * 100, label: `Beside ${at}`, size: { width: 60, depth: 40 } })
    const was = structuredClone(doc)
    const { doc: grown } = applyOps(doc, boxes(300, 'Server') as Op[])
    const last = Object.values(grown.nodes).find((node) => node.label === 'Box 300')
    expect(last && zoneOfNode(grown, last)?.label).toBe('Server')
    expect(grown.nodes.b499.position.z - was.nodes.b499.position.z).toBe(grown.nodes.server.size.depth - was.nodes.server.size.depth)
  }, 120_000)

  it('one operation that would move more zones than a batch may arrange is refused alone, in the sentence of one operation', () => {
    const doc = crowdedRegion(Math.ceil(Math.sqrt(BATCH_LAYOUT_WORK_AT_MOST)) + 1)
    const south = { op: 'addShape', concept: 'c4-container', label: 'Box', in: 'Server', position: { x: 0, z: -18_800 } }
    expect(refusal(doc, [south])).toBe(`ops[0] (addShape): ${TOO_MUCH_LINING_UP}`)
  }, 120_000)
})
