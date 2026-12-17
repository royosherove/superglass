import { describe, expect, it } from 'vitest'
import { AWS_RESOURCE_CONCEPTS } from '../model/defaults'
import { itByTheClock, quickestOf } from '../testing/time'
import { applyOps, createFromOps } from './ops'

/**
 * What it costs to name a concept by its name. The name is held against every name of the catalogue, of AWS's
 * services and of its resource icons, and two names are the same but for their case and their blanks: so a name
 * may be written with blanks up to the bound of a text (10,000 letters). What was written is read once, not once
 * for each name that it is held against: its time is held here against the time of the same name written
 * plainly, each the quickest of several runs on the same machine.
 */

describe('a concept named by a name that is padded with blanks to the bound of a text', () => {
  const icon = AWS_RESOURCE_CONCEPTS[AWS_RESOURCE_CONCEPTS.length - 1]
  const padded = icon.name.replace(' ', ' '.repeat(10_000 - icon.name.length + 1))
  const fifty = (concept: string) => () => applyOps(createFromOps('Blank', []).doc, Array.from({ length: 50 }, (_, index) => ({ op: 'addShape', id: `s${index}`, concept })))

  it('is the concept that the name written plainly is', () => {
    expect(padded).toHaveLength(10_000)
    const made = applyOps(createFromOps('Blank', []).doc, [
      { op: 'addShape', id: 'a', concept: padded },
      { op: 'addShape', id: 'b', concept: icon.name },
    ]).doc
    expect([made.nodes.a.concept, made.nodes.b.concept]).toEqual([icon.id, icon.id])
  })

  itByTheClock('is read once: fifty operations take under four times what fifty take that write the name plainly', () => {
    const plain = quickestOf(9, fifty(icon.name))
    const blanks = quickestOf(9, fifty(padded))
    expect(blanks).toBeLessThan(plain * 4)
  })
})
