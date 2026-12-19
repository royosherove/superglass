import { describe, expect, it } from 'vitest'
import { madeFromRows as saidByTheModel } from '../../model/sankeyRowsSaid'
import { BAND_BENDS_BY_ITS_DOT, BAND_STRAIGHT, bendOfBand, bendSaid, madeFromRows, pickedBand } from './sankeyWords'

describe('the words of a Sankey about the rows of a table', () => {
  it('are written once: the app says the sentence that the command line says', () => {
    expect(madeFromRows).toBe(saidByTheModel)
  })
})

describe('the words of the plate beside the dot of a band', () => {
  it('say the bend as a whole number with its sign, and after it what the dot met', () => {
    expect(bendSaid(40)).toBe('Bend 40')
    expect(bendSaid(-40)).toBe('Bend -40')
    expect(bendSaid(62, 'width')).toBe('Bend 62, as far as it goes: more room between the bars gives more')
    expect(bendSaid(40_000, 'file')).toBe('Bend 40,000, as far as it goes')
    expect(bendSaid(-1_250, 'atRest')).toBe('Bend -1,250. Double-click to straighten.')
    expect(BAND_STRAIGHT).toBe('Straight')
  })
})

describe('the words of a picked band about its bend', () => {
  it('say the bend after the amounts, with whether it is drawn, and last how a straight band is bent', () => {
    expect(bendOfBand(40, true)).toBe('Bend 40.')
    expect(bendOfBand(-40_000, false)).toBe('Bend -40,000, not drawn now.')
    expect(BAND_BENDS_BY_ITS_DOT).toBe('Drag its dot to bend it.')
    expect(pickedBand('“A”', '“B”', '$5', '50%', 'Enter', { bend: bendOfBand(40, true) })).toBe('“A” to “B”: $5, 50% of what “B” takes in. Bend 40. Enter changes the amount.')
    expect(pickedBand('“A”', '“B”', '$5', '50%', 'Enter', { dot: true })).toBe('“A” to “B”: $5, 50% of what “B” takes in. Enter changes the amount. Drag its dot to bend it.')
    expect(pickedBand('“A”', '“B”', '$5', null, undefined, { dot: true })).toBe('“A” to “B”: $5. Drag its dot to bend it.')
  })

  it('say a band without a bend and without a dot to the letter as before', () => {
    expect(pickedBand('“A”', '“B”', '$5', '50%', 'Enter')).toBe('“A” to “B”: $5, 50% of what “B” takes in. Enter changes the amount.')
    expect(pickedBand('“A”', '“B”', '$5', '50%', undefined, {})).toBe('“A” to “B”: $5, 50% of what “B” takes in.')
  })
})
