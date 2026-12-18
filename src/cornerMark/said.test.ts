import { describe, expect, it } from 'vitest'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import { stateSaid } from './said'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('stateSaid: a state as it is set into other words', () => {
  it('says a state of a fitting length on one line, with no mark that turns the direction of a text', () => {
    expect(stateSaid(`${made(0x202e)}in${made(0x0a)}review`)).toBe('in review')
    expect(stateSaid(made(0x202e))).toBe('')
  })

  it('says no half of a pair of surrogates that stands without its other half', () => {
    const [first, second] = made(0x1f600).split('')
    expect(stateSaid(`re${first}ady`)).toBe('ready')
    expect(stateSaid(`${second} ready ${first}`)).toBe('ready')
    expect(stateSaid(`${second}${first}`)).toBe('')
  })

  it('cuts where a state ends, never through a letter of two halves', () => {
    expect(stateSaid('x'.repeat(STATE_MAX_LENGTH + 9))).toBe('x'.repeat(STATE_MAX_LENGTH))
    expect(stateSaid(`${'y'.repeat(STATE_MAX_LENGTH - 1)}${made(0x1f600)}`)).toBe('y'.repeat(STATE_MAX_LENGTH - 1))
  })

  it('cuts before a flag that is written with tag letters where the flag does not fit whole', () => {
    // A black flag, the tag letters g, b, e, n, g and the tag that ends them.
    const flag = made(0x1f3f4, 0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f)
    expect(stateSaid(`ab${flag}`)).toBe(`ab${flag}`)
    expect(stateSaid(`${'a'.repeat(STATE_MAX_LENGTH - 4)}${flag}`)).toBe('a'.repeat(STATE_MAX_LENGTH - 4))
  })

  it('leaves no blank at the cut', () => {
    expect(stateSaid(`${'b'.repeat(STATE_MAX_LENGTH - 1)} c`)).toBe('b'.repeat(STATE_MAX_LENGTH - 1))
  })
})
