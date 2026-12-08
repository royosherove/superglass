import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { EXTENT, parseDocument } from '../model/validate'
import { readCopiedShape } from './copied'

const LISTS = { kinds: ['box'], groups: ['Agents'], hasGlyph: () => false }
const file = (more: Record<string, unknown> = {}): string => JSON.stringify({ name: 'Crate', hint: 'A box of work.', group: 'Agents', kind: 'box', ...more })

describe('a shape\'s file of a copied pack', () => {
  it('is read as the app reads any shape\'s file', () => {
    expect(readCopiedShape('crate', file({ size: { width: 110, depth: 80, height: 40 }, order: 2 }), LISTS)).toMatchObject({ ok: true, order: 2, shape: { id: 'crate', name: 'Crate', size: { width: 110, depth: 80, height: 40 } } })
    expect(readCopiedShape('crate', '{', LISTS)).toMatchObject({ ok: false })
  })

  it.each([
    [{ size: { width: 0.5 } }, '"size.width" must be a number from 1 to 100,000; it is 0.5.'],
    [{ size: { depth: 100_000.5 } }, '"size.depth" must be a number from 1 to 100,000; it is 100000.5.'],
    [{ size: { height: 1e308 } }, '"size.height" must be a number from 0 to 100,000; it is 1e+308.'],
    [{ order: 100_001 }, '"order" must be a number from 0 to 100,000; it is 100001.'],
  ])('is left where a side or its order is past what a drawing holds a shape to: %j', (more, says) => {
    expect(readCopiedShape('crate', file(more), LISTS)).toEqual({ ok: false, faults: [says] })
  })

  it('takes the least and the most the validator keeps of a shape in a drawing, and the validator keeps what it takes', () => {
    expect(readCopiedShape('crate', file({ size: { width: EXTENT + 1 } }), LISTS)).toMatchObject({ ok: false })
    for (const size of [{ width: 1, depth: 1, height: 5e-324 }, { width: EXTENT, depth: EXTENT, height: EXTENT }]) {
      expect(readCopiedShape('crate', file({ size }), LISTS)).toMatchObject({ ok: true, shape: { size } })
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, kind: 'box', size })
      doc.nodes[node.id] = node
      const read = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect(read.doc.nodes[node.id].size).toEqual(size)
      expect(read.warnings).toEqual([])
    }
  })
})
