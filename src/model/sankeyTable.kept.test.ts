import { describe, expect, it } from 'vitest'
import { readSankeyTable, readSankeyTableOfTags, SANKEY_TABLE_LIMITS } from './sankeyTable'
import type { SankeyTableKept, SankeyTableRead } from './sankeyTable'

/**
 * A table in another form whose rows read, and that one rule of the forms keeps a text: the answer is no
 * table, as it was, and holds which rule it was and the table as it would be read. A text that is no such
 * table holds none.
 */

const of = (code: number): string => String.fromCodePoint(code)
const TAB = of(0x09)
const LESS = of(0x3c)

type Cells = readonly [string, string, string]
const ROWS: readonly Cells[] = [
  ['Ada', 'London', '36'],
  ['Alan', 'Wilmslow', '41'],
  ['Grace', 'New York', '85'],
]
const READ = ROWS.map(([from, to, amount]) => ({ from, to, value: Number(amount) }))

/** The headings that name the columns in other words than the reader knows. */
const OTHER_HEADINGS: readonly Cells[] = [
  ['Payer', 'Payee', 'Sum'],
  ['Von', 'Nach', 'Betrag'],
  ['Name', 'City', 'Age'],
]

const lines = (rows: readonly Cells[], written: (row: Cells) => string): string => rows.map(written).join('\n')
const tag = (name: string, words: string): string => `${LESS}${name}>${words}${LESS}/${name}>`
const SIGNS = '+-------+----------+-----+'

/** The forms that say by themselves that they are a table, each as it writes rows under a heading. */
const DRAWN: ReadonlyArray<readonly [string, (heading: Cells, rows: readonly Cells[]) => string]> = [
  ['a Markdown table under its rule', (heading, rows) => [heading, ['---', '---', '---'] as const, ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')],
  ['box lines', (heading, rows) => lines([heading, ...rows], (row) => `│ ${row.join(' │ ')} │`)],
  ['plus and minus', (heading, rows) => [SIGNS, `| ${heading.join(' | ')} |`, SIGNS, lines(rows, (row) => `| ${row.join(' | ')} |`), SIGNS].join('\n')],
  ['tags', (heading, rows) => tag('table', [heading, ...rows].map((row) => tag('tr', row.map((cell) => tag('td', cell)).join(''))).join(''))],
  ['lists of lists', (heading, rows) => JSON.stringify([heading, ...rows.map(([from, to, amount]) => [from, to, Number(amount)])])],
]

/** The forms that are a table from three rows on. */
const LOOSE: ReadonlyArray<readonly [string, (row: Cells) => string]> = [
  ['amounts in square brackets', ([from, to, amount]) => `${from} [${amount}] ${to}`],
  ['arrows', ([from, to, amount]) => `${from} -> ${to}: ${amount}`],
  ['columns of blanks', (row) => row.join('   ')],
  ['pipes with no rule among them', (row) => row.join(' | ')],
]

const keptOf = (read: SankeyTableRead): SankeyTableKept | undefined => (read.ok ? undefined : read.kept)
const kept = (text: string): SankeyTableKept | undefined => keptOf(readSankeyTable(text))

describe('a drawn table under a heading in other words', () => {
  const CASES = DRAWN.flatMap(([form, written]) => OTHER_HEADINGS.map((heading) => [form, heading.join(', '), written(heading, ROWS)] as const))

  it.each(CASES)('of %s under %s is no table, and is held as the table of its rows with the heading left out', (_form, _heading, text) => {
    const read = readSankeyTable(text)
    expect(read.ok).toBe(false)
    expect(keptOf(read)).toMatchObject({ why: 'heading', table: { ok: true, rows: READ, lines: 3, leftOut: [] } })
  })

  it.each(DRAWN)('of %s under From, To and Amount is a table and nothing is held beside it', (_form, written) => {
    expect(readSankeyTable(written(['From', 'To', 'Amount'], ROWS))).toMatchObject({ ok: true, rows: READ })
  })

  it('between tabs is a table whatever its heading says, as it was', () => {
    expect(readSankeyTable(lines([OTHER_HEADINGS[0], ...ROWS], (row) => row.join(TAB)))).toMatchObject({ ok: true, rows: READ })
  })

  it.each(DRAWN)('of %s is held with a row of totals left out and told', (_form, written) => {
    const held = kept(written(OTHER_HEADINGS[0], [...ROWS, ['Total', '', '162']]))
    expect(held?.table.rows).toEqual(READ)
    expect(held?.table.leftOut.map((row) => row.fault)).toEqual(['total'])
  })

  it.each(DRAWN)('of %s is not held where a row under the heading does not read: an amount that is none, a name left empty', (_form, written) => {
    expect(kept(written(OTHER_HEADINGS[2], [...ROWS, ['Edsger', 'Austin', 'some']]))).toBeUndefined()
    expect(kept(written(OTHER_HEADINGS[2], [...ROWS, ['Edsger', '', '72']]))).toBeUndefined()
  })

  it.each(DRAWN)('of %s is not held with one row under the heading: a table holds two', (_form, written) => {
    expect(kept(written(OTHER_HEADINGS[0], ROWS.slice(0, 1)))).toBeUndefined()
  })

  it('of two columns, a name and an age, is not held: no row of it is two names and an amount', () => {
    expect(kept(['| Name | Age |', '| --- | --- |', '| Ada | 36 |', '| Alan | 41 |'].join('\n'))).toBeUndefined()
  })

  it('of tags is held by the reader of the tagged flavour too', () => {
    const [, written] = DRAWN[3]
    expect(keptOf(readSankeyTableOfTags(written(OTHER_HEADINGS[1], ROWS)))).toMatchObject({ why: 'heading', table: { rows: READ } })
    expect(keptOf(readSankeyTableOfTags(tag('p', 'Von Nach Betrag')))).toBeUndefined()
  })
})

describe('two rows in a form that asks three', () => {
  const TWO = ROWS.slice(0, 2)
  const NAMED: Cells = ['From', 'To', 'Amount']
  /** A heading stands between pipes or blanks; brackets and arrows hold a number where it would name the amount. */
  const WITH_A_HEADING = LOOSE.slice(2)

  it.each(WITH_A_HEADING)('of %s under a heading that names the three columns are no table, and are held as the table of the two', (_form, written) => {
    const read = readSankeyTable(lines([NAMED, ...TWO], written))
    expect(read.ok).toBe(false)
    expect(keptOf(read)).toMatchObject({ why: 'two', table: { ok: true, rows: READ.slice(0, 2), lines: 2, leftOut: [] } })
  })

  it.each(LOOSE)('of %s are not held without a heading: two lines are a sentence as often as a table', (_form, written) => {
    expect(kept(lines(TWO, written))).toBeUndefined()
  })

  it.each(WITH_A_HEADING)('of %s are not held under a heading in other words, nor is one row, nor two where a third fails', (_form, written) => {
    expect(kept(lines([OTHER_HEADINGS[2], ...ROWS], written))).toBeUndefined()
    expect(kept(lines([NAMED, ...ROWS.slice(0, 1)], written))).toBeUndefined()
    expect(kept(lines([NAMED, ...TWO, ['Edsger', 'Austin', 'some']], written))).toBeUndefined()
  })
})

describe('a text made to hurt', () => {
  /** Marks that a name of a row may hold, each by its number: a tag, a quote, a control, a mark of direction. */
  const MARKS = [0x3c, 0x3e, 0x22, 0x27, 0x26, 0x1b, 0x00, 0x202e, 0x7f, 0x5c].map(of)
  const hostile = (at: number): Cells => [`a${MARKS[at % MARKS.length]}${at}`, `b${MARKS[(at + 3) % MARKS.length]}${at}`, String(at + 1)]
  const [, markdown] = DRAWN[0]

  it('is held by one of the two words alone, and no name of the held table holds a control', () => {
    const held = kept(markdown(OTHER_HEADINGS[0], Array.from({ length: 40 }, (_, at) => hostile(at))))
    expect(held?.why).toBe('heading')
    const names = held?.table.rows.flatMap((row) => [row.from, row.to]) ?? []
    expect(names).toHaveLength(80)
    // eslint-disable-next-line no-control-regex -- the row asks for the absence of exactly these
    expect(names.filter((name) => /[\u0000-\u001f\u007f-\u009f]/.test(name))).toEqual([])
  })

  it('is not held past the bound of rows or of letters: the answer is the bound', () => {
    const many = Array.from({ length: SANKEY_TABLE_LIMITS.rows + 2 }, (_, at): Cells => [`a${at}`, `b${at}`, '1'])
    expect(readSankeyTable(markdown(OTHER_HEADINGS[0], many))).toEqual({ ok: false, why: 'rows' })
    expect(readSankeyTable(markdown(OTHER_HEADINGS[0], ROWS).padEnd(SANKEY_TABLE_LIMITS.characters + 1, ' '))).toEqual({ ok: false, why: 'long' })
  })
})
