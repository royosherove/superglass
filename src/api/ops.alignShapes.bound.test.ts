import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { roomFor } from '../testing/time'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING, TOO_MUCH_LINING_UP } from './ops'

/** A zone "Za" over so many zones or shapes that stand inside it, and a locked shape "P" outside it: lined up with P, the zone moves with what it holds. */
function zoneOver(inside: number, kind: 'zone' | 'roundedBox'): ArchDocument {
  const doc = createDocument('Zone')
  const layerId = doc.layers[0].id
  doc.nodes.Za = createNode({ id: 'Za', layerId, kind: 'zone', x: 10_000, z: 10_000, size: { width: 30_000, depth: 30_000 } })
  doc.nodes.P = { ...createNode({ id: 'P', layerId, x: -50_000, z: 0, size: { width: 400, depth: 80 } }), locked: true }
  const first = createNode({ id: 'i0', layerId, kind, x: 0, z: 0, size: { width: 60, depth: 60 } })
  for (let at = 0; at < inside; at++) doc.nodes[`i${at}`] = { ...structuredClone(first), id: `i${at}`, position: { x: (at % 150) * 100, z: Math.floor(at / 150) * 100 } }
  return doc
}

/** So many operations that each line the zone up with the shape outside it: left and right in turn, so that every one moves the zone. */
const inTurn = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ op: 'alignShapes', shapes: ['Za', 'P'], how: at % 2 === 0 ? 'left' : 'right' }))

describe('the work that alignShapes tells the batch, in the count that layout has', () => {
  it('operations that each tell 32,000 (2,910 shapes for the zone asked, ten for each of 2,909 moved) are carried out up to the last unit of the count, and the next is refused', () => {
    const drawing = zoneOver(2_908, 'roundedBox')
    const each = Object.keys(drawing.nodes).length + 10 * (Object.keys(drawing.nodes).length - 1)
    expect(each).toBe(32_000)
    const begin = BATCH_LAYOUT_WORK_AT_MOST / each
    expect(begin).toBe(3_125)
    const { results } = applyOps(drawing, inTurn(begin))
    expect(results).toHaveLength(begin)
    expect(results[begin - 1]).toMatchObject({ say: 'Moved 1 of the 2 shapes into line, and the 2,908 shapes inside the zone moved with it.' })
    expect(results[begin - 1].ids).toHaveLength(2_909)
    expect(() => applyOps(drawing, inTurn(begin + 1))).toThrow(`ops[${begin}] (alignShapes): ${TOO_MUCH_ARRANGING}`)
  }, roomFor(108))

  it('an operation whose work passes what the batch has left is refused with nothing moved: 454 that each move a zone of 19,998 shapes pass, and the 455th would pass the count', () => {
    const drawing = zoneOver(19_998, 'roundedBox')
    const each = 20_000 + 10 * 19_999
    const begin = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / each)
    expect(begin).toBe(454)
    expect(BATCH_LAYOUT_WORK_AT_MOST - begin * each).toBeGreaterThan(0)
    expect(() => applyOps(drawing, inTurn(begin + 1))).toThrow(`ops[${begin}] (alignShapes): ${TOO_MUCH_ARRANGING}`)
  }, roomFor(71))

  it('one operation that alone would tell more than the count is refused in a sentence of its own, before a zone inside is asked: a zone of 19,998 zones would ask 400 million', () => {
    const drawing = zoneOver(19_998, 'zone')
    expect(19_999 * 20_000).toBeGreaterThan(BATCH_LAYOUT_WORK_AT_MOST)
    expect(() => applyOps(drawing, inTurn(1))).toThrow(`ops[0] (alignShapes): ${TOO_MUCH_LINING_UP}`)
    expect(TOO_MUCH_LINING_UP).toBe('this one operation asks for more arranging than one batch may do: too many zones would move, each with the shapes inside it. Nothing is moved.')
  }, 60_000)

  it('the same operation after one that told the count something is refused as a batch is: the operations before it can be sent first', () => {
    const drawing = zoneOver(19_998, 'zone')
    const small = { op: 'alignShapes', shapes: ['i0', 'i151'], how: 'left' }
    expect(() => applyOps(drawing, [small, ...inTurn(1)])).toThrow(`ops[1] (alignShapes): ${TOO_MUCH_ARRANGING}`)
  }, 60_000)

  it('20,000 zones named in one operation are refused the same way, and 4,000 of them are lined up', () => {
    const drawing = zoneOver(19_998, 'zone')
    const inner = Object.keys(drawing.nodes).filter((id) => id.startsWith('i'))
    expect(() => applyOps(drawing, [{ op: 'alignShapes', shapes: inner, how: 'left' }])).toThrow(`ops[0] (alignShapes): ${TOO_MUCH_LINING_UP}`)
    const { results } = applyOps(drawing, [{ op: 'alignShapes', shapes: inner.slice(0, 4_000), how: 'left' }])
    expect(results[0]).toMatchObject({ say: 'Moved 3,973 of the 4,000 shapes into line.' })
  }, roomFor(78))
})
