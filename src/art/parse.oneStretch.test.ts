import { describe, expect } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { ART_LIMITS, parseArtwork } from './parse'
import { ONE_STRETCH, textsOfGradients } from './testing/textsOfGradients'

/**
 * The reader of a picture over a text that is one long stretch. ./parse.runs.test.ts holds by counts what the
 * reader asks of its patterns; of these texts it asks as often at any length, and what the engine of the language
 * pays inside one ask no count sees. So a clock holds it here: how the time GROWS between two lengths, never
 * milliseconds alone, on the processor's clock. This file loads nothing that swaps a method of every text or
 * pattern: a clock after such a swap is untrue.
 */
describe('a text of one long stretch keeps the reader no longer than its length', () => {
  itByTheClock('four times the text takes about four times as long, not sixteen', () => {
    const small = textsOfGradients(ART_LIMITS.text / 4)
    const large = textsOfGradients(ART_LIMITS.text)
    for (const name of ONE_STRETCH) {
      // The two lengths are taken by turns, so that a slow spell of the machine falls on both: the least of five of each.
      let short = Infinity
      let long = Infinity
      for (let turn = 0; turn < 5; turn += 1) {
        short = Math.min(short, quickestOf(1, () => parseArtwork(small[name]), steadyMs))
        long = Math.min(long, quickestOf(1, () => parseArtwork(large[name]), steadyMs))
      }
      expect(long / short, name).toBeLessThan(10)
    }
  })
})
