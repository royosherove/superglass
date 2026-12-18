import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'
import { NO_MORE_SANKEYS_IN_ALL, full, inAll, oneMore } from './testing/sankeysInAll'

/**
 * The Sankeys of a whole document at the end of a batch: a batch that would leave more than a file keeps is
 * refused whole, as one is that would leave too many shapes or connectors.
 */

const NO_MORE = `ops[0] (batch): ${NO_MORE_SANKEYS_IN_ALL}`

function refusal(doc: ArchDocument, ops: object[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'not refused'
}

describe('a batch and the Sankeys of the whole document', () => {
  it('is refused whole where it would leave more than 2,000, and the drawing is the same bytes', () => {
    const { doc, inside } = full()
    const before = serializeDocument(doc)
    expect(inAll(doc)).toBe(2000)
    expect(parseDocument(JSON.parse(before)).repairs).toBe(0)
    expect(refusal(doc, [oneMore(inside[9])])).toBe(NO_MORE)
    expect(refusal(doc, [{ op: 'addShape', label: 'Plain' }, oneMore(inside[9])])).toBe(NO_MORE)
    expect(serializeDocument(doc)).toBe(before)
  })

  it('takes the 2,000th, and refuses two more at 1,999', () => {
    const { doc, inside } = full(0, 199)
    expect(inAll(applyOps(doc, [oneMore(inside[9])]).doc)).toBe(2000)
    expect(refusal(doc, [oneMore(inside[8]), oneMore(inside[9])])).toBe(NO_MORE)
  })

  it('takes at 2,000 a batch that removes one and makes one, in either order', () => {
    const { doc, inside } = full()
    const remove = { op: 'removeSankey', diagram: inside[1], sankey: sankeysOf((doc.diagrams ?? {})[inside[1]])[0].id }
    expect(inAll(applyOps(doc, [remove, oneMore(inside[9])]).doc)).toBe(2000)
    expect(inAll(applyOps(doc, [oneMore(inside[9]), remove]).doc)).toBe(2000)
  })

  it('still takes a shape and the removal of a Sankey in a drawing that stands past 2,000, and no Sankey more', () => {
    const { doc, inside } = full(1)
    expect(inAll(doc)).toBe(2001)
    expect(Object.keys(applyOps(doc, [{ op: 'addShape', label: 'Plain' }]).doc.nodes)).toHaveLength(Object.keys(doc.nodes).length + 1)
    expect(inAll(applyOps(doc, [{ op: 'removeSankey', sankey: 'sk1' }]).doc)).toBe(2000)
    expect(refusal(doc, [oneMore(inside[9])])).toBe(NO_MORE)
  })
})
