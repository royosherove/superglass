import { describe, expect, it } from 'vitest'
import { readAnswers, usualAnswers } from '../../patterns/answers'
import { PATTERNS } from '../../patterns/registry'
import type { Pattern, Refused } from '../../patterns/types'
import { arrowStays, refusalOfAll, rowsOf, typedNumber, withAnswer, withTick } from './form'
import type { NumberRow, SeveralRow } from './form'

const pattern = PATTERNS[0]
const usual = usualAnswers(pattern)

/** A pattern of the test's own, for the kinds of row the first pattern does not ask yet. */
const choice = (id: string) => ({ id, name: `Choice ${id}`, says: id })
const WIDE: Pattern = {
  id: 'wide',
  name: 'Wide',
  about: 'A pattern of the test.',
  parts: [],
  make: () => {
    throw new Error('never made')
  },
  questions: [
    { id: 'many', ask: 'Which of four?', kind: 'one', usual: 'a', choices: ['a', 'b', 'c', 'd'].map(choice) },
    { id: 'ticks', ask: 'Which of these?', kind: 'several', usual: ['b'], choices: ['a', 'b', 'c'].map(choice) },
  ],
}

describe('the rows of a pattern’s questions', () => {
  it('are one for each question, in the pattern’s order, each with the question as its label and its answer', () => {
    const rows = rowsOf(pattern, usual)
    expect(rows.map((row) => [row.id, row.ask, row.value])).toEqual(pattern.questions.map((question) => [question.id, question.ask, usual[question.id]]))
  })

  it('give a number its least, its most, its step and its unit', () => {
    const question = pattern.questions.find((one) => one.kind === 'number')!
    const row = rowsOf(pattern, usual).find((one) => one.id === question.id)
    expect(row).toMatchObject({ kind: 'number', least: question.least, most: question.most, step: question.step, unit: question.unit })
  })

  it('lay two or three choices side by side, and more in a list to open', () => {
    expect(rowsOf(pattern, usual).filter((row) => row.kind === 'one').map((row) => row.as)).toEqual(['segmented', 'segmented'])
    expect(rowsOf(WIDE, usualAnswers(WIDE))[0]).toMatchObject({ kind: 'one', as: 'select', value: 'a' })
  })

  it('give a question that takes several its ticks', () => {
    expect(rowsOf(WIDE, usualAnswers(WIDE))[1]).toMatchObject({ kind: 'several', value: ['b'] })
  })

  it('grey a question out while the other answers leave it nothing to shape', () => {
    const idle = rowsOf(pattern, { ...usual, review: 'agent', release: 'pipeline' }).filter((row) => !row.shapes)
    expect(idle.map((row) => row.id)).toEqual(['reviewers'])
    expect(rowsOf(pattern, usual).every((row) => row.shapes)).toBe(true)
  })

  it('refuse an answer that is not offered under its own row, in the reader’s sentence, and no other row', () => {
    const rows = rowsOf(pattern, { ...usual, work: 0 })
    const said = (readAnswers(pattern, { work: 0 }) as Refused).refused
    expect(rows.map((row) => row.refused)).toEqual([said, undefined, undefined, undefined])
    expect(refusalOfAll(pattern, { ...usual, work: 0 })).toBe(said)
    expect(refusalOfAll(pattern, usual)).toBeNull()
  })
})

describe('a key or a press hands back new answers', () => {
  it('answers one question anew and leaves the others', () => {
    expect(withAnswer(usual, 'work', 60)).toEqual({ ...usual, work: 60 })
  })

  it('ticks a choice in the order the row lists them, and unticks it', () => {
    const row = rowsOf(WIDE, usualAnswers(WIDE))[1] as SeveralRow
    expect(withTick(usualAnswers(WIDE), row, 'a', true).ticks).toEqual(['a', 'b'])
    expect(withTick(usualAnswers(WIDE), row, 'b', false).ticks).toEqual([])
  })

  it('takes digits typed so far as a number at once, and nothing else', () => {
    expect([typedNumber('400'), typedNumber('0'), typedNumber('80+10'), typedNumber('4,5'), typedNumber('')]).toEqual([400, 0, null, null, null])
  })

  it('takes no arrow step past a number’s least or most', () => {
    const row = rowsOf(pattern, { ...usual, work: 400 })[0] as NumberRow
    expect([arrowStays(row, 'ArrowUp', false), arrowStays(row, 'ArrowDown', false), arrowStays(row, 'ArrowDown', true)]).toEqual([false, true, true])
    const least = rowsOf(pattern, { ...usual, work: row.least })[0] as NumberRow
    expect(arrowStays(least, 'ArrowDown', false)).toBe(false)
  })
})
