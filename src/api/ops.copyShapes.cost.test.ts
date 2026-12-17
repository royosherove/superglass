import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { applyOps, MAX_OPS } from './ops'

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

// Both times are read on the processor's clock, as the least of several runs, and held against each other
// (src/testing/time.ts): no row waits on a clock for a bound.
describe('what copies cost in a batch', () => {
  it('a batch of 10,000 copyShapes is refused at the bound of shapes, at the operation that passes it, and the drawing it was handed is as it was', () => {
    const room = 30
    const full = crowded(LIMITS.nodes - 3 - room)
    const before = JSON.stringify(full)
    expect(() => applyOps(full, copiesOfCopies(MAX_OPS))).toThrow(`ops[${room / 3}] (copyShapes): that would make ${LIMITS.nodes + 3} shapes in the document, and a document keeps ${LIMITS.nodes} at the most.`)
    expect(JSON.stringify(full)).toBe(before)
  })

  itByTheClock('in a drawing of 19,000 shapes, 20 copyShapes of three shapes each take at most four times what 60 addShape at a place take', () => {
    const runs = 2
    const large = crowded(19_000)
    const copies = copiesOfCopies(20)
    const adds = Array.from({ length: 60 }, (_, at) => ({ op: 'addShape', position: { x: at * 300, z: -5000 } }))
    let left = large
    const copying = quickestOf(runs, () => void (left = applyOps(large, copies).doc), steadyMs)
    const adding = quickestOf(runs, () => void applyOps(large, adds), steadyMs)
    expect(Object.keys(left.nodes)).toHaveLength(19_003 + 60)
    expect(Object.keys(left.edges)).toHaveLength(Object.keys(large.edges).length + 40)
    expect(copying / adding, `${copying.toFixed(1)} ms for the copies, ${adding.toFixed(1)} ms for the shapes added`).toBeLessThan(4)
  }, 120_000)
})
