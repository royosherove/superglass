import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { cleanText, cutTo, cutToBytes, oneLine } from './line'
import { regionFlag as flagOf, tagLetters as tags } from './testing/tagBlock'

const marks = (from: number, to = from): string => Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)).join('')
const MODES = ['label', 'name', 'line'] as const
const BLACK_FLAG = marks(0x1f3f4)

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
    const before = quickestOf(60, hundredTimes((text) => text.replace(/\r\n?|\u0085/g, '\n').replace(controls, '')), steadyMs)
    const now = quickestOf(60, hundredTimes((text) => cleanText(text, 'label')), steadyMs)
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
  ]

  it.each(WORST)('cleans 1,000,000 units of %s', (_name, text, clean, left) => {
    expect(text).toHaveLength(UNITS)
    expect(clean(text)).toHaveLength(left)
  })

  itByTheClock.each(WORST)('cleans 1,000,000 units of %s within 2,000 ms', (_name, text, clean) => {
    expect(quickestOf(3, () => clean(text), steadyMs)).toBeLessThan(2_000)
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
