import { beforeEach, describe, expect, it } from 'vitest'
import { sankeyOf, SANKEY_LIMITS } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import { useDoc } from './docStore'

/** The unit of a Sankey in the store: written in one step that Undo gives back whole, and no step where nothing would change. */

const s = () => useDoc.getState()
const steps = (): number => s().past.length
const unit = (): string | undefined => sankeyOf(s().doc, 'sk1')?.unit

beforeEach(() => s().setDocument(budget()))

describe('the unit of a Sankey in the store', () => {
  it('is written in one step, which Undo gives back; null says plain numbers again', () => {
    const before = s().doc
    expect(s().setSankeyUnit('sk1', 'TWh')).toBe(true)
    expect([unit(), steps()]).toEqual(['TWh', 1])
    expect(s().setSankeyUnit('sk1', null)).toBe(true)
    expect([unit(), steps()]).toEqual([undefined, 2])
    expect(Object.hasOwn(sankeyOf(s().doc, 'sk1')!, 'unit')).toBe(false)
    s().undo()
    expect(unit()).toBe('TWh')
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('is no step where it stands already, where it is longer than a unit may be, and for a Sankey that is not there', () => {
    s().setSankeyUnit('sk1', 'kg')
    const held = s().doc
    expect(s().setSankeyUnit('sk1', 'kg')).toBe(false)
    expect(s().setSankeyUnit('sk1', 'x'.repeat(SANKEY_LIMITS.unit + 1))).toBe(false)
    expect(s().setSankeyUnit('sk9', 'kg')).toBe(false)
    expect([s().doc, steps()]).toEqual([held, 1])
    expect(s().setSankeyUnit('sk1', 'x'.repeat(SANKEY_LIMITS.unit))).toBe(true)
  })
})
