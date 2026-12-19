import { describe, expect, it, vi } from 'vitest'
import { LIMITS } from './validate'
import { readAmount, readSankeyTable, SANKEY_TABLE_LIMITS, writeSankeyTable, writeSankeyTableTyped, type SankeyTableRead, type SankeyTableRow } from './sankeyTable'

const TAB = String.fromCodePoint(0x09)
const lines = (...rows: string[]): string => rows.join('\n')
const tabbed = (...cells: (string | number)[]): string => cells.join(TAB)
const row = (from: string, to: string, value: number): SankeyTableRow => ({ from, to, value })

type Table = Extract<SankeyTableRead, { ok: true }>
const tableOf = (text: string): Table => {
  const read = readSankeyTable(text)
  if (!read.ok) throw new Error(`no table: ${JSON.stringify(read)}`)
  return read
}

describe('the separator of a table', () => {
  it('reads three columns copied from a sheet, which stand between tabs', () => {
    expect(tableOf(lines(tabbed('Salary', 'Budget', 80), tabbed('Budget', 'Rent', 30))).rows).toEqual([row('Salary', 'Budget', 80), row('Budget', 'Rent', 30)])
  })

  it('reads commas where no tab stands', () => {
    expect(tableOf(lines('Salary, Budget, 80', 'Budget, Rent, 30')).rows).toEqual([row('Salary', 'Budget', 80), row('Budget', 'Rent', 30)])
  })

  it('reads semicolons where neither a tab nor a comma stands', () => {
    expect(tableOf(lines('Salary; Budget; 80', 'Budget; Rent; 30')).rows).toEqual([row('Salary', 'Budget', 80), row('Budget', 'Rent', 30)])
  })

  it('takes tabs before commas: a comma in a tabbed table is part of its cell', () => {
    expect(tableOf(lines(tabbed('Rent, heating', 'Home', '1,200'), tabbed('Home', 'Total', 5))).rows).toEqual([row('Rent, heating', 'Home', 1200), row('Home', 'Total', 5)])
  })

  it('takes commas before semicolons where not every row holds exactly two semicolons', () => {
    expect(tableOf(lines('a;1, b, 3', 'b, c, 4')).rows).toEqual([row('a;1', 'b', 3), row('b', 'c', 4)])
  })

  it('takes semicolons before commas where every row holds exactly two: the file of a sheet that writes decimal commas', () => {
    expect(tableOf(lines('a;b;12,5', 'b;c;1,250', 'c;d;1.234,5')).rows).toEqual([row('a', 'b', 12.5), row('b', 'c', 1.25), row('c', 'd', 1234.5)])
  })

  it('takes commas where one row of three holds a third semicolon', () => {
    expect(readSankeyTable(lines('a;b;12,5', 'b;c;3;5', 'c;d;7,5'))).toEqual({ ok: false, why: 'row', line: 1, fault: 'cells' })
    expect(tableOf(lines('a;1;2, b, 3', 'b;1;2;3, c, 4')).rows).toEqual([row('a;1;2', 'b', 3), row('b;1;2;3', 'c', 4)])
  })

  it('does not count a semicolon inside double quotes', () => {
    expect(tableOf(lines('"Rent; heating";Home;12,5', 'Home;Total;5')).rows).toEqual([row('Rent; heating', 'Home', 12.5), row('Home', 'Total', 5)])
    expect(tableOf(lines('"a;b;c", d, 3', 'd, e, 4')).rows).toEqual([row('a;b;c', 'd', 3), row('d', 'e', 4)])
  })

  it('counts the semicolons of a heading with those of the rows', () => {
    expect(tableOf(lines('From;To;Amount', 'a;b;12,5', 'b;c;3')).rows).toEqual([row('a', 'b', 12.5), row('b', 'c', 3)])
    expect(readSankeyTable(lines('From;To;Amount;Unit', 'a;b;12,5', 'b;c;3,5'))).toEqual({ ok: false, why: 'row', line: 1, fault: 'cells' })
  })

  it('takes tabs before semicolons, however many a row holds', () => {
    expect(tableOf(lines(tabbed('a;1;2', 'b', 3), tabbed('b;1;2', 'c', 4))).rows).toEqual([row('a;1;2', 'b', 3), row('b;1;2', 'c', 4)])
  })

  it('refuses a table between semicolons that holds both writings, and passes over the comments of a text that says it is a Sankey', () => {
    expect(readSankeyTable(lines('a;b;12,5', 'b;c;1,234.5'))).toEqual({ ok: false, why: 'row', line: 2, fault: 'number' })
    expect(tableOf(lines('sankey', '%% a; b; c; d', 'a;b;12,5')).rows).toEqual([row('a', 'b', 12.5)])
  })

  it('does not take a comma inside double quotes for the separator', () => {
    expect(tableOf(lines('"Rent, heating";Home;12', 'Home;Total;5')).rows).toEqual([row('Rent, heating', 'Home', 12), row('Home', 'Total', 5)])
  })

  it('does not take the tab that indents a line for the separator', () => {
    expect(tableOf(lines(`${TAB}a, b, 3`, `${TAB}b, c, 4`)).rows).toEqual([row('a', 'b', 3), row('b', 'c', 4)])
  })

  it('is no table where no line holds a separator', () => {
    expect(readSankeyTable(lines('one line of words', 'and another'))).toEqual({ ok: false, why: 'separator' })
  })
})

describe('the cells of a row', () => {
  it('holds a name with a comma in double quotes, and two quotes inside as one', () => {
    expect(tableOf(lines('"Smith, ""Jo""", Acme, 5', 'Acme, Bank, 2')).rows[0]).toEqual(row('Smith, "Jo"', 'Acme', 5))
  })

  it('keeps a double quote that does not begin a cell as it is written', () => {
    expect(tableOf(lines('5" pipe, valve, 3', 'valve, tank, 2')).rows[0]).toEqual(row('5" pipe', 'valve', 3))
  })

  it('passes over the cells after the third and counts the rows that had some', () => {
    const read = tableOf(lines('a, b, 3, a note', 'b, c, 4', 'c, d, 5, more, and more'))
    expect(read.rows).toEqual([row('a', 'b', 3), row('b', 'c', 4), row('c', 'd', 5)])
    expect(read.moreCells).toBe(2)
  })

  it('does not count an empty cell at the end of a row as one more', () => {
    expect(tableOf(lines(tabbed('a', 'b', 3, ''), tabbed('b', 'c', 4, ' '))).moreCells).toBe(0)
  })

  it('reads "1.234,5" in a text of commas as 1.234 and a fourth cell: a comma separates first', () => {
    const read = tableOf(lines('a, b, 1.234,5', 'b, c, 2'))
    expect(read.rows[0]).toEqual(row('a', 'b', 1.234))
    expect(read.moreCells).toBe(1)
  })

  it('passes over blank lines and still names a row by its line of the text', () => {
    expect(readSankeyTable(lines('', 'a, b, 3', '', 'b, c, nothing'))).toEqual({ ok: false, why: 'row', line: 4, fault: 'number' })
  })
})

describe('the heading of a table', () => {
  it('passes over a first row whose third cell is no number', () => {
    expect(tableOf(lines('From, To, Amount', 'a, b, 3', 'b, c, 4')).rows).toEqual([row('a', 'b', 3), row('b', 'c', 4)])
  })

  it('reads a first row whose third cell is a number as a row', () => {
    expect(tableOf(lines('From, To, 1', 'a, b, 3')).rows).toHaveLength(2)
  })

  it('takes only the first row for a heading: a later row with no number fails', () => {
    expect(readSankeyTable(lines('From, To, Amount', 'a, b, 3', 'b, c, much'))).toEqual({ ok: false, why: 'row', line: 3, fault: 'number' })
  })
})

describe('what makes a text no table', () => {
  it('is no table with fewer than two rows read', () => {
    expect(readSankeyTable('a, b, 3')).toEqual({ ok: false, why: 'few' })
    expect(readSankeyTable(lines('From, To, Amount', 'a, b, 3'))).toEqual({ ok: false, why: 'few' })
    expect(readSankeyTable('')).toEqual({ ok: false, why: 'few' })
  })

  it.each([
    ['fewer than three cells', 'b, c', 'cells'],
    ['a quote that never closes', '"b, c, 4', 'cells'],
    ['an empty name', ', c, 4', 'name'],
    ['no number', 'b, c, a lot', 'number'],
    ['an amount below nought', 'b, c, -4', 'below'],
    ['an amount past the largest', 'b, c, 2e15', 'large'],
    ['a thing to itself', 'b,  B , 4', 'itself'],
  ])('is no table where a row fails by %s, and names the row by its line', (_, failing, fault) => {
    expect(readSankeyTable(lines('a, b, 3', failing, 'c, d, 5'))).toEqual({ ok: false, why: 'row', line: 2, fault })
  })

  it('names the first of the rows that fail', () => {
    expect(readSankeyTable(lines('a, b, 3', 'b, c', 'c, d, -5'))).toEqual({ ok: false, why: 'row', line: 2, fault: 'cells' })
  })

  it('is not sure of a table that says nothing of its kind', () => {
    expect(tableOf(lines('a, b, 3', 'b, c, 4')).sure).toBe(false)
  })
})

describe('a text that says it is a Sankey', () => {
  it.each(['sankey', 'sankey-beta'])('is a table for sure after a first line %s', (first) => {
    const read = tableOf(lines(first, '', 'a,b,3', 'b,c,4'))
    expect(read.sure).toBe(true)
    expect(read.rows).toEqual([row('a', 'b', 3), row('b', 'c', 4)])
  })

  it('passes over a settings block and comments before that line, and comments among the rows', () => {
    const read = tableOf(lines('---', 'config:', '  sankey:', '    showValues: false', '---', '%% a comment', 'sankey-beta', '%% another', 'a,b,3', 'b,c,4'))
    expect(read.sure).toBe(true)
    expect(read.rows).toEqual([row('a', 'b', 3), row('b', 'c', 4)])
  })

  it('reads commas where its lines are indented with tabs', () => {
    expect(tableOf(lines('sankey-beta', `${TAB}a,b,3`, `${TAB}b,c,4`)).rows).toEqual([row('a', 'b', 3), row('b', 'c', 4)])
  })

  it('leaves a row that fails out and tells it by its line number', () => {
    const read = tableOf(lines('sankey-beta', 'a,b,3', 'b,b,1', 'b,c,-4', 'c,d,5', 'd,e', 'e,f,some'))
    expect(read.rows).toEqual([row('a', 'b', 3), row('c', 'd', 5)])
    expect(read.leftOut).toEqual([
      { line: 3, fault: 'itself' },
      { line: 4, fault: 'below' },
      { line: 6, fault: 'cells' },
      { line: 7, fault: 'number' },
    ])
  })

  it('is a table with one row read, and none with no row', () => {
    expect(tableOf(lines('sankey', 'a,b,3')).rows).toEqual([row('a', 'b', 3)])
    expect(readSankeyTable(lines('sankey', 'a,b,-3'))).toEqual({ ok: false, why: 'few' })
    expect(readSankeyTable('sankey-beta')).toEqual({ ok: false, why: 'few' })
  })

  it('reads a text where another word stands first as any other text', () => {
    expect(readSankeyTable(lines('sankey diagram', 'a,b,3', 'b,c,4'))).toEqual({ ok: false, why: 'row', line: 1, fault: 'cells' })
  })

  it('reads a settings block that never closes as rows', () => {
    expect(readSankeyTable(lines('---', 'sankey', 'a,b,3', 'b,c,4'))).toEqual({ ok: false, why: 'row', line: 1, fault: 'cells' })
  })
})

describe('the cleaning of the rows', () => {
  it('trims the blanks round a cell', () => {
    expect(tableOf(lines(tabbed('  Salary ', ' Budget', ' 80 '), tabbed('Budget ', 'Rent', '30'))).rows).toEqual([row('Salary', 'Budget', 80), row('Budget', 'Rent', 30)])
  })

  it('takes two names that differ only in capitals or blanks for one bar, in its first spelling', () => {
    const read = tableOf(lines('Net pay, Budget, 80', 'BUDGET, Rent, 30', 'net  PAY, Savings, 5'))
    expect(read.rows).toEqual([row('Net pay', 'Budget', 80), row('Budget', 'Rent', 30), row('Net pay', 'Savings', 5)])
  })

  it('adds two rows of one pair into the first', () => {
    expect(tableOf(lines('a, b, 3', 'b, c, 4', 'A, B, 2.5')).rows).toEqual([row('a', 'b', 5.5), row('b', 'c', 4)])
  })

  it('keeps the two directions of a pair apart', () => {
    expect(tableOf(lines('a, b, 3', 'b, a, 1')).rows).toEqual([row('a', 'b', 3), row('b', 'a', 1)])
  })

  it('reads two rows of one pair as two rows read', () => {
    expect(tableOf(lines('a, b, 3', 'a, b, 4')).rows).toEqual([row('a', 'b', 7)])
  })

  it('says how many lines were read as rows: two rows of one pair are two, a heading and a row left out are none', () => {
    expect(tableOf(lines('a, b, 3', 'a, b, 4')).lines).toBe(2)
    expect(tableOf(lines('from, to, amount', 'a, b, 3', 'b, c, 4', 'A, B, 2.5')).lines).toBe(3)
    expect(tableOf(lines('sankey', 'a,b,3', 'b,c,many', 'a,b,4')).lines).toBe(2)
  })

  it('leaves out the row that would add a pair past the largest amount', () => {
    const read = tableOf(lines('sankey', 'a,b,9e14', 'a,b,9e14', 'b,c,1'))
    expect(read.rows).toEqual([row('a', 'b', 9e14), row('b', 'c', 1)])
    expect(read.leftOut).toEqual([{ line: 3, fault: 'large' }])
  })

  it('takes the characters with no place in a text out of a name, as a label does', () => {
    const bell = String.fromCodePoint(0x07)
    const noWidth = String.fromCodePoint(0xfeff)
    expect(tableOf(lines(`Sal${bell}ary${noWidth}, Budget, 80`, 'Budget, Rent, 30')).rows[0]).toEqual(row('Salary', 'Budget', 80))
  })

  it('reads the line ends of every system and counts a pair of them as one line', () => {
    const returned = String.fromCodePoint(0x0d)
    expect(readSankeyTable(`a, b, 3${returned}\nb, c, 4${returned}c, d, x`)).toEqual({ ok: false, why: 'row', line: 3, fault: 'number' })
  })

  it('cuts a name at the length of a label', () => {
    const long = 'n'.repeat(LIMITS.label + 50)
    expect(tableOf(lines(`${long}, b, 3`, 'b, c, 4')).rows[0].from).toHaveLength(LIMITS.label)
  })
})

describe('the unit of a table', () => {
  it('is the money sign before the number where every row agrees', () => {
    const read = tableOf(lines(tabbed('a', 'b', '$80'), tabbed('b', 'c', '$ 1,250.50')))
    expect(read.unit).toBe('$')
    expect(read.rows).toEqual([row('a', 'b', 80), row('b', 'c', 1250.5)])
  })

  it('is the short word after the number where every row agrees', () => {
    expect(tableOf(lines('a, b, 80 TWh', 'b, c, 45TWh')).unit).toBe('TWh')
    expect(tableOf(lines('a, b, 45%', 'b, c, 5 %')).unit).toBe('%')
  })

  it('is none where the rows differ or only some say one', () => {
    expect(tableOf(lines('a, b, 80 TWh', 'b, c, 45 GWh')).unit).toBeUndefined()
    expect(tableOf(lines('a, b, 80 TWh', 'b, c, 45')).unit).toBeUndefined()
    expect(tableOf(lines('a, b, 80', 'b, c, 45')).unit).toBeUndefined()
  })

  it('does not ask the rows that were left out', () => {
    expect(tableOf(lines('sankey', 'a,b,80 TWh', 'b,b,45 GWh', 'b,c,2 TWh')).unit).toBe('TWh')
  })
})

describe('a table that writes decimal commas', () => {
  /** The amounts read from a table between tabs whose rows hold these third cells, each row a pair of its own. */
  const amountsOf = (...typed: string[]): number[] => tableOf(lines(...typed.map((cell, at) => tabbed(`a${at}`, `b${at}`, cell)))).rows.map((read) => read.value)
  const refusedAt = (line: number): SankeyTableRead => ({ ok: false, why: 'row', line, fault: 'number' })

  it.each([
    ['1.234,5', 1234.5],
    ['12.345.678,90', 12345678.9],
    ['1.234,567', 1234.567],
  ])('reads %s between tabs as groups parted by full stops and a decimal comma', (typed, value) => {
    expect(amountsOf(typed, '7')).toEqual([value, 7])
  })

  it.each([
    ['12,5', 12.5],
    ['0,25', 0.25],
    ['3,1415', 3.1415],
    [',5', 0.5],
  ])('reads %s between tabs as a decimal comma: a group has three digits', (typed, value) => {
    expect(amountsOf(typed, '7')).toEqual([value, 7])
  })

  it('reads 1,250 as groups of three where no amount of the table writes a decimal comma', () => {
    expect(amountsOf('1,250', '7')).toEqual([1250, 7])
  })

  it('reads 1,250 as one and a quarter where another amount writes a decimal comma, above it or under it', () => {
    expect(amountsOf('1,250', '12,5')).toEqual([1.25, 12.5])
    expect(amountsOf('12,5', '1,250')).toEqual([12.5, 1.25])
  })

  it('reads a full stop as the mark of a group only in a table of decimal commas', () => {
    expect(amountsOf('1.234', '0,5')).toEqual([1234, 0.5])
    expect(amountsOf('1.234', '7')).toEqual([1.234, 7])
  })

  it('takes groups parted by full stops alone for the writing with a decimal comma', () => {
    expect(amountsOf('1.234.567', '1,250')).toEqual([1234567, 1.25])
  })

  it.each([
    ['1,234.5', '1.234,5'],
    ['1.234,5', '1,234.5'],
    ['12.5', '12,5'],
    ['0,25', '1,234,567'],
    ['1.5e3', '1.234.567'],
  ])('refuses a table that holds %s and %s, and names the row of the second', (first, second) => {
    expect(readSankeyTable(lines(tabbed('a', 'b', first), tabbed('c', 'd', '1,250'), tabbed('e', 'f', second)))).toEqual(refusedAt(3))
  })

  it('refuses a table of both writings under a first line sankey too: no row of it is left out', () => {
    expect(readSankeyTable(lines('sankey', tabbed('a', 'b', '1,234.5'), tabbed('c', 'd', '1.234,5')))).toEqual(refusedAt(3))
  })

  it('leaves a row that fails out of a table of decimal commas under a first line sankey', () => {
    const table = tableOf(lines('sankey', tabbed('a', 'b', '12,5'), tabbed('b', 'c', 'much'), tabbed('c', 'd', '1,250')))
    expect(table.rows).toEqual([row('a', 'b', 12.5), row('c', 'd', 1.25)])
    expect(table.leftOut).toEqual([{ line: 3, fault: 'number' }])
  })

  it('reads a decimal comma between semicolons, where the amount stands in quotes', () => {
    expect(tableOf(lines('a;b;"12,5"', 'b;c;"1,250"')).rows).toEqual([row('a', 'b', 12.5), row('b', 'c', 1.25)])
  })

  it('reads no decimal comma in a table of commas, in quotes either', () => {
    expect(readSankeyTable(lines('a,b,7', 'b,c,"12,5"'))).toEqual(refusedAt(2))
    expect(tableOf(lines('a,b,"1,250"', 'b,c,7')).rows).toEqual([row('a', 'b', 1250), row('b', 'c', 7)])
  })

  it('tells the heading by the writing decided: a first row of 12,5 is a row, a row of words above it a heading', () => {
    expect(amountsOf('12,5', '7')).toHaveLength(2)
    expect(tableOf(lines(tabbed('From', 'To', 'Amount'), tabbed('a', 'b', '12,5'), tabbed('b', 'c', '7'))).rows).toEqual([row('a', 'b', 12.5), row('b', 'c', 7)])
  })

  it('reads the unit, the multiplier and the power of ten behind a decimal comma', () => {
    const table = tableOf(lines(tabbed('a', 'b', '12,5 TWh'), tabbed('b', 'c', '1,5e3 TWh'), tabbed('c', 'd', '1.234,5 TWh')))
    expect(table.rows.map((read) => read.value)).toEqual([12.5, 1500, 1234.5])
    expect(table.unit).toBe('TWh')
    expect(amountsOf('1,5k', `${String.fromCodePoint(0x20ac)} 1.234,50`)).toEqual([1500, 1234.5])
  })

  it('tells an amount below nought that is written with a decimal comma', () => {
    expect(readSankeyTable(lines(tabbed('a', 'b', '7'), tabbed('b', 'c', '-12,5')))).toEqual({ ok: false, why: 'row', line: 2, fault: 'below' })
  })

  it('reads a single amount with a decimal point: one cell has no table to decide by', () => {
    expect(readAmount('12,5')).toEqual({ ok: false, fault: 'number' })
    expect(readAmount('1,250')).toEqual({ ok: true, value: 1250 })
  })
})

describe('an amount as a person types it', () => {
  it.each([
    ['45', 45],
    ['45.5', 45.5],
    ['.5', 0.5],
    ['0', 0],
    ['-0', 0],
    ['+7', 7],
    [' 12 ', 12],
    ['1,234,567.5', 1234567.5],
    ['1.5e3', 1500],
    ['2E-3', 0.002],
    ['5k', 5000],
    ['1.2M', 1_200_000],
    ['2B', 2_000_000_000],
  ])('reads %s', (typed, value) => {
    expect(readAmount(typed)).toEqual({ ok: true, value })
  })

  it.each([
    ['$45', 45, '$'],
    [`${String.fromCodePoint(0x20ac)}1.2M`, 1_200_000, String.fromCodePoint(0x20ac)],
    ['80 TWh', 80, 'TWh'],
    ['1.2M TWh', 1_200_000, 'TWh'],
    ['45%', 45, '%'],
    ['5kg', 5, 'kg'],
    ['5 k', 5, 'k'],
    ['5K', 5, 'K'],
    ['12 m2', 12, 'm2'],
    [`7 ${String.fromCodePoint(0x20ac)}`, 7, String.fromCodePoint(0x20ac)],
  ])('reads %s with its unit', (typed, value, unit) => {
    expect(readAmount(typed)).toEqual({ ok: true, value, unit })
  })

  it.each([
    '',
    ' ',
    'lots',
    '$',
    '4 5',
    '1.2.3',
    '1,5',
    '1.234,5',
    '12,34',
    '--5',
    '$5 TWh',
    '5 apples and pears',
    '5 thirteenletters',
    '5 2x',
    'Infinity',
    'NaN',
  ])('refuses %j as no number', (typed) => {
    expect(readAmount(typed)).toEqual({ ok: false, fault: 'number' })
  })

  it.each([
    ['45', 45, undefined],
    ['62704', 62704, undefined],
    ['1,250', 1250, undefined],
    ['45.5', 45.5, undefined],
    ['1e3', 1000, undefined],
    ['1.2M', 1_200_000, undefined],
    ['$45', 45, '$'],
    ['80 TWh', 80, 'TWh'],
    ['45%', 45, '%'],
    ['200 g', 200, 'g'],
    ['12 m2', 12, 'm2'],
    ['12 st', 12, 'st'],
    ['0 oz', 0, 'oz'],
    ['5pm', null, undefined],
    ['5 PM', null, undefined],
    ['9 a.m.', null, undefined],
    ['3rd', null, undefined],
    ['21st', null, undefined],
    ['0x10', null, undefined],
    ['1e', null, undefined],
  ])('reads the cell %j as the amount %j with the unit %j: a time of day, a place in an order and a number of code are none', (typed, value, unit) => {
    expect(readAmount(typed)).toEqual(value === null ? { ok: false, fault: 'number' } : { ok: true, value, ...(unit !== undefined && { unit }) })
  })

  it.each(['11TH', '2nd', '4th', '0b101', '0o17', '0XFF', '5E', '7 am'])('refuses %j as no amount', (typed) => {
    expect(readAmount(typed)).toEqual({ ok: false, fault: 'number' })
  })

  it.each(['pm', 'AM', 'p.m.'])('writes plain numbers where the unit %j says a time of day', (unit) => {
    expect(writeSankeyTable([row('a', 'b', 5)], unit)).toBe(tabbed('a', 'b', 5))
  })

  it('reads everyday rows whose third cell is a time or a place in an order as no table', () => {
    expect(readSankeyTable(lines('Ada, Gym, 5pm', 'Bo, Pool, 7pm'))).toEqual({ ok: false, why: 'row', line: 2, fault: 'number' })
    expect(readSankeyTable(lines('Ada, Lee, 1st', 'Bo, Kim, 2nd'))).toEqual({ ok: false, why: 'row', line: 2, fault: 'number' })
  })

  it('tells an amount below nought from no number, and never reads it as what it would be above', () => {
    expect(readAmount('-5')).toEqual({ ok: false, fault: 'below' })
    expect(readAmount(`${String.fromCodePoint(0x2212)}5`)).toEqual({ ok: false, fault: 'below' })
    expect(readAmount('-$5')).toEqual({ ok: false, fault: 'below' })
    expect(readAmount('$-0.01')).toEqual({ ok: false, fault: 'below' })
  })

  it('refuses an amount past the largest that a band holds', () => {
    expect(readAmount('1e15')).toEqual({ ok: true, value: 1e15 })
    expect(readAmount('1000000000000001')).toEqual({ ok: false, fault: 'large' })
    expect(readAmount('2000000B')).toEqual({ ok: false, fault: 'large' })
    expect(readAmount('9'.repeat(400))).toEqual({ ok: false, fault: 'large' })
  })
})

describe('a table as it is written', () => {
  const budget = [row('Salary', 'Budget', 80), row('Other', 'Budget', 20), row('Budget', 'Rent', 30.25)]

  it('writes a row a line, its three cells between tabs', () => {
    expect(writeSankeyTable(budget)).toBe(lines(tabbed('Salary', 'Budget', 80), tabbed('Other', 'Budget', 20), tabbed('Budget', 'Rent', 30.25)))
  })

  it('gives the rows back when it is read', () => {
    const read = tableOf(writeSankeyTable(budget))
    expect(read.rows).toEqual(budget)
    expect(read.unit).toBeUndefined()
  })

  it.each(['$', 'TWh', '%', 'M', 'k', 'm2'])('gives the rows and the unit %s back when it is read', (unit) => {
    const read = tableOf(writeSankeyTable(budget, unit))
    expect(read.rows).toEqual(budget)
    expect(read.unit).toBe(unit)
  })

  it('writes a money sign before the number and any other unit after it with a blank', () => {
    expect(writeSankeyTable([row('a', 'b', 5)], '$')).toBe(tabbed('a', 'b', '$5'))
    expect(writeSankeyTable([row('a', 'b', 5)], 'TWh')).toBe(tabbed('a', 'b', '5 TWh'))
  })

  it.each(['kg CO2', '2x', 'thirteenletters', ''])('writes plain numbers where the unit %j would not be read back', (unit) => {
    expect(writeSankeyTable([row('a', 'b', 5)], unit)).toBe(tabbed('a', 'b', 5))
  })

  it('gives back a name with a comma, and one that begins with a double quote', () => {
    const rows = [row('Rent, heating', 'Home', 12), row('"Other"', 'Home', 5)]
    expect(tableOf(writeSankeyTable(rows)).rows).toEqual(rows)
  })

  it('writes a name of several lines on one line', () => {
    expect(writeSankeyTable([row(`Rent\nand${TAB}heating`, 'Home', 12)])).toBe(tabbed('Rent and heating', 'Home', 12))
  })

  it('gives back the smallest and the largest amounts', () => {
    const rows = [row('a', 'b', 1e-7), row('b', 'c', 1e15), row('c', 'd', 0)]
    expect(tableOf(writeSankeyTable(rows)).rows).toEqual(rows)
  })
})

describe('a hostile text', () => {
  const comma = ','

  it('refuses 100,001 characters and reads 100,000', () => {
    const rows = lines('a, b, 3', 'b, c, 4')
    expect(readSankeyTable(rows + ' '.repeat(SANKEY_TABLE_LIMITS.characters - rows.length)).ok).toBe(true)
    expect(readSankeyTable(rows + ' '.repeat(SANKEY_TABLE_LIMITS.characters - rows.length + 1))).toEqual({ ok: false, why: 'long' })
  })

  it('refuses 2,001 rows and reads 2,000, with a heading and without', () => {
    const rowsOf = (count: number): string[] => Array.from({ length: count }, (_, at) => `a${at},b${at},1`)
    expect(tableOf(lines(...rowsOf(SANKEY_TABLE_LIMITS.rows))).rows).toHaveLength(SANKEY_TABLE_LIMITS.rows)
    expect(tableOf(lines('from,to,amount', ...rowsOf(SANKEY_TABLE_LIMITS.rows))).rows).toHaveLength(SANKEY_TABLE_LIMITS.rows)
    expect(readSankeyTable(lines(...rowsOf(SANKEY_TABLE_LIMITS.rows + 1)))).toEqual({ ok: false, why: 'rows' })
    expect(readSankeyTable(lines('from,to,amount', ...rowsOf(SANKEY_TABLE_LIMITS.rows + 1)))).toEqual({ ok: false, why: 'rows' })
  })

  it('refuses too many rows before it reads one: a row that fails among them is not told', () => {
    const many = Array.from({ length: SANKEY_TABLE_LIMITS.rows + 5 }, () => 'a,a,-1')
    expect(readSankeyTable(lines(...many))).toEqual({ ok: false, why: 'rows' })
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('reads the name %s as a name', (name) => {
    const read = tableOf(lines(`${name}, b, 3`, `b, ${name}, 4`, `${name}, b, 1`))
    expect(read.rows).toEqual([row(name, 'b', 4), row('b', name, 4)])
  })

  it('ends a quote that never closes with its line', () => {
    const read = tableOf(lines('sankey', '"a,b,3', 'b,c,4', 'c,d,5'))
    expect(read.rows).toEqual([row('b', 'c', 4), row('c', 'd', 5)])
    expect(read.leftOut).toEqual([{ line: 2, fault: 'cells' }])
  })

  it('reads a line of 100,000 commas as a heading with no row under it, and as a row with no name under a row', () => {
    const commas = comma.repeat(SANKEY_TABLE_LIMITS.characters - 10)
    expect(readSankeyTable(commas)).toEqual({ ok: false, why: 'few' })
    expect(readSankeyTable(lines('a,b,3', commas))).toEqual({ ok: false, why: 'row', line: 2, fault: 'number' })
    expect(readSankeyTable(lines('a,b,3', `,,4${commas}`))).toEqual({ ok: false, why: 'row', line: 2, fault: 'name' })
  })

  it('walks the longest texts once: twice the text takes about twice the steps, whatever it holds', () => {
    const half = SANKEY_TABLE_LIMITS.characters / 2
    const texts = [
      (length: number) => comma.repeat(length),
      (length: number) => `"${'"'.repeat(length - 1)}`,
      (length: number) => `a,b,${'9'.repeat(length - 4)}`,
      (length: number) => `${tabbed('a', 'b', 1)}${',000'.repeat((length - 5) / 4)}\n${tabbed('b', 'c', 1)}`,
      (length: number) => `${tabbed('a', 'b', 1)}${'.000'.repeat((length - 13) / 4)}\n${tabbed('b', 'c', '0,5')}`,
      (length: number) => `a,b,1${' '.repeat(length - 6)}x`,
      (length: number) => `${' '.repeat(length - 6)},a,b,1`,
      (length: number) => `sankey\n${'%%\n'.repeat(length / 3 - 2)}`,
      (length: number) => '---\n'.repeat(length / 4),
      (length: number) => 'a,b,1\n'.repeat(length / 6),
      (length: number) => 'a;b;1,5\n'.repeat(length / 8),
    ]
    for (const text of texts) {
      const stepsOfHalf = stepsOf(text(half))
      const stepsOfWhole = stepsOf(text(half * 2))
      expect(stepsOfWhole).toBeLessThan(stepsOfHalf * 3 + 1000)
    }
  })

  it('puts no word of the text into a refusal', () => {
    const word = 'zebra'
    const refusals = [lines(`${word}, ${word}2, 3`, `${word}, x, ${word}`), lines(word, word), `${word}, b, 3`, lines('sankey', `${word}, ${word}, 1`)]
    for (const text of refusals) {
      const read = readSankeyTable(text)
      expect(read.ok).toBe(false)
      expect(JSON.stringify(read)).not.toContain(word)
    }
  })
})

/** How many characters the reader asks for while it reads a text: the measure of its walk, with no clock. */
function stepsOf(text: string): number {
  const asked = vi.spyOn(String.prototype, 'charCodeAt')
  try {
    readSankeyTable(text)
    return asked.mock.calls.length
  } finally {
    asked.mockRestore()
  }
}

describe('a table written for a person to type in', () => {
  const typed: SankeyTableRow[] = [
    { from: 'Salary', to: 'Budget', value: 80 },
    { from: 'Budget', to: 'Rent, heat', value: 30.25 },
    { from: 'Budget', to: 'Food; drink', value: 10 },
    { from: 'Budget', to: 'The "fun" jar', value: 5 },
  ]

  it('stands under the heading From, To, Amount, a row a line between commas, a name in quotes where it holds a comma, a semicolon or a quote', () => {
    expect(writeSankeyTableTyped(typed).split('\n')).toEqual(['From, To, Amount', 'Salary, Budget, 80', 'Budget, "Rent, heat", 30.25', 'Budget, "Food; drink", 10', 'Budget, "The ""fun"" jar", 5'])
  })

  it('writes the unit beside every amount as the table for a sheet writes it', () => {
    expect(writeSankeyTableTyped(typed.slice(0, 1), '$')).toBe('From, To, Amount\nSalary, Budget, $80')
    expect(writeSankeyTableTyped(typed.slice(0, 1), 'TWh')).toBe('From, To, Amount\nSalary, Budget, 80 TWh')
  })

  it('is read back as the same rows and the same unit', () => {
    const read = readSankeyTable(writeSankeyTableTyped(typed, 'TWh'))
    expect(read).toMatchObject({ ok: true, rows: typed, unit: 'TWh', leftOut: [] })
  })

  it('is read back under its heading where every name is a number', () => {
    const years: SankeyTableRow[] = [
      { from: '2024', to: '2025', value: 7 },
      { from: '2025', to: '2026', value: 3 },
    ]
    expect(readSankeyTable(writeSankeyTableTyped(years))).toMatchObject({ ok: true, rows: years })
  })
})
