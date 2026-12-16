import { describe, expect, it } from 'vitest'
import { isState, READY_STATES, STATE_MAX_LENGTH } from './shapeState'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('the state of a shape', () => {
  it('offers five ready words in their order, each of them a state', () => {
    expect(READY_STATES).toEqual(['planned', 'built', 'tested', 'open', 'closed'])
    for (const word of READY_STATES) expect(isState(word)).toBe(true)
  })

  it('takes any short word, and a few words on one line', () => {
    for (const word of ['Planned', 'in review', 'v2', 'blocked', 'x'.repeat(STATE_MAX_LENGTH)]) expect(isState(word)).toBe(true)
  })

  it('holds a state to 24 characters', () => {
    expect(STATE_MAX_LENGTH).toBe(24)
    expect(isState('x'.repeat(STATE_MAX_LENGTH + 1))).toBe(false)
  })

  it.each([
    ['an empty text', ''],
    ['a text of blanks', '   '],
    ['a space at an end', 'planned '],
    ['a line break', `in${made(0x0a)}review`],
    ['a tab', `in${made(0x09)}review`],
    ['a control character of a terminal', `${made(0x1b)}[31mbuilt`],
    ['a number', 3],
    ['true', true],
    ['null', null],
    ['a list', ['planned']],
    ['an object', { state: 'planned' }],
    ['nothing', undefined],
  ])('%s is not a state as a drawing keeps one', (_what, value) => {
    expect(isState(value)).toBe(false)
  })
})
