import { describe, expect, it } from 'vitest'
import { isState, READY_STATES, STATE_MAX_LENGTH, stateOf } from './shapeState'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('the state of a shape', () => {
  it('offers five ready words in their order, each of them a state', () => {
    expect(READY_STATES).toEqual(['planned', 'built', 'tested', 'open', 'closed'])
    for (const word of READY_STATES) expect(isState(word)).toBe(true)
  })

  it('takes any short word, and a few words on one line', () => {
    for (const word of ['Planned', 'in review', 'v2', 'blocked', 'x'.repeat(STATE_MAX_LENGTH)]) expect(isState(word)).toBe(true)
  })

  it('reads a text as the state a drawing keeps: on one line, with no space around it, however long', () => {
    expect(stateOf('  planned ')).toBe('planned')
    expect(stateOf(`in${made(0x0d, 0x0a)}review`)).toBe('in review')
    expect(stateOf(`${made(0x1b)}[31mbuilt`)).toBe('[31mbuilt')
    expect(stateOf('x'.repeat(40))).toBe('x'.repeat(40))
    expect(stateOf(`re${made(0x200b)}view`)).toBe(`re${made(0x200b)}view`)
  })

  it('keeps no half of a pair of surrogates that stands without its other half, and keeps a whole pair', () => {
    const letter = made(0x1f600)
    const [first, second] = letter.split('')
    expect(stateOf(`re${first}ady`)).toBe('ready')
    expect(stateOf(`re${second}ady`)).toBe('ready')
    expect(stateOf(`ready${first}`)).toBe('ready')
    expect(stateOf(`re${letter}ady`)).toBe(`re${letter}ady`)
    expect(stateOf(`re${first}${made(0x200d)}${second}ady`)).toBe(`re${made(0x200d)}ady`)
    expect(stateOf(`re${first}${made(0x07)}${second}ady`)).toBe(`re${letter}ady`)
    expect(stateOf(`${first} ready ${second}`)).toBe('ready')
    expect(stateOf(`re${first.repeat(1 << 20)}ady`)).toBe('ready')
    expect(stateOf(first)).toBeUndefined()
    expect(stateOf(`${second}${first}`)).toBeUndefined()
    expect(isState(`re${first}ady`)).toBe(false)
    expect(isState(`re${second}ady`)).toBe(false)
    expect(isState(`re${letter}ady`)).toBe(true)
  })

  it.each([
    ['an empty text', []],
    ['blanks', [0x20, 0x20]],
    ['a line break and a tab', [0x0a, 0x09]],
    ['a no-width space', [0x200b]],
    ['a byte-order mark', [0xfeff]],
    ['a no-break space', [0x00a0]],
    ['a wide space', [0x3000]],
    ['a soft hyphen', [0x00ad]],
    ['a filler', [0x3164]],
    ['a mark of direction', [0x202e]],
    ['a selector of a variant', [0xfe0f]],
    ['a tag', [0xe0061]],
    ['several of them with blanks between', [0x200b, 0x20, 0x2060, 0x00a0, 0x200d]],
  ])('a text that holds nothing but white space and marks of no width is no state: %s', (_what, codes) => {
    expect(stateOf(made(...codes))).toBeUndefined()
    expect(isState(made(...codes))).toBe(false)
  })

  it('holds a state to 24 characters', () => {
    expect(STATE_MAX_LENGTH).toBe(24)
    expect(isState('x'.repeat(STATE_MAX_LENGTH + 1))).toBe(false)
  })

  it.each([
    ['an empty text', ''],
    ['a text of blanks', '   '],
    ['a space at an end', 'planned '],
    ['a no-width space alone', made(0x200b)],
    ['a byte-order mark alone', made(0xfeff)],
    ['a no-break space alone', made(0x00a0)],
    ['a wide space alone', made(0x3000)],
    ['a word joiner and a joiner', made(0x2060, 0x200d)],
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
