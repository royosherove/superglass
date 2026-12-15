import { describe, expect, it } from 'vitest'
import { quickestOf } from '../testing/time'
import { LINE_BOUNDS, isPlainWord, readLine, writeLine } from './oneLine'
import type { Line } from './oneLine'

const text = (written: string, quoted = false): Line => ({ kind: 'text', text: written, quoted })
const inQuotes = (written: string): Line => text(written, true)
const list = (...items: Line[]): Line => ({ kind: 'list', items })
const mapping = (...pairs: [string, Line][]): Line => ({ kind: 'mapping', pairs })
const NOTHING: Line = { kind: 'nothing' }

/** What a tree says, whichever of its texts stood in quotes. */
function dataOf(line: Line): unknown {
  switch (line.kind) {
    case 'nothing':
      return null
    case 'text':
      return line.text
    case 'list':
      return line.items.map(dataOf)
    case 'mapping':
      return line.pairs.map(([key, value]) => [key, dataOf(value)])
  }
}

const NOT_CLOSED = { quote: 'A text in quotes is not closed.', bracket: 'A bracket is not closed.', brace: 'A brace is not closed.' }
const MORE = 'More text follows a closing quote, bracket or brace.'
const BEFORE_COMMA = 'Nothing stands before a comma.'
const AFTER_BACKSLASH = 'In quotes, a backslash is followed by ", \\, /, b, f, n, r, t, or u and four digits.'
const NEEDS_QUOTES = 'Inside brackets or braces, a text that holds a colon, a bracket or a brace stands in quotes.'
const TOO_DEEP = 'This goes more than 11 levels deep.'
const TOO_MANY = 'A list or a mapping holds 10,000 entries at the most.'

describe('a line is read into a tree of texts, lists and mappings', () => {
  const reads: ReadonlyArray<readonly [line: string, tree: Line]> = [
    ['8 h', text('8 h')],
    ['  automated  ', text('automated')],
    ['', text('')],
    ['"Keeps the bikes"', inQuotes('Keeps the bikes')],
    ['""', inQuotes('')],
    ["'it''s here'", inQuotes("it's here")],
    ['a, b: c [d] {e} #f', text('a, b: c [d] {e} #f')],
    ['"a, b: [c] {d}"', inQuotes('a, b: [c] {d}')],
    ['"\\"said\\" \\\\ \\/ \\b\\f\\n\\r\\t \\u00e9 \\ud83d\\ude00"', inQuotes('"said" \\ / \b\f\n\r\t é 😀')],
    ['8\n  h', text('8 h')],
    ['"a  \r\n  b"', inQuotes('a b')],
    ['"a\n\n\nb"', inQuotes('a b')],
    ['"a\\nb"', inQuotes('a\nb')],
    ['~', NOTHING],
    ['null', NOTHING],
    ['Null', NOTHING],
    ['NULL', NOTHING],
    ['"~"', inQuotes('~')],
    ['nulls', text('nulls')],
    ['[a, b]', list(text('a'), text('b'))],
    ['[]', list()],
    ['[ a ,b ]', list(text('a'), text('b'))],
    ['[a, b, ]', list(text('a'), text('b'))],
    ['["a, b", c]', list(inQuotes('a, b'), text('c'))],
    ['[8 h, 20 percent]', list(text('8 h'), text('20 percent'))],
    ['[1:30, a:b]', list(text('1:30'), text('a:b'))],
    ['[a, [b, ~], { k: v }]', list(text('a'), list(text('b'), NOTHING), mapping(['k', text('v')]))],
    ['{}', mapping()],
    ['{ when: change-risk, at-least: medium }', mapping(['when', text('change-risk')], ['at-least', text('medium')])],
    ['{ when: touches, areas: [sign-in, payments] }', mapping(['when', text('touches')], ['areas', list(text('sign-in'), text('payments'))])],
    ['{ a: b, }', mapping(['a', text('b')])],
    ['{ a:b: c }', mapping(['a:b', text('c')])],
    ['{ "k: 1": v, \'it\'\'s\': w }', mapping(['k: 1', text('v')], ["it's", text('w')])],
    ['{a:[b],c:{d: e},f:"g"}', mapping(['a', list(text('b'))], ['c', mapping(['d', text('e')])], ['f', inQuotes('g')])],
    ['{"a":1,"b":[true,null],"c":"x"}', mapping(['a', text('1')], ['b', list(text('true'), NOTHING)], ['c', inQuotes('x')])],
    ['{\n  "a": 1,\n  "b": {\n    "c": "d"\n  }\n}', mapping(['a', text('1')], ['b', mapping(['c', inQuotes('d')])])],
  ]

  it.each(reads)('%j', (line, tree) => {
    expect(readLine(line)).toEqual({ line: tree })
  })

  it('keeps the keys of a mapping in the order written, where a plain object would move a key of digits to the front', () => {
    const read = readLine('{ beta: 1, 10: 2, alpha: 3, 2: 4 }')
    const keys = 'line' in read && read.line.kind === 'mapping' ? read.line.pairs.map(([key]) => key) : []
    expect(keys).toEqual(['beta', '10', 'alpha', '2'])
    expect(Object.keys(Object.fromEntries(keys.map((key) => [key, 0])))).toEqual(['2', '10', 'beta', 'alpha'])
  })
})

describe('a line that cannot be read is refused in one sentence', () => {
  const refused: ReadonlyArray<readonly [line: string, sentence: string]> = [
    ['[a', NOT_CLOSED.bracket],
    ['[a, b', NOT_CLOSED.bracket],
    ['[a}', NOT_CLOSED.bracket],
    ['{ a: b', NOT_CLOSED.brace],
    ['{ a: b ]', NOT_CLOSED.brace],
    ['"abc', NOT_CLOSED.quote],
    ["'abc", NOT_CLOSED.quote],
    ['["abc]', NOT_CLOSED.quote],
    ['"abc\\', NOT_CLOSED.quote],
    ['[a] b', MORE],
    ['"a" b', MORE],
    ['{ a: b } c', MORE],
    ['["a" b]', MORE],
    ['[[a] b]', MORE],
    ['{ a: "b" c }', MORE],
    ['[a, , b]', BEFORE_COMMA],
    ['[, a]', BEFORE_COMMA],
    ['{ , a: b }', BEFORE_COMMA],
    ['{ a }', 'The key "a" has no value.'],
    ['{ a: }', 'The key "a" has no value.'],
    ['{ "a" }', 'The key "a" has no value.'],
    ['{ a: , b: c }', 'The key "a" has no value.'],
    ['{a:b}', 'The key "a:b" has no value.'],
    ['{ : a }', 'A key cannot be empty.'],
    ['{ "": a }', 'A key cannot be empty.'],
    ['{ a: 1, a: 2 }', 'The key "a" stands twice.'],
    ['{"a":1,"b":2,"a":3}', 'The key "a" stands twice.'],
    ['[{ k: { a: 1, "a": 2 } }]', 'The key "a" stands twice.'],
    ['{ __proto__: x }', 'A key cannot be "__proto__".'],
    ['{"__proto__":{"admin":true}}', 'A key cannot be "__proto__".'],
    ['{ constructor: x }', 'A key cannot be "constructor".'],
    ['[{ "constructor": { prototype: x } }]', 'A key cannot be "constructor".'],
    ['"\\x41"', AFTER_BACKSLASH],
    ['"\\u12"', AFTER_BACKSLASH],
    ['"\\u12g4"', AFTER_BACKSLASH],
    ['[a: b]', NEEDS_QUOTES],
    ['{ a: b: c }', NEEDS_QUOTES],
    ['[a [b]]', NEEDS_QUOTES],
    ['[a {b}]', NEEDS_QUOTES],
    ['{ a[b: c }', NEEDS_QUOTES],
  ]

  it.each(refused)('%j: %s', (line, sentence) => {
    expect(readLine(line)).toEqual({ refused: sentence })
  })

  it('says a long key cut, and a letter of it that nobody sees by its number', () => {
    const long = 'k'.repeat(60)
    expect(readLine(`{ ${long}: 1, ${long}: 2 }`)).toEqual({ refused: `The key "${'k'.repeat(40)}…" stands twice.` })
    expect(readLine('{ "a\u202eb": 1, "a\u202eb": 2 }')).toEqual({ refused: 'The key "a\\u202eb" stands twice.' })
  })

  it('says a letter of a key that nobody sees and that has two halves by the numbers of both', () => {
    const tag = String.fromCodePoint(0xe0001)
    expect(readLine(`{ a${tag}b }`)).toEqual({ refused: 'The key "a\\udb40\\udc01b" has no value.' })
    expect(readLine(`{ a${tag}b: 1, a${tag}b: 2 }`)).toEqual({ refused: 'The key "a\\udb40\\udc01b" stands twice.' })
  })

  it('says a key as whoever reads the line hands it', () => {
    const say = (key: string): string => `<${key.toUpperCase()}>`
    expect(readLine('{ a }', say)).toEqual({ refused: 'The key <A> has no value.' })
    expect(readLine('{ "a" }', say)).toEqual({ refused: 'The key <A> has no value.' })
    expect(readLine('{ a: 1, a: 2 }', say)).toEqual({ refused: 'The key <A> stands twice.' })
    expect(readLine('{ constructor: x }', say)).toEqual({ refused: 'A key cannot be <CONSTRUCTOR>.' })
    expect(readLine('{ a: b }', say)).toEqual({ line: mapping(['a', text('b')]) })
  })
})

describe('the bounds of a line', () => {
  const deep = (levels: number): string => '['.repeat(levels) + ']'.repeat(levels)
  const entries = (count: number): string => `[${Array.from({ length: count }, () => 'a').join(',')}]`

  it('reads 500,000 letters and refuses a megabyte', () => {
    expect(readLine('x'.repeat(LINE_BOUNDS.letters))).toEqual({ line: text('x'.repeat(LINE_BOUNDS.letters)) })
    expect(readLine('x'.repeat(1_048_576))).toEqual({ refused: 'This is 1,048,576 letters long; a value holds 500,000 at the most.' })
  })

  it('reads 11 levels and refuses 12', () => {
    expect('line' in readLine(deep(LINE_BOUNDS.levels))).toBe(true)
    expect(readLine(deep(12))).toEqual({ refused: TOO_DEEP })
    expect(readLine('{ a: '.repeat(12) + 'b' + ' }'.repeat(12))).toEqual({ refused: TOO_DEEP })
  })

  it('refuses a line of 100,000 brackets', () => {
    expect(readLine('['.repeat(100_000))).toEqual({ refused: TOO_DEEP })
  })

  it('reads 10,000 entries of a list or a mapping and refuses one more', () => {
    expect('line' in readLine(entries(LINE_BOUNDS.entries))).toBe(true)
    expect(readLine(entries(LINE_BOUNDS.entries + 1))).toEqual({ refused: TOO_MANY })
    const pairs = Array.from({ length: LINE_BOUNDS.entries + 1 }, (_, at) => `k${at}: v`).join(', ')
    expect(readLine(`{ ${pairs} }`)).toEqual({ refused: TOO_MANY })
  })

  const hostile: ReadonlyArray<readonly [what: string, line: string]> = [
    ['a megabyte', 'x'.repeat(1_048_576)],
    ['100,000 brackets', '['.repeat(100_000)],
    ['500,000 blanks', ' '.repeat(LINE_BOUNDS.letters)],
    ['500,000 line breaks', '\n'.repeat(LINE_BOUNDS.letters)],
    ['a text in quotes of 250,000 backslashes', `"${'\\\\'.repeat(124_999)}"`],
    ['a text in quotes that never closes', `"${'a\n '.repeat(160_000)}`],
    ['250,000 colons in a key', `{ ${'a:'.repeat(249_990)} b }`],
    ['10,000 keys, the last of them twice', `{ ${Array.from({ length: 9_999 }, (_, at) => `k${at}: v`).join(', ')}, k0: v }`],
    ['125,000 commas', `[${','.repeat(125_000)}]`],
  ]

  it.each(hostile)('%s is answered within a second', (_what, line) => {
    expect(quickestOf(3, () => readLine(line))).toBeLessThan(1_000)
  })
})

describe('a tree is written on one line, by what each text is', () => {
  const writes: ReadonlyArray<readonly [tree: Line, line: string]> = [
    [text('true'), 'true'],
    [text('false'), 'false'],
    [text('3'), '3'],
    [text('0'), '0'],
    [text('8 h'), '8 h'],
    [text('0.5 h'), '0.5 h'],
    [text('4 USD per task'), '4 USD per task'],
    [text('4 USD per idle tenant per month'), '4 USD per idle tenant per month'],
    [text('4 USD per GB-month'), '4 USD per GB-month'],
    [text('20 tasks per day'), '20 tasks per day'],
    [text('20 per hour'), '20 per hour'],
    [text('11 nines'), '11 nines'],
    [text('automated'), 'automated'],
    [text('L2'), 'L2'],
    [text('platform.models.parts.inference'), 'platform.models.parts.inference'],
    [text('c++'), 'c++'],
    [inQuotes('true'), '"true"'],
    [inQuotes('3'), '"3"'],
    [inQuotes('automated'), '"automated"'],
    [text(''), '""'],
    [text('Keeps the bikes'), '"Keeps the bikes"'],
    [text('a, b'), '"a, b"'],
    [text('a: b'), '"a: b"'],
    [text('a #b'), '"a #b"'],
    [text('~'), '"~"'],
    [text('null'), '"null"'],
    [text('Null'), '"Null"'],
    [text('Yes'), '"Yes"'],
    [text('NO'), '"NO"'],
    [text('on'), '"on"'],
    [text('Off'), '"Off"'],
    [text('y'), '"y"'],
    [text('N'), '"N"'],
    [text('True'), '"True"'],
    [text('FALSE'), '"FALSE"'],
    [text('010'), '"010"'],
    [text('2fa'), '"2fa"'],
    [text('1e3'), '"1e3"'],
    [text('0x1f'), '"0x1f"'],
    [text('1:30'), '"1:30"'],
    [text('2026-12-10'), '"2026-12-10"'],
    [text('-5'), '"-5"'],
    [text('0.5'), '"0.5"'],
    [text('8h'), '"8h"'],
    [text('8  h'), '"8  h"'],
    [text('20 %'), '"20 %"'],
    [text('4 USD per 1,000 requests'), '"4 USD per 1,000 requests"'],
    [text('bike_map'), '"bike_map"'],
    [text('café'), '"café"'],
    [text('say "hi" \\ now'), '"say \\"hi\\" \\\\ now"'],
    [text('a\nb\tc'), '"a\\nb\\tc"'],
    [text('a\u202eb\u00a0c\u2028d\u007fe\ufeff'), '"a\\u202eb\\u00a0c\\u2028d\\u007fe\\ufeff"'],
    [text('😀 ok'), '"😀 ok"'],
    [NOTHING, '~'],
    [list(), '[]'],
    [mapping(), '{}'],
    [list(text('a'), text('Keeps bikes'), NOTHING), '[a, "Keeps bikes", ~]'],
    [mapping(['when', text('touches')], ['areas', list(text('sign-in'), text('payments'))]), '{ when: touches, areas: [sign-in, payments] }'],
    [mapping(['2026', text('x')], ['true', text('q')], ['a b', text('z')], ['bike-map', text('w')]), '{ "2026": x, "true": q, "a b": z, bike-map: w }'],
  ]

  it.each(writes)('%j is written %s', (tree, line) => {
    expect(writeLine(tree)).toBe(line)
  })

  it.each(writes)('%j, written, is read back as what it says', (tree) => {
    const back = readLine(writeLine(tree))
    expect('line' in back && dataOf(back.line)).toEqual(dataOf(tree))
  })

  const FIRST_HALF = String.fromCharCode(0xd83d)
  const SECOND_HALF = String.fromCharCode(0xde00)
  it.each([
    ['a first half alone', `a${FIRST_HALF}b`, '"a\ufffdb"'],
    ['a second half alone', `a${SECOND_HALF}b`, '"a\ufffdb"'],
    ['a half at the end of a text', `ab${FIRST_HALF}`, '"ab\ufffd"'],
    ['two halves the wrong way round', `a${SECOND_HALF}${FIRST_HALF}b`, '"a\ufffd\ufffdb"'],
    ['a whole pair, as it is', `a${FIRST_HALF}${SECOND_HALF}b`, `"a${FIRST_HALF}${SECOND_HALF}b"`],
  ])('one half of a pair of code units that stands alone is written as the mark U+FFFD: %s', (_what, written, line) => {
    expect(writeLine(text(written))).toBe(line)
  })

  it.each([
    ['U+FFFE', 0xfffe, '\\ufffe'],
    ['U+FFFF', 0xffff, '\\uffff'],
  ])('a number that is no letter is written by that number, in a text and in a key, and read back: %s', (_what, number, byNumber) => {
    const none = String.fromCharCode(number)
    expect(writeLine(text(`a${none}b`))).toBe(`"a${byNumber}b"`)
    expect(writeLine(mapping([`k${none}`, text('v')]))).toBe(`{ "k${byNumber}": v }`)
    expect(readLine(`"a${byNumber}b"`)).toEqual({ line: inQuotes(`a${none}b`) })
  })
})

describe('a plain word may stand bare', () => {
  it.each(['automated', 'L2', 'other-provider', 'c++', 'node.js', 'truth', 'nothing'])('%s is one', (word) => {
    expect(isPlainWord(word)).toBe(true)
  })

  it.each(['', '2fa', 'a b', 'bike_map', 'café', 'a,b', 'true', 'False', 'null', 'NULL', 'yes', 'No', 'on', 'OFF', 'y', 'N', '-a', '.a'])('%j is none', (word) => {
    expect(isPlainWord(word)).toBe(false)
  })
})

/** Numbers from 0 up to 1 that are the same at every run. */
function sameEveryRun(seed: number): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

describe('5,000 made-up trees', () => {
  const LETTERS = ['a', 'b', 'Z', '0', '7', ' ', ' ', '-', '.', '+', ',', ':', ': ', '[', ']', '{', '}', '"', "'", '\\', '#', '~', '%', '\n', '\r\n', '\t', 'é', '\u202e', '\u2028', '\u00a0', '😀', 'null', 'true', 'yes', '8 h']
  const random = sameEveryRun(2026)
  const upTo = (most: number): number => Math.floor(random() * (most + 1))
  const madeUpText = (): string => Array.from({ length: upTo(10) }, () => LETTERS[upTo(LETTERS.length - 1)]).join('')

  function madeUp(levels: number): Line {
    const roll = random()
    if (levels === 0 || roll < 0.5) return roll < 0.04 ? NOTHING : text(madeUpText(), random() < 0.5)
    if (roll < 0.75) return list(...Array.from({ length: upTo(3) }, () => madeUp(levels - 1)))
    return mapping(...Array.from({ length: upTo(3) }, (_, at): [string, Line] => [`${madeUpText()}${at}`, madeUp(levels - 1)]))
  }

  const trees = Array.from({ length: 5_000 }, () => madeUp(4))

  it('each is read back as what it says', () => {
    for (const tree of trees) {
      const back = readLine(writeLine(tree))
      expect('line' in back && dataOf(back.line)).toEqual(dataOf(tree))
    }
  })

  it('each is written the same a second time', () => {
    for (const tree of trees) {
      const written = writeLine(tree)
      const back = readLine(written)
      expect('line' in back && writeLine(back.line)).toBe(written)
    }
  })

  it('each stands on one line', () => {
    for (const tree of trees) expect(writeLine(tree)).not.toMatch(/[\r\n]/)
  })
})
