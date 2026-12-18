import { describe, expect, it } from 'vitest'
import { sankeyOrder, weightedCrossings } from './sankeyOrder'
import { dealtPicture } from './testing/sankeyPictures'

/** The reads of a band's amount while `work` runs on a picture of that many bands in 64 columns of twelve bars. */
function amountsRead(bands: number, work: typeof sankeyOrder | typeof weightedCrossings): number {
  const picture = dealtPicture(7, 64, 12, bands)
  let reads = 0
  const watched = picture.bands.map(({ from, to, value }) => ({
    from,
    to,
    get value() {
      reads += 1
      return value
    },
  }))
  work(picture.columns, watched)
  return reads
}

describe('the cost of the search for an order of the bars', () => {
  // Held: how the work grows with the bands, the most that one Sankey holds against a tenth of it, counted in
  // reads of an amount, so no clock is read. Work that grew with the square of the bands would take 100 times
  // the reads; where it was measured the count took 18 times and the search 32 times.
  it('ten times the bands take under 25 times the reads of an amount to count the crossings, and under 60 times to search', () => {
    for (const [work, most] of [[weightedCrossings, 25], [sankeyOrder, 60]] as const) {
      const [ofMany, ofFew] = [2000, 200].map((bands) => amountsRead(bands, work))
      expect(ofFew, work.name).toBeGreaterThan(200)
      expect(ofMany / ofFew, `${work.name}: ${ofMany} reads against ${ofFew}`).toBeLessThan(most)
    }
  })
})
