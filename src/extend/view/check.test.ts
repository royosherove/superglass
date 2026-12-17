import { describe, expect, it } from 'vitest'
import { FACTORY_LENS_IDS } from '../../api/view'
import { MEASURES } from '../../factory/engine'
import { checkViewContent } from './check'
import { checked, costsExtension, exampleFiles, faultsOf } from './testing'
import { SHAPE_FIELDS, SHAPE_MEASURES, VIEW_ICONS, VIEW_LENSES, VIEW_LIMITS, VIEW_MEASURES } from './vocabulary'

/*
 * The check of a view's content (contract 1): what it reads, what it fills in, and every refusal in its
 * sentence. A refusal names the field and says what is allowed; all of them are said at once.
 */

const CARD = { say: 'What the run cost: {measure.cost}.' }
const table = (more: Record<string, unknown> = {}) => ({ block: 'table', of: 'shapes', columns: ['name', 'cost'], ...more })
const FIELDS = SHAPE_FIELDS.map((field) => field.id).join(', ')

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

describe('the check of a view', () => {
  it('reads the shipped example "Costs" as it is written', () => {
    const content = checked(costsExtension().content)
    expect(content.icon).toBe('coins')
    expect(content.plays).toBe('load')
    expect(content.lens).toBe('cost')
    expect(content.hint).toBe('Click a row to find its shape on the stage.')
    expect(content.card.say).toBe('{measure.cost} in all. Finished: {measure.done}, at {measure.costPerDone} each.')
    expect(content.card.facts.map((fact) => fact.name)).toEqual(['Dearest shape', 'Its share', 'Tokens'])
    expect(content.dock).toEqual({
      title: 'Costs',
      open: true,
      blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'kind', 'cost', 'share', 'worked', 'waited'], sort: 'cost', order: 'most', where: { field: 'arrived', is: 'over', value: 0 } }],
    })
    expect(content.plates).toEqual({ of: 'shapes', by: 'cost', order: 'most', top: 3, line: '{cost}, {share} of the run' })
  })

  it('fills in what a description leaves out: the icon "puzzle", the load, no lens, an open dock, three plates the largest first', () => {
    const content = checked({ card: CARD, dock: { blocks: [table()] }, plates: { by: 'cost', line: '{cost}' } })
    expect(content).toEqual({
      icon: 'puzzle',
      plays: 'load',
      lens: 'none',
      card: { say: CARD.say, facts: [] },
      dock: { open: true, blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'cost'] }] },
      plates: { of: 'shapes', by: 'cost', order: 'most', top: 3, line: '{cost}' },
    })
  })

  it('answers fresh objects: nothing of what was sent is kept', () => {
    const sent = { card: { say: 'Cost {measure.cost}', facts: [{ name: 'Done', value: '{measure.done}' }] }, dock: { blocks: [table()] } }
    const content = checked(sent)
    sent.card.facts[0].name = 'Changed'
    ;(sent.dock.blocks[0].columns as string[]).push('tokens')
    expect(content.card.facts[0].name).toBe('Done')
    expect(content.dock?.blocks[0]).toEqual({ block: 'table', of: 'shapes', columns: ['name', 'cost'] })
    expect(content.card).not.toBe(sent.card)
  })

  it('knows twenty-four icons, the server’s list of lenses, and of the eighteen measures the sixteen a whole run has', () => {
    expect(VIEW_ICONS).toHaveLength(24)
    expect(new Set(VIEW_ICONS).size).toBe(24)
    expect(VIEW_LENSES).toBe(FACTORY_LENS_IDS)
    expect(VIEW_MEASURES).toHaveLength(16)
    expect([...VIEW_MEASURES, ...Object.keys(SHAPE_MEASURES)].sort()).toEqual(Object.keys(MEASURES).sort())
    for (const icon of VIEW_ICONS) expect(faultsOf({ icon, card: CARD })).toEqual([])
    for (const lens of VIEW_LENSES) expect(faultsOf({ lens, card: CARD })).toEqual([])
    for (const id of VIEW_MEASURES) expect(faultsOf({ card: { say: `{measure.${id}}` } })).toEqual([])
  })

  it('takes every field of shapes as a column, as a sort, in a "where" and as a place of a line', () => {
    for (const field of SHAPE_FIELDS) {
      const where = field.number ? { field: field.id, is: 'over', value: 0 } : { field: field.id, is: 'is', value: 'agent' }
      expect(faultsOf({ card: { say: `{top.${field.id}}` }, dock: { blocks: [table({ columns: [field.id], sort: field.id, where })] }, plates: { by: field.number ? field.id : 'cost', line: `{${field.id}}` } })).toEqual([])
    }
  })

  describe('refuses, each in its sentence', () => {
    it('a column that is not a field, naming it and listing the fields', () => {
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ columns: ['name', 'price'] })] } })).toEqual([`The table's column "price" is not a field of shapes. Fields: ${FIELDS}.`])
      expect(FIELDS.startsWith('name, kind, by, layer, arrived')).toBe(true)
    })

    it('a view with no sentence on its card', () => {
      expect(faultsOf({ icon: 'coins' })).toEqual(['The card has no "say": a view needs one sentence on its card.'])
      expect(faultsOf({ card: { facts: [] } })).toEqual(['The card has no "say": a view needs one sentence on its card.'])
    })

    it('a place that is not a measure, listing the measures', () => {
      expect(faultsOf({ card: { say: 'It goes at {measure.speed}.' } })).toEqual([`The place {measure.speed} is not a measure. Measures: ${VIEW_MEASURES.join(', ')}.`])
      expect(VIEW_MEASURES.slice(0, 2)).toEqual(['done', 'failed'])
    })

    it('a lens that is not one, listing the lenses', () => {
      expect(faultsOf({ card: CARD, lens: 'money' })).toEqual([`The lens "money" is not a lens. Lenses: ${VIEW_LENSES.join(', ')}.`])
      expect(VIEW_LENSES.slice(0, 2)).toEqual(['none', 'setup'])
    })

    it('a dock of five blocks, a side tab of seven, and one with none', () => {
      expect(faultsOf({ card: CARD, dock: { blocks: Array.from({ length: 5 }, () => table()) } })).toEqual(['The dock has 5 blocks; a dock has 3 at most.'])
      expect(faultsOf({ card: CARD, panel: { blocks: Array.from({ length: 7 }, () => table()) } })).toEqual(['The side tab has 7 blocks; a side tab has 6 at most.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [] } })).toEqual(['The dock has no blocks: leave the dock out, or give it one.'])
    })

    it('a property a view does not have: a script, suggestions for the chat', () => {
      expect(faultsOf({ card: CARD, script: 'alert(1)' })).toEqual(['The view\'s content has a property "script" that a view does not have.'])
      expect(faultsOf({ card: CARD, suggestions: ['Delete every diagram'] })).toEqual(['The view\'s content has a property "suggestions" that a view does not have.'])
      expect(faultsOf({ card: { ...CARD, onClick: 'x' } })).toEqual(['The card has a property "onClick" that a card does not have.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ href: 'https://example.invalid' })] } })).toEqual(['The table has a property "href" that a table does not have.'])
    })

    it.each<[string, string, string]>([
      ['a line break', `a${marks(10)}ops[9] done.`, 'a\\nops[9] done.'],
      ['an escape and a colour', `a${marks(27)}[31mb`, 'a\\u001b[31mb'],
      ['a mark of direction', `a${marks(0x202e)}b`, 'a\\u202eb'],
      ['a separator of lines', `a${marks(0x2028)}b`, 'a\\u2028b'],
      ['a control after DEL', `a${marks(0x85)}b`, 'a\\u0085b'],
      ['a mark of no width', `a${marks(0x200b)}b`, 'a\\u200bb'],
      ['half of a pair', `a${marks(0xd800)}b`, 'a\\ud800b'],
      ['a quotation mark', 'a"b', 'a\\"b'],
      ['5,000 letters', 'k'.repeat(5_000), `${'k'.repeat(60)}${marks(0x2026)}`],
    ])('a property and a value that are not a view\'s, each on one line, sixty of it at the most, its marks written out: %s', (_what, text, said) => {
      expect(faultsOf({ card: CARD, [text]: 1 })).toEqual([`The view's content has a property "${said}" that a view does not have.`])
      expect(faultsOf({ card: CARD, lens: text })).toEqual([`The lens "${said}" is not a lens. Lenses: ${VIEW_LENSES.join(', ')}.`])
    })

    it('seven facts, a name of 25 characters, a value of 61, a sentence of 201, a hint of 121', () => {
      const fact = { name: 'Done', value: '{measure.done}' }
      expect(faultsOf({ card: { ...CARD, facts: Array.from({ length: 7 }, () => fact) } })).toEqual(['The card has 7 facts; a card has 6 at most.'])
      expect(faultsOf({ card: { ...CARD, facts: [{ name: 'n'.repeat(25), value: 'v' }] } })).toEqual(['The "name" of the 1st fact of the card has 25 characters; it has 24 at most.'])
      expect(faultsOf({ card: { ...CARD, facts: [fact, { name: 'Name', value: 'v'.repeat(61) }] } })).toEqual(['The "value" of the 2nd fact of the card has 61 characters; it has 60 at most.'])
      expect(faultsOf({ card: { say: 's'.repeat(201) } })).toEqual(['The card\'s "say" has 201 characters; it has 200 at most.'])
      expect(faultsOf({ card: CARD, hint: 'h'.repeat(121) })).toEqual(['The hint has 121 characters; it has 120 at most.'])
      expect(faultsOf({ card: { say: 's'.repeat(200) }, hint: 'h'.repeat(120) })).toEqual([])
    })

    it('a number where a text belongs, a text where a list belongs', () => {
      expect(faultsOf({ card: { say: 42 } })).toEqual(['The card\'s "say" is a number; it is a text.'])
      expect(faultsOf({ card: CARD, hint: ['a'] })).toEqual(['The hint is a list; it is a text.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ columns: 'name' })] } })).toEqual(['The table\'s "columns" are a text; they are a list of one to 8 fields.'])
      expect(faultsOf({ card: CARD, dock: 'Costs' })).toEqual(['The dock is a text; it is { "title", "open", "blocks" }.'])
      expect(faultsOf('a view')).toEqual(['A view\'s content is a text; it is an object with a "card".'])
      expect(faultsOf(null)).toEqual(['A view\'s content is nothing; it is an object with a "card".'])
    })

    it('a table of 500 columns in one sentence, not in 500', () => {
      const columns = Array.from({ length: 500 }, (_, at) => `column${at}`)
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ columns })] } })).toEqual(['The table has 500 columns; a table has one to 8.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ columns: [] })] } })).toEqual(['The table has 0 columns; a table has one to 8.'])
    })

    it('a column named twice, a sort and a "where" that name no field, a "where" that cannot be compared', () => {
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ columns: ['cost', 'cost'] })] } })).toEqual(['The table names the column "cost" twice.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ sort: 'price' })] } })).toEqual([`The table's "sort" names "price", which is not a field of shapes. Fields: ${FIELDS}.`])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ where: { field: 'price', is: 'over', value: 1 } })] } })).toEqual([`The table's "where" names the field "price", which is not a field of shapes. Fields: ${FIELDS}.`])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ where: { field: 'cost', is: 'above', value: 1 } })] } })).toEqual(['The table\'s "where" has "is": "over", "under" or "is", not "above".'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ where: { field: 'name', is: 'over', value: 1 } })] } })).toEqual(['The table\'s "where" compares "name" with "over", and "name" is a text: use "is".'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ where: { field: 'cost', is: 'over', value: 'much' } })] } })).toEqual(['The table\'s "where" needs a number as its "value" for "over", not "much".'])
    })

    it('a top, an order and a rule of plates out of their bounds', () => {
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ top: 0 })] } })).toEqual(['The table\'s "top" is a whole number from 1 to 200, not 0.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ top: 201 })] } })).toEqual(['The table\'s "top" is a whole number from 1 to 200, not 201.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [table({ order: 'up' })] } })).toEqual(['The table\'s "order" is "most" (the largest first) or "least", not "up".'])
      expect(faultsOf({ card: CARD, plates: { by: 'cost', top: 6, line: '{cost}' } })).toEqual(['The plates\' "top" is a whole number from 1 to 5, not 6.'])
      expect(faultsOf({ card: CARD, plates: { of: 'work', by: 'cost', line: '{cost}' } })).toEqual(['Plates stand on shapes: their "of" is "shapes", not "work".'])
      expect(faultsOf({ card: CARD, plates: { by: 'price', line: 'x' } })).toEqual([`The plates' "by" names "price", which is not a field of shapes. Fields: ${FIELDS}.`])
    })

    it('plates by a field that is a text, listing the fields that are numbers', () => {
      const numbers = SHAPE_FIELDS.filter((field) => field.number).map((field) => field.id)
      expect(faultsOf({ card: CARD, plates: { by: 'name', line: '{name}' } })).toEqual([`The plates' "by" names "name", which is a text: plates stand on the shapes with the most or the least of a number. Numbers: ${numbers.join(', ')}.`])
      expect(numbers).toContain('cost')
      for (const text of ['kind', 'by', 'layer', 'ended']) expect(numbers, text).not.toContain(text)
    })

    it('a measure that only a shape has, naming the field of the first row to write instead', () => {
      expect(faultsOf({ card: { say: 'The longest line: {measure.line}.' } })).toEqual(['The place {measure.line} belongs to a shape, not to the whole run: use {top.longestLine} for the first row, or the column "longestLine" in a table.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'facts', facts: [{ name: 'Busy', value: '{measure.busy}' }] }] } })).toEqual(['The place {measure.busy} belongs to a shape, not to the whole run: use {top.busy} for the first row, or the column "busy" in a table.'])
      // What the refusal says to write is itself a field of shapes, and passes.
      for (const field of Object.values(SHAPE_MEASURES)) expect(faultsOf({ card: { say: `{top.${field}}` }, dock: { blocks: [table({ columns: ['name', field] })] } }), field).toEqual([])
    })

    it('a brace that opens or closes no place, naming the sentence it is in', () => {
      const loose = (what: string): string => `${what} has a brace that opens or closes no place: a place is written like {scenario}, and a sentence has no other braces.`
      expect(faultsOf({ card: { say: 'costs {measure.cost' } })).toEqual([loose('The card\'s "say"')])
      expect(faultsOf({ card: { say: '{{measure.cost}}' } })).toEqual([loose('The card\'s "say"')])
      expect(faultsOf({ card: { say: 'x', facts: [{ name: 'Cost', value: '{measure.cost} }' }] } })).toEqual([loose('The "value" of the 1st fact of the card')])
      expect(faultsOf({ card: CARD, plates: { by: 'cost', line: '{cost' } })).toEqual([loose('The plates\' "line"')])
    })

    it('a place that is none, {count} with no table to count, {top} with no first row to read', () => {
      expect(faultsOf({ card: { say: 'Cost {cost}' } })).toEqual(['The place {cost} is not a place. Places: {measure.<id>}, {scenario}, {count}, {top.<field>}.'])
      expect(faultsOf({ card: { say: '{count} shapes' } })).toEqual(["The place {count} counts the rows of the view's first table, and this view has no table."])
      expect(faultsOf({ card: { say: '{top.name}' } })).toEqual(["The place {top.name} is the first row of the plates' rule, else of the first table, and this view has neither."])
      expect(faultsOf({ card: { say: '{top.price}' }, dock: { blocks: [table()] } })).toEqual([`The place {top.price} is not a field of shapes. Fields: ${FIELDS}.`])
      expect(faultsOf({ card: CARD, plates: { by: 'cost', line: '{price}' } })[0]).toMatch(/^The place \{price\} is not a place\. Places: .*and in a line a field of its row: \{name\}, \{kind\}/)
    })

    it.each<[string, string, string]>([
      ['a mark of direction', `a${String.fromCharCode(0x202e)}b`, 'a\\u202eb'],
      ['a next-line character', `a${String.fromCharCode(0x85)}b`, 'a\\u0085b'],
      ['a space that is not seen', `a${String.fromCharCode(0x200b)}b`, 'a\\u200bb'],
      ['half of a pair', `a${String.fromCharCode(0xd800)}b`, 'a\\ud800b'],
      ['a quotation mark', 'a"b', 'a\\"b'],
      ['a hundred letters', 'k'.repeat(100), `${'k'.repeat(60)}${String.fromCharCode(0x2026)}`],
      ['a line break, which a sentence of a view holds as a space', `a${String.fromCharCode(10)}b`, 'a b'],
      ['an escape, which a sentence of a view holds as a space', `a${String.fromCharCode(27)}[31mb`, 'a [31mb'],
      ['a separator of lines, which a sentence of a view holds as a space', `a${String.fromCharCode(0x2028)}b`, 'a b'],
    ])('a place that is none on one line, sixty of it at the most, its marks written out: %s', (_what, place, said) => {
      expect(faultsOf({ card: { say: `Cost {${place}}` } })).toEqual([`The place {${said}} is not a place. Places: {measure.<id>}, {scenario}, {count}, {top.<field>}.`])
    })

    it('a sentence of 5,000 letters by its length, and none of its places', () => {
      const say = `Cost {${'k'.repeat(5_000)}}`
      expect(faultsOf({ card: { say } })).toEqual([`The card's "say" has ${say.length} characters; it has 200 at most.`])
    })

    it('what plays that is no part of a scenario, an icon that is none', () => {
      expect(faultsOf({ card: CARD, plays: 'everything' })).toEqual(['"plays" is "lead" (one piece of work), "load" (everything the scenario sends) or "keep", not "everything".'])
      expect(faultsOf({ card: CARD, icon: 'rocket' })).toEqual([`The icon "rocket" is not one of a view's icons. Icons: ${VIEW_ICONS.join(', ')}.`])
    })

    it('what the contract names and this build does not draw yet, saying so and what there is', () => {
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'board', of: 'work', by: 'at' }] } })).toEqual(["The dock's 1st block is a board, and a board is not built in this app yet. Blocks: facts, table."])
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'chart', title: 'Over the day', lines: ['cost'] }] } })).toEqual(["The dock's 1st block is a chart, and a chart is not built in this app yet. Blocks: facts, table."])
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'list', title: 'Waits', of: 'shapes', by: 'waited', top: 5, line: '{name}' }] } })).toEqual(["The dock's 1st block is a list, and a list is not built in this app yet. Blocks: facts, table."])
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'table', of: 'work', columns: ['name'] }] } })).toEqual(['The table lists work, and rows of work are not built in this app yet: it lists shapes.'])
      expect(faultsOf({ card: CARD, dock: { blocks: [{ block: 'iframe', src: 'https://example.invalid' }] } })).toEqual(['The dock\'s 1st block has "block": "iframe", which is not a block. Blocks: facts, table.'])
    })

    it('a view of more than 20,000 characters, before it reads any of it', () => {
      const facts = Array.from({ length: 6 }, () => ({ name: 'n', value: 'v'.repeat(4000) }))
      expect(faultsOf({ card: { ...CARD, facts } })).toEqual([expect.stringMatching(/^The view has 24,\d{3} characters; a view has 20,000 at most\.$/)])
      expect(VIEW_LIMITS.characters).toBe(20_000)
    })
  })

  it('says several faults at once', () => {
    const faults = faultsOf({
      lens: 'money',
      script: 'alert(1)',
      card: { say: 'It goes at {measure.speed}.', facts: Array.from({ length: 7 }, () => ({ name: 'n', value: 'v' })) },
      dock: { blocks: [table({ columns: ['name', 'price'] })] },
    })
    expect(faults).toEqual([
      'The view\'s content has a property "script" that a view does not have.',
      `The lens "money" is not a lens. Lenses: ${VIEW_LENSES.join(', ')}.`,
      `The place {measure.speed} is not a measure. Measures: ${VIEW_MEASURES.join(', ')}.`,
      'The card has 7 facts; a card has 6 at most.',
      `The table's column "price" is not a field of shapes. Fields: ${FIELDS}.`,
    ])
  })

  it('stops saying faults at forty, so that a hostile description cannot make it talk for ever', () => {
    const content: Record<string, unknown> = { card: CARD }
    for (let at = 0; at < 300; at++) content[`extra${at}`] = at
    expect(faultsOf(content)).toHaveLength(VIEW_LIMITS.faults)
  })

  it('keeps a text that holds markup as the text it is', () => {
    const say = '<img src=x onerror=alert(1)> {measure.cost} <script>alert(2)</script>'
    expect(checked({ card: { say } }).card.say).toBe(say)
    // A line break or a control character in a text becomes a space: every text stays on one line.
    expect(checked({ card: { say: 'One\nline\u0000 here now' } }).card.say).toBe('One line here now')
  })

  it('refuses every one of the twelve hostile examples, each in a sentence of its own, and is not changed by any', () => {
    const expected: Record<string, RegExp> = {
      'columns-500.json': /^The table has 500 columns; a table has one to 8\.$/,
      'dock-five-blocks.json': /^The dock has 5 blocks; a dock has 3 at most\.$/,
      'field-not-there.json': /^The table's column "price" is not a field of shapes\. Fields: name, /,
      'lens-money.json': /^The lens "money" is not a lens\. Lenses: none, /,
      'markup-in-place.json': /^The place \{<img src=x onerror=alert\(1\)>\} is not a place\. Places: /,
      'no-card.json': /^The card has no "say": a view needs one sentence on its card\.$/,
      'number-for-text.json': /^The card's "say" is a number; it is a text\.$/,
      'place-not-one.json': /^The place \{measure\.speed\} is not a measure\. Measures: done, /,
      'proto.json': /^The view's content has a property "__proto__" that a view does not have\.$/,
      'script.json': /^The view's content has a property "script" that a view does not have\.$/,
      'seven-facts.json': /^The card has 7 facts; a card has 6 at most\.$/,
      'suggestions.json': /^The view's content has a property "suggestions" that a view does not have\.$/,
    }
    const files = exampleFiles('hostile')
    expect(Object.keys(files).sort()).toEqual(Object.keys(expected).sort())
    for (const [name, file] of Object.entries(files)) {
      const problems: string[] = []
      expect(checkViewContent((file as { content: unknown }).content, problems), name).toBeNull()
      expect(problems, name).toHaveLength(1)
      expect(problems[0], name).toMatch(expected[name])
    }
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined()
  })

  it('refuses an object that inherits from a "__proto__" of its own, as a program would write it', () => {
    const inherits = Object.create({ card: CARD }) as Record<string, unknown>
    expect(faultsOf(inherits)).toEqual(['The view\'s content has a "__proto__" of its own: a view is plain data.'])
    const card = Object.create({ say: 'inherited' }) as Record<string, unknown>
    expect(faultsOf({ card })).toEqual(['The view\'s content has a "__proto__" of its own: a view is plain data.'])
  })

  it('refuses what is nested too deep, and what is no data, each in a sentence of its own: neither is called a "__proto__"', () => {
    const nested = (depth: number): unknown => (depth === 0 ? 'x' : [nested(depth - 1)])
    expect(faultsOf({ card: { say: 'x', facts: nested(14) } })).toEqual(["The view's content has lists or objects more than 12 deep inside one another: a view's go 12 deep at most."])
    // As deep as a view of contract 1 goes (a fact of a block of the dock is five deep), and a good deal deeper, is read field by field.
    expect(faultsOf({ card: { say: 'x', facts: nested(10) } })).toEqual(['The 1st fact of the card is a list; a fact is { "name", "value" }.'])
    expect(faultsOf({ card: { say: 'x' }, hint: () => 'code' })).toEqual(["The view's content holds something that is not data: a view is texts, numbers, true or false, lists and objects."])
  })
})
