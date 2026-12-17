import { describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf } from '../../testing/time'
import { escapeAttribute, escapeText, writtenToTheLetter, xmlSafe } from './xml'

/** The writer's rule as it stood before it was one scan, a letter at a time: what the scan is held against. */
function letterByLetter(text: string): string {
  let out = ''
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || cp >= 0x10000) out += ch
  }
  return out
}

const unit = (code: number): string => String.fromCharCode(code)
const HIGH = unit(0xd83d)
const LOW = unit(0xde00)
const CONTROL = unit(1)

/** A text of each kind that the writer meets, by what it holds. */
const TEXTS: readonly (readonly [string, string])[] = [
  ['nothing', ''],
  ['plain letters', 'Queue of work'],
  ['the marks that are escaped', 'R&D <"prod"> and \'more\''],
  ['a tab and the line breaks', 'a\tb\nc\r\nd'],
  ['every unit under a blank', Array.from({ length: 32 }, (_, code) => unit(code)).join('x')],
  ['the controls from 127 to 159, which XML carries', Array.from({ length: 33 }, (_, at) => unit(127 + at)).join('')],
  ['letters of two bytes', [0xe9, 0x4e2d, 0x6587].map(unit).join(' ')],
  ['the last letter before the surrogates and the first behind them', `${unit(0xd7ff)}${unit(0xe000)}`],
  ['the two code points that are no characters, and the one before them', `${unit(0xfffd)}${unit(0xfffe)}${unit(0xffff)}`],
  ['a pair', `a${HIGH}${LOW}b`],
  ['the last code point', String.fromCodePoint(0x10ffff)],
  ['a high half alone', `a${HIGH}b`],
  ['a low half alone', `a${LOW}b`],
  ['a high half at the end', `a${HIGH}`],
  ['a low half at the start', `${LOW}a`],
  ['two high halves before a low one', `${HIGH}${HIGH}${LOW}`],
  ['two low halves behind a high one', `${HIGH}${LOW}${LOW}`],
  ['a low half before a high one', `${LOW}${HIGH}`],
  ['a control character between the halves of a pair', `${HIGH}${CONTROL}${LOW}`],
  ['a control character among pairs', `${HIGH}${LOW}${CONTROL}${HIGH}${LOW}`],
  ['a picture as an address', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA+/=='],
]

/** Every text of up to `longest` units out of these kinds: a letter, a tab, a control character, both halves of a pair, a code point that is no character. */
function everyTextOf(longest: number): string[] {
  const kinds = ['a', '\t', CONTROL, HIGH, LOW, unit(0xfffe)]
  let texts = ['']
  const all: string[] = []
  for (let length = 1; length <= longest; length += 1) {
    texts = texts.flatMap((text) => kinds.map((kind) => `${text}${kind}`))
    all.push(...texts)
  }
  return all
}

describe('what the writer takes out of a text', () => {
  it.each(TEXTS)('is what it took out a letter at a time: %s', (_, text) => {
    expect(xmlSafe(text)).toBe(letterByLetter(text))
  })

  it('is what it took out a letter at a time, for every text of up to five units of six kinds', () => {
    const texts = everyTextOf(5)
    expect(texts).toHaveLength(9330)
    expect(texts.filter((text) => xmlSafe(text) !== letterByLetter(text))).toEqual([])
  })

  it('gives a text that holds nothing to take out back as it is', () => {
    const clean = `R&D <"prod">\t${HIGH}${LOW}\n${unit(0xfffd)}`
    expect(xmlSafe(clean)).toBe(clean)
  })

  it('takes out a control character, a half of a pair and a code point that is no character, and nothing else', () => {
    expect(xmlSafe(`a${CONTROL}b${HIGH}c${LOW}d${unit(0xffff)}e${HIGH}${LOW}f\tg`)).toBe(`abcde${HIGH}${LOW}f\tg`)
  })
})

describe('what the writer escapes', () => {
  it('writes the three marks of a text as their names, and leaves a quotation mark and the breaks', () => {
    expect(escapeText(`R&D <"prod">${CONTROL}\tok\n`)).toBe('R&amp;D &lt;"prod"&gt;\tok\n')
  })

  it('writes a quotation mark of an attribute as its name too, and a run of breaks as one blank', () => {
    expect(escapeAttribute(`R&D <"prod">${CONTROL}\t\r\nok\n`)).toBe('R&amp;D &lt;&quot;prod&quot;&gt; ok ')
  })

  it.each([...TEXTS, ...['&', '<', '>', '"', '\t', '\n', '\r'].map((mark) => [`the mark ${JSON.stringify(mark)} alone`, `a${mark}b`] as const)])(
    'is told by one scan to write an attribute to the letter exactly where its escape changes nothing: %s',
    (_, text) => {
      expect(writtenToTheLetter(text)).toBe(escapeAttribute(text) === text)
    },
  )
})

describe('what the writer costs', () => {
  /** One scan of a text by the engine: a look at every letter for one of a class that the text does not hold. */
  // oxlint-disable-next-line no-control-regex -- a class that a clean text holds none of
  const HOLDS_A_CONTROL = /[\0-\x08\x0b\x0c\x0e-\x1f]/

  itByTheClock('escapes a clean text of a million letters within ten scans of it: it is not built anew a letter at a time', () => {
    const clean = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAA'.repeat(41_667)}`
    const scan = quickestOf(15, () => HOLDS_A_CONTROL.test(clean))
    const escaped = quickestOf(15, () => escapeAttribute(clean))
    expect(escaped).toBeLessThan(scan * 10)
  })

  it.each([
    ['a clean address', `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAA'.repeat(41_667)}`, true],
    ['an address with a line break at its end', `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAA'.repeat(41_667)}\n`, false],
  ])('tells by one scan whether an attribute is written to the letter, and asks no escape of the value, which reads it six times: %s', (_, value, toTheLetter) => {
    const scans = vi.spyOn(RegExp.prototype, 'test')
    const escapes = vi.spyOn(String.prototype, 'replace')
    const told = writtenToTheLetter(value)
    const asked = { scans: scans.mock.calls.length, escapes: escapes.mock.calls.length }
    vi.restoreAllMocks()

    expect(told).toBe(toTheLetter)
    expect(asked).toEqual({ scans: 1, escapes: 0 })
  })
})
