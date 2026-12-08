import { describe, expect, it } from 'vitest'
import { usualAnswers } from '../../patterns/answers'
import { PATTERNS } from '../../patterns/registry'
import { keptWith, lastAnswersIn } from './kept'

const pattern = PATTERNS[0]
const usual = usualAnswers(pattern)

describe('the last answers given to a pattern, kept in this browser', () => {
  it('are the usual ones while nothing is kept', () => {
    expect(lastAnswersIn(null, pattern)).toEqual(usual)
  })

  it('are what was kept, with the usual answer for a question that was not', () => {
    const text = keptWith(null, pattern, { work: 60 })
    expect(lastAnswersIn(text, pattern)).toEqual({ ...usual, work: 60 })
  })

  it('keep each pattern’s answers beside the others’', () => {
    const text = keptWith(JSON.stringify({ other: { a: 1 } }), pattern, { ...usual, work: 80 })
    expect(JSON.parse(text)).toEqual({ other: { a: 1 }, [pattern.id]: { ...usual, work: 80 } })
  })

  it('give way to the usual answers where what is kept is no longer offered, or is no answers at all', () => {
    expect(lastAnswersIn(JSON.stringify({ [pattern.id]: { work: 0 } }), pattern)).toEqual(usual)
    expect(lastAnswersIn('not json', pattern)).toEqual(usual)
    expect(lastAnswersIn(JSON.stringify([1, 2]), pattern)).toEqual(usual)
  })
})
