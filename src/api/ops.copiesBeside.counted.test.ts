import { describe, expect, it, vi } from 'vitest'
import { seeded } from '../geometry/testing/sankeysByHand'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'

/**
 * What the copies of a batch ask of the search for a place past what stands (`placeBeyond` of
 * ../geometry/copyBeside.ts). Every search is watched: how often a copy asked it, how often to the end of a row
 * or a column, and how many rooms it held against places. With `asItStood` set, the search as it stood answers
 * instead (../geometry/testing/beyondAsItStood.ts). No row holds a time.
 */
const watch = vi.hoisted(() => ({ asItStood: false, sought: 0, toTheEnd: 0, held: [] as number[] }))

vi.mock('../geometry/copyBeside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../geometry/copyBeside')>()
  const { beyondAsItStood } = await import('../geometry/testing/beyondAsItStood')
  const { CLEARANCE } = await import('../commands/connected')
  const stood = beyondAsItStood(CLEARANCE)
  const copyOffsetAmong: typeof real.copyOffsetAmong = (doc, nodes, inSight, asked) => {
    let rooms = 0
    const watched: typeof real.placeBeyond = (copied, others, zones, anywhere) => {
      watch.sought++
      if (anywhere) watch.toTheEnd++
      return watch.asItStood ? stood(copied, others, zones, anywhere) : real.placeBeyond(copied, others, zones, anywhere, (held) => (rooms += held))
    }
    const by = real.copyOffsetAmong(doc, nodes, inSight, asked, watched)
    watch.held.push(rooms)
    return by
  }
  return { ...real, copyOffsetAmong }
})

type Op = Record<string, unknown>

/** A batch as a caller meets it: the file of the drawing that it leaves, every answer and every warning; or the sentence of its refusal. */
function met(doc: ArchDocument, ops: Op[], asItStood: boolean): unknown {
  watch.asItStood = asItStood
  try {
    const left = applyOps(doc, ops)
    return { file: serializeDocument(left.doc), results: left.results, warnings: left.warnings }
  } catch (error) {
    if (error instanceof OpError) return { refused: error.message }
    throw error
  } finally {
    watch.asItStood = false
  }
}

/**
 * A works of its own at seeded places: the shape vat among a lattice of shapes that leaves it little room, a
 * second layer with one shape, a zone with two shapes in it, and a diagram inside the shape shed.
 */
function works(next: () => number): ArchDocument {
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const pitch = { x: [130, 150, 128, 200][whole(0, 3)], z: [80, 68, 110][whole(0, 2)] }
  const lattice: Op[] = []
  const reach = { left: whole(1, 3), right: whole(1, 3), over: whole(1, 2), under: whole(1, 2) }
  for (let column = -reach.left; column <= reach.right; column++) {
    for (let row = -reach.over; row <= reach.under; row++) {
      if (column === 0 && row === 0) continue
      if (next() < 0.1) continue
      lattice.push({ op: 'addShape', id: `w${column}_${row}`.replace(/-/g, 'm'), kind: 'box', label: next() < 0.3 ? 'Bench' : '', size: { width: 120, depth: 60, height: 40 }, position: { x: column * pitch.x, z: row * pitch.z } })
    }
  }
  return applyOps(createDocument('Works'), [
    { op: 'addLayer', id: 'loft', name: 'Loft' },
    { op: 'addShape', id: 'vat', kind: 'box', label: 'Vat', size: { width: 120, depth: 60, height: 40 }, position: { x: 0, z: 0 } },
    ...lattice,
    { op: 'addShape', id: 'crane', label: 'Crane', layer: 'loft', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard', size: { width: 420, depth: 260, height: 4 }, position: { x: 1400, z: 0 } },
    { op: 'addShape', id: 'cart', label: 'Cart', position: { x: 1300, z: 20 } },
    { op: 'addShape', id: 'skip', label: 'Skip', position: { x: 1500, z: 20 } },
    { op: 'addShape', id: 'shed', label: 'Shed', position: { x: -1400, z: 0 } },
    { op: 'createSubDiagram', shape: 'shed', name: 'In the shed' },
    { op: 'addShape', id: 'saw', label: 'Saw', diagram: 'In the shed', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'lathe', label: 'Lathe', diagram: 'In the shed', position: { x: 160, z: 0 } },
  ]).doc
}

/**
 * A batch of copyShapes among other operations, by a seed: one shape again and again, a copy of the copy before
 * it, two shapes as a block, a zone with its contents, onto a layer, into the diagram inside and beside a shape
 * there, with a position and without. A shape that the batch makes wears the next number after n.
 */
function seededBatch(seed: number): { doc: ArchDocument; ops: Op[] } {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const doc = works(next)
  const ops: Op[] = []
  let made = 0
  let lastCopy = 'vat'
  const copy = (op: Op, shapes: number): void => {
    ops.push({ op: 'copyShapes', ...op })
    made += shapes
  }
  const count = whole(12, 44)
  for (let nth = 0; nth < count; nth++) {
    const draw = next()
    if (draw < 0.42) {
      copy({ shapes: ['vat'] }, 1)
      lastCopy = `n${made}`
    } else if (draw < 0.54) {
      copy({ shapes: [lastCopy] }, 1)
      lastCopy = `n${made}`
    } else if (draw < 0.6) copy({ shapes: ['cart', 'skip'] }, 2)
    else if (draw < 0.66) copy({ shapes: ['yard'], contents: true }, 3)
    else if (draw < 0.7) copy({ shapes: ['vat'], layer: 'loft' }, 1)
    else if (draw < 0.74) copy({ shapes: ['crane'] }, 1)
    else if (draw < 0.78) copy({ shapes: ['vat'], into: 'In the shed', ...(next() < 0.5 ? { position: { x: whole(-2, 2) * 160, z: whole(-1, 1) * 100 } } : {}) }, 1)
    else if (draw < 0.82) copy({ shapes: ['saw'], diagram: 'In the shed' }, 1)
    else if (draw < 0.9) copy({ shapes: [next() < 0.5 ? 'vat' : lastCopy], position: next() < 0.3 ? { x: 0, z: 0 } : { x: whole(-4, 4) * 130, z: whole(-3, 3) * 80 } }, 1)
    else if (draw < 0.94) ops.push({ op: 'addShape', id: `bin${nth}`, label: `Bin ${nth}`, position: { x: whole(-4, 4) * 130 + 7, z: whole(-3, 3) * 80 + 3 } })
    else if (draw < 0.97) ops.push({ op: 'updateShape', shape: 'vat', label: `Vat ${nth}` })
    else ops.push({ op: 'connect', id: `pipe${nth}`, from: 'vat', to: lastCopy === 'vat' ? 'cart' : lastCopy })
  }
  return { doc, ops }
}

const BATCHES = 240

describe('the copies of a batch and the search past what stands', () => {
  it(`${BATCHES} seeded batches of copyShapes among other operations leave the file, the answers and the warnings of the search as it stood`, () => {
    const apart: number[] = []
    let applied = 0
    let asking = 0
    watch.sought = 0
    watch.toTheEnd = 0
    for (let seed = 1; seed <= BATCHES; seed++) {
      const { doc, ops } = seededBatch(seed)
      const before = watch.toTheEnd
      const now = met(doc, ops, false)
      if (watch.toTheEnd > before) asking++
      const stood = met(doc, ops, true)
      if (JSON.stringify(now) !== JSON.stringify(stood)) apart.push(seed)
      if (!('refused' in (now as object))) applied++
    }
    expect(apart).toEqual([])
    // Every batch is carried out: a shape that it names is one that it made. And most of them send copies to the end of a row or a column.
    expect(applied).toBe(BATCHES)
    expect(asking).toBeGreaterThan(BATCHES / 2)
    expect(watch.toTheEnd).toBeGreaterThan(BATCHES * 4)
  }, 240_000)

  it('on a drawing of three shapes the 1,500th copyShapes of one shape holds under twenty times the rooms against places that the 150th holds, and the batch under 1,300,000', () => {
    const three = applyOps(createDocument('Three'), [
      { op: 'addShape', id: 'loom', label: 'Loom', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'vat', label: 'Vat', position: { x: 220, z: 0 } },
      { op: 'addShape', id: 'rack', label: 'Rack', position: { x: 440, z: 0 } },
      { op: 'connect', from: 'loom', to: 'vat' },
      { op: 'connect', from: 'vat', to: 'rack' },
    ]).doc
    watch.held.length = 0
    const { doc } = applyOps(
      three,
      Array.from({ length: 1500 }, () => ({ op: 'copyShapes', shapes: ['vat'] })),
    )
    expect(Object.keys(doc.nodes)).toHaveLength(1503)
    expect(watch.held).toHaveLength(1500)
    const [early, late] = [watch.held[149], watch.held[1499]]
    expect(early).toBeGreaterThan(0)
    expect(late / early).toBeLessThan(20)
    expect(watch.held.reduce((sum, rooms) => sum + rooms, 0)).toBeLessThan(1_300_000)
  }, 240_000)
})
