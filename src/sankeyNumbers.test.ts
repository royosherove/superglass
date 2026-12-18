import { describe, expect, it } from 'vitest'
import { bandPieces } from './geometry/sankeyBand'
import { SANKEY_LAYOUT_RULES } from './geometry/sankeyLayout'
import type { SankeyOrderBand } from './geometry/sankeyOrder'
import { SANKEY_LIMITS, type Band } from './model/sankey'
import { SANKEY_PICTURE, SANKEY_RUN } from './model/sankeyStyle'
import { readAmount, SANKEY_TABLE_LIMITS } from './model/sankeyTable'
import { SANKEY_ROUND_SECONDS } from './sim/sankeyPace'

/**
 * A number of a Sankey stands in one place: a bound in the rules of the kind (`SANKEY_LIMITS`), a number of the
 * picture or of the run in the table of the look. The layout, the band, the search for an order, the table
 * and the pace read them there. Held here over all of them, each number as a figure.
 */
describe('the numbers of a Sankey, each in one place', () => {
  it('holds the bounds of the kind and the numbers of the look as figures', () => {
    expect(SANKEY_LIMITS).toMatchObject({ columns: 64, amount: 1e15, tableCharacters: 100_000, tableRows: 2_000 })
    expect(SANKEY_PICTURE).toMatchObject({ leastBar: 2, mesh: { every: 8, least: 16, most: 48 } })
    expect(SANKEY_RUN.roundSeconds).toBe(20)
  })

  it('lays a Sankey out to the bounds of the kind, with the least bar of the look', () => {
    expect(SANKEY_LAYOUT_RULES).toMatchObject({ columns: SANKEY_LIMITS.columns, leastBar: SANKEY_PICTURE.leastBar, mostAmount: SANKEY_LIMITS.amount })
  })

  it('reads a table to the bounds of the kind', () => {
    expect(SANKEY_TABLE_LIMITS).toEqual({ characters: SANKEY_LIMITS.tableCharacters, rows: SANKEY_LIMITS.tableRows })
    expect(readAmount(String(SANKEY_LIMITS.amount))).toMatchObject({ ok: true, value: SANKEY_LIMITS.amount })
    expect(readAmount(String(SANKEY_LIMITS.amount + 1))).toEqual({ ok: false, fault: 'large' })
  })

  it('cuts the mesh of a band by the numbers of the look', () => {
    const { every, least, most } = SANKEY_PICTURE.mesh
    expect(bandPieces(0)).toBe(least)
    expect(bandPieces(every * (least + 1))).toBe(least + 1)
    expect(bandPieces(every * most * 2)).toBe(most)
  })

  it('paces a run by the round of the look', () => {
    expect(SANKEY_ROUND_SECONDS).toBe(SANKEY_RUN.roundSeconds)
  })

  it('says a band of the search for an order by the keys of a connector', () => {
    const said: Pick<Band, 'value' | 'back'> = { value: 5, back: true }
    const read: SankeyOrderBand = { from: 'a', to: 'b', ...said }
    expect(read).toEqual({ from: 'a', to: 'b', value: 5, back: true })
  })
})
