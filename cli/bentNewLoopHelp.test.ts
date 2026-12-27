import { describe, expect, it } from 'vitest'
import { OPS } from './vocabulary'

/** The points that bend the two sides of a loop in the help of `addLoop`: named, and said once, in the help of `updateLoop`. */

const help = Object.fromEntries(OPS.map((doc) => [doc.op, doc]))
const CLAUSE = 'outBends, backBends (the points that bend the way out and the way back: a list of {at, by} for each side, as updateLoop takes it and holds it to its bounds)'

describe('the points of a new loop in the help of the operations', () => {
  it('addLoop lists the two fields behind the trip that is not drawn', () => {
    const { fields } = help.addLoop
    expect(fields.slice(fields.indexOf('hidden') + 1, fields.indexOf('hidden') + 3)).toEqual(['outBends', 'backBends'])
  })

  it('addLoop says them in one clause that sends its reader to updateLoop for the form and the bounds', () => {
    expect(help.addLoop.signature).toContain(`(the trip that is not drawn), ${CLAUSE}, id`)
    expect(help.addLoop.signature.match(/0\.1465|0\.131/g)).toBeNull()
  })

  it('the clause is 160 letters at the most', () => {
    expect(CLAUSE.length).toBeLessThanOrEqual(160)
  })

  it('updateLoop says the form and the bounds as it did', () => {
    expect(help.updateLoop.signature).toContain('a list of {at, by} replaces the points of that side, null or [] makes it plain again')
  })
})
