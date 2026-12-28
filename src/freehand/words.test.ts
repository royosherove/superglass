import { describe, expect, it, vi } from 'vitest'
import { BY_HAND_IN_A_LIST, BY_HAND_WORDS, DRAWS_BY_HAND, drawsByHand, LINES_ANSWERED, LINES_SAID, linesTurned } from './words'

// A stand-in of the shipped sets, of which two say that their lines are drawn by hand: no set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['pen', 'quill']) }))

const set = (shapeTheme: string) => ({ shapeTheme })

describe('what the app says when the lines of a drawing change', () => {
  it('a set draws lines by hand exactly where the one place says so of its id', () => {
    expect(['pen', 'quill', 'classic', 'slate', 'Pen', 'x-pen', ''].map(drawsByHand)).toEqual([true, true, false, false, false, false, false])
  })

  it('a change of set turns the lines both ways, and says how they are drawn now', () => {
    expect(linesTurned(set('classic'), set('pen'))).toBe('freehand')
    expect(linesTurned(set('quill'), set('slate'))).toBe('exact')
  })

  it('one set to another with the same lines turns nothing, and so says nothing new', () => {
    expect(linesTurned(set('pen'), set('quill'))).toBeNull()
    expect(linesTurned(set('classic'), set('slate'))).toBeNull()
    expect(linesTurned(set('pen'), set('pen'))).toBeNull()
  })

  it('says each sentence to the letter: to a person, to an agent, under the field and in a list', () => {
    expect(LINES_SAID).toEqual({ freehand: 'Lines and names are drawn by hand too.', exact: 'Lines are exact and names are printed again.' })
    expect(LINES_ANSWERED).toEqual({ freehand: 'Lines and names are now drawn by hand. Nothing of them changed in the file. A PowerPoint deck and a 3D model file keep printed names.', exact: 'Lines are exact and names are printed again.' })
    expect(DRAWS_BY_HAND).toBe('Draws pictures, lines and names by hand. Your diagram stays as it is.')
    expect(BY_HAND_IN_A_LIST).toBe('lines and names drawn by hand too')
  })

  it('finds such a set by three everyday words', () => {
    expect(BY_HAND_WORDS.split(' ')).toEqual(['sketch', 'pen', 'wobbly'])
  })

  it('every sentence is short and ends as a sentence does: one or two on one line for a person, no more than three for an agent', () => {
    for (const sentence of [...Object.values(LINES_SAID), DRAWS_BY_HAND]) expect(sentence).toMatch(/^[A-Z][^\n]{0,78}\.$/)
    for (const answer of Object.values(LINES_ANSWERED)) {
      const sentences = answer.split(/(?<=\.) /)
      expect(sentences.length).toBeLessThanOrEqual(3)
      for (const sentence of sentences) expect(sentence).toMatch(/^[A-Z][^\n]{0,78}\.$/)
    }
  })
})
