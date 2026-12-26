import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LETTERS_LIMITS, LETTERS_SAY, lettersPath } from '../art/lettersPath'
import { ART_LIMITS, parseArtwork } from '../art/parse'
import { SENT_TEXT_SAYS, wordsAsPaths } from './sentArtwork'

/**
 * How much work the words of a sent picture are (src/api/sentArtwork.ts), counted and not clocked: the letters
 * that are laid out and the times that the parser reads the picture, whatever the picture holds.
 */

vi.mock('../art/lettersPath', async (original) => {
  const actual = await original<typeof import('../art/lettersPath')>()
  return { ...actual, lettersPath: vi.fn(actual.lettersPath) }
})

vi.mock('../art/parse', async (original) => {
  const actual = await original<typeof import('../art/parse')>()
  return { ...actual, parseArtwork: vi.fn(actual.parseArtwork) }
})

const asked = vi.mocked(lettersPath)
const parsed = vi.mocked(parseArtwork)

/** How many letters were laid out, kept or not, since the row began. */
function laidOut(): number {
  return asked.mock.results.reduce((sum, { value }) => sum + (value.letters ?? 0), 0)
}

const HEAVY = '%'.repeat(LETTERS_LIMITS.element)
const picture = (inside: string): string => `<svg viewBox="0 0 100 100">${inside}</svg>`
const rects = (count: number): string => '<rect width="5" height="5" fill="#112233"/>'.repeat(count)
const times = (sentence: string, count: number): string => `${sentence} (${count} times)`

describe('the letters that a sent picture has laid out', () => {
  beforeEach(() => {
    asked.mockClear()
  })

  it('are no more than the bound for texts that lie outside the frame, however many the picture holds', () => {
    // As many as a picture of the longest text takes.
    const texts = 3600
    const { said } = wordsAsPaths(picture(`<text x="5" y="-9" font-size="8">${HEAVY}</text>`.repeat(texts)))
    const laid = LETTERS_LIMITS.unkept / LETTERS_LIMITS.element
    expect(asked).toHaveBeenCalledTimes(laid)
    expect(laidOut()).toBe(LETTERS_LIMITS.unkept)
    expect(said).toEqual([times(LETTERS_SAY.frame, laid), times(SENT_TEXT_SAYS.unkept, texts - laid)])
  })

  it('are none where the picture is full of elements before the first text', () => {
    const { said } = wordsAsPaths(picture(`${rects(ART_LIMITS.elements)}${`<text x="5" y="50" font-size="8">${HEAVY}</text>`.repeat(1000)}`))
    expect(asked).not.toHaveBeenCalled()
    expect(said).toEqual([times(SENT_TEXT_SAYS.elements, 1000)])
  })

  it('are no more than the bound for texts whose paths pass the elements of a picture', () => {
    const word = `<text x="1" y="50" font-size="4">${'w'.repeat(LETTERS_LIMITS.element)}</text>`
    const { said } = wordsAsPaths(picture(`${rects(ART_LIMITS.elements - 1)}${word.repeat(1000)}`))
    const laid = LETTERS_LIMITS.unkept / LETTERS_LIMITS.element
    expect(laidOut()).toBe(LETTERS_LIMITS.unkept)
    expect(said).toEqual([times(SENT_TEXT_SAYS.elements, laid), times(SENT_TEXT_SAYS.unkept, 1000 - laid)])
  })

  it('count by the letter: a word after five short words outside the frame is laid', () => {
    const outside = '<text x="500" y="50" font-size="8">word</text>'.repeat(5)
    const { text, said } = wordsAsPaths(picture(`${outside}<text x="5" y="50" font-size="8">word</text>`))
    expect(laidOut()).toBe(24)
    expect(text).toContain('<path')
    expect(said[1]).toBe(times(LETTERS_SAY.frame, 5))
  })
})

describe('the times that the parser reads a sent picture for the raise of its words', () => {
  /** One reading is of the frame of the picture; the others are of the parts before a word. */
  const FRAME = 1
  const word = (attributes = ''): string => `<text x="5" y="50" font-size="8"${attributes}>w</text>`
  /** The raise that each path of the letters says, in the order of the picture. */
  const raises = (text: string): string[] => [...text.matchAll(/<path [^>]*data-raise="(\d)"/g)].map((found) => found[1])

  beforeEach(() => {
    parsed.mockClear()
  })

  it('is once for all the words that follow one another', () => {
    const { text } = wordsAsPaths(picture(`${rects(1)}${word().repeat(50)}`))
    expect(text.match(/<path/g)).toHaveLength(50)
    expect(parsed).toHaveBeenCalledTimes(FRAME + 1)
  })

  // As many words as a picture of that many parts or groups has room for.
  it.each([
    ['a part', rects(1), 29],
    ['a group that ends itself', '<g/>', 59],
    ['a group that says a colour', '<g fill="#445566"></g>', 59],
    ['an element that is not drawn', '<defs></defs>', 59],
  ])('is once in all where %s stands before every word', (_what, before, words) => {
    const { text } = wordsAsPaths(picture(`${before}${word()}`.repeat(words)))
    expect(text.match(/<path/g)).toHaveLength(words)
    expect(parsed).toHaveBeenCalledTimes(FRAME + 1)
  })

  it('is never for words that say their raise', () => {
    wordsAsPaths(picture(`${rects(3)}${`${word(' data-raise="2"')}${rects(1)}`.repeat(20)}`))
    expect(parsed).toHaveBeenCalledTimes(FRAME)
  })

  it('gives every word the raise that asking each time gave: one step above the highest part before it', () => {
    const raised = '<rect width="5" height="5" fill="#112233" data-raise="3"/>'
    const { text } = wordsAsPaths(picture(`${word()}${word()}${raised}${word()}${word()}`))
    expect(raises(text)).toEqual(['1', '1', '4', '4'])
  })

  it('raises a word above the parts before it alone: not above a part inside an element that is not drawn, nor above one after it', () => {
    const raised = (raise: number): string => `<rect width="5" height="5" fill="#112233" data-raise="${raise}"/>`
    const { text } = wordsAsPaths(picture(`${word()}<g>${raised(3)}</g>${word()}<defs>${raised(7)}</defs>${word()}${raised(5)}`))
    expect(raises(text)).toEqual(['1', '4', '4'])
  })

  it('raises the second of two words that are the same at one place above the part between them', () => {
    const { text } = wordsAsPaths(picture(`${word()}<rect width="5" height="5" fill="#112233" data-raise="3"/>${word()}`))
    expect(raises(text)).toEqual(['1', '4'])
  })
})
