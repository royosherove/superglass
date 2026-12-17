import { describe, expect, it } from 'vitest'
import { measureMono } from './monoWords'
import { baselineOf, blockWidth, fitText, keepsWordsWhole, labelFontCovers, LINE_HEIGHT, measureText, measureTextFromTable, MIN_FIT, tidyLabel, wrapText } from './text'
import type { FittedText, TextMeasurer, WrapOptions } from './text'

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

describe('wrapText that keeps a word whole', () => {
  /** Every letter is as wide as the font is high: a line of 90 holds nine letters at size 10. */
  const fixed = (s: string, size: number) => Array.from(s).length * size
  const whole = (text: string, maxWidth: number) => wrapText(text, maxWidth, 10, false, { measure: fixed, wholeWords: true })
  const WORD = 'Supercalifragilistic'

  it('sets a word that is wider than the line alone on a line: the line before it ends and the next word begins a new one', () => {
    expect(whole(`to the ${WORD} end of it`, 90)).toEqual(['to the', WORD, 'end of it'])
    expect(whole(WORD, 90)).toEqual([WORD])
  })

  it('breaks a text with no such word where the wrap breaks it without whole words', () => {
    for (const text of ['to the end of it and back', 'a  front-end   for   every team', 'one\n\ntwo three four']) {
      expect(whole(text, 90), text).toEqual(wrapText(text, 90, 10, false, { measure: fixed }))
    }
  })

  it('keeps a word of 60 letters whole and cuts one of 61 between letters, to the lines of the wrap without whole words', () => {
    const [sixty, longer] = ['a'.repeat(60), 'a'.repeat(61)]
    expect(whole(`to ${sixty} end`, 90)).toEqual(['to', sixty, 'end'])
    expect(whole(`to ${longer} end`, 90)).toEqual(wrapText(`to ${longer} end`, 90, 10, false, { measure: fixed }))
    expect(whole(longer, 90).map((line) => line.length)).toEqual([9, 9, 9, 9, 9, 9, 7])
  })

  it('still breaks after a hyphen, and keeps each part of the word whole', () => {
    expect(whole('a front-end', 60)).toEqual(['a', 'front-', 'end'])
    expect(whole(`${WORD}-end`, 90)).toEqual([`${WORD}-`, 'end'])
  })

  it('keeps a typed line break and an empty line', () => {
    expect(whole(`one\n\n${WORD}\ntwo`, 90)).toEqual(['one', '', WORD, 'two'])
  })

  it('counts a wide letter of two code units as one letter of its word', () => {
    expect(whole('😀😀😀 a', 20)).toEqual(['😀😀😀', 'a'])
  })

  it('keeps a bold word whole that is wider than the line only in bold', () => {
    const room = measureText('Compliance', 10)
    expect(measureText('Compliance', 10, true)).toBeGreaterThan(room)
    expect(wrapText('Compliance', room, 10, true, { wholeWords: true })).toEqual(['Compliance'])
  })

  it('keeps the size and the word where there is no height to stay within', () => {
    expect(fitText(WORD, 20, 60, Infinity, false, { measure: fixed, wholeWords: true })).toEqual({ fontSize: 20, lines: [WORD] })
  })

  it('cuts the word between letters where whole words are not asked for', () => {
    const cut = ['to the', 'Supercali', 'fragilist', 'ic end']
    expect(wrapText(`to the ${WORD} end`, 90, 10, false, { measure: fixed })).toEqual(cut)
    expect(wrapText(`to the ${WORD} end`, 90, 10, false, { measure: fixed, wholeWords: false })).toEqual(cut)
  })

  it('is asked for everywhere, and on the face of a shape for every text but one that the app cuts', () => {
    expect((['face', 'below', 'corner', 'line'] as const).map((place) => keepsWordsWhole(place, WORD))).toEqual([true, true, true, true])
    const made = String.fromCodePoint(0x61).repeat(61)
    expect((['face', 'below', 'corner', 'line'] as const).map((place) => keepsWordsWhole(place, made))).toEqual([false, true, true, true])
  })

  it('on a face the letters shrink first: a word fits at full size, fits at a smaller size, or stays whole at the smallest', () => {
    // WORD has 20 letters of an em each: 200 wide at the size 10 and 120 at the smallest, 6.
    const fitted = (room: number) => fitText(WORD, 10, room, 100, false, { measure: fixed, wholeWords: true })
    expect(fitted(200)).toEqual({ fontSize: 10, lines: [WORD] })
    const smaller = fitted(150)
    expect(smaller.lines).toEqual([WORD])
    expect(smaller.fontSize).toBeLessThan(10)
    expect(smaller.fontSize).toBeGreaterThan(10 * MIN_FIT)
    const smallest = fitted(100)
    expect(smallest.lines).toEqual([WORD])
    expect(smallest.fontSize).toBeCloseTo(10 * MIN_FIT, 6)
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

/**
 * The plain wrap: before every line it measures the whole rest of a word. It is slow for a long word and easy to
 * see right; it stands here alone, and the wrap of text.ts must give its lines.
 */
const BREAK_AFTER = /[-|\u2010\u2012-\u2014]/

function breakablePieces(paragraph: string): Array<{ text: string; spaced: boolean }> {
  const pieces: Array<{ text: string; spaced: boolean }> = []
  for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
    let piece = ''
    let first = true
    const flush = () => {
      if (!piece) return
      pieces.push({ text: piece, spaced: first })
      piece = ''
      first = false
    }
    for (const ch of word) {
      piece += ch
      if (BREAK_AFTER.test(ch)) flush()
    }
    flush()
  }
  return pieces
}

function plainWrap(text: string, maxWidth: number, fontSize: number, bold: boolean, options: WrapOptions): { lines: string[]; brokenWords: number } {
  const measure = options.measure ?? measureText
  const italic = options.italic ?? false
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : Infinity
  const fits = (s: string) => measure(s, fontSize, bold, italic) <= limit
  const lines: string[] = []
  let brokenWords = 0

  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    const pieces = breakablePieces(paragraph)
    if (pieces.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const piece of pieces) {
      const candidate = line ? `${line}${piece.spaced ? ' ' : ''}${piece.text}` : piece.text
      if (fits(candidate)) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      let rest = Array.from(piece.text)
      if (rest.length > 1 && !fits(piece.text)) brokenWords++
      while (rest.length > 1 && !fits(rest.join(''))) {
        let count = 1
        while (count < rest.length - 1 && fits(rest.slice(0, count + 1).join(''))) count++
        lines.push(rest.slice(0, count).join(''))
        rest = rest.slice(count)
      }
      line = rest.join('')
    }
    lines.push(line)
  }
  return { lines, brokenWords }
}

/** The sizes that `fitText` tries, over the plain wrap: from the size asked for down to `MIN_FIT` of it, by 0.04. */
function plainFit(text: string, fontSize: number, maxWidth: number, maxHeight: number, bold: boolean, options: WrapOptions): FittedText {
  if (!Number.isFinite(maxHeight)) return { fontSize, lines: plainWrap(text, maxWidth, fontSize, bold, options).lines }
  let withBrokenWords: FittedText | null = null
  for (let scale = 1; scale > MIN_FIT - 1e-6; scale -= 0.04) {
    const size = fontSize * scale
    const { lines, brokenWords } = plainWrap(text, maxWidth, size, bold, options)
    if (lines.length * LINE_HEIGHT * size > maxHeight + 1e-6) continue
    if (brokenWords === 0) return { fontSize: size, lines }
    withBrokenWords ??= { fontSize: size, lines }
  }
  if (withBrokenWords) return withBrokenWords
  const size = fontSize * MIN_FIT
  return { fontSize: size, lines: plainWrap(text, maxWidth, size, bold, options).lines }
}

describe('the wrap, held to the plain wrap', () => {
  /** A repeatable source of numbers from 0 up to 1, so that a text that differs can be made again. */
  function seeded(seed: number): () => number {
    let state = seed >>> 0
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0
      return state / 2 ** 32
    }
  }

  const between = (first: number, last: number): string[] => Array.from({ length: last - first + 1 }, (_, at) => String.fromCodePoint(first + at))
  const LATIN = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;/_()']
  const ACCENTED = between(0xe0, 0xff)
  const GREEK = between(0x3b1, 0x3c9)
  const CYRILLIC = between(0x430, 0x44f)
  const HEBREW_WITH_POINTS = [...between(0x5d0, 0x5ea), ...between(0x5b0, 0x5bc)]
  const ARABIC_WITH_MARKS = [...between(0x621, 0x64a), ...between(0x64b, 0x652)]
  const A_WHOLE_EM_WIDE = between(0x4e00, 0x4e2f)
  // Emoji, two joined by U+200D, a family of three, two flags, and two signs with U+FE0F.
  const PICTURES = ['\u{1f680}', '\u{1f389}', '\u{1f469}\u200d\u{1f4bb}', '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u{1f1eb}\u{1f1f7}', '\u{1f1ef}\u{1f1f5}', '\u2764\ufe0f', '\u2601\ufe0f']
  // Marks that join the letter before them, and two letters of no width.
  const JOINING = ['\u0301', '\u0303', '\u0308', '\u200b', '\u200d']
  const BREAKS = ['-', '|', '\u2010', '\u2012', '\u2013', '\u2014']
  const BLANKS = [' ', ' ', ' ', ' ', '\t', '   ', ' \t ', '\n', '\r\n', '\r', '\n\n']
  const FAMILIES = [
    LATIN,
    [...LATIN, ...BREAKS],
    [...LATIN, ...ACCENTED, ...JOINING],
    GREEK,
    CYRILLIC,
    HEBREW_WITH_POINTS,
    ARABIC_WITH_MARKS,
    A_WHOLE_EM_WIDE,
    PICTURES,
    [...LATIN, ...GREEK, ...A_WHOLE_EM_WIDE, ...PICTURES, ...JOINING, ...BREAKS],
  ]

  /** No sum of letters, as a canvas is none: a little comes off between some pairs, and no text is narrower than its beginning. */
  const kerned: TextMeasurer = (text, fontSize) => {
    let width = 0
    let before: number | null = null
    for (const letter of text) {
      const code = letter.codePointAt(0) ?? 0
      width += (before !== null && (before + code) % 5 === 0 ? 0.35 : 0.6) * fontSize
      before = code
    }
    return width
  }

  const sameLines = (lines: readonly string[], others: readonly string[]) => lines.length === others.length && lines.every((line, at) => line === others[at])

  it('gives the lines and the size of the plain wrap for thousands of made texts', () => {
    const next = seeded(20261214)
    const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
    const word = (): string => {
      const family = pick(FAMILIES)
      const letters = next() < 0.012 ? 150 + Math.floor(next() * 250) : 1 + Math.floor(next() ** 2 * 40)
      return Array.from({ length: letters }, () => pick(family)).join('')
    }
    const made = (): string => (next() < 0.15 ? word() : Array.from({ length: 1 + Math.floor(next() * 10) }, () => `${next() < 0.1 ? pick(BLANKS) : ''}${word()}${pick(BLANKS)}`).join(''))

    // Every letter the same width, and the letters that it is handed counted.
    let handed = 0
    const counted: TextMeasurer = (text, fontSize) => {
      const letters = Array.from(text).length
      handed += letters
      return letters * 0.5 * fontSize
    }
    const measures: [string, TextMeasurer | undefined][] = [['the default', undefined], ['the monospace font', measureMono], ['every letter the same', counted], ['kerned pairs', kerned]]

    const differing: string[] = []
    for (let text = 0; text < 5000; text++) {
      const words = made()
      const size = 6 + next() * 30
      const width = next() < 0.1 ? pick([0, -40, Number.NaN, Infinity]) : size * (0.2 + next() ** 2 * Array.from(words).length * 0.7)
      const height = next() < 0.15 ? Infinity : (1 + Math.floor(next() ** 2 * 30)) * LINE_HEIGHT * size
      const [bold, italic] = [next() < 0.5, next() < 0.3]
      const [measuredBy, measure] = pick(measures)
      const options: WrapOptions = { italic, measure }

      handed = 0
      const lines = wrapText(words, width, size, bold, options)
      const fitted = fitText(words, size, width, height, bold, options)
      const lettersHanded = handed
      handed = 0
      const plain = plainWrap(words, width, size, bold, options)
      const plainFitted = plainFit(words, size, width, height, bold, options)

      const same = sameLines(lines, plain.lines) && fitted.fontSize === plainFitted.fontSize && sameLines(fitted.lines, plainFitted.lines)
      // A text in which no word is split costs no more letters than by the plain wrap.
      const dearer = plain.brokenWords === 0 && lettersHanded > handed
      if (same && !dearer) continue
      const asked = `${JSON.stringify(words)} at width ${width}, size ${size}, height ${height}, ${bold ? 'bold' : 'regular'}, ${italic ? 'slanted' : 'upright'}, measured by ${measuredBy}`
      const got = same
        ? `${lettersHanded} letters measured where the plain wrap measures ${handed}`
        : `${JSON.stringify(lines)}, fitted at ${fitted.fontSize} as ${JSON.stringify(fitted.lines)}; the plain wrap: ${JSON.stringify(plain.lines)}, fitted at ${plainFitted.fontSize} as ${JSON.stringify(plainFitted.lines)}`
      differing.push(`${asked}: ${got}`)
    }
    expect(differing.slice(0, 3)).toEqual([])
  })

  it('cuts a long word into lines that fit or are one letter, also where a longer text can be narrower', () => {
    const next = seeded(1214)
    // At a "v" this measure takes off more than the letter is wide.
    const dips: TextMeasurer = (text, fontSize) => Array.from(text).reduce((width, letter) => width + (letter === 'v' ? -1.5 : 1) * fontSize, 0)
    const letters = 'abcdefghijklmnopqrstuv'
    for (let made = 0; made < 1200; made++) {
      const length = next() < 0.3 ? 201 + Math.floor(next() * 400) : 2 + Math.floor(next() * 199)
      const word = Array.from({ length }, () => letters[Math.floor(next() * letters.length)]).join('')
      const width = 1 + Math.floor(next() ** 2 * 60)
      const lines = wrapText(word, width, 1, false, { measure: dips })
      expect(lines.join(''), `at width ${width}`).toBe(word)
      expect(lines.filter((line) => line.length > 1 && dips(line, 1, false, false) > width), `${word} at width ${width}`).toEqual([])
    }
  })
})
