import { describe, expect, it } from 'vitest'
import { makeFrom, whatChanged } from '../../patterns/make'
import type { Made, Refused } from '../../patterns/types'
import { tell } from './said'

const PATTERN = 'ticket-to-production'
const usual = { pattern: PATTERN }
const pipeline = { pattern: PATTERN, answers: { release: 'pipeline' } }

describe('what is told of the answers in the rows', () => {
  it('is the maker’s drawing of them, with nothing said to have changed at first', () => {
    const told = tell(null, usual)
    expect(told.made?.says).toBe((makeFrom(usual) as Made).says)
    expect([told.refused, told.changed]).toEqual([null, null])
  })

  it('says what a new answer changed, in the maker’s sentence, from the drawing that was shown before it', () => {
    const before = tell(null, usual)
    const after = tell(before, pipeline)
    expect(after.changed).toBe(whatChanged(before.made as Made, after.made as Made))
    expect(tell(after, usual).changed).toBe(whatChanged(after.made as Made, before.made as Made))
  })

  it('keeps the line of the last change where the answers that are shown are given again', () => {
    const shown = tell(tell(null, usual), pipeline)
    expect(tell(shown, { ...pipeline }).changed).toBe(shown.changed)
    expect(tell(tell(null, usual), { ...usual }).changed).toBeNull()
  })

  it('keeps the last drawing and its line while the answers are refused, and says the maker’s refusal', () => {
    const shown = tell(tell(null, usual), pipeline)
    const refused = tell(shown, { pattern: PATTERN, answers: { work: 0 } })
    expect(refused.refused).toBe((makeFrom({ pattern: PATTERN, answers: { work: 0 } }) as Refused).refused)
    expect([refused.made, refused.changed]).toEqual([shown.made, shown.changed])
  })
})
