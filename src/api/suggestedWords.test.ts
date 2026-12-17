import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../testing/time'
import { MOST_SUGGESTED, ownWords, standingIn, suggestedIn, timesIn } from './suggestedWords'

describe('the words of a message that the app wrote', () => {
  it('stand in a text while they are whole in it: each once, without the white space at their ends', () => {
    expect(standingIn('Look. Draw a factory for: a bakery', ['Draw a factory for: ', 'What if the work doubles?', 'Draw a factory for:', ' '])).toEqual(['Draw a factory for:'])
    expect(standingIn('What if the work doubled?', ['What if the work doubles?'])).toEqual([])
  })

  it('go out of a message with a line break in their place, wherever they stand', () => {
    expect(ownWords('Before. Give X more. After.', ['Give X more.'])).toBe('Before. \n After.')
    expect(ownWords('Give X. Give X.', ['Give X.'])).toBe('\n \n')
    expect(ownWords('Change the style guide', [])).toBe('Change the style guide')
    expect(ownWords('Change the style guide', ['', 'no such words'])).toBe('Change the style guide')
  })

  it('a stretch that is part of another goes out with it: the longest first, whatever the order they are named in', () => {
    expect(ownWords('Give Style checker computers', ['Give', 'Give Style checker computers'])).toBe('\n')
  })

  it('stretches that cross go out whole: every place of each is marked on the message as it came, also where one crosses itself', () => {
    expect(ownWords('Style a a a a a a', ['Style a', 'a a a a a'])).toBe('\n')
    expect(ownWords('Give Style checker computers of its own now', ['Give Style checker computers', 'checker computers of its own now'])).toBe('\n')
    expect(ownWords('Explain this diagramake it simpler, in my style', ['Explain this diagram', 'make it simpler'])).toBe('\n, in my style')
    expect(ownWords('ababa b', ['aba'])).toBe('\n b')
  })

  /** A message of 200,000 letters, twenty long stretches that cross themselves everywhere in it, and twenty that stand nowhere in it. */
  const long = 'a'.repeat(200_000)
  const crossing = (): string[] => Array.from({ length: MOST_SUGGESTED }, (_, at) => 'a'.repeat(100_000 - at))
  const nowhere = (): string[] => Array.from({ length: MOST_SUGGESTED }, (_, at) => `${'a'.repeat(1_000)}b${'a'.repeat(98_999 + at)}`)

  it('a long message with twenty long stretches that cross themselves everywhere goes out whole', () => {
    expect(ownWords(long, crossing())).toBe('\n')
  })

  itByTheClock('a long message with twenty long stretches that cross themselves everywhere is read in well under half a second', () => {
    const stretches = crossing()
    expect(quickestOf(3, () => ownWords(long, stretches))).toBeLessThan(500)
  })

  it('twenty long stretches that stand nowhere in a long message are found in no place of it', () => {
    expect(standingIn(long, nowhere())).toEqual([])
  })

  itByTheClock('twenty long stretches that stand nowhere in a long message are looked for in well under half a second', () => {
    const stretches = nowhere()
    expect(quickestOf(3, () => standingIn(long, stretches))).toBeLessThan(500)
  })

  it('a stretch is counted in every place it stands, places that cross each other too, and an empty one stands nowhere', () => {
    expect([timesIn('aaaa', 'aa'), timesIn('one two one', 'one'), timesIn('one', 'one two'), timesIn('one', '')]).toEqual([3, 2, 0, 0])
  })

  it('a message names the stretches that stand in it; one that holds more than a request may name is named whole', () => {
    expect(suggestedIn('Give X more. Thanks', ['Give X more.', 'What if the work doubles?'])).toEqual(['Give X more.'])
    const many = Array.from({ length: MOST_SUGGESTED + 1 }, (_, at) => `idea ${at}.`)
    expect(suggestedIn(many.slice(1).join(' '), many)).toEqual(many.slice(1))
    expect(suggestedIn(many.join(' '), many)).toEqual([many.join(' ')])
  })
})
