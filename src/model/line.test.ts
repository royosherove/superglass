import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { cleanerOf, cleanText, cutTo, cutToBytes, insidePlainMarks, nameTyped, oneLine, withLineBreaks, withoutTagMarks, withSingleSpaces } from './line'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from './testing/namesTyped'
import { regionFlag as flagOf, tagLetters as tags } from './testing/tagBlock'

const marks = (from: number, to = from): string => Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)).join('')
const MODES = ['label', 'name', 'line'] as const
const BLACK_FLAG = marks(0x1f3f4)

/** Whole numbers from 0 up to `below` that are the same in every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
  }
}

describe('a text as one line', () => {
  it('reads a separator of lines or of paragraphs as a line break: a run of them with line breaks and tabs is one blank', () => {
    expect(oneLine('first\u2028second\u2029third')).toBe('first second third')
    expect(oneLine('first\r\n\u2028\t\u2029second')).toBe('first second')
  })

  it('keeps no blank of a separator at its ends', () => {
    expect(oneLine('\u2028first\u2029')).toBe('first')
  })

  it('loses the marks that turn the direction of the words after them, and the control characters', () => {
    expect(oneLine('in\u202Evoice\u0007 \u200Fone')).toBe('invoice one')
  })
})

describe('a text cut to a count of bytes', () => {
  const bytes = (text: string): number => new TextEncoder().encode(text).length
  const face = String.fromCodePoint(0x1f600)

  it('is left as it is where it has no more', () => {
    expect(cutToBytes('plan', 4)).toBe('plan')
    expect(cutToBytes(face, 4)).toBe(face)
  })

  it('is cut at a whole letter: a letter of several bytes that does not fit is left out whole', () => {
    expect(cutToBytes(`ab${face}c`, 5)).toBe('ab')
    expect(cutToBytes(`ab${face}c`, 6)).toBe(`ab${face}`)
    expect(bytes(cutToBytes(String.fromCodePoint(0x56fe).repeat(100), 100))).toBe(99)
  })
})

describe('a text cleaned of the marks that nobody sees', () => {
  it.each(['gbeng', 'gbsct', 'gbwls'])('keeps the flag whose tag letters are %s, cleaned once and twice, in a label, a name and a line', (region) => {
    const written = `Team ${flagOf(region)} plan`
    for (const mode of MODES) expect(cleanText(cleanText(written, mode), mode)).toBe(written)
    expect(oneLine(written)).toBe(written)
  })

  it('keeps the black flag and none of the tag letters after it where they are not those of the three flags', () => {
    for (const mode of MODES) {
      expect(cleanText(`${BLACK_FLAG}${tags('ignore')}${marks(0xe007f)}`, mode)).toBe(BLACK_FLAG)
      expect(cleanText(`${BLACK_FLAG}${tags('gbeng')}`, mode)).toBe(BLACK_FLAG)
      expect(cleanText(`${BLACK_FLAG}${tags('gbengx')}${marks(0xe007f)}`, mode)).toBe(BLACK_FLAG)
      expect(cleanText(`${flagOf('gbsct')}${tags('hidden')}`, mode)).toBe(flagOf('gbsct'))
      expect(cleanText(`${marks(0x1f3f3)}${tags('gbeng')}${marks(0xe007f)}`, mode)).toBe(marks(0x1f3f3))
    }
  })

  it('keeps no tag letter of forty black flags that each have six of them', () => {
    const cleaned = cleanText(`${BLACK_FLAG}${tags('obeyme')}`.repeat(40), 'label')
    expect(cleaned).toBe(BLACK_FLAG.repeat(40))
  })

  it('loses every mark of the tag block (U+E0000 to U+E007F), in a label, a name and a line', () => {
    for (const mode of MODES) expect(cleanText(`Plan${marks(0xe0000, 0xe007f)} A`, mode)).toBe('Plan A')
    expect(oneLine(`${marks(0xe0041).repeat(4_000)}Plan`)).toBe('Plan')
  })

  it('loses the word joiner and the unseen signs of mathematics (U+2060 to U+2064), the withdrawn format marks (U+206A to U+206F) and a byte order mark inside it (U+FEFF)', () => {
    for (const mode of MODES) expect(cleanText(`2${marks(0x2060, 0x2064)}x${marks(0x206a, 0x206f)} ${marks(0xfeff)}y`, mode)).toBe('2x y')
  })

  it('lets no two halves meet as a mark of the tag block when what stood between them goes', () => {
    const [first, second] = marks(0xe0041).split('')
    const tagged = (text: string): boolean => /\udb40[\udc00-\udc7f]/.test(text)
    const between = [marks(0x07), marks(0x2060), marks(0xe0041), `${first}${second}`.repeat(3), '']
    for (const mode of MODES) {
      for (const gone of between) expect(tagged(cleanText(`a${first}${gone}${second}b`, mode)), JSON.stringify(gone)).toBe(false)
      expect(tagged(cleanText(`${first.repeat(2_000)}${second.repeat(2_000)}`, mode))).toBe(false)
      expect(tagged(cleanText(`${first}${first}${second}${second}`.repeat(1_000), mode))).toBe(false)
    }
    expect(tagged(oneLine(`a${first}${marks(0x202e)}${second}b`))).toBe(false)
  })

  it('is as it was when it is cleaned a second time', () => {
    const [first, second] = marks(0xe0041).split('')
    const texts = [`a${first}${marks(0x07)}${second}b`, `${first}${first}${second}${second}${second}x`, `${marks(0x1f3f4)}${marks(0xe0067, 0xe0069)}${marks(0xe007f)} ${marks(0xfeff)}flag`]
    for (const mode of MODES) for (const text of texts) expect(cleanText(cleanText(text, mode), mode)).toBe(cleanText(text, mode))
  })

  it('keeps what a person writes with: the joiners, the selector of an emoji, a variant of an ideograph, the Mongolian separator, the blank of braille', () => {
    const family = `${String.fromCodePoint(0x1f469)}${marks(0x200d)}${String.fromCodePoint(0x1f467)}`
    const written = [family, `${marks(0x2764)}${marks(0xfe0f)}`, `${marks(0x645)}${marks(0x200c)}${marks(0x6cc)}`, `${marks(0x845b)}${marks(0xe0100)}`, `${marks(0x1820)}${marks(0x180e)}${marks(0x1820)}`, marks(0x2800)].join(' ')
    for (const mode of MODES) expect(cleanText(written, mode)).toBe(written)
  })

  it('keeps the first half of such a mark that stands alone, and the letters beside the tag block', () => {
    const [half] = marks(0xe0041).split('')
    const beside = `${marks(0xdffff)}${marks(0xe0080)}`
    expect(cleanText(`a${half}b${beside}`, 'label')).toBe(`a${half}b${beside}`)
  })

  itByTheClock('costs a label of 20,000 letters at most 1.2 times what taking the control characters alone costs', () => {
    const label = 'A step of the plan, named. '.repeat(741).slice(0, 20_000)
    // oxlint-disable-next-line no-control-regex -- the controls alone, as they were taken before the unseen marks went with them
    const controls = /[\u0000-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f\ufffe\uffff]/g
    const hundredTimes = (clean: (text: string) => string) => () => {
      for (let time = 0; time < 100; time += 1) clean(label)
    }
    const controlsAlone = hundredTimes((text) => text.replace(/\r\n?|\u0085/g, '\n').replace(controls, ''))
    const cleaning = hundredTimes((text) => cleanText(text, 'label'))
    // The two are taken by turns, so that a slow spell of the machine falls on both: the least of sixty of each.
    let before = Infinity
    let now = Infinity
    for (let turn = 0; turn < 60; turn += 1) {
      before = Math.min(before, quickestOf(1, controlsAlone, steadyMs))
      now = Math.min(now, quickestOf(1, cleaning, steadyMs))
    }
    expect(now).toBeLessThan(before * 1.2)
  })
})

describe('the work of the cleaning', () => {
  const UNITS = 1_000_000
  const FIRST_HALF = String.fromCharCode(0xdb40)
  const of = (written: string): string => written.repeat(Math.ceil(UNITS / written.length)).slice(0, UNITS)
  const label = (text: string): string => cleanText(text, 'label')
  const WORST: ReadonlyArray<readonly [name: string, text: string, clean: (text: string) => string, left: number]> = [
    ['first halves alone', of(FIRST_HALF), label, UNITS],
    ['first halves and a word joiner by turns', of(`${FIRST_HALF}${marks(0x2060)}`), label, UNITS / 2],
    ['first halves and a control by turns', of(`${FIRST_HALF}${marks(0x07)}`), label, UNITS / 2],
    ['first halves and a direction mark by turns, as one line', of(`${FIRST_HALF}${marks(0x202e)}`), oneLine, UNITS / 2],
    ['tag letters alone', of(tags('a')), label, 0],
    // Every third unit is a letter; the last unit is the first half of a tag letter with no second, which stays.
    ['a tag letter and a plain letter by turns', of(`${tags('a')}x`), label, Math.floor(UNITS / 3) + 1],
    ['black flags alone', of(BLACK_FLAG), label, UNITS],
    ['flags cut short', of(`${BLACK_FLAG}${tags('gbeng')}`), label, 2 * Math.ceil(UNITS / 12)],
    // The last flag is cut after its third tag letter: its black flag stays.
    ['whole flags', of(flagOf('gbeng')), label, UNITS - 6],
    ['carriage returns alone', of(marks(0x0d)), label, UNITS],
    ['carriage returns and line feeds by turns', of(marks(0x0d) + marks(0x0a)), label, UNITS / 2],
    ['the next-line control alone', of(marks(0x85)), label, UNITS],
    ['a carriage return and a letter by turns', of(`${marks(0x0d)}x`), label, UNITS],
    ['a control and a letter by turns', of(`${marks(0x7f)}x`), label, UNITS / 2],
    ['a carriage return and a letter by turns, as a name', of(`${marks(0x0d)}x`), (text) => cleanText(text, 'name'), UNITS],
    ['line feeds and tabs by turns, as a name', of(marks(0x0a) + marks(0x09)), (text) => cleanText(text, 'name'), 1],
    // The blank at the head goes with the trim.
    ['a tab and a letter by turns, as one line', of(`${marks(0x09)}x`), oneLine, UNITS - 1],
    ['separators of lines alone, as one line', of(marks(0x2028)), oneLine, 0],
    ['a separator of paragraphs and a letter by turns, as one line', of(`${marks(0x2029)}x`), oneLine, UNITS - 1],
    ['a direction mark and a letter by turns, as one line', of(`${marks(0x202e)}x`), oneLine, UNITS / 2],
    ['a separator of lines and a letter by turns, its line breaks written', of(`${marks(0x2028)}x`), withLineBreaks, UNITS],
    ['a tag letter and a plain letter by turns, the tag block alone taken', of(`${tags('a')}x`), withoutTagMarks, Math.floor(UNITS / 3) + 1],
  ]

  it.each(WORST)('cleans 1,000,000 units of %s', (_name, text, clean, left) => {
    expect(text).toHaveLength(UNITS)
    expect(clean(text)).toHaveLength(left)
  })

  itByTheClock.each(WORST)('cleans 1,000,000 units of %s within 2,000 ms', (_name, text, clean) => {
    expect(quickestOf(3, () => clean(text), steadyMs)).toBeLessThan(2_000)
  })

  it('cleans 32,000,000 units of each make that cost the most in a process whose heap is 384 MB', () => {
    // A process of its own: the bound is on its memory, and a cleaning that costs memory by the match ends on it.
    const script = [
      `const { cleanText, oneLine } = await import(process.argv[1])`,
      `const of = (...codes) => String.fromCharCode(...codes).repeat(32_000_000 / codes.length)`,
      `const left = [cleanText(of(0x0d), 'label'), cleanText(of(0x09, 0x78), 'name'), oneLine(of(0x202e, 0x78)), oneLine(of(0x2028, 0x78))].map((text) => text.length)`,
      `process.stdout.write(left.join(' '))`,
    ].join('\n')
    const line = fileURLToPath(new URL('./line.ts', import.meta.url))
    // The process has a bound of time of its own: the wait for it is one synchronous call, which the bound of the row cannot cut.
    const cleaned = spawnSync(process.execPath, ['--max-old-space-size=384', '--experimental-strip-types', '--input-type=module', '-e', script, line], { env: {}, encoding: 'utf8', timeout: 60_000 })
    expect({ status: cleaned.status, stdout: cleaned.stdout }).toEqual({ status: 0, stdout: '32000000 32000000 16000000 31999999' })
  }, 120_000)
})

describe('the cleaning in one walk, held against one replace after another', () => {
  // oxlint-disable-next-line no-control-regex -- the characters with no place in a text, as the replaces took them
  const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f\u2060-\u2064\u206a-\u206f\ufeff\ufffe\uffff]/g
  const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map(flagOf)
  const TAG_MARKS = new RegExp(`(${FLAGS.join('|')})|(?<!\\udb40)\\udb40+[\\udc00-\\udc7f]+`, 'g')
  const DIRECTION = new RegExp(`[${marks(0x202a, 0x202e)}${marks(0x2066, 0x2069)}${marks(0x200e, 0x200f)}${marks(0x061c)}]`, 'g')
  const SEPARATORS = new RegExp(`[${marks(0x2028, 0x2029)}]`, 'g')
  const tagsGone = (text: string): string => text.replace(TAG_MARKS, '$1')
  const breaksWritten = (text: string): string => text.replace(SEPARATORS, '\n')
  const cleaned = (text: string, mode: (typeof MODES)[number]): string => {
    const out = tagsGone(text.replace(/\r\n?|\u0085/g, '\n').replace(UNSAFE, ''))
    return mode === 'label' ? out : out.replace(/[\n\t]+/g, ' ')
  }
  const asOneLine = (text: string): string => tagsGone(cleaned(breaksWritten(text), 'line').replace(DIRECTION, '')).trim()

  const PARTS = [
    ...[0x0d, 0x0d, 0x0a, 0x0a, 0x85, 0x09, 0x09, 0x2028, 0x2029].map((code) => marks(code)),
    marks(0x0d) + marks(0x0a),
    ...[0x00, 0x07, 0x1b, 0x7f, 0x9f, 0x2060, 0x2064, 0x206a, 0xfeff, 0xfffe].map((code) => marks(code)),
    ...[0x202a, 0x202d, 0x202e, 0x2066, 0x200e, 0x200f, 0x061c, 0x200d, 0xfe0f, 0x180e, 0x2800].map((code) => marks(code)),
    ...tags('A').split(''),
    tags('A')[0],
    marks(0xe007f),
    marks(0xe007f)[1],
    ...BLACK_FLAG.split(''),
    BLACK_FLAG,
    ...FLAGS,
    ...FLAGS,
    `${BLACK_FLAG}${tags('gb')}`,
    tags('eng'),
    tags('sct'),
    'x',
    'x',
    ' ',
    'A b',
    marks(0x05d0),
    '$1',
    '$&',
  ]

  it('answers 1,000,000 texts by chance of line ends, tabs, controls, direction marks, separators, tag letters and flags as the replaces do', () => {
    const next = seeded(20261217)
    const otherwise: string[] = []
    for (let made = 0; made < 1_000_000; made += 1) {
      // One text in ten thousand is longer than the block that the walk writes into.
      const text = Array.from({ length: next(25) }, () => PARTS[next(PARTS.length)])
        .join('')
        .repeat(made % 10_000 === 0 ? 1_500 : 1)
      const same =
        MODES.every((mode) => cleanText(text, mode) === cleaned(text, mode)) &&
        oneLine(text) === asOneLine(text) &&
        withLineBreaks(text) === breaksWritten(text) &&
        withoutTagMarks(text) === tagsGone(text)
      if (!same && otherwise.length < 3) otherwise.push(Array.from({ length: Math.min(text.length, 80) }, (_, at) => text.charCodeAt(at).toString(16)).join(' '))
    }
    expect(otherwise).toEqual([])
  }, 120_000)

  // The rule of a reader of words: a space, a tab, a carriage return, a separator of lines and a mark of direction are blanks.
  const BLANKS = `[ \\t\\r${marks(0x2028)}${marks(0x202e)}]`
  const spaced = (text: string, blanks: string): string => tagsGone(text.replace(new RegExp(blanks, 'g'), ' ')).replace(/ {2,}/g, ' ')
  const asWords = (text: string): string => spaced(text, `${BLANKS}|\\n`)
  const asLines = (text: string): string =>
    text
      .split('\n')
      .map((line) => spaced(line, BLANKS))
      .join('\n')
      .replace(/ *\n[ \n]*/g, '\n')
  const words = cleanerOf({ blanks: new RegExp(`${BLANKS}|\\n`), tagBlock: true })
  const lines = cleanerOf({ blanks: new RegExp(BLANKS), tagBlock: true, lineFeedsStay: true })
  const introduction = cleanerOf({ lineEnds: /\r\n?/, blanks: /[^\S\n]/ })

  it('answers 300,000 texts by chance as the replaces do where each blank is a space and a run of them is one space, or one line feed where it holds one', () => {
    const next = seeded(20261218)
    const otherwise: string[] = []
    for (let made = 0; made < 300_000; made += 1) {
      // One text in a thousand is longer than the block that the walk writes into.
      const text = Array.from({ length: next(25) }, () => PARTS[next(PARTS.length)])
        .join('')
        .repeat(made % 1_000 === 0 ? 1_500 : 1)
      const same = words(text) === asWords(text) && lines(text) === asLines(text)
      if (!same && otherwise.length < 3) otherwise.push(Array.from({ length: Math.min(text.length, 80) }, (_, at) => text.charCodeAt(at).toString(16)).join(' '))
    }
    expect(otherwise).toEqual([])
  }, 120_000)

  it('answers every text of up to five units of eighteen as the replaces do, by four rules of blanks: 2,000,719 texts, most of which hold nothing to clean or little', () => {
    // A letter, the blanks of the rules, a control that stays, the white space that is no blank of a reader of words, and the halves of a tag letter and of a flag.
    const ALPHABET = ['x', ' ', '\n', '\r', '\t', ...[0x07, 0x85, 0xa0, 0x200b, 0x2028, 0x202e, 0x3000, 0xfeff, 0xdb40, 0xdc61, 0xdc67, 0xd83c, 0xdff4].map((code) => String.fromCharCode(code))]
    let texts = 0
    const otherwise: string[] = []
    const grow = (text: string, units: number): void => {
      texts += 1
      const same =
        words(text) === asWords(text) &&
        lines(text) === asLines(text) &&
        withSingleSpaces(text) === text.replace(/\s+/g, ' ') &&
        introduction(text) === text.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ')
      if (!same && otherwise.length < 3) otherwise.push(Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16)).join(' '))
      if (units < 5) for (const unit of ALPHABET) grow(text + unit, units + 1)
    }
    grow('', 0)
    expect({ texts, otherwise }).toEqual({ texts: 2_000_719, otherwise: [] })
  }, 240_000)

  describe('a text that holds nothing to clean', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it.each([
      ['words with one space between them, as the words of a reader', 'word '.repeat(40_000), words],
      ['one space and then letters, as the words of a reader', ` ${'x'.repeat(199_999)}`, words],
      ['lines of two words, as the lines of a reader', 'two words\n'.repeat(20_000), lines],
      ['words with one space between them, white space as one space', 'word '.repeat(40_000), withSingleSpaces],
      ['lines of two words, as an introduction', 'two words\n'.repeat(20_000), introduction],
    ])('is handed back as it is, and none of its units is read one at a time: 200,000 units of %s', (_name, text, clean) => {
      const read = vi.spyOn(String.prototype, 'charCodeAt')
      expect(clean(text)).toBe(text)
      expect(read.mock.contexts.filter((context) => context === text)).toHaveLength(0)
    })

    it.each([
      ['two spaces', 'a  b', words, 'a b'],
      ['a tab', 'a\tb', words, 'a b'],
      ['a space before a line feed', 'a \nb', lines, 'a\nb'],
      ['a line feed before a space', 'a\n b', lines, 'a\nb'],
      ['two line feeds', 'a\n\nb', lines, 'a\nb'],
      ['a tag letter', `a${tags('b')}c`, words, 'ac'],
    ])('is not one that holds %s after 200,000 units of plain words', (_name, end, clean, cleaned) => {
      const plain = 'word '.repeat(40_000)
      expect(clean(plain + end)).toBe(plain + cleaned)
    })
  })
})

describe('a cleaning with an expression that the walk cannot read one unit at a time', () => {
  it.each([
    ['two units in a row that end a line', { lineEnds: /\r\n/ }, '/\\r\\n/ (lineEnds) is not single units'],
    ['two letters in a row', { dropped: /ab/ }, '/ab/ (dropped) is not single units'],
    ['an anchor', { dropped: /^b/ }, '/^b/ (dropped) is not single units'],
    ['a look behind', { dropped: /(?<=a)b/ }, '(dropped) is not single units'],
    ['a look ahead', { blanks: /(?!\n)\s/ }, '(blanks) is not single units'],
    ['a run of a class', { blanks: /\s+/ }, '/\\s+/ (blanks) is not single units'],
    ['any unit', { dropped: /./ }, '(dropped) is not single units'],
    ['a carriage return with its line feed that is no line end', { dropped: /\r\n?/ }, '(dropped) is not single units'],
    ['a carriage return that ends a line without its line feed', { lineEnds: /[\r\u0085]/ }, '(lineEnds) ends a line at a carriage return without its line feed'],
    ['the flag that reads capitals as small letters', { blanks: /[a-c]/i }, '/[a-c]/i (blanks) has a flag other than g'],
    ['the flag that reads characters and not units', { dropped: /\p{Cc}/u }, '(dropped) has a flag other than g'],
    ['a property of characters without its flag', { dropped: new RegExp(String.raw`[\p{Cc}]`) }, '(dropped) names a property of characters'],
  ])('is refused where the cleaner is made: %s', (_name, cleaning, said) => {
    expect(() => cleanerOf(cleaning)).toThrow(TypeError)
    expect(() => cleanerOf(cleaning)).toThrow(`A cleaning reads one unit at a time: `)
    expect(() => cleanerOf(cleaning)).toThrow(said)
  })

  it.each([
    ['a class that holds the letters of the pair', /[a|\r\n?|b]/],
    ['a class of the letters of the pair and its bars alone', /[|\r\n?|]/],
    ['a class that holds a closing bracket and the letters of the pair', /[\]|\r\n?|]/],
    ['a class of the letters of the pair behind another class', /[a]|[|\r\n?|]/],
    ['a carriage return alone', /\r|\r\n?/],
    ['a class of a carriage return', /[\r]|\r\n?/],
    ['every white space', /\s|\r\n?/],
    ['a negated class', /[^a]|\r\n?/],
    ['a carriage return by two digits', new RegExp(String.raw`\x0d|\r\n?`)],
    ['a carriage return by four digits', new RegExp(String.raw`\u000d|\r\n?`)],
    ['every unit that is no digit', /\D|\r\n?/],
    ['every unit that is no letter of a word', /\W|\r\n?/],
    ['a carriage return alone behind the pair', /\r\n?|\r/],
  ])('is refused where a line end says a carriage return beside the pair of it and its line feed: %s', (_name, lineEnds) => {
    expect(() => cleanerOf({ lineEnds })).toThrow(`${String(lineEnds)} (lineEnds) ends a line at a carriage return without its line feed`)
  })

  it('reads a line end whose only carriage return is the pair as its expression does, for every text of up to five units of five', () => {
    const units = ['a', 'b', '\r', '\n', marks(0x85)]
    let texts = ['']
    const all = [...texts]
    for (let length = 1; length <= 5; length += 1) {
      texts = texts.flatMap((text) => units.map((unit) => text + unit))
      all.push(...texts)
    }
    for (const lineEnds of [/\r\n?/, /\r\n?|\u0085/, /\u0085|\r\n?|[b]/, /[^\r\n]|\r\n?/]) {
      const clean = cleanerOf({ lineEnds })
      const replaced = new RegExp(lineEnds.source, 'g')
      expect(all.filter((text) => clean(text) !== text.replace(replaced, '\n'))).toEqual([])
    }
    expect(all).toHaveLength(3906)
  })

  it('makes a cleaner of classes, escapes and letters with "|" between them, with the flag g or none', () => {
    const backslash = String.fromCharCode(0x5c)
    expect(cleanerOf({ dropped: /[<>|]|\\|x|\u00a0|\//g })(`a<b|c${backslash}dxe${marks(0xa0)}f/g>`)).toBe('abcdefg')
    expect(cleanerOf({ blanks: /[^\S\n]|\]/ })(`a\t ]b\nc`)).toBe('a b\nc')
    expect(cleanerOf({ lineEnds: /\u0085|\r\n?|[\u2028]/ })(`a\r\nb\rc${marks(0x85)}d${marks(0x2028)}e`)).toBe('a\nb\nc\nd\ne')
  })
})

describe('the tag block, cleaned as its rule says in plain steps', () => {
  const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map(flagOf)
  const isFirstHalf = (code: number): boolean => code === 0xdb40
  const isSecondHalf = (code: number): boolean => code >= 0xdc00 && code <= 0xdc7f

  /** The rule with no expression: one of the three flags stays whole, a run of first halves goes with the second halves after it, every other unit stays. */
  function byTheRule(text: string): string {
    let kept = ''
    let at = 0
    while (at < text.length) {
      const flag = FLAGS.find((written) => text.startsWith(written, at))
      let firsts = at
      while (isFirstHalf(text.charCodeAt(firsts))) firsts += 1
      let seconds = firsts
      while (isSecondHalf(text.charCodeAt(seconds))) seconds += 1
      if (flag) kept += flag
      else if (firsts === at) kept += text[at]
      else if (seconds === firsts) kept += text.slice(at, firsts)
      at = flag ? at + flag.length : firsts === at ? at + 1 : seconds
    }
    return kept
  }

  const CONTROL = marks(0x07)
  const WORD_JOINER = marks(0x2060)
  const OVERRIDE = marks(0x202e)
  const labelByTheRule = (text: string): string => byTheRule(text.replaceAll(CONTROL, '').replaceAll(WORD_JOINER, ''))
  const lineByTheRule = (text: string): string => byTheRule(labelByTheRule(text).replaceAll(OVERRIDE, ''))

  /** How many of `texts` were read, and those that the cleaning answers otherwise than the rule, each unit by its number: three at the most. */
  function answeredOtherwise(texts: Iterable<string>): { read: number; otherwise: string[] } {
    const otherwise: string[] = []
    let read = 0
    for (const text of texts) {
      read += 1
      if (cleanText(text, 'label') === labelByTheRule(text) && oneLine(text) === lineByTheRule(text)) continue
      if (otherwise.length < 3) otherwise.push(Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16)).join(' '))
    }
    return { read, otherwise }
  }

  /** Every text of `most` units at the most that is written with `units` alone. */
  function* everyText(units: readonly string[], most: number): Generator<string> {
    for (let length = 0; length <= most; length += 1) {
      for (let number = 0; number < units.length ** length; number += 1) {
        let text = ''
        for (let place = 0, rest = number; place < length; place += 1, rest = Math.floor(rest / units.length)) text += units[rest % units.length]
        yield text
      }
    }
  }

  /** `count` texts of 24 parts at the most, each part one of `parts`. */
  function* textsByChance(parts: readonly string[], count: number): Generator<string> {
    const next = seeded(20261217)
    for (let made = 0; made < count; made += 1) yield Array.from({ length: next(25) }, () => parts[next(parts.length)]).join('')
  }

  it('answers as the rule every text of up to 7 units of both halves of a tag letter, both of the black flag, a letter, a control and a direction mark', () => {
    const [first] = tags('A').split('')
    const seconds = [tags('A'), tags('g'), marks(0xe007f)].map((mark) => mark[1])
    const units = [first, ...seconds, ...BLACK_FLAG.split(''), 'x', CONTROL, OVERRIDE]
    expect(answeredOtherwise(everyText(units, 7))).toEqual({ read: 5_380_840, otherwise: [] })
  })

  it('answers as the rule 400,000 texts by chance of halves, flags, parts of flags, marks that go and letters', () => {
    const [first, second] = tags('A').split('')
    const parts = [first, first, second, marks(0xe007f), BLACK_FLAG, ...FLAGS, `${BLACK_FLAG}${tags('gb')}`, tags('eng'), tags('sct'), 'x', CONTROL, WORD_JOINER, OVERRIDE]
    expect(answeredOtherwise(textsByChance(parts, 400_000))).toEqual({ read: 400_000, otherwise: [] })
  })
})

describe('a cut inside a flag written with the tag block', () => {
  const REGIONS = ['gbeng', 'gbsct', 'gbwls']

  it.each(REGIONS)('to a count of characters leaves the flag of %s out whole, and keeps the one that fits', (region) => {
    const flag = flagOf(region)
    for (let kept = 1; kept < flag.length; kept += 1) expect(cutTo(`ab${flag}c`, 2 + kept), String(kept)).toBe('ab')
    expect(cutTo(`ab${flag}c`, 2 + flag.length)).toBe(`ab${flag}`)
    expect(cutTo(`${flag}${flag}c`, flag.length + 3)).toBe(flag)
  })

  it.each(REGIONS)('to a count of bytes leaves the flag of %s out whole, and keeps the one that fits', (region) => {
    const flag = flagOf(region)
    const bytes = new TextEncoder().encode(flag).length
    for (let kept = 1; kept < bytes; kept += 1) expect(cutToBytes(`ab${flag}c`, 2 + kept), String(kept)).toBe('ab')
    expect(cutToBytes(`ab${flag}c`, 2 + bytes)).toBe(`ab${flag}`)
  })

  it('cuts a black flag with other tag letters after it as any other letters', () => {
    expect(cutTo(`ab${BLACK_FLAG}${tags('xy')}`, 6)).toBe(`ab${BLACK_FLAG}${tags('x')}`)
  })
})

describe('a name as it was typed', () => {
  it.each<[string, string, string]>([
    ['an honest name loses the blanks at its ends and nothing else', '  Orders of the day  ', 'Orders of the day'],
    ['a tab inside a name is one blank', 'a\tb', 'a b'],
    ['a pasted name loses the letters that nobody sees', PAYMENTS_WITH_MARKS, 'Payments'],
    ['a name of nothing but such letters is no name', MARKS_ALONE, ''],
    ['a name of blanks is no name', '   ', ''],
  ])('%s', (_, typed, kept) => {
    expect(nameTyped(typed)).toBe(kept)
  })
})

describe('words for a place between plain quotation marks', () => {
  const mark = (code: number): string => String.fromCodePoint(code)

  it('stay to the letter where no mark of quotation is among them but the apostrophe of a name', () => {
    for (const words of ['', 'north of the river', "O'Hara", 'a (b) [c] <d> {e}', '\u05d0\u05f4\u05d1']) expect(insidePlainMarks(words), words).toBe(words)
  })

  it.each([0x22, 0x60, 0xab, 0xbb, 0x2018, 0x201c, 0x201d, 0x201e, 0x2033, 0x2039, 0x301d, 0xff02, 0xff07, 0x1f676])('hold the mark of quotation U+%s as an apostrophe', (code) => {
    expect(insidePlainMarks(`north${mark(code)} south`)).toBe("north' south")
  })

  it('hold a run of marks of quotation as one apostrophe', () => {
    expect(insidePlainMarks(`north${mark(0x27)}${mark(0x27)}${mark(0x60)}${mark(0x201d)} south${mark(0x22)}`)).toBe("north' south'")
  })
})
