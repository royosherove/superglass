import { describe, expect, it } from 'vitest'
import { baselineOf, blockWidth, fitText, labelFontCovers, LINE_HEIGHT, measureText, measureTextFromTable, MIN_FIT, tidyLabel, wrapText } from './text'

describe('measureText', () => {
  it('uses the label font table when there is no canvas (Node)', () => {
    expect(typeof document).toBe('undefined')
    // "Box" in Barlow Semi Condensed 700: B 545 + o 503 + x 488 = 1536 / 1000 em
    expect(measureText('Box', 10, true)).toBeCloseTo(15.36, 5)
    // weight 500: B 540 + o 490 + x 449
    expect(measureText('Box', 10, false)).toBeCloseTo(14.79, 5)
    expect(measureText('Box', 20, true)).toBeCloseTo(30.72, 5)
    expect(measureText('', 10, true)).toBe(0)
  })

  it('narrows italics and widens bold', () => {
    const regular = measureTextFromTable('Service gateway', 15, false, false)
    expect(measureTextFromTable('Service gateway', 15, false, true)).toBeCloseTo(regular * 0.97, 5)
    expect(measureTextFromTable('Service gateway', 15, true, false)).toBeGreaterThan(regular)
  })

  it('gives characters outside the font a sensible width', () => {
    const em = 10
    expect(measureTextFromTable('東京', em)).toBeCloseTo(2 * em, 5) // full width
    expect(measureTextFromTable('שלום', em)).toBeGreaterThan(1.5 * em) // fallback font average
    expect(measureTextFromTable('e\u0301', em)).toBeCloseTo(measureTextFromTable('e', em), 5) // combining accent
    expect(measureTextFromTable('a\u200bb', em)).toBeCloseTo(measureTextFromTable('ab', em), 5) // zero-width space
  })

  it('knows which characters the label font can draw', () => {
    expect(labelFontCovers('Größe: 50 € – “fine”…\nnext line')).toBe(true)
    expect(labelFontCovers('A → B')).toBe(false)
    expect(labelFontCovers('שלום')).toBe(false)
    expect(labelFontCovers('東京')).toBe(false)
  })
})

describe('wrapText', () => {
  const width = (s: string, size = 10, bold = false) => measureText(s, size, bold)

  it('keeps text that fits on one line', () => {
    expect(wrapText('API gateway', 500, 15, true)).toEqual(['API gateway'])
  })

  it('breaks between words and never exceeds the width', () => {
    const lines = wrapText('Person writing code for the new feature', 60, 10)
    expect(lines.length).toBeGreaterThan(2)
    expect(lines.join(' ')).toBe('Person writing code for the new feature')
    for (const line of lines) expect(width(line)).toBeLessThanOrEqual(60)
  })

  it('fills each line as far as it can (greedy)', () => {
    const lines = wrapText('aa bb cc dd', width('aa bb') + 0.01, 10)
    expect(lines).toEqual(['aa bb', 'cc dd'])
  })

  it('honours explicit line breaks, including empty lines', () => {
    expect(wrapText('first\nsecond', 1000, 10)).toEqual(['first', 'second'])
    expect(wrapText('first\r\n\r\nthird', 1000, 10)).toEqual(['first', '', 'third'])
    expect(wrapText('a\n', 1000, 10)).toEqual(['a', ''])
  })

  it('collapses runs of spaces and ignores leading and trailing ones', () => {
    expect(wrapText('  two   words  ', 1000, 10)).toEqual(['two words'])
  })

  it('splits a word that is wider than the line', () => {
    const lines = wrapText('Supercalifragilistic', 30, 10)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe('Supercalifragilistic')
    for (const line of lines) expect(width(line)).toBeLessThanOrEqual(30)
  })

  it('always makes progress, even when nothing fits', () => {
    expect(wrapText('abc', 0.5, 10)).toEqual(['a', 'b', 'c'])
    expect(wrapText('😀😀', 1, 10)).toEqual(['😀', '😀']) // split between characters, not inside a surrogate pair
  })

  it('does not wrap when the width is not a positive number', () => {
    const long = 'one two three four five six seven eight nine ten'
    expect(wrapText(long, 0, 10)).toEqual([long])
    expect(wrapText(long, Number.NaN, 10)).toEqual([long])
    expect(wrapText(long, Infinity, 10)).toEqual([long])
  })

  it('wraps bold text earlier than regular text', () => {
    const text = 'Production issue tracker'
    const limit = width(text, 15, false) + 0.01
    expect(wrapText(text, limit, 15, false)).toHaveLength(1)
    expect(wrapText(text, limit, 15, true).length).toBeGreaterThan(1)
  })

  it('may break a line after a hyphen', () => {
    const fixed = (s: string) => s.length * 10
    expect(wrapText('front-end service', 100, 10, false, { measure: fixed })).toEqual(['front-end', 'service'])
    expect(wrapText('front-end service', 70, 10, false, { measure: fixed })).toEqual(['front-', 'end', 'service'])
    expect(wrapText('read|write', 60, 10, false, { measure: fixed })).toEqual(['read|', 'write'])
    expect(wrapText('a - b', 1000, 10, false, { measure: fixed })).toEqual(['a - b'])
  })

  it('wraps with a custom measurer', () => {
    const fixed = (s: string) => s.length * 10
    expect(wrapText('aaaa bbbb cccc', 90, 10, false, { measure: fixed })).toEqual(['aaaa bbbb', 'cccc'])
  })
})

describe('fitText', () => {
  const fixed = (s: string, size: number) => s.length * size * 0.5 // every character is half an em wide

  it('keeps the font size when the text fits', () => {
    expect(fitText('API gateway', 15, 144, 68, true)).toEqual({ fontSize: 15, lines: ['API gateway'] })
  })

  it('steps the font down until the block is no taller than the room', () => {
    // 4 words of 5 characters: at 20 units a line holds one word (two would need 110 of the 100 units),
    // so the block is 4 lines = 96 tall; from 18.4 units down two words share a line and it is 2 lines.
    const fitted = fitText('alpha bravo delta gamma', 20, 100, 50, false, { measure: fixed })
    expect(fitted.lines).toEqual(['alpha bravo', 'delta gamma'])
    expect(fitted.fontSize).toBeLessThan(20)
    expect(fitted.fontSize).toBeGreaterThanOrEqual(20 * MIN_FIT)
    expect(fitted.lines.length * LINE_HEIGHT * fitted.fontSize).toBeLessThanOrEqual(50)
    // the largest size on the ladder of 4% steps that fits
    expect(fixed('alpha bravo', fitted.fontSize / 0.96 + 0.8)).toBeGreaterThan(100)
  })

  it('prefers a smaller size to splitting a word', () => {
    // "extraordinary" (13 characters) is 65 wide at 10 units: too wide for 60, whole at 9.2 units.
    const fitted = fitText('extraordinary', 10, 60, 100, false, { measure: fixed })
    expect(fitted.lines).toEqual(['extraordinary'])
    expect(fitted.fontSize).toBeCloseTo(9.2, 6)
  })

  it('stops at the floor and lets the text overflow', () => {
    const fitted = fitText('one two three four five six seven eight nine ten', 20, 40, 30, false, { measure: fixed })
    expect(fitted.fontSize).toBeCloseTo(20 * MIN_FIT, 6)
    expect(fitted.lines.length).toBeGreaterThan(2)
  })

  it('never shrinks when there is no height to stay within', () => {
    const fitted = fitText('one two three four five six', 20, 60, Infinity, false, { measure: fixed })
    expect(fitted.fontSize).toBe(20)
    expect(fitted.lines).toEqual(['one', 'two', 'three', 'four', 'five', 'six'])
  })
})

describe('label helpers', () => {
  it('measures the widest line of a block', () => {
    expect(blockWidth(['a', 'wider line', ''], 10, false, false)).toBeCloseTo(measureText('wider line', 10), 5)
    expect(blockWidth([], 10, false, false)).toBe(0)
  })

  it('centres capitals in their line box', () => {
    const size = 20
    const lineHeight = size * LINE_HEIGHT
    // cap height is 0.7 em: the capitals of the first line span baseline - 14 … baseline
    const baseline = baselineOf(0, 100, size, lineHeight)
    expect((baseline - 14 + baseline) / 2).toBeCloseTo(100 + lineHeight / 2, 5)
    expect(baselineOf(2, 100, size, lineHeight) - baseline).toBeCloseTo(2 * lineHeight, 5)
  })

  it('tidies labels', () => {
    expect(tidyLabel('\n\n  Title  \nline two   \n\n')).toBe('  Title\nline two')
    expect(tidyLabel('   \n  ')).toBe('')
    expect(tidyLabel('a\r\nb')).toBe('a\nb')
  })
})
