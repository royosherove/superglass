import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { applyOps, MAX_OPS } from './ops'

// What a copy asks of the shapes that stand, to find its place beside its originals, is watched: how far a shape
// reaches, asked of the shapes in sight, and the room of a shape, asked of those near. The answers are the real ones.
const asked = vi.hoisted(() => ({ reaches: 0, rooms: 0 }))
vi.mock('../factory/advice/place', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/advice/place')>()
  const roomReach: typeof real.roomReach = (node) => {
    asked.reaches++
    return real.roomReach(node)
  }
  const roomOf: typeof real.roomOf = (node) => {
    asked.rooms++
    return real.roomOf(node)
  }
  return { ...real, roomReach, roomOf }
})

/**
 * A drawing with three shapes a, b and c in a column, a handing work to b and b to c, and `others` more shapes
 * in rows far from them, each connected to the next. The others are laid by hand: an addShape for each would
 * walk the drawing once for every one of them.
 */
function crowded(others: number): ArchDocument {
  const { doc } = applyOps(createDocument('Crowded'), [
    { op: 'addShape', id: 'a', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'b', label: 'B', position: { x: 0, z: 200 } },
    { op: 'addShape', id: 'c', label: 'C', position: { x: 0, z: 400 } },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'connect', id: 'bc', from: 'b', to: 'c' },
  ])
  for (let at = 0; at < others; at++) {
    doc.nodes[`f${at}`] = { ...structuredClone(doc.nodes.a), id: `f${at}`, label: `F${at}`, position: { x: 5000 + (at % 200) * 300, z: 5000 + Math.floor(at / 200) * 300 } }
    if (at > 0) doc.edges[`g${at}`] = { ...structuredClone(doc.edges.ab), id: `g${at}`, source: { ...doc.edges.ab.source, nodeId: `f${at - 1}` }, target: { ...doc.edges.ab.target, nodeId: `f${at}` } }
  }
  return doc
}

/** So many copyShapes, the first of a, b and c and each next one of the three copies that the one before it made: a row that grows to the right. */
function copiesOfCopies(count: number): unknown[] {
  return Array.from({ length: count }, (_, at) => ({ op: 'copyShapes', shapes: at === 0 ? ['a', 'b', 'c'] : [3 * at - 2, 3 * at - 1, 3 * at].map((n) => `n${n}`) }))
}

/** What 20 copyShapes of three shapes each, one after another, ask in a drawing of so many other shapes, and how many shapes each of them had in sight, added up. */
function askedByTwentyCopies(others: number): { reaches: number; rooms: number; inSight: number } {
  const drawing = crowded(others)
  asked.reaches = 0
  asked.rooms = 0
  const { doc } = applyOps(drawing, copiesOfCopies(20))
  expect(Object.keys(doc.nodes)).toHaveLength(others + 3 + 60)
  expect(Object.keys(doc.edges)).toHaveLength(Object.keys(drawing.edges).length + 40)
  // A copy has in sight every shape that stands but the three that it copies: the others, and three more after each copy before it.
  const inSight = Array.from({ length: 20 }, (_, before) => others + 3 * before).reduce((sum, shapes) => sum + shapes, 0)
  return { ...asked, inSight }
}

describe('what copies cost in a batch', () => {
  it('a batch of 10,000 copyShapes is refused at the bound of shapes, at the operation that passes it, and the drawing it was handed is as it was', () => {
    const room = 30
    const full = crowded(LIMITS.nodes - 3 - room)
    const before = JSON.stringify(full)
    expect(() => applyOps(full, copiesOfCopies(MAX_OPS))).toThrow(`ops[${room / 3}] (copyShapes): that would make ${(LIMITS.nodes + 3).toLocaleString('en-US')} shapes in the document, and a document keeps ${LIMITS.nodes.toLocaleString('en-US')} at the most.`)
    expect(JSON.stringify(full)).toBe(before)
  })

  it('in a drawing of 19,000 shapes, 20 copyShapes of three shapes each leave 60 shapes and 40 connectors more', () => {
    const large = crowded(19_000)
    const left = applyOps(large, copiesOfCopies(20)).doc
    expect(Object.keys(left.nodes)).toHaveLength(19_003 + 60)
    expect(Object.keys(left.edges)).toHaveLength(Object.keys(large.edges).length + 40)
  })

  it('in a drawing of 19,000 shapes, each of 20 copyShapes of three shapes asks once how far each shape in sight reaches, and the 20 ask for the room of as many shapes as in a drawing of 1,000', () => {
    const few = askedByTwentyCopies(1_000)
    const many = askedByTwentyCopies(19_000)
    expect(many.reaches).toBe(many.inSight)
    expect(few.rooms).toBeGreaterThan(0)
    expect(many.rooms).toBe(few.rooms)
  }, 120_000)
})
