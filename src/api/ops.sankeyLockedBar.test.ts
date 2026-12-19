import { describe, expect, it } from 'vitest'
import { bandsOf, barsOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { OpError } from './fields'
import { applyOps } from './ops'

/**
 * setSankey with links of a Sankey of which a bar is locked: refused whole, with a sentence that names the
 * locked bars and the operation that unlocks one. What changes no row of its table is taken as before.
 */

const LINKS = [{ from: 'Budget', to: 'Pets', value: 4 }]

/** The budget with these bars locked. */
function lockedAt(...bars: string[]): ArchDocument {
  const drawing = budget()
  for (const bar of bars) drawing.nodes[bar].locked = true
  return drawing
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

describe('setSankey with links of a Sankey that has a locked bar', () => {
  it('is refused, and the sentence names the bar and the operation that unlocks it', () => {
    expect(refusal(lockedAt('Rent'), [{ op: 'setSankey', sankey: 'sk1', links: LINKS }])).toBe(
      'ops[0] (setSankey): the Sankey sk1 has a locked bar (Rent): no link is laid onto it and nothing is changed. Unlock it first with { "op": "updateShape", "shape": "Rent", "locked": false }.',
    )
  })

  it('names every locked bar where there are several, and how the first is unlocked', () => {
    expect(refusal(lockedAt('Rent', 'Food', 'Fun'), [{ op: 'setSankey', sankey: 'sk1', links: LINKS, replace: true }])).toBe(
      'ops[0] (setSankey): the Sankey sk1 has 3 locked bars (Rent, Food, Fun): no link is laid onto it and nothing is changed. Unlock each first, as { "op": "updateShape", "shape": "Rent", "locked": false } unlocks the first.',
    )
  })

  it('leaves the drawing that was sent as it was', () => {
    const start = lockedAt('Rent')
    const before = JSON.stringify(start)
    refusal(start, [{ op: 'setSankey', sankey: 'sk1', links: [{ from: 'Salary', to: 'Budget', value: 95 }], replace: true }])
    expect(JSON.stringify(start)).toBe(before)
  })

  it('is taken once the bar is unlocked by the operation that the sentence names', () => {
    const { doc } = applyOps(lockedAt('Rent'), [
      { op: 'updateShape', shape: 'Rent', locked: false },
      { op: 'setSankey', sankey: 'sk1', links: LINKS },
    ])
    expect(barsOf(doc, 'sk1').map((bar) => bar.label)).toContain('Pets')
    expect(bandsOf(doc, 'sk1')).toHaveLength(9)
  })

  it('takes what sends no links: the unit of a Sankey with a locked bar', () => {
    expect(refusal(lockedAt('Rent'), [{ op: 'setSankey', sankey: 'sk1', unit: 'kg' }])).toBe('applied')
  })
})
