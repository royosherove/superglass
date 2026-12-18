import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { readSankeyTable } from './sankeyTable'

/**
 * What a person pastes that is no table of from, to and amount: a sentence, an address, a line of code, a
 * listing of a terminal, a list of points, a table of people. Each is read as no table, so that its paste
 * stays a text. And the rules that part such a text from a table, each held by a text on either side of it.
 */

const of = (code: number): string => String.fromCodePoint(code)
const TAB = of(0x09)
const AT = of(0x40)
const NUL = of(0x00)
const LESS = of(0x3c)
const TICKS = of(0x60).repeat(3)
const isTable = (text: string): boolean => readSankeyTable(text).ok
const rowsOf = (text: string): unknown => {
  const read = readSankeyTable(text)
  return read.ok ? read.rows : read
}
/** A text as the content of a code block, with a word behind the backticks or none. */
const inCodeBlock = (text: string, word = ''): string => [`${TICKS}${word}`, text, TICKS].join('\n')
/** A text between a sentence above it and one below it, with empty lines between or with none. No mark of a table stands in the sentences. */
const amongWords = (text: string, gap = ''): string => ['Here is what you asked for', text, 'Tell me where it is wrong'].join(`\n${gap}`)
const titled = (texts: readonly string[]): Array<readonly [string, string]> => texts.map((text) => [JSON.stringify(text), text])

const ORDINARY: readonly string[] = [
  'The quick brown fox jumps over the lazy dog, twice a day, 5 times a week.',
  'Dear team, please find the notes below. Regards, Sam',
  'We met on Monday, talked for 2 hours, and agreed on 3 points.',
  'Call me at 5, or at 6; I am free.',
  'First, second, third.',
  'Rent is due on the 1st, the 15th, and the 30th.',
  'apples, pears, 5',
  'TODO: fix the build -> ship it',
  'a -> b',
  'if (a > b) return a - b',
  'x = y[0] + z[1]',
  'See section [2] for more',
  'Ada Lovelace  1815  1852\nAlan Turing  1912  1954',
  'Name  Age\nAda  36\nAlan  41',
  '- buy milk\n- call Ada\n- 5 pm dentist',
  '1. first thing\n2. second thing\n3. third thing',
  'https://example.com/a,b,c?d=1;e=2',
  'https://example.com/path -> https://example.org/other: 301',
  'const a = [1, 2, 3]\nconst b = [4, 5, 6]',
  'function f(a, b, c) {\n  return a + b + c\n}',
  'for (let i = 0; i < 10; i += 1) total += i',
  '10 Downing Street, London, SW1A 2AA\n221B Baker Street, London, NW1 6XE',
  'alpha,beta,gamma,delta\none,two,three,four\nred,green,blue,black',
  '{"name": "x", "version": "1.0.0"}',
  '[1, 2, 3]',
  '[[1, 2, 3], [4, 5, 6]]',
  '{"a": [[1, 2, 3], [4, 5, 6]]}',
  '[{"id": 1, "name": "a"}, {"id": 2, "name": "b"}]',
  '[{"start": "09:00", "end": "10:00", "count": 3}, {"start": "10:00", "end": "11:00", "count": 5}]',
  '{"points": [[0, 0, 1], [1, 0, 2], [1, 1, 3]]}',
  '| Name | Role |\n|---|---|\n| Ada | Lead |\n| Alan | Dev |',
  '| Name | City | Age |\n|---|---|---|\n| Ada | London | 36 |\n| Alan | Wilmslow | 41 |',
  'git log --oneline | head -5 | wc -l\nls | grep a | wc 5',
  'a | b | 1\nc | d | 2',
  'cat a.txt | sort | uniq -c | sort -n | tail -3',
  'Monday: 5 -> 7\nTuesday: 6 -> 9',
  'Paris -> London 2h 15\nLondon -> Oslo 2h 5',
  'step one => step two => 3',
  'x => x * 2\ny => y + 1',
  'key: value\nother: 5',
  'Total: 500',
  'Ada [1815] Lovelace\nAlan [1912] Turing',
  'see [1] above\nsee [2] below',
  '2024-01-01  09:00  12\n2024-01-02  10:00  15',
  'drwxr-xr-x  2 ada  staff  64 Jan  1 10:00 a\ndrwxr-xr-x  3 ada  staff  96 Jan  2 11:00 b',
  'PID  COMMAND  CPU\n12  node  5.0\n44  bash  0.1',
  'Dear Ada,  thanks  5\nDear Alan,  thanks  6',
  'one  two\nthree  four',
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.\nUt enim ad minim veniam, quis nostrud exercitation ullamco laboris.',
  '5 + 3 - 2 = 6\n7 - 1 - 1 = 5',
  'a - b - 3\nc - d - 4',
  '---\ntitle: x\n---\nhello, world, 5',
  'Chapter 1 -- The start -- 12\nChapter 2 -- The end -- 40',
  'score 3 - 1\nscore 2 - 2',
  'width: 100px; height: 50px; margin: 5\ncolor: red; top: 3px; left: 4',
]
const BETWEEN_COMMAS: readonly string[] = [
  'milk, eggs, 12\nbread, jam, 2',
  '1600 Pennsylvania Avenue, Washington, 20500\n350 Fifth Avenue, New York, 10118',
  'Ada,Lovelace,1815,London\nAlan,Turing,1912,London',
  `To: ada${AT}example.com, alan${AT}example.com, 3 more\nCc: x${AT}example.com, y${AT}example.com, 2 more`,
  `ada${AT}example.com, Ada, 1\nalan${AT}example.com, Alan, 2`,
]

/** A run of numbers from a seed, the same on every machine. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(next: () => number, from: readonly T[]): T => from[Math.floor(next() * from.length)]

const WORDS = ['The', 'report', 'says', 'that', 'we', 'paid', 'for', 'rent', 'and', 'food', 'in', 'March', 'total', 'from', 'to', 'about', 'nearly', '5', '12', '300', '1,250', '2024', 'a', 'of', 'see', 'page']
const JOINS = [' ', ' ', ' ', ', ', ' ', '; ', '  ', ' - ', ' -> ', ': ', ' | ', '. ', TAB, ' [', '] ', ' = ']

/** One to five lines of three to eleven words, with the marks of a sentence, of a list and of a table between them. */
function linesOfWords(next: () => number): string {
  const lines: string[] = []
  const count = 1 + Math.floor(next() * 5)
  for (let at = 0; at < count; at += 1) {
    let line = pick(next, WORDS)
    const words = 2 + Math.floor(next() * 9)
    for (let word = 0; word < words; word += 1) line += pick(next, JOINS) + pick(next, WORDS)
    lines.push(line)
  }
  return lines.join('\n')
}

describe('an ordinary text', () => {
  it.each(titled(ORDINARY))('%s is no table', (_said, text) => {
    expect(isTable(text)).toBe(false)
  })

  it.each(titled(BETWEEN_COMMAS))('%s is a table, as rows between commas with a number in their third cell ever were', (_said, text) => {
    expect(isTable(text)).toBe(true)
  })

  /** A line of dashes between pipes: the rule under the heading of a table that an answer draws. */
  const underARule = (text: string): boolean => text.split('\n').some((line) => /^\|[-| ]+\|$/.test(line))

  it.each(titled(ORDINARY.filter((text) => !underARule(text))))('%s holds no table that a rule kept a text', (_said, text) => {
    expect(readSankeyTable(text)).not.toHaveProperty('kept')
  })

  it('that is a table of three columns of people drawn under a rule is held as the table of its rows: its paste can offer the Sankey', () => {
    const held = ORDINARY.filter(underARule).map((text) => readSankeyTable(text)).filter((read) => 'kept' in read)
    expect(held).toEqual([expect.objectContaining({ ok: false, kept: expect.objectContaining({ why: 'heading' }) })])
  })

  it.each(titled(ORDINARY))('%s is no table inside a code block, with a word behind the backticks or with none', (_said, text) => {
    expect(readSankeyTable(inCodeBlock(text, 'text'))).toEqual(readSankeyTable(inCodeBlock(text)))
    expect(isTable(inCodeBlock(text))).toBe(false)
  })

  it.each(titled(BETWEEN_COMMAS))('%s is the same table inside a code block', (_said, text) => {
    expect(readSankeyTable(inCodeBlock(text, 'csv'))).toEqual(readSankeyTable(text))
  })

  it('of seeded lines of words is a table inside a code block exactly where it is one alone, with the same rows: 500 texts', () => {
    const next = seeded(4242)
    const texts = Array.from({ length: 500 }, () => linesOfWords(next))
    const tables = texts.filter(isTable)
    expect(texts.filter((text) => isTable(inCodeBlock(text)))).toEqual(tables)
    expect(tables.map((text) => rowsOf(inCodeBlock(text)))).toEqual(tables.map(rowsOf))
  })

  it.each(titled(ORDINARY))('%s is no table between a sentence above it and one below it, with empty lines between or with none', (_said, text) => {
    expect(isTable(amongWords(text))).toBe(false)
    expect(isTable(amongWords(text, '\n'))).toBe(false)
  })

  it.each(titled(BETWEEN_COMMAS))('%s is no table between two sentences: three rows are asked there and it holds two', (_said, text) => {
    expect(isTable(amongWords(text))).toBe(false)
    expect(isTable(amongWords(text, '\n'))).toBe(false)
  })

  it('of seeded lines of words is a table between two sentences only where it is one alone: 500 texts', () => {
    const next = seeded(4242)
    const texts = Array.from({ length: 500 }, () => linesOfWords(next))
    expect(texts.filter((text) => !isTable(text) && (isTable(amongWords(text)) || isTable(amongWords(text, '\n'))))).toEqual([])
  })

  it('of seeded lines of words holds no table that a rule kept a text: 500 texts', () => {
    const next = seeded(4242)
    expect(Array.from({ length: 500 }, () => readSankeyTable(linesOfWords(next))).filter((read) => 'kept' in read)).toEqual([])
  })

  it('of seeded lines of words is answered as the reader of rows between separators alone answers it: 500 texts, by the hash of their answers', () => {
    const next = seeded(4242)
    const answers = Array.from({ length: 500 }, () => JSON.stringify(readSankeyTable(linesOfWords(next))))
    expect(createHash('sha256').update(answers.join(NUL)).digest('hex').slice(0, 16)).toBe('096d2fc836e32879')
  })
})

type Cells = readonly [string, string, string]
const THREE_ROWS: readonly Cells[] = [
  ['Salary', 'Budget', '5000'],
  ['Budget', 'Rent', '1800'],
  ['Budget', 'Food', '600'],
]
const THREE_READ = THREE_ROWS.map(([from, to, amount]) => ({ from, to, value: Number(amount) }))
const lines = (rows: readonly Cells[], written: (row: Cells) => string): string => rows.map(written).join('\n')

describe('a form that does not say by itself that it is a table', () => {
  const LOOSE: ReadonlyArray<readonly [string, (row: Cells) => string]> = [
    ['amounts in square brackets', ([from, to, amount]) => `${from} [${amount}] ${to}`],
    ['arrows', ([from, to, amount]) => `${from} -> ${to}: ${amount}`],
    ['columns of blanks', (row) => row.join('   ')],
    ['pipes with no rule among them', (row) => row.join(' | ')],
  ]

  it.each(LOOSE)('is a table of %s from three rows on', (_form, written) => {
    expect(rowsOf(lines(THREE_ROWS, written))).toEqual(THREE_READ)
  })

  it.each(LOOSE)('is no table of %s in two rows', (_form, written) => {
    expect(isTable(lines(THREE_ROWS.slice(0, 2), written))).toBe(false)
  })

  it('is no table of pipes where a row among three fails: no row of such a form is left out', () => {
    expect(isTable(`${lines(THREE_ROWS, (row) => row.join(' | '))}\nBudget | Fun | some`)).toBe(false)
  })

  it.each([
    ['pipes under a rule', ['a | b | 1', '--|---|--', 'c | d | 2']],
    ['box lines', ['│ a │ b │ 1 │', '│ c │ d │ 2 │']],
  ])('reads two rows between %s: the drawing says the table', (_form, drawn) => {
    expect(rowsOf(drawn.join('\n'))).toEqual([
      { from: 'a', to: 'b', value: 1 },
      { from: 'c', to: 'd', value: 2 },
    ])
  })
})

describe('a table as JSON', () => {
  it('reads lists of three where one of them names a bar by a text, the lists of numbers among them too', () => {
    expect(rowsOf('[["Orders", 1, 5], [1, 2, 3], [2, "Shipped", 3]]')).toEqual([
      { from: 'Orders', to: '1', value: 5 },
      { from: '1', to: '2', value: 3 },
      { from: '2', to: 'Shipped', value: 3 },
    ])
  })

  it('reads no lists of numbers alone: points and a grid are no flow', () => {
    expect(isTable('[[2019, 2020, 5], [2020, 2021, 7], [2021, 2022, 9]]')).toBe(false)
  })

  it('reads objects by the names of a from and a to: a start and an end are times as often as bars', () => {
    const slots = [1, 2, 3].map((hour) => ({ start: `0${hour}:00`, end: `0${hour + 1}:00`, count: hour }))
    expect(isTable(JSON.stringify(slots))).toBe(false)
    expect(isTable(JSON.stringify(slots.map((slot) => ({ source: slot.start, target: slot.end, count: slot.count }))))).toBe(true)
  })
})

describe('a heading of a table in a form', () => {
  const PEOPLE: readonly Cells[] = [
    ['Ada', 'London', '36'],
    ['Alan', 'Wilmslow', '41'],
    ['Grace', 'New York', '85'],
  ]
  const tag = (name: string, words: string): string => `${LESS}${name}>${words}${LESS}/${name}>`
  const FORMS: ReadonlyArray<readonly [string, (rows: readonly Cells[]) => string]> = [
    ['a Markdown table', ([heading, ...rows]) => [heading, ['---', '---', '---'] as const, ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')],
    ['box lines', (rows) => lines(rows, (row) => `│ ${row.join(' │ ')} │`)],
    ['tags', (rows) => tag('table', rows.map((row) => tag('tr', row.map((cell) => tag('td', cell)).join(''))).join(''))],
    ['columns of blanks', (rows) => lines(rows, (row) => row.join('   '))],
  ]

  it.each(FORMS)('that names no from, no to and no amount makes a text of %s no table', (_form, written) => {
    expect(isTable(written([['Name', 'City', 'Age'], ...PEOPLE]))).toBe(false)
  })

  it.each(FORMS)('that names a from, a to and an amount is obeyed in %s', (_form, written) => {
    expect(rowsOf(written([['Count', 'Origin', 'Destination'], ...THREE_ROWS.map(([from, to, amount]): Cells => [amount, from, to])]))).toEqual(THREE_READ)
  })

  it.each(FORMS)('is not asked of %s without one: the rows are from, to and amount', (_form, written) => {
    expect(isTable(written(PEOPLE))).toBe(true)
  })
})
