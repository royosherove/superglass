import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { readSankeyTable, readSankeyTableOfTags, SANKEY_TABLE_LIMITS, type SankeyTableRead } from './sankeyTable'
import { BUDGET_BETWEEN_COMMAS, BUDGET_IN_BOX_LINES, BUDGET_IN_SIGNS, BUDGET_ROWS } from './testing/budgetTables'

/**
 * One table of twelve rows, written in every form in which a person copies a table: each form reads as the
 * same twelve rows, in whatever order a heading names its columns. And texts of strangers in every form: none
 * costs more than its length, and none leaves a mark in a name.
 */

type Table = Extract<SankeyTableRead, { ok: true }>
const tableOf = (text: string): Table => {
  const read = readSankeyTable(text)
  if (!read.ok) throw new Error(`no table: ${JSON.stringify(read)}`)
  return read
}

const of = (code: number): string => String.fromCodePoint(code)
const TAB = of(0x09)
const LESS = of(0x3c)
const GREATER = of(0x3e)
const AMPERSAND = of(0x26)
const THIN_BLANK = of(0x2009)
const NARROW_BLANK = of(0x202f)
const ARROW = of(0x2192)
const BACKTICK = of(0x60)
const TICKS = BACKTICK.repeat(3)

type Cells = readonly string[]
type Order = readonly [number, number, number]
const USUAL: Order = [0, 1, 2]
const ORDERS: readonly Order[] = [USUAL, [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
const HEADING: Cells = ['From', 'To', 'Amount']
const ROWS: readonly Cells[] = BUDGET_ROWS.map((row) => [row.from, row.to, String(row.value)])
const inOrder = (cells: Cells, order: Order): Cells => order.map((place) => cells[place])
/** The table with its cells in an order, under a heading where one is given. */
const cellsIn = (order: Order = USUAL, heading: Cells | null = HEADING): Cells[] => [...(heading ? [heading] : []), ...ROWS].map((cells) => inOrder(cells, order))

const between = (cut: string) => (rows: readonly Cells[]): string => rows.map((cells) => cells.join(cut)).join('\n')
const widthsOf = (rows: readonly Cells[]): number[] => rows[0].map((_, place) => Math.max(...rows.map((cells) => cells[place].length)))
const inColumns = (rows: readonly Cells[]): string => rows.map((cells) => cells.map((cell, place) => cell.padEnd(widthsOf(rows)[place])).join('   ').trimEnd()).join('\n')

/** A drawn table: its upright, and its rules as left end, line, crossing and right end; a rule left out is not drawn. */
interface Drawing {
  upright: string
  top?: string
  under?: string
  each?: string
  bottom?: string
}
const drawn = (drawing: Drawing) => (rows: readonly Cells[]): string => {
  const widths = widthsOf(rows)
  const rule = (marks: string | undefined): string[] => (marks ? [marks[0] + widths.map((width) => marks[1].repeat(width + 2)).join(marks[2]) + marks[3]] : [])
  const row = (cells: Cells): string => `${drawing.upright} ${cells.map((cell, place) => cell.padEnd(widths[place])).join(` ${drawing.upright} `)} ${drawing.upright}`
  const body = rows.slice(1).flatMap((cells, at) => [...(at > 0 ? rule(drawing.each) : []), row(cells)])
  return [...rule(drawing.top), row(rows[0]), ...rule(drawing.under), ...body, ...rule(drawing.bottom)].join('\n')
}
const SIGNS = drawn({ upright: '|', top: '+-++', under: '+-++', bottom: '+-++' })
const BOX = drawn({ upright: '│', top: '┌─┬┐', under: '├─┼┤', each: '├─┼┤', bottom: '└─┴┘' })
const markdown = (rows: readonly Cells[]): string => [`| ${rows[0].join(' | ')} |`, `|${rows[0].map(() => ' --- ').join('|')}|`, ...rows.slice(1).map((cells) => `| ${cells.join(' | ')} |`)].join('\n')

const tag = (name: string, words = '', attributes = ''): string => `${LESS}${name}${attributes}${GREATER}${words}${LESS}/${name}${GREATER}`
const tagged = (rows: readonly Cells[]): string => {
  const head = tag('thead', tag('tr', rows[0].map((cell) => tag('th', cell)).join('')))
  const body = rows.slice(1).map((cells) => tag('tr', cells.map((cell) => tag('td', cell, ' style="padding: 4px"')).join('')))
  return tag('table', head + tag('tbody', body.join('\n')), ' class="grid"')
}

const objects = (from: string, to: string, amount: string): string => JSON.stringify(BUDGET_ROWS.map((row) => ({ [from]: row.from, [to]: row.to, [amount]: row.value })), null, 2)

/** A text as the content of a code block: a line of backticks with a word or none, the text, a line of backticks. */
const inCodeBlock = (content: string, word = '', ticks = TICKS): string => [`${ticks}${word}`, content, ticks].join('\n')
const withArrows = ROWS.map(([from, to, amount]) => `${from} -> ${to}: ${amount}`).join('\n')

const FORMS: ReadonlyArray<readonly [string, string]> = [
  ['rows between commas, as they were typed', BUDGET_BETWEEN_COMMAS],
  ['a table of plus and minus signs, as it was typed', BUDGET_IN_SIGNS],
  ['a table of box lines with a rule between every two rows, as it was typed', BUDGET_IN_BOX_LINES],
  ['rows between commas under a heading', between(',')(cellsIn())],
  ['rows between tabs under a heading', between(TAB)(cellsIn())],
  ['rows between semicolons under a heading', between(';')(cellsIn())],
  ['rows in columns, two and more blanks between them', inColumns(cellsIn(USUAL, null))],
  ['rows in columns under a heading', inColumns(cellsIn())],
  ['a heading of Source, Target and Value', between(',')(cellsIn(USUAL, ['Source', 'Target', 'Value']))],
  ['a heading that says more than the name of each column, in another order', between(TAB)(cellsIn([2, 0, 1], ['From account', 'To account', 'Amount (USD)']))],
  ['columns under a rule of dashes, as a script prints a table', inColumns(cellsIn()).replace('\n', `\n${widthsOf(cellsIn()).map((width) => '-'.repeat(width)).join('   ')}\n`)],
  ['columns between rules of equal signs', ((rule) => [rule, inColumns(cellsIn()).replace('\n', `\n${rule}\n`), rule].join('\n'))(widthsOf(cellsIn()).map((width) => '='.repeat(width)).join('   '))],
  ['the answer of a database in a terminal', [` ${HEADING.join(' | ')}`, '------+----+-------', ...ROWS.map((cells) => ` ${cells.join(' | ')}`), '(12 rows)'].join('\n')],
  ['a heading in small letters with blanks round it', between(',')(cellsIn(USUAL, [' from ', ' to ', ' amount ']))],
  ['a Markdown table', markdown(cellsIn())],
  ['a Markdown table without pipes at its ends, with colons in its rule', ['From | To | Amount', ':--- | :---: | ---:', ...ROWS.map((cells) => cells.join(' | '))].join('\n')],
  ['a Markdown table between a sentence before it and one after it', ['Here is the budget:', '', markdown(cellsIn()), '', 'Ask for more.'].join('\n')],
  ['a table of signs with equal signs under its heading', drawn({ upright: '|', top: '+-++', under: '+=++', bottom: '+-++' })(cellsIn())],
  ['a table of signs with a rule between every two rows', drawn({ upright: '|', top: '+-++', under: '+=++', each: '+-++', bottom: '+-++' })(cellsIn())],
  ['a table of signs without a heading', SIGNS(cellsIn(USUAL, null))],
  ['a table of light box lines without rules between its rows', drawn({ upright: '│', top: '┌─┬┐', under: '├─┼┤', bottom: '└─┴┘' })(cellsIn())],
  ['a table of heavy box lines', drawn({ upright: '┃', top: '┏━┳┓', under: '┣━╋┫', each: '┣━╋┫', bottom: '┗━┻┛' })(cellsIn())],
  ['a table of double box lines', drawn({ upright: '║', top: '╔═╦╗', under: '╠═╬╣', bottom: '╚═╩╝' })(cellsIn())],
  ['a table of box lines with round corners', drawn({ upright: '│', top: '╭─┬╮', under: '├─┼┤', bottom: '╰─┴╯' })(cellsIn())],
  ['a table of tags', tagged(cellsIn())],
  ['a table of tags in capitals, on one line', tagged(cellsIn()).replaceAll('\n', '').replaceAll(new RegExp(`${LESS}/?[a-z]+`, 'g'), (name) => name.toUpperCase())],
  ['a list of JSON objects with from, to and value', objects('from', 'to', 'value')],
  ['a list of JSON objects with source, target and amount', objects('source', 'target', 'amount')],
  ['a JSON object that holds the list', JSON.stringify({ links: JSON.parse(objects('from', 'to', 'value')) })],
  ['a JSON object a line', BUDGET_ROWS.map((row) => JSON.stringify(row)).join('\n')],
  ['a JSON list of lists of three', JSON.stringify(BUDGET_ROWS.map((row) => [row.from, row.to, row.value]))],
  ['arrows of a minus and a greater-than sign, the amount behind a colon', ROWS.map(([from, to, amount]) => `${from} -> ${to}: ${amount}`).join('\n')],
  ['arrows of one letter, the amount behind blanks', ROWS.map(([from, to, amount]) => `${from} ${ARROW} ${to} ${amount}`).join('\n')],
  ['a list of long and double arrows', ROWS.map(([from, to, amount], at) => `- ${from} ${at % 2 ? '-->' : '=>'} ${to}: ${amount}`).join('\n')],
  ['the amount in square brackets between the names', ROWS.map(([from, to, amount]) => `${from} [${amount}] ${to}`).join('\n')],
  ['rows that begin with their number', between(',')(ROWS.map((cells, at) => [String(at + 1), ...cells]))],
  ['a drawn table with a column of numbers under a heading', SIGNS([['#', ...HEADING], ...ROWS.map((cells, at) => [`${at + 1}.`, ...cells])])],
  ['a column of units behind the amount', between(',')(cellsIn().map((cells, at) => [...cells, at ? 'USD' : 'Unit']))],
  ['a column of notes behind the amount in a drawn table', BOX(cellsIn().map((cells, at) => [...cells, at ? 'each month' : 'Note']))],
  ['rows between commas inside a code block of csv', inCodeBlock(BUDGET_BETWEEN_COMMAS, 'csv')],
  ['rows between tabs under a heading inside a code block with no word', inCodeBlock(between(TAB)(cellsIn()))],
  ['a code block that lost its last line', `${TICKS}csv\n${BUDGET_BETWEEN_COMMAS}`],
  ['a code block of four backticks', inCodeBlock(BUDGET_BETWEEN_COMMAS, 'text', BACKTICK.repeat(4))],
  ['a code block with two sentences above it and one below it', ['Here is the budget of the month.', 'Every amount is in dollars.', '', inCodeBlock(BUDGET_BETWEEN_COMMAS, 'csv'), '', 'Ask for more.'].join('\n')],
  ['a list of JSON objects inside a code block of json', inCodeBlock(objects('from', 'to', 'value'), 'json')],
  ['rows under sankey-beta inside a code block of mermaid', inCodeBlock(`sankey-beta\n${BUDGET_BETWEEN_COMMAS}`, 'mermaid')],
  ['rows with arrows inside a code block', inCodeBlock(withArrows)],
  ['a code block of a command first and the table in the second', [inCodeBlock('npm run budget', 'sh'), 'It prints:', inCodeBlock(BUDGET_BETWEEN_COMMAS)].join('\n')],
  ['rows between commas between a sentence above and a sentence below, with empty lines between', ['Here is the budget:', '', BUDGET_BETWEEN_COMMAS, '', 'Ask for more.'].join('\n')],
  ['rows between commas between a sentence above and a sentence below, with no empty line', ['Here is the budget:', BUDGET_BETWEEN_COMMAS, 'Ask for more.'].join('\n')],
  ['rows between tabs under their heading under a sentence', ['Here is the budget:', between(TAB)(cellsIn())].join('\n')],
  ['rows between semicolons under two sentences, with a sentence of two commas under an empty line', ['Here is the budget.', 'It is made up.', between(';')(cellsIn(USUAL, null)), '', 'Ask for more, or less, or nothing.'].join('\n')],
]

describe('one table in every form in which it is copied', () => {
  it.each(FORMS)('reads %s as the same twelve rows', (_form, text) => {
    const read = tableOf(text)
    expect(read.rows).toEqual(BUDGET_ROWS)
    expect(read.lines).toBe(12)
    expect(read.leftOut).toEqual([])
  })

  const WRITERS: ReadonlyArray<readonly [string, (rows: readonly Cells[]) => string]> = [
    ['between commas', between(',')],
    ['between tabs', between(TAB)],
    ['in columns of blanks', inColumns],
    ['as a Markdown table', markdown],
    ['in signs', SIGNS],
    ['in box lines', BOX],
    ['in tags', tagged],
  ]
  it.each(WRITERS)('reads the columns %s in every order that the heading names', (_form, written) => {
    for (const order of ORDERS) expect(tableOf(written(cellsIn(order))).rows, order.join()).toEqual(BUDGET_ROWS)
  })

  it('reads the keys of a JSON object in any order, each by its first word', () => {
    const turned = BUDGET_ROWS.map((row) => ({ amount_usd: row.value, To: row.to, note: 'monthly', from_account: row.from }))
    expect(tableOf(JSON.stringify(turned)).rows).toEqual(BUDGET_ROWS)
  })

  it('reads a heading that names no column as from, to and amount', () => {
    expect(tableOf(between(',')(cellsIn(USUAL, ['Giver', 'Taker', 'How much']))).rows).toEqual(BUDGET_ROWS)
  })

  it('reads a heading that names one column twice as from, to and amount', () => {
    const read = readSankeyTable(between(',')(cellsIn([2, 0, 1], ['From', 'To', 'Total']).map((cells, at) => (at ? cells : ['Sum', 'From', 'To']))))
    expect(read.ok).toBe(true)
    expect(tableOf(between(',')(cellsIn(USUAL, ['Sum', 'Total', 'From']))).rows).toEqual(BUDGET_ROWS)
  })
})

describe('a first row and the numbers of rows', () => {
  const TWO_BEHIND_A_NUMBER = [
    { from: 'Salary', to: 'Budget', value: 5 },
    { from: 'Budget', to: 'Rent', value: 3 },
  ]

  it('reads rows behind their number under a heading that names no column', () => {
    expect(tableOf('No,Giver,Taker,How much\n1,Salary,Budget,5\n2,Budget,Rent,3').rows).toEqual(TWO_BEHIND_A_NUMBER)
  })

  it('leaves a row of totals out of rows that begin with their number', () => {
    const read = tableOf('1,Salary,Budget,5\n2,Budget,Rent,3\n,Total,,8')
    expect(read.rows).toEqual(TWO_BEHIND_A_NUMBER)
    expect(read.leftOut).toEqual([{ line: 3, fault: 'total' }])
  })

  it('reads rows behind their number only where each row begins with one: a heading that looks numbered moves no row', () => {
    expect(tableOf('5,000,Subtotal:,42\nNew York,5pm,42\nValue,===,1e3').rows).toEqual([
      { from: 'New York', to: '5pm', value: 42 },
      { from: 'Value', to: '===', value: 1000 },
    ])
  })

  it('takes a first row as a row where its third cell is an amount, whatever words its cells begin with', () => {
    expect(tableOf('Sum;From;45;5k;to London\nRent;Home;7;x;y\nFood;Home;3;x;y').rows).toEqual([
      { from: 'Sum', to: 'From', value: 45 },
      { from: 'Rent', to: 'Home', value: 7 },
      { from: 'Food', to: 'Home', value: 3 },
    ])
  })
})

describe('a name that holds half of a pair of surrogates', () => {
  const HALF = of(0xd800)
  const AMPERSAND = of(0x26)
  const cell = (words: string): string => tag('td', words)
  const NAMES = [
    { from: 'n', to: 'b', value: 1 },
    { from: 'c', to: 'd', value: 2 },
  ]

  it.each([
    ['said by a mark of tags', tag('table', tag('tr', cell(`n${AMPERSAND}#xD800;`) + cell('b') + cell('1')) + tag('tr', cell('c') + cell('d') + cell('2')))],
    ['said by a mark of JSON', `[["n${of(0x5c)}ud800", "b", 1], ["c", "d", 2]]`],
    ['between commas', `n${HALF},b,1\nc,d,2`],
  ])('%s is read without the half', (_how, text) => {
    expect(tableOf(text).rows).toEqual(NAMES)
  })

  it('keeps a whole pair in a name', () => {
    const pair = of(0x1f600)
    expect(tableOf(`n${pair},b,1\nc,d,2`).rows[0].from).toBe(`n${pair}`)
  })
})

describe('a row that is no row of the table', () => {
  const total = (...cells: string[]): Cells[] => [...cellsIn(), cells]

  it.each([
    ['between commas', between(',')(total('Total', '', '12400')), 14],
    ['in a Markdown table, in strong letters', markdown(total('**Total**', '', '**12,400**')), 15],
    ['in box lines', BOX(total('Total:', '', '12400')), 28],
    ['in tags', tagged(total('Total', '', '12400')), 14],
  ])('leaves a row of totals %s out and says so', (_form, text, line) => {
    const read = tableOf(text)
    expect(read.rows).toEqual(BUDGET_ROWS)
    expect(read.leftOut).toEqual([{ line, fault: 'total' }])
  })

  it.each([
    ['between box lines', ['│ a │ b │ 1 │', '│ c │ d │ 2 │', '│ **Total** │ │ 3 │']],
    ['between commas', ['a,b,1', 'c,d,2', '__Total__,,3']],
  ])('leaves a row of totals in strong letters %s out as a total', (_form, written) => {
    const read = tableOf(written.join('\n'))
    expect([read.rows.length, read.leftOut]).toEqual([2, [{ line: 3, fault: 'total' }]])
  })

  it('keeps a bar that is named Total where the row names two bars', () => {
    expect(tableOf('Rent,Total,5\nFood,Total,7').rows).toEqual([
      { from: 'Rent', to: 'Total', value: 5 },
      { from: 'Food', to: 'Total', value: 7 },
    ])
  })

  it('leaves a row of a drawn table without an amount out and says its line and why', () => {
    const read = tableOf(markdown([...cellsIn(), ['Savings', 'Shares', 'some'], ['', 'Bonds', '5']]))
    expect(read.rows).toEqual(BUDGET_ROWS)
    expect(read.leftOut).toEqual([
      { line: 15, fault: 'number' },
      { line: 16, fault: 'name' },
    ])
  })

  it('is no table between commas where a row has no amount: such rows are sentences as often as tables', () => {
    expect(readSankeyTable(between(',')([...ROWS, ['Savings', 'Shares', 'some']]))).toEqual({ ok: false, why: 'row', line: 13, fault: 'number' })
  })

  it('is no table of arrows where one line holds no arrow', () => {
    expect(readSankeyTable('Salary -> Budget: 5\nand then\nBudget -> Rent: 3').ok).toBe(false)
  })

  it('counts the rules of a drawn table and its heading as no rows', () => {
    const read = tableOf(BUDGET_IN_BOX_LINES)
    expect([read.lines, read.leftOut.length, read.moreCells]).toEqual([12, 0, 0])
  })
})

describe('a table inside a code block', () => {
  const NO_ROW_AT_1 = { ok: false, why: 'row', line: 1, fault: 'cells' }

  it('tells a row of totals inside a code block under two sentences by its line of the whole text', () => {
    const read = tableOf(['Here is the budget.', 'The last row adds it up.', `${TICKS}csv`, 'a,b,3', 'b,c,4', 'Total,,7', TICKS].join('\n'))
    expect(read.lines).toBe(2)
    expect(read.leftOut).toEqual([{ line: 6, fault: 'total' }])
  })

  it('reads two rows inside a code block, as two rows alone are read, and says that words stood outside it', () => {
    const read = tableOf(['Two rows:', inCodeBlock('a,b,3\nb,c,4'), 'Is that all, or more, 5'].join('\n'))
    expect(read).toEqual({ ...tableOf('a,b,3\nb,c,4'), outside: true })
  })

  it.each([
    ['nothing', inCodeBlock('a,b,3\nb,c,4', 'csv')],
    ['empty lines alone', ['', inCodeBlock('a,b,3\nb,c,4'), '', ''].join('\n')],
    ['a code block with no content', [inCodeBlock('a,b,3\nb,c,4'), TICKS, TICKS].join('\n')],
  ])('says of nothing that it stood outside where %s stands round the code block', (_what, text) => {
    expect(tableOf(text)).toEqual(tableOf('a,b,3\nb,c,4'))
  })

  it('says that something stood outside where a second code block holds lines', () => {
    expect(tableOf([inCodeBlock('a,b,3\nb,c,4'), inCodeBlock('x,y,5\ny,z,6')].join('\n'))).toEqual({ ...tableOf('a,b,3\nb,c,4'), outside: true })
  })

  it.each([
    ['a line of words stands among its rows', inCodeBlock('a,b,3\nwords\nb,c,4')],
    ['it holds one row', inCodeBlock('a,b,3', 'csv')],
    ['a backtick stands behind the backticks of its first line', [`${TICKS}csv${TICKS}`, 'a,b,3', 'b,c,4'].join('\n')],
    ['a line of backticks with a word stands among its rows', [TICKS, 'a,b,3', `${TICKS}csv`, 'b,c,4', TICKS].join('\n')],
    ['the backticks are two', inCodeBlock('a,b,3\nb,c,4', 'csv', BACKTICK.repeat(2))],
  ])('answers as it did before where %s', (_what, text) => {
    expect(readSankeyTable(text)).toEqual(NO_ROW_AT_1)
  })

  it('keeps a table that a form held of the whole text where no code block is a table', () => {
    const people = ['| Name | City | Age |', '| --- | --- | --- |', '| Ada | London | 36 |', '| Alan | Wilmslow | 41 |'].join('\n')
    expect(readSankeyTable([people, inCodeBlock('one line of words')].join('\n'))).toEqual(readSankeyTable(people))
    expect(readSankeyTable(people)).toHaveProperty('kept')
  })

  it('reads the word behind the backticks by no rule: a control, a mark of direction and a letter of no width in it reach no answer', () => {
    const marks = [0x07, 0x202e, 0x200b, 0x2066].map(of)
    const read = tableOf(inCodeBlock('a,b,3\nb,c,4', `c${marks.join('s')}v`))
    expect(read).toEqual(tableOf('a,b,3\nb,c,4'))
    for (const mark of marks) expect(JSON.stringify(read)).not.toContain(mark)
  })
})

describe('a table between the sentences of a text', () => {
  const NO_ROW_AT_1 = { ok: false, why: 'row', line: 1, fault: 'cells' }

  it('tells a row of totals of the block by its line of the whole text, and that words stood outside the block', () => {
    const read = tableOf(['Here is the budget.', '', 'a,b,3', 'b,c,4', 'c,d,5', 'Total,,12', '', 'Ask for more.'].join('\n'))
    expect(read).toEqual({ ...tableOf('a,b,3\nb,c,4\nc,d,5'), leftOut: [{ line: 6, fault: 'total' }], outside: true })
  })

  it('reads the first line of the block as its heading where its amount is no number', () => {
    expect(tableOf(['The flows:', 'Count,Origin,Destination', '3,a,b', '4,b,c', '5,c,d'].join('\n')).rows).toEqual(tableOf('a,b,3\nb,c,4\nc,d,5').rows)
  })

  it.each([
    ['two rows stand between two sentences', ['Two rows:', 'a,b,3', 'b,c,4', 'No more.']],
    ['the rows stand in two blocks', ['First:', 'a,b,3', 'b,c,4', 'c,d,5', '', 'Then:', 'd,e,6', 'e,f,7', 'f,g,8']],
    ['a line of cells of the block does not read', ['Here:', 'a,b,3', 'b,c,4', 'c,d,some', 'd,e,5']],
    ['a row stands apart from the block', ['Here:', 'a,b,3', 'b,c,4', 'c,d,5', 'and', 'd,e,6']],
    ['an empty line parts the rows into blocks of two', ['Here:', 'a,b,3', 'b,c,4', '', 'c,d,5', 'd,e,6']],
  ])('answers as it did before where %s', (_what, lines) => {
    expect(readSankeyTable(lines.join('\n'))).toEqual(NO_ROW_AT_1)
  })

  it.each([
    ['rows with arrows', withArrows],
    ['amounts in square brackets', ROWS.map(([from, to, amount]) => `${from} [${amount}] ${to}`).join('\n')],
  ])('answers as it did before where %s stand under a sentence and in no code block', (_form, rows) => {
    expect(readSankeyTable(`Here is the budget:\n${rows}`)).toEqual({ ok: false, why: 'separator' })
  })

  it('answers as it did before where every cell stands on a line of its own under a sentence', () => {
    expect(readSankeyTable(`Our budget\n${BUDGET_BETWEEN_COMMAS.replaceAll(',', '\n')}`)).toEqual({ ok: false, why: 'separator' })
  })

  it('reads a block in another separator beside it as words: no line outside the block is a row of it', () => {
    expect(tableOf(['a,b,3', 'b,c,4', 'c,d,5', '', `x${TAB}y${TAB}6`, `y${TAB}z${TAB}7`, 'so it goes'].join('\n')).lines).toBe(3)
  })
})

describe('an amount in a cell', () => {
  const one = (amount: string, form: (rows: readonly Cells[]) => string): number => tableOf(form([HEADING, ['Salary', 'Budget', amount], ['Budget', 'Rent', '1'], ['Budget', 'Food', '1']])).rows[0].value

  it.each([
    ['a comma', '5,000'],
    ['a blank', '5 000'],
    ['a thin blank', `5${THIN_BLANK}000`],
    ['a narrow blank that never breaks', `5${NARROW_BLANK}000`],
    ['a money sign and a comma', '$5,000.00'],
  ])('reads thousands parted by %s as one number inside a cell of a drawn table', (_mark, amount) => {
    expect(one(amount, markdown)).toBe(5000)
    expect(one(amount, BOX)).toBe(5000)
    expect(one(amount, tagged)).toBe(5000)
  })

  it('reads thousands parted by a blank between commas and between two and more blanks', () => {
    expect(one('5 000', between(','))).toBe(5000)
    expect(one('5 000', inColumns)).toBe(5000)
  })

  it('parts two cells at a comma in rows between commas: the amount is the third cell', () => {
    const read = tableOf('Salary,Budget,5,000\nBudget,Rent,1,800')
    expect(read.rows.map((row) => row.value)).toEqual([5, 1])
    expect(read.moreCells).toBe(2)
  })

  it('reads decimals behind a comma in a drawn table where an amount says so', () => {
    expect(tableOf(markdown([HEADING, ['a', 'b', '1.234,5'], ['b', 'c', '12,5']])).rows.map((row) => row.value)).toEqual([1234.5, 12.5])
  })

  it('keeps a percent sign out of the number', () => {
    const read = tableOf(markdown([HEADING, ['a', 'b', '45%'], ['b', 'c', '55 %']]))
    expect(read.rows.map((row) => row.value)).toEqual([45, 55])
    expect(read.unit).toBe('%')
  })

  it('leaves a column of shares behind the amount out', () => {
    expect(tableOf(markdown([[...HEADING, 'Share'], ['a', 'b', '45', '45%'], ['b', 'c', '55', '55%']])).rows.map((row) => row.value)).toEqual([45, 55])
  })
})

describe('the words of a cell', () => {
  it('takes an escaped pipe of a Markdown table as a pipe of the name', () => {
    expect(tableOf(markdown([HEADING, ['a \\| b', 'c', '1'], ['c', 'd', '2']])).rows[0].from).toBe('a | b')
  })

  it('takes the marks of strong letters and of code off a name between pipes', () => {
    expect(tableOf(markdown([HEADING, ['**Salary**', '`Budget`', '1'], ['_Budget_', 'Rent', '2']])).rows).toEqual([
      { from: 'Salary', to: 'Budget', value: 1 },
      { from: 'Budget', to: 'Rent', value: 2 },
    ])
  })

  it('keeps those marks on a name between box lines: a name is drawn there as it is written', () => {
    expect(tableOf(BOX([HEADING, ['__init__', '*args*', '1'], ['*args*', '`run`', '2']])).rows).toEqual([
      { from: '__init__', to: '*args*', value: 1 },
      { from: '*args*', to: '`run`', value: 2 },
    ])
  })

  it('keeps a name that begins with a quote as it is', () => {
    expect(tableOf(markdown([HEADING, ['"Fun" money', 'c', '1'], ['c', 'd', '2']])).rows[0].from).toBe('"Fun" money')
  })

  it('says the marks of a text of tags as their letters and joins the words of a cell with one blank', () => {
    const cell = `R${AMPERSAND}amp;D${tag('br')} ${tag('b', 'lab')}${AMPERSAND}#38;${AMPERSAND}#x26;${AMPERSAND}nbsp;x`
    const text = tag('table', tag('tr', tag('td', cell) + tag('td', 'c') + tag('td', '1')) + tag('tr', tag('td', 'c') + tag('td', 'd') + tag('td', '2')))
    expect(tableOf(text).rows[0].from).toBe('R&D lab&& x')
  })
})

describe('the tagged flavour of a clipboard', () => {
  it('is read as a table by the tags of a table', () => {
    expect(readSankeyTableOfTags(tagged(cellsIn()))).toMatchObject({ ok: true, rows: BUDGET_ROWS, lines: 12 })
  })

  it.each([
    ['rows between commas', between(',')(cellsIn())],
    ['a Markdown table', markdown(cellsIn())],
    ['a list of JSON objects', objects('from', 'to', 'value')],
    ['amounts in square brackets, a paragraph each', ROWS.map(([from, to, amount]) => tag('p', `${from} [${amount}] ${to}`)).join('\n')],
  ])('holds no table in any other form: %s', (_form, text) => {
    expect(readSankeyTableOfTags(text).ok).toBe(false)
  })

  it('is not read past the bound of a table', () => {
    expect(readSankeyTableOfTags(tagged(cellsIn()).padEnd(1_000_000))).toEqual({ ok: false, why: 'long' })
  })
})

describe('a text of a stranger in a form of a table', () => {
  const twoRows = (cell: string): string => tag('table', tag('tr', tag('td', cell) + tag('td', 'b') + tag('td', '1')) + tag('tr', tag('td', 'b') + tag('td', 'c') + tag('td', '2')))

  it('keeps nothing of a text of tags but the words of its cells', () => {
    const script = tag('script', 'steal()')
    const picture = `${LESS}img src=x onerror="steal()"${GREATER}`
    const comment = `${LESS}!-- ${tag('td', 'hidden')} --${GREATER}`
    const read = tableOf(twoRows(`${script}Sal${picture}ary${comment}${tag('style', 'td { color: red }')}`) + tag('p', 'after'))
    expect(read.rows).toEqual([
      { from: 'Sal ary', to: 'b', value: 1 },
      { from: 'b', to: 'c', value: 2 },
    ])
    expect(JSON.stringify(read)).not.toMatch(/steal|hidden|color|after|onerror/)
  })

  it('cleans what a mark of a text of tags and an escape of JSON say, as every name is cleaned', () => {
    const marks = [0x00, 0x07, 0x1b].map((code) => `${AMPERSAND}#${code};`).join('')
    expect(tableOf(twoRows(`Sal${marks}ary`)).rows[0].from).toBe('Salary')
    const escaped = `[{"from":"Sal\\u0000\\u001bary","to":"b","value":1},{"from":"b","to":"c","value":2}]`
    expect(tableOf(escaped).rows[0].from).toBe('Salary')
  })

  it('takes a tab and a line break inside a cell as one blank, never as a new cell', () => {
    const read = tableOf(JSON.stringify([{ from: `Sal${TAB}ary\nmore`, to: 'b', value: 1 }, { from: 'b', to: 'c', value: 2 }]))
    expect(read.rows[0].from).toBe('Sal ary more')
  })

  it('makes no key of an object of a name: names that every object has are bars', () => {
    const read = tableOf(JSON.stringify([{ from: '__proto__', to: 'constructor', value: 1 }, { from: 'constructor', to: 'toString', value: 2 }]))
    expect(read.rows.map((row) => row.from)).toEqual(['__proto__', 'constructor'])
    expect(({} as Record<string, unknown>).value).toBeUndefined()
  })

  const MOST: number = SANKEY_TABLE_LIMITS.characters
  const filled = (unit: string, length: number): string => unit.repeat(Math.floor(length / unit.length))
  const HOSTILE: ReadonlyArray<readonly [string, (length: number) => string]> = [
    ['pipes', (length) => filled('|', length)],
    ['pipes behind backslashes', (length) => filled('\\|', length)],
    ['lines of one pipe', (length) => filled('|\n', length)],
    ['box lines', (length) => filled('│─┼', length)],
    ['tags that never close', (length) => filled(`${LESS}td`, length)],
    ['cells that never close', (length) => filled(`${LESS}td${GREATER}`, length)],
    ['less-than signs', (length) => filled(LESS, length)],
    ['scripts that never close', (length) => filled(`${LESS}script${GREATER}`, length)],
    ['a cell of ampersands', (length) => `${LESS}tr${GREATER}${LESS}td${GREATER}${filled(AMPERSAND, length - 10)}`],
    ['open quotes of attributes', (length) => filled(`${LESS}td a="`, length)],
    ['open square brackets', (length) => filled('[', length)],
    ['open curly brackets', (length) => filled('{"a":', length)],
    ['arrows', (length) => filled('->', length)],
    ['minus signs', (length) => filled('-', length)],
    ['blanks between letters', (length) => filled('a  ', length)],
    ['quotes', (length) => filled('"', length)],
    ['lines of three backticks alone', (length) => filled(`${TICKS}\n`, length)],
    ['code blocks that never end, one opened in every line', (length) => filled(`${TICKS}a\n`, length)],
    ['code blocks of one row each', (length) => filled(`${TICKS}\na,b,1\n${TICKS}\n`, length)],
    ['code blocks whose every line is an open square bracket', (length) => filled(`${TICKS}\n[\n[\n[\n${TICKS}\n`, length)],
    ['one line of backticks', (length) => filled(BACKTICK, length)],
    ['rows in blocks of two with a line of words between every two blocks', (length) => filled('a,b,1\nb,c,2\nwords\n', length)],
    // Fewer lines than the most rows of a table, each long: so these are read line by line, past the count of their rows.
    ['code blocks of one long row each', (length) => filled(`${TICKS}\n${'a'.repeat(150)},b,1\n${TICKS}\n`, length)],
    ['code blocks of three long rows of which the last is no row', (length) => filled(`${TICKS}\n${'a'.repeat(150)},b,1\n${'b'.repeat(150)},c,2\nc,d,e\n${TICKS}\n`, length)],
    ['blocks of three long lines of cells of which the last is no row', (length) => filled(`${'a'.repeat(150)},b,1\n${'b'.repeat(150)},c,2\nc,d,e\n\n`, length)],
    ['long sentences with a block of a heading and two rows between every two', (length) => filled(`${'words '.repeat(40)}\nh,h,h\na,b,1\nb,c,2\n`, length)],
  ]

  it.each(HOSTILE)('answers that %s to the bound of a table are no table', (_what, text) => {
    expect(text(MOST).length).toBeLessThanOrEqual(MOST)
    expect(readSankeyTable(text(MOST)).ok).toBe(false)
  })

  it('reads the long lines of those texts line by line: none of them is answered by the count of its rows', () => {
    const long = HOSTILE.filter(([what]) => what.includes('long')).map(([, text]) => readSankeyTable(text(MOST)))
    expect(long).toHaveLength(4)
    for (const read of long) expect(read).toMatchObject({ ok: false, why: 'row' })
  })

  it.each(HOSTILE)('reads nothing of a megabyte of %s', (_what, text) => {
    expect(readSankeyTable(text(1_000_000))).toEqual({ ok: false, why: 'long' })
  })

  itByTheClock.each(HOSTILE)('takes no longer for %s than their length asks: eight times the text in under forty times the time', (_what, text) => {
    const [short, long] = [text(MOST / 8), text(MOST)]
    const quickest = (given: string): number => quickestOf(5, () => readSankeyTable(given), steadyMs)
    expect(quickest(long)).toBeLessThan(40 * Math.max(quickest(short), 0.05))
  })

  it('reads the most rows that a table holds in a drawn table, and no row past them', () => {
    const rows = Array.from({ length: SANKEY_TABLE_LIMITS.rows }, (_, at) => `|a${at}|b${at}|1|`)
    expect(tableOf(rows.join('\n')).lines).toBe(SANKEY_TABLE_LIMITS.rows)
    expect(readSankeyTable([...rows, '|x|y|1|', '|y|z|1|'].join('\n'))).toEqual({ ok: false, why: 'rows' })
  })
})
