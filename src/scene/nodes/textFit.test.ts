import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE, MONO_LINE_HEIGHT } from '../../look/mono'
import { ASCII_ADVANCES, BUNDLED_CODE_RANGES, bundledAdvance, estimatedAdvance, LATIN1_ADVANCES } from './fontMetrics'
import { faceLabelBox } from './labelLayout'
import { drawsFrames, fitScale, fontVariant, layoutText, LINE_HEIGHT, lineHeightOf, MIN_FIT } from './textFit'

/** Width of a run of ASCII text at font size 1, straight from the table. */
function width(text: string, variant: 'regular' | 'bold' = 'bold'): number {
  let total = 0
  for (const char of text) total += ASCII_ADVANCES[variant][char.charCodeAt(0) - 32] / 1000
  return total
}

describe('fontVariant', () => {
  it('names the four font files', () => {
    expect(fontVariant(false, false)).toBe('regular')
    expect(fontVariant(true, false)).toBe('bold')
    expect(fontVariant(false, true)).toBe('italic')
    expect(fontVariant(true, true)).toBe('boldItalic')
  })
})

describe('layoutText', () => {
  it('keeps a short label on one line and measures it from the font table', () => {
    const block = layoutText('Database', 15, 200, 'bold')
    expect(block.lines).toBe(1)
    expect(block.width).toBeCloseTo(width('Database') * 15, 6)
    expect(block.height).toBeCloseTo(15 * LINE_HEIGHT, 6)
    expect(block.wideWords).toBe(0)
  })

  it('is narrower in the regular weight than in bold', () => {
    expect(layoutText('Payment service', 15, 500, 'regular').width).toBeLessThan(layoutText('Payment service', 15, 500, 'bold').width)
  })

  it('wraps at white space and ignores the space the line ends on', () => {
    const text = 'Orders database'
    const full = width(text) * 10
    const block = layoutText(text, 10, full - 1, 'bold')
    expect(block.lines).toBe(2)
    expect(block.width).toBeCloseTo(width('database') * 10, 6)
    // exactly wide enough: no wrap
    expect(layoutText(text, 10, full + 0.001, 'bold').lines).toBe(1)
  })

  it('carries a whole word to the next line rather than splitting it', () => {
    // the line ends part-way through the b's: the whole word moves down, and the c still fits beside it
    const block = layoutText('aaaaaa bbbbbbbb c', 10, width('aaaaaa bbbbbb') * 10, 'bold')
    expect(block.lines).toBe(2)
    expect(block.wideWords).toBe(0)
    expect(block.width).toBeCloseTo(width('bbbbbbbb c') * 10, 6)
  })

  it('breaks after a hyphen', () => {
    const block = layoutText('request-response', 10, width('request-resp') * 10, 'bold')
    expect(block.lines).toBe(2)
    expect(block.wideWords).toBe(0)
    expect(block.width).toBeCloseTo(width('response') * 10, 6)
  })

  it('keeps a word of up to 60 letters whole on a line that runs wider than the room, and says so', () => {
    const word = 'PaymentAuthorizationServiceControllerV2'
    const block = layoutText(word, 15, 144, 'bold')
    expect(block.lines).toBe(1)
    expect(block.wideWords).toBe(1)
    expect(block.width).toBeCloseTo(width(word) * 15, 6)
  })

  it('breaks every other line of a name with a long word where it broke', () => {
    const word = 'Internationalization'
    const short = layoutText('Team for all of the pages', 36, 144, 'bold')
    const block = layoutText(`Team for all of the pages ${word}`, 36, 144, 'bold')
    expect(block.lines).toBe(short.lines + 1)
    expect(block.wideWords).toBe(1)
    expect(block.width).toBeCloseTo(width(word) * 36, 6)
    // After a hyphen the line may still break: each half is whole on a line of its own.
    const halves = layoutText('Internationalization-Compliance', 36, 144, 'bold')
    expect([halves.lines, halves.wideWords]).toEqual([2, 2])
    expect(halves.width).toBeCloseTo(width('Internationalization-') * 36, 6)
  })

  it('cuts a word of more than 60 letters where the line ends, and every word of its text with it', () => {
    const made = String.fromCodePoint(0x61).repeat(61)
    const block = layoutText(made, 15, 144, 'bold')
    expect(block.lines).toBeGreaterThan(1)
    expect(block.wideWords).toBe(block.lines - 1)
    expect(block.width).toBeLessThanOrEqual(144)
    // The text renderer takes one setting for a whole text: beside a made word, a long word is cut as well.
    const both = layoutText(`${made} PaymentAuthorizationServiceControllerV2`, 15, 144, 'bold')
    expect(both.width).toBeLessThanOrEqual(144)
  })

  it('wraps a name in a writing without spaces between its letters, at the room', () => {
    const thirty = String.fromCodePoint(...Array.from({ length: 30 }, (_, index) => 0x4e00 + index))
    const block = layoutText(thirty, 15, 140, 'regular')
    expect(block.lines).toBeGreaterThan(1)
    expect(block.width).toBeLessThanOrEqual(140)
  })

  it('honours line breaks, and a trailing one adds no line', () => {
    expect(layoutText('Line one\nLine two', 15, 500, 'bold').lines).toBe(2)
    expect(layoutText('one\n\nthree', 15, 500, 'bold').lines).toBe(3)
    expect(layoutText('one\n', 15, 500, 'bold').lines).toBe(1)
  })

  it('gives characters outside the table a safe width instead of none', () => {
    expect(layoutText('é', 10, 500, 'bold').width).toBeGreaterThan(4)
    expect(layoutText('数据库', 10, 500, 'bold').width).toBeCloseTo(30, 6)
  })

  it('measures accented letters from the font, as wide as it draws them', () => {
    // index 73 of the Latin-1 table is é (code 233), 37 is Å (197)
    expect(layoutText('é', 10, 500, 'regular').width).toBeCloseTo(LATIN1_ADVANCES.regular[73] / 100, 6)
    expect(layoutText('Å', 10, 500, 'bold').width).toBeCloseTo(LATIN1_ADVANCES.bold[37] / 100, 6)
    // an accent adds next to no width: the letter is about as wide as its base letter (within 4 % of the font
    // size), nowhere near the 60 % of it that used to be assumed for every one of them
    for (const [accented, base] of [['é', 'e'], ['ñ', 'n'], ['ö', 'o'], ['ï', 'i'], ['Å', 'A'], ['Ü', 'U']]) {
      const difference = layoutText(accented, 100, 500, 'regular').width - layoutText(base, 100, 500, 'regular').width
      expect(Math.abs(difference), accented).toBeLessThan(4)
      expect(layoutText(accented, 100, 500, 'regular').width, accented).toBeLessThan(60)
    }
  })

  it('keeps a name with accents on the line it is drawn on', () => {
    // Drawn, this caption is one line 135.4 wide at size 13 (measured in the app); with a width guessed for
    // its five accented letters it was predicted wider than the 140 a caption has and wrapped.
    const block = layoutText('Señor Ångström café naïve', 13, 140, 'regular')
    expect(block.lines).toBe(1)
    expect(block.width).toBeGreaterThan(135)
    expect(block.width).toBeLessThan(140)
  })

  it('measures the punctuation the font has beyond Latin-1 from the font too', () => {
    expect(layoutText('…', 10, 500, 'regular').width).toBeCloseTo(7.35, 6)
    expect(layoutText('—', 10, 500, 'bold').width).toBeCloseTo(6.26, 6)
    expect(layoutText('’', 10, 500, 'italic').width).toBeCloseTo(1.5, 6)
    // a combining accent sits on the letter before it
    expect(layoutText('e\u0301', 10, 500, 'regular').width).toBeCloseTo(layoutText('e', 10, 500, 'regular').width, 6)
  })

  it('allows a whole em for arrows, blocks and symbols, which the system draws about that wide', () => {
    for (const char of ['→', '↔', '■', '▶', '★', '✓', '⟶', '⬆']) {
      expect(layoutText(char, 10, 500, 'regular').width, char).toBeCloseTo(10, 6)
    }
    // letters of other alphabets and mathematical signs keep the narrower guess
    for (const char of ['Ω', 'ж', 'ש', '∑', '≤']) {
      expect(layoutText(char, 10, 500, 'regular').width, char).toBeCloseTo(6, 6)
    }
  })

  it('never puts fewer characters on a line when the line gets wider', () => {
    const text = 'A much longer label that has to shrink before it fits the depth of this box at all'
    let previous = Infinity
    for (let maxWidth = 40; maxWidth <= 400; maxWidth += 20) {
      const lines = layoutText(text, 15, maxWidth, 'bold').lines
      expect(lines).toBeLessThanOrEqual(previous)
      previous = lines
    }
  })
})

describe('the font tables', () => {
  it('have an advance for every character the label font draws, in all four files, and for no other', () => {
    for (const variant of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      for (const [from, to] of BUNDLED_CODE_RANGES) {
        for (let code = from; code <= to; code++) expect(bundledAdvance(code, variant), `${variant} U+${code.toString(16)}`).toBeTypeOf('number')
      }
      for (const code of [31, 127, 159, 256, 304, 0x2192, 0x4e2d, 0x1f680]) expect(bundledAdvance(code, variant)).toBeUndefined()
      expect(LATIN1_ADVANCES[variant]).toHaveLength(96)
    }
  })

  it('guess wide for full-width characters and symbols, narrower for everything else', () => {
    expect(estimatedAdvance(0x4e2d)).toBe(1000)
    expect(estimatedAdvance(0x1f680)).toBe(1000)
    expect(estimatedAdvance(0x2192)).toBe(1000)
    expect(estimatedAdvance(0x25a0)).toBe(1000)
    expect(estimatedAdvance(0x03a9)).toBe(600)
    expect(estimatedAdvance(0x2211)).toBe(600)
    // either side of each wide range
    expect(estimatedAdvance(0x218f)).toBe(600)
    expect(estimatedAdvance(0x2200)).toBe(600)
    expect(estimatedAdvance(0x24ff)).toBe(600)
    expect(estimatedAdvance(0x27c0)).toBe(600)
  })
})

describe('fitScale', () => {
  it('leaves a label that fits at full size', () => {
    expect(fitScale('Service', 15, 144, 68, 'bold')).toBe(1)
    expect(fitScale('A label that needs two lines', 15, 144, 68, 'bold')).toBe(1)
  })

  it('shrinks a label that is too tall until it fits', () => {
    const text = 'A much longer label that has to shrink before it fits the depth of this box at all'
    const scale = fitScale(text, 15, 144, 68, 'bold')
    expect(scale).toBeLessThan(1)
    expect(scale).toBeGreaterThanOrEqual(MIN_FIT)
    expect(layoutText(text, 15 * scale, 144, 'bold').height).toBeLessThanOrEqual(68)
    // one step larger would not have fitted
    expect(layoutText(text, 15 * (scale + 0.04), 144, 'bold').height).toBeGreaterThan(68)
  })

  it('never goes below the minimum, even when the text still does not fit', () => {
    const text = 'word '.repeat(80)
    expect(fitScale(text, 15, 144, 68, 'bold')).toBeCloseTo(MIN_FIT, 6)
  })

  it('prefers a smaller font over splitting a word', () => {
    // fits on one line at 80 % but would be split in two at full size
    const word = 'Orchestrator'
    const full = width(word) * 15
    const scale = fitScale(word, 15, full * 0.85, 68, 'bold')
    expect(scale).toBeLessThan(1)
    expect(layoutText(word, 15 * scale, full * 0.85, 'bold').wideWords).toBe(0)
  })

  it('on a box 100 wide: a word fits at full size, fits at a smaller size, or stays whole at the smallest', () => {
    const fitted = (fontSize: number) => {
      const room = faceLabelBox('box', { width: 100, depth: 80, height: 40 }, fontSize)
      const scale = fitScale('Compliance', fontSize, room.maxWidth, room.maxHeight, 'bold')
      return { scale, room: room.maxWidth, block: layoutText('Compliance', fontSize * scale, room.maxWidth, 'bold') }
    }
    expect(fitted(15).scale).toBe(1)
    const smaller = fitted(22)
    expect(smaller.scale).toBeLessThan(1)
    expect(smaller.scale).toBeGreaterThan(MIN_FIT)
    expect([smaller.block.lines, smaller.block.wideWords]).toEqual([1, 0])
    const smallest = fitted(36)
    expect(smallest.scale).toBeCloseTo(MIN_FIT, 6)
    expect([smallest.block.lines, smallest.block.wideWords]).toEqual([1, 1])
    expect(smallest.block.width).toBeGreaterThan(smallest.room)
  })

  it('does not shrink text that has no height limit', () => {
    expect(fitScale('word '.repeat(80), 20, 184, Infinity, 'bold')).toBe(1)
  })
})

describe('a text in the monospace font', () => {
  it('is as many of the font\'s advances wide as it has characters, whatever the characters and the cut', () => {
    for (const variant of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      for (const text of ['iiiiiiiiii', 'MMMMMMMMMM', '┌────────┐', 'a → b │█│!']) {
        expect(layoutText(text, 20, Infinity, variant, 'mono').width, `${variant} ${text}`).toBeCloseTo(10 * 20 * MONO_ADVANCE, 9)
      }
    }
    expect(10 * MONO_ADVANCE).toBeCloseTo(6.02, 2)
  })

  it('measures a line of box characters by the font\'s advance, where the usual font allows each a whole em', () => {
    expect(layoutText('┌────┐', 10, Infinity, 'regular', 'mono').width).toBeCloseTo(6 * 10 * MONO_ADVANCE, 9)
    expect(layoutText('┌────┐', 10, Infinity, 'regular').width).toBeCloseTo(60, 9)
  })

  it('wraps at white space where its own advances pass the width', () => {
    // Two words of four characters at size 10: each 24.08 wide, the two with their space 54.2.
    const block = layoutText('aaaa bbbb', 10, 30, 'regular', 'mono')
    expect(block.lines).toBe(2)
    expect(block.width).toBeCloseTo(4 * 10 * MONO_ADVANCE, 9)
    expect(block.wideWords).toBe(0)
  })

  it('is measured as in the usual font where the font lacks one of its characters: the system\'s fonts paint such a text', () => {
    for (const text of ['Kyoto 京都', 'a\tb', 'αβγ']) expect(layoutText(text, 10, 80, 'bold', 'mono'), text).toEqual(layoutText(text, 10, 80, 'bold'))
  })

  it('is left at full size where it fits by its own advance, though the usual font\'s measure would shrink it', () => {
    const frame = '┌────────┐\n│ fits   │\n└────────┘'
    expect(fitScale(frame, 10, 65, 40, 'regular', 'mono')).toBe(1)
    expect(fitScale(frame, 10, 65, 40, 'regular')).toBeLessThan(1)
  })
})

describe('the line distance of a shape\'s words', () => {
  const FRAME = '┌──┐\n│ab│\n└──┘'

  it('is the monospace font\'s own for words in that font that hold a box-drawing or a block character, so that a frame\'s lines meet', () => {
    expect(lineHeightOf(FRAME, 'mono')).toBe(MONO_LINE_HEIGHT)
    expect(lineHeightOf('▌ load', 'mono')).toBe(MONO_LINE_HEIGHT)
    expect(layoutText(FRAME, 20, Infinity, 'regular', 'mono').height).toBeCloseTo(3 * 20 * MONO_LINE_HEIGHT, 9)
  })

  it('is the usual one for every other text: letters in the monospace font, a frame in the usual font, words the monospace font cannot draw', () => {
    for (const [text, font] of [['if (ready) go()\nelse wait()', 'mono'], [FRAME, undefined], ['┌ 京都 ┐', 'mono'], ['Queue', undefined]] as const) {
      expect(drawsFrames(text, font), text).toBe(false)
      expect(lineHeightOf(text, font), text).toBe(LINE_HEIGHT)
      expect(layoutText(text, 20, Infinity, 'regular', font).height, text).toBeCloseTo(text.split('\n').length * 20 * LINE_HEIGHT, 9)
    }
  })
})
