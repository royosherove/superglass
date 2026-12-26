import { describe, expect, it } from 'vitest'
import { SANKEY_LIMITS } from '../src/model/sankey'
import { OPS } from './vocabulary'

/**
 * The bend of a band of a Sankey (`bow`) in the help of `updateConnector`: its bounds, which way it pulls, what
 * straightens the band, and what becomes of a bend that the band has no room for.
 */

const help = Object.fromEntries(OPS.map((doc) => [doc.op, doc]))
const CLAUSE = `bow: -${SANKEY_LIMITS.frameMost}..${SANKEY_LIMITS.frameMost} (bends a band of a Sankey: how far its middle is pulled across the flow, above 0 toward +z, written as sent; 0 or null straightens it; a bend that the band has no room for is kept and drawn straight)`

describe('the bend of a band in the help of the operations', () => {
  it('updateConnector lists the field behind the mark back', () => {
    const { fields } = help.updateConnector
    expect(fields.indexOf('bow')).toBe(fields.indexOf('back') + 1)
  })

  it('updateConnector says the bounds, the way, what straightens and what is drawn, behind the clause of the mark back', () => {
    expect(help.updateConnector.signature).toContain(`false or null takes the mark off), ${CLAUSE}, `)
  })

  it('the clause is 240 letters at the most', () => {
    expect(CLAUSE.length).toBeLessThanOrEqual(240)
  })

  it('connect and updateWhere do not list the field', () => {
    expect(help.connect.fields).not.toContain('bow')
    expect(help.updateWhere.signature).not.toMatch(/\bbow\b/)
  })
})
