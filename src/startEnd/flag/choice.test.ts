import { describe, expect, it } from 'vitest'
import { clothColour, DEFAULT_CHOICE, END_LOOKS, isDefaultChoice, MOTIONS, readChoice, SHOWN, SIZES, START_COLOURS, START_LOOKS } from './choice'

describe('the kept choice of the start and end flags', () => {
  it('is the defaults where nothing was kept: shown, waving a little, a play sign, a chequer, Large at the most, green', () => {
    expect(readChoice(null)).toEqual({ shown: 'always', motion: 'little', start: 'play', end: 'chequered', size: 'large', colour: 'green' })
    expect(readChoice({})).toEqual(DEFAULT_CHOICE)
  })

  it.each([
    ['shown', 'never'],
    ['motion', 'still'],
    ['motion', 'always'],
    ['start', 'plain'],
    ['end', 'square'],
    ['size', 'small'],
    ['colour', 'sky'],
  ] as const)('reads the field %s as %s and leaves the others at their defaults', (field, value) => {
    expect(readChoice({ [field]: value })).toEqual({ ...DEFAULT_CHOICE, [field]: value })
  })

  it('reads a field that holds what no row offers as its default, and keeps the fields beside it', () => {
    expect(readChoice({ shown: 'sometimes', motion: 'always', start: 7, end: null, size: 'huge' })).toEqual({ ...DEFAULT_CHOICE, motion: 'always' })
  })

  it('says whether a choice is the defaults', () => {
    expect(isDefaultChoice(readChoice(null))).toBe(true)
    expect(isDefaultChoice({ ...DEFAULT_CHOICE, end: 'square' })).toBe(false)
  })

  it('names every choice of a row once, in plain words, the default among them', () => {
    for (const [offered, fallback] of [
      [SHOWN, DEFAULT_CHOICE.shown],
      [MOTIONS, DEFAULT_CHOICE.motion],
      [START_LOOKS, DEFAULT_CHOICE.start],
      [END_LOOKS, DEFAULT_CHOICE.end],
      [SIZES, DEFAULT_CHOICE.size],
      [START_COLOURS, DEFAULT_CHOICE.colour],
    ] as const) {
      expect(new Set(offered.map((choice) => choice.label)).size).toBe(offered.length)
      expect(offered.map((choice) => choice.value)).toContain(fallback)
    }
    expect(MOTIONS.map((choice) => choice.label)).toEqual(['Still', 'Waves a little', 'Keeps waving'])
  })

  it('offers the start cloth four of the marks\' colours by their names there, green first, and no red', () => {
    expect(START_COLOURS.map((choice) => choice.label)).toEqual(['Green', 'Sky blue', 'Orange', 'Pink'])
    expect(START_COLOURS.map((choice) => clothColour(choice.value))).toEqual(['#009e73', '#56b4e9', '#e69f00', '#cc79a7'])
  })

  it('offers the sizes from the largest, the default, down to Small', () => {
    expect(SIZES.map((choice) => choice.label)).toEqual(['Large', 'Medium', 'Small'])
  })
})
