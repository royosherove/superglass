import { describe, expect, it } from 'vitest'
import { isAnswersSent, SENT_MOST, sentBoundsSays } from './sentAnswers'
import { MOST_QUESTIONS } from './types'

/** The answers that a door was sent are held to their bounds by their own keys, before any maker reads one. */

const letters = (count: number): string => 'a'.repeat(count)
const answersOf = (count: number): Record<string, number> => Object.fromEntries(Array.from({ length: count }, (_, at) => [`q${at}`, at]))
const textsOf = (count: number): string[] => Array.from({ length: count }, (_, at) => `t${at}`)

describe('the bounds of the answers that a door is sent', () => {
  it('are as many answers as a pattern may ask questions, 80 letters and a list of 20', () => {
    expect(SENT_MOST).toEqual({ answers: MOST_QUESTIONS, letters: 80, chosen: 20 })
  })

  it('take a number, a text and a list of texts, by the id of a question', () => {
    expect(isAnswersSent({})).toBe(true)
    expect(isAnswersSent({ work: 40, review: 'person', checks: ['lint', 'tests'], none: [] })).toBe(true)
  })

  it.each([
    ['the most answers', answersOf(SENT_MOST.answers), true],
    ['one answer more', answersOf(SENT_MOST.answers + 1), false],
    ['a text of the most letters', { review: letters(SENT_MOST.letters) }, true],
    ['a text of one letter more', { review: letters(SENT_MOST.letters + 1) }, false],
    ['an id of the most letters', { [letters(SENT_MOST.letters)]: 1 }, true],
    ['an id of one letter more', { [letters(SENT_MOST.letters + 1)]: 1 }, false],
    ['a list of the most texts', { checks: textsOf(SENT_MOST.chosen) }, true],
    ['a list of one text more', { checks: textsOf(SENT_MOST.chosen + 1) }, false],
    ['a list with a text of one letter more', { checks: [letters(SENT_MOST.letters + 1)] }, false],
  ])('at the edge: %s', (_what, given, kept) => {
    expect(isAnswersSent(given)).toBe(kept)
  })

  it.each([
    ['a list', []],
    ['a text', 'work=40'],
    ['a number', 40],
    ['null', null],
    ['true', true],
    ['an answer that is an object', { work: { most: 400 } }],
    ['an answer that is null', { work: null }],
    ['an answer that is true', { work: true }],
    ['a list that holds a number', { checks: [1] }],
    ['a list that holds a list', { checks: [['lint']] }],
    ['a key of the object that every object has, sent with an object', JSON.parse('{"__proto__":{"work":400}}')],
  ])('refuse %s', (_what, given) => {
    expect(isAnswersSent(given)).toBe(false)
  })

  it('read a key that every object has as one more id, by the keys that were sent alone', () => {
    expect(isAnswersSent(JSON.parse('{"__proto__":5,"constructor":"x","toString":["y"]}'))).toBe(true)
  })

  it('say themselves in one sentence that names each number', () => {
    expect(sentBoundsSays).toBe(`"answers" takes ${MOST_QUESTIONS} answers at the most, by the id of a question: each a number, a text of 80 letters at the most or a list of 20 such texts at the most.`)
  })
})
