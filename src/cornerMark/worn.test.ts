import { describe, expect, it } from 'vitest'
import { READY_STATES, STATE_MAX_LENGTH } from '../model/shapeState'
import { marksOf } from './worn'

/** The marks a shape wears: one for its state, said in words that are safe inside other words. */

/** A mark that turns the direction of the text after it, a break of a line and a separator of lines, by their numbers. */
const OVERRIDE = String.fromCodePoint(0x202e)
const LINE_BREAK = String.fromCodePoint(0x0a)
const LINE_SEPARATOR = String.fromCodePoint(0x2028)

describe('marksOf: the marks a shape wears', () => {
  it('is empty for a shape with no state, and for a state of which nothing is left', () => {
    expect(marksOf({})).toEqual([])
    expect(marksOf({ state: '' })).toEqual([])
    expect(marksOf({ state: OVERRIDE })).toEqual([])
  })

  it.each(READY_STATES)('gives the ready word %s its own form at the bottom left and says "State:" and the word', (word) => {
    expect(marksOf({ state: word })).toEqual([{ role: 'state', corner: 'bottom-left', form: word, word, says: `State: ${word}` }])
  })

  it('reads a ready word whatever its case and its white space, and says it as it is written', () => {
    expect(marksOf({ state: ' Built ' })).toMatchObject([{ form: 'built', word: 'Built', says: 'State: Built' }])
    expect(marksOf({ state: 'TESTED' })).toMatchObject([{ form: 'tested' }])
  })

  it('gives every other word the one other form', () => {
    expect(marksOf({ state: 'in review' })).toMatchObject([{ form: 'other', word: 'in review', says: 'State: in review' }])
    expect(marksOf({ state: 'plan' })).toMatchObject([{ form: 'other' }])
  })

  it('says a word on one line with no mark that turns the text, and still knows a ready word under such a mark', () => {
    const [mark] = marksOf({ state: `${OVERRIDE}closed${LINE_BREAK}now${LINE_SEPARATOR}` })
    expect(mark.word).not.toContain(OVERRIDE)
    expect(mark.word).not.toContain(LINE_BREAK)
    expect(mark.word).not.toContain(LINE_SEPARATOR)
    expect(mark.says).toBe(`State: ${mark.word}`)
    expect(marksOf({ state: `${OVERRIDE}closed` })).toMatchObject([{ form: 'closed', word: 'closed' }])
  })

  it('cuts a word where a state ends, never through a letter of two halves', () => {
    const long = marksOf({ state: 'x'.repeat(STATE_MAX_LENGTH + 16) })[0]
    expect(long.word).toBe('x'.repeat(STATE_MAX_LENGTH))
    const face = String.fromCodePoint(0x1f600)
    const faces = marksOf({ state: `${'y'.repeat(STATE_MAX_LENGTH - 1)}${face}` })[0]
    expect(faces.word).toBe('y'.repeat(STATE_MAX_LENGTH - 1))
  })
})

describe('marksOf: the sign of a zone', () => {
  const sign = { role: 'sign', corner: 'top-left', artwork: 'aws-res-organizations-account', word: 'AWS account', says: 'AWS account' }

  it('gives an AWS account zone the picture of an account at its top left, with no form', () => {
    const marks = marksOf({ kind: 'zone', concept: 'aws-account' })
    expect(marks).toEqual([sign])
    expect(marks[0].form).toBeUndefined()
  })

  it('gives no sign to the plain account zone, to any other zone, or to a shape with no concept', () => {
    expect(marksOf({ kind: 'zone', concept: 'cloud-account' })).toEqual([])
    expect(marksOf({ kind: 'zone', concept: 'zone' })).toEqual([])
    expect(marksOf({ kind: 'zone' })).toEqual([])
  })

  it('gives no sign to a shape of that concept that is no zone any more', () => {
    expect(marksOf({ kind: 'box', concept: 'aws-account' })).toEqual([])
    expect(marksOf({ concept: 'aws-account' })).toEqual([])
  })

  it('says the state first and the sign after it, and a state mark has no artwork', () => {
    const marks = marksOf({ kind: 'zone', concept: 'aws-account', state: 'built' })
    expect(marks.map((mark) => mark.role)).toEqual(['state', 'sign'])
    expect(marks[0].artwork).toBeUndefined()
    expect(marks[1]).toEqual(sign)
  })
})
