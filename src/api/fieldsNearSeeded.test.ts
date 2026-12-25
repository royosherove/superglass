import { describe, expect, it } from 'vitest'
import { closest } from './fields'
import { closestAsItStood } from './testing/nearAsItStood'
import { dealerBySeed, wordDealt } from './testing/pairsCounted'

/**
 * The near names of a refusal, held against the rule as it stood on texts and lists dealt by a seed: the same
 * asks at every run, and the same answer to each.
 */

/** Capital I with a dot above (two letters in lower case), the Kelvin sign and a capital sharp s. */
const ODD = [0x130, 0x212a, 0x1e9e].map((point) => String.fromCodePoint(point))

/** How many of the 320 lists hold over a thousand words, and how many asks are answered with a near name. */
const LISTS_OF_THOUSANDS = 27
const ASKS_WITH_A_NEAR_NAME = 276

interface Ask {
  text: string
  candidates: string[]
}

/** The asks of the table: a list of one to some thousands of words, and a text that is one of them as written, in another case, with one or two slips, with a letter whose count changes in lower case, long, short or empty. */
function asksDealt(): Ask[] {
  const deal = dealerBySeed(0x2951)
  const asks: Ask[] = []
  for (let at = 0; at < 320; at++) {
    const count = 1 + deal(at % 8 === 0 ? 3000 : 40)
    const candidates = Array.from({ length: count }, () => {
      const word = wordDealt(deal, 1 + deal(deal(6) === 0 ? 90 : 24))
      const turn = deal(12)
      return turn === 0 ? word.toUpperCase() : turn === 1 ? `${word}${ODD[deal(ODD.length)]}` : turn === 2 ? `${word} ${wordDealt(deal, 1 + deal(8))}` : word
    })
    const of = candidates[deal(count)]
    const slip = (word: string): string => {
      const place = deal(word.length + 1)
      const kind = deal(3)
      return kind === 0 ? `${word.slice(0, place)}${word.slice(place + 1)}` : kind === 1 ? `${word.slice(0, place)}${wordDealt(deal, 1)}${word.slice(place)}` : `${word.slice(0, place)}${wordDealt(deal, 1)}${word.slice(place + 1)}`
    }
    const texts = [of, of.toUpperCase(), of.toLowerCase(), slip(of), slip(slip(of)), slip(of).toUpperCase(), `${ODD[deal(ODD.length)]}${of}`, wordDealt(deal, 1 + deal(120)), '']
    asks.push({ text: texts[at % texts.length], candidates })
  }
  return asks
}

describe('the near names of a refusal on asks dealt by a seed', () => {
  it('are those of the rule as it stood, for each of 320 asks', () => {
    const asks = asksDealt()
    expect(asks.length).toBe(320)
    expect(asks.filter(({ candidates }) => candidates.length > 1000).length).toBe(LISTS_OF_THOUSANDS)
    const answered = asks.map(({ text, candidates }) => closest(text, candidates))
    expect(answered.filter((near) => near.length > 0).length).toBe(ASKS_WITH_A_NEAR_NAME)
    expect(asks.filter(({ text, candidates }, at) => JSON.stringify(answered[at]) !== JSON.stringify(closestAsItStood(text, candidates))).map(({ text }) => text)).toEqual([])
  })

  it('are those of the rule as it stood with another limit of the names', () => {
    for (const { text, candidates } of asksDealt().slice(0, 80)) expect(closest(text, candidates, 6)).toEqual(closestAsItStood(text, candidates, 6))
  })
})
