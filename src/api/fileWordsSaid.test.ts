import { describe, expect, it } from 'vitest'
import { describeChanges } from './diff'
import { HIDDEN_MARK, HOSTILE, styled, yard, yardOf, yardWithInside } from './testing/kilnYard'

/**
 * The four words of the style of a shape that a file alone says and the outline says in lines of its own
 * (`frame`, `titleAs`, `prompt`, `inks`): what the list of what changed says where one came, went or changed.
 */

const plain = yard()

/** Each word with a value that this build draws, how the line says that value, and what the line ends with where the word went. */
const WORDS = [
  { key: 'frame', word: 'frame', drawn: 'brackets', said: 'brackets', away: 'to the whole wall' },
  { key: 'titleAs', word: 'title place', drawn: 'tab', said: 'tab', away: 'to the corner' },
  { key: 'prompt', word: 'prompt', drawn: '$', said: '"$"', away: 'to no prompt' },
  { key: 'inks', word: 'inks', drawn: 'shell', said: 'shell', away: 'to one ink' },
] as const

describe.each(WORDS)('the $word of a shape in the list of what changed', ({ key, word, drawn, said, away }) => {
  const laid = styled(plain, 'kiln', key, drawn)
  const capital = drawn.toUpperCase() === drawn ? 'Q>' : `${drawn[0].toUpperCase()}${drawn.slice(1)}`

  it.each([
    ['the word came', plain, laid, [`changed the ${word} of kiln "Kiln" to ${said}`]],
    ['the word went', laid, plain, [`changed the ${word} of kiln "Kiln" ${away}`]],
    ['a word that differs in a capital alone', styled(plain, 'kiln', key, capital.toLowerCase()), styled(plain, 'kiln', key, capital), [`changed the ${word} of kiln "Kiln" to "${capital}"`]],
    ['the same word again', laid, styled(plain, 'kiln', key, drawn), []],
  ])('%s', (_what, before, now, lines) => {
    expect(describeChanges(before, now)).toEqual(lines)
  })

  it('twelve shapes that take the word are one counted line', () => {
    const twelve = yardOf(12)
    const all = Array.from({ length: 12 }, (_, at) => `b${at + 1}`).reduce((doc, shape) => styled(doc, shape, key, drawn), twelve)
    expect(describeChanges(twelve, all)).toEqual([`changed the ${word} of 12 shapes to ${said}`])
  })

  it('a shape of a diagram inside says its line under the name of that diagram', () => {
    const inside = yardWithInside()
    expect(describeChanges(inside, styled(inside, 'brick', key, drawn))).toEqual([`in sub-diagram g1 "Inside the kiln": changed the ${word} of brick "Brick" to ${said}`])
  })

  it.each(HOSTILE)('%s under the word is said short, on one line and in letters alone', (_what, value) => {
    const lines = describeChanges(plain, styled(plain, 'kiln', key, value))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(new RegExp(`^changed the ${word} of kiln "Kiln" to `))
    expect(lines[0]).not.toMatch(HIDDEN_MARK)
    expect(lines[0].length).toBeLessThan(500)
  })
})

describe('the four words beside each other', () => {
  it('a drawing that takes all four says four lines, in the order of the table', () => {
    const all = WORDS.reduce((doc, { key, drawn }) => styled(doc, 'kiln', key, drawn), plain)
    expect(describeChanges(plain, all)).toEqual(WORDS.map(({ word, said }) => `changed the ${word} of kiln "Kiln" to ${said}`))
  })

  it('a prompt of signs alone stands between quotation marks', () => {
    expect(describeChanges(plain, styled(plain, 'kiln', 'prompt', '>>>'))).toEqual(['changed the prompt of kiln "Kiln" to ">>>"'])
  })

  it('a word of frame that no version knows stands between quotation marks', () => {
    expect(describeChanges(plain, styled(plain, 'kiln', 'frame', 'trellis'))).toEqual(['changed the frame of kiln "Kiln" to "trellis"'])
  })
})
