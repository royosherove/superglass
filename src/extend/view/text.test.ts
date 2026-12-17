import { describe, expect, it } from 'vitest'
import { scenarioNamed } from '../../api/factory'
import { CLASSIC_THEME } from '../../art/registry'
import { measure } from '../../factory/engine'
import { formatMeasure, formatShare } from '../../factory/words'
import { scenariosOf } from '../../model/factory'
import type { MeasureId } from '../../model/types'
import { loadSample } from '../../samples'
import { shapeRows, sortedWords } from '../../factory/simulate/shapeRows'
import { fill } from './fill'
import { checked, costsExtension, exampleFiles, faultsOf, nothingTakesPart, ranOn, ranOnExample } from './testing'
import { COULD_NOT_RUN, linesOf, NOT_A_DIAGRAM, ROWS_SHOWN, says, shows } from './text'
import type { Filled } from './types'
import { fieldOf } from './vocabulary'

/*
 * What a view says in words: the sentence on the card that asks, and what the view WOULD SHOW for a diagram, as
 * lines of text, for an agent's try. The lines are the very answer the host draws; the twelve asked sentences
 * are held to it on the example "Ticket to merged pull request".
 */

const example = (id: string) => {
  const doc = loadSample(id, CLASSIC_THEME)
  if (!doc) throw new Error(`The example "${id}" did not load`)
  return doc
}

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

describe('what a view would show, as text', () => {
  const content = checked(costsExtension().content)

  it('says the scenario and each title between quotation marks on one line, their marks written out', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(content, { run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0 })
    const name = `a${String.fromCharCode(10)}b ${String.fromCharCode(0x202e)}"c"`
    const said = '"a\\nb \\u202e\\"c\\""'
    const dock = filled.dock && { ...filled.dock, title: name, blocks: filled.dock.blocks.map((block) => ({ ...block, title: name })) }
    const lines = linesOf({ ...filled, scenario: name, dock })
    expect(lines[0]).toBe(`On the scenario ${said}, the whole run:`)
    expect(lines.filter((line) => line.startsWith('Dock')).map((line) => line.split(', a table')[0])).toEqual([`Dock ${said} ${said}`])
    expect(lines.filter((line) => line.includes(String.fromCharCode(10)) || line.includes(String.fromCharCode(0x202e)))).toEqual([])
  })

  it('says the card\'s sentence, each fact, the table\'s head and its first eight rows, and each plate', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const lines = shows(content, ran.doc)
    const filled = fill(content, { run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0 })
    // The same answer the host draws, line for line.
    expect(lines).toEqual(linesOf(filled))
    const byCost = shapeRows(ran.run, ran.graph, 'cost', true).filter((row) => row.arrived > 0)
    expect(lines[0]).toBe(`On the scenario "${ran.scenario.name}", the whole run:`)
    expect(lines[1]).toBe(`Card: ${filled.card.say}`)
    expect(lines.slice(2, 5)).toEqual([`  Dearest shape: ${byCost[0].name}`, `  Its share: ${formatShare(byCost[0].cost / ran.run.totals.cost)}`, `  Tokens: ${formatMeasure('tokens', ran.run.totals.tokens)}`])
    expect(lines[5]).toBe(`Dock "Costs", a table of shapes, ${byCost.length} rows, sorted by Cost:`)
    expect(lines[6]).toBe('  Shape | Kind | Cost | Share | Worked | Waited')
    const rows = lines.slice(7, 7 + ROWS_SHOWN)
    expect(ROWS_SHOWN).toBe(8)
    expect(rows.map((line) => line.trim().split(' | ')[0])).toEqual(byCost.slice(0, 8).map((row) => row.name))
    expect(rows.map((line) => line.trim().split(' | ')[2])).toEqual(byCost.slice(0, 8).map((row) => row.cells.cost))
    expect(lines[7 + ROWS_SHOWN]).toBe(`  and ${byCost.length - 8} more.`)
    expect(lines.slice(-4)).toEqual([...filled.plates.map((plate) => `Plate on ${plate.title}: ${plate.text}`), `Lit: ${filled.plates.map((plate) => plate.on).join(', ')}.`])
    expect(filled.plates).toHaveLength(3)
    for (const line of lines) expect(line).not.toMatch(/[\n\r]/)
  })

  it.each<[string, string, string]>([
    ['a line break', `a${marks(10)}Lit: b`, 'a\\nLit: b'],
    ['a tab', `a${marks(9)}b`, 'a\\tb'],
    ['an escape and a colour', `a${marks(27)}[31mb`, 'a\\u001b[31mb'],
    ['a mark of direction', `a${marks(0x202e)}b`, 'a\\u202eb'],
    ['a separator of lines', `a${marks(0x2028)}b`, 'a\\u2028b'],
    ['a next-line character', `a${marks(0x85)}b`, 'a\\u0085b'],
    ['a space that is not seen', `a${marks(0x200b)}b`, 'a\\u200bb'],
    ['half of a pair', `a${marks(0xd800)}b`, 'a\\ud800b'],
    ['a quotation mark, which stays as it is', 'a"b', 'a"b'],
    ['5,000 letters, which stay whole', 'k'.repeat(5_000), 'k'.repeat(5_000)],
  ])('says each text that a line holds outside quotation marks on that one line, its marks written out: %s', (_what, text, said) => {
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(content, { run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0 })
    const table = filled.dock?.blocks.find((block) => block.block === 'table')
    if (table?.block !== 'table') throw new Error('The example has no table in its dock')
    const fact = { name: text, value: text }
    const lines = linesOf({
      ...filled,
      card: { say: text, facts: [fact] },
      dock: { title: null, blocks: [{ block: 'facts', key: 'dock.0', title: null, facts: [fact] }, { ...table, title: null, count: 1, rows: [{ ...table.rows[0], inside: text, cells: [text, '1'] }] }] },
      panel: null,
      plates: [{ ...filled.plates[0], on: text, title: text, text }],
    })
    expect(lines.slice(1)).toEqual([
      `Card: ${said}`,
      `  ${said}: ${said}`,
      'Dock, facts:',
      `  ${said}: ${said}`,
      `Dock, a table of ${table.of}, 1 row, ${table.sorted}:`,
      `  ${table.columns.map((column) => column.label).join(' | ')}`,
      `  ${said} | 1 (${said})`,
      `Plate on ${said}: ${said}`,
      `Lit: ${said}.`,
    ])
  })

  it('says a name of the drawing with its marks written out: the scenario at its place in the card, a shape in a cell, on a plate and among the lit', () => {
    const kept = marks(0x202e, 0x200b)
    const written = (text: string): string => text.replaceAll(kept, '\\u202e\\u200b')
    const doc = structuredClone(example('ticket-to-pull-request'))
    const scenario = doc.factory?.scenarios[0]
    if (!scenario) throw new Error('The example has no scenario of its own')
    scenario.name = `S${kept}x`
    for (const node of Object.values(doc.nodes)) node.label = `${node.label}${kept}`
    const asked = checked({ ...(costsExtension().content as object), card: { say: 'Say {scenario} now.' } })
    const lines = shows(asked, doc)
    const ran = ranOn(doc)
    const filled = fill(asked, { run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0 })
    const byCost = shapeRows(ran.run, ran.graph, 'cost', true).filter((row) => row.arrived > 0)
    const head = lines.indexOf('  Shape | Kind | Cost | Share | Worked | Waited')
    expect(lines[1]).toBe('Card: Say S\\u202e\\u200bx now.')
    expect(lines.slice(head + 1, head + 1 + ROWS_SHOWN).map((line) => line.trim().split(' | ')[0])).toEqual(byCost.slice(0, ROWS_SHOWN).map((row) => written(row.name)))
    expect(lines.slice(-4)).toEqual([...filled.plates.map((plate) => written(`Plate on ${plate.title}: ${plate.text}`)), written(`Lit: ${filled.plates.map((plate) => plate.on).join(', ')}.`)])
    expect(lines.filter((line) => line.includes(marks(0x202e)) || line.includes(marks(0x200b)))).toEqual([])
  })

  it('is of the scenario that is asked for, by id or by name, and of the drawing\'s first when none is', () => {
    const doc = example('agent-platform-2027')
    const first = shows(content, doc)
    expect(first[0]).toBe('On the scenario "Month-end close", the whole run:')
    const ran = ranOnExample('agent-platform-2027')
    expect(shows(content, doc, { scenario: ran.scenario.id })).toEqual(first)
    expect(shows(content, doc, { scenario: 'month-END close' })).toEqual(first)
  })

  it('plays the lead where the view says so: one piece of work', () => {
    const doc = example('ticket-to-pull-request')
    const lead = shows(checked({ plays: 'lead', card: { say: '{measure.done} done, {measure.open} open, {measure.failed} failed.' } }), doc)
    const load = shows(checked({ card: { say: '{measure.done} done, {measure.open} open, {measure.failed} failed.' } }), doc)
    expect(lead[1]).toMatch(/^Card: [01] done, [01] open, [01] failed\.$/)
    expect(load[1]).not.toBe(lead[1])
  })

  it('refuses a scenario that is not there in the one sentence `run_scenario` answers, and shows nothing of another scenario', () => {
    const doc = example('ticket-to-pull-request')
    const all = scenariosOf(doc)
    expect(all.length).toBeGreaterThan(1)
    const refused = (asked: string): string => {
      try {
        scenarioNamed(doc, asked)
      } catch (error) {
        return (error as Error).message
      }
      throw new Error(`The API read "${asked}" as a scenario`)
    }
    for (const asked of ['no such scenario', all[1].name.slice(0, -2)]) {
      const lines = shows(content, doc, { scenario: asked })
      expect(lines, asked).toEqual([refused(asked)])
      expect(lines[0], asked).toContain(`Scenarios: ${all.map((one) => `"${one.name}" (${one.id})`).join(', ')}.`)
    }
    // A name that is near one is offered it, as the tool offers it.
    expect(shows(content, doc, { scenario: all[1].name.slice(0, -2) })[0]).toContain(`Did you mean ${JSON.stringify(all[1].name)}?`)
    // A scenario that is there is shown with no such line.
    expect(shows(content, doc, { scenario: all[1].name })[0]).toBe(`On the scenario "${all[1].name}", the whole run:`)
  })

  it('refuses a name that two scenarios share and neither is written as, as `run_scenario` does: nothing is read as the first of them', () => {
    const doc = structuredClone(example('ticket-to-pull-request'))
    const own = doc.factory?.scenarios ?? []
    own.push({ ...structuredClone(own[1]), id: 's_twin', name: own[0].name })
    const shouted = own[0].name.toUpperCase()
    expect(shows(content, doc, { scenario: shouted })).toEqual([`"scenario" ${JSON.stringify(shouted)} is ambiguous: 2 scenarios have that name (${own[0].id}, s_twin). Use the id.`])
    // By its id each of the two is shown.
    expect(shows(content, doc, { scenario: 's_twin' })[0]).toBe(`On the scenario "${own[0].name}", the whole run:`)
  })

  it('says of a table that is cut at "top" the rows it has, and "and N more" only of rows a person can reach', () => {
    const doc = example('ticket-to-pull-request')
    const cut = shows(checked({ card: { say: '{count} shapes.' }, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name'], top: 5 }] } }), doc)
    expect(cut[1]).toBe('Card: 5 shapes.')
    expect(cut[2]).toBe(`Dock, a table of shapes, 5 rows, ${sortedWords('name', false)}:`)
    expect(cut.slice(4)).toHaveLength(5)
    expect(cut.join('\n')).not.toContain('more.')
    const ten = shows(checked({ card: { say: 'x' }, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name'], top: 10 }] } }), doc)
    expect(ten.at(-1)).toBe(`  and ${10 - ROWS_SHOWN} more.`)
  })

  it('for a diagram with nothing to run says one sentence, and never throws', () => {
    expect(shows(content, nothingTakesPart())).toEqual(['Nothing in this diagram takes part in a run, so the view has nothing to show yet.'])
  })

  it('for what is no diagram says one sentence of its own, never the engine\'s error', () => {
    for (const none of [null, undefined, {}, [], 'a text', 7, { nodes: {} }]) expect(shows(content, none as never), JSON.stringify(none)).toEqual([NOT_A_DIAGRAM])
    expect(NOT_A_DIAGRAM).toBe('This is not a diagram, so the view has nothing to show.')
    // Something with the look of a drawing that the engine cannot read is said in a sentence too.
    expect(shows(content, { nodes: { a: null }, layers: [] } as never)).toEqual([COULD_NOT_RUN])
    expect(COULD_NOT_RUN).toBe('This diagram could not be run, so the view has nothing to show.')
  })

  it('says of every view of contract 1 what it adds, in the words the card that asks shows', () => {
    expect(says(content)).toBe('It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.')
  })
})

interface Asked {
  asks: string
  can: boolean
  says?: string
  extension: { id: string; name: string; about: string; content: unknown } | null
  expects: { shape: string; field: string } | { measure: string } | null
}

/** Every sentence with places that a view says: its card's, each fact's (the card's and the blocks'), each plate's. */
function sentencesOf(filled: Filled): string[] {
  const blocks = [...(filled.dock?.blocks ?? []), ...(filled.panel?.blocks ?? [])]
  const facts = [...filled.card.facts, ...blocks.flatMap((block) => (block.block === 'facts' ? block.facts : []))]
  return [filled.card.say, ...facts.map((fact) => `${fact.name}: ${fact.value}`), ...filled.plates.map((plate) => plate.text)]
}

describe('the twelve asked sentences', () => {
  const files = exampleFiles('asked') as Record<string, Asked>
  const ran = ranOnExample('ticket-to-pull-request')
  /** The same drawing on its second scenario, in which one piece of work is done: a count there is 1 or 0. */
  const onePiece = ranOn(ran.doc, scenariosOf(ran.doc)[1])

  it('are twelve, each with the description that answers it or with what the agent should say instead', () => {
    expect(Object.keys(files)).toHaveLength(12)
    const can = Object.values(files).filter((file) => file.can)
    const cannot = Object.values(files).filter((file) => !file.can)
    expect(can).toHaveLength(7)
    expect(cannot).toHaveLength(5)
    for (const [name, file] of Object.entries(files)) {
      expect(file.asks.length, name).toBeGreaterThan(15)
      expect(file.asks, name).toMatch(/[?.]$/)
      // An answer has its description; a refusal says in a sentence what is missing and the nearest view.
      if (file.can) expect(file.extension, name).not.toBeNull()
      else expect(file.says, name).toMatch(/^(I cannot|A view cannot) .*\.$/)
      if (file.extension) {
        expect(file.extension.id, name).toMatch(/^x-[a-z0-9][a-z0-9-]{0,29}$/)
        expect(file.extension.name.length, name).toBeLessThanOrEqual(24)
        expect(file.extension.about.length, name).toBeLessThanOrEqual(120)
      }
    }
    const ids = Object.values(files).flatMap((file) => (file.extension ? [file.extension.id] : []))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(Object.entries(files))('%s: the description passes the check, and what it shows on "Ticket to merged pull request" has the figure that was asked for', (name, file) => {
    if (file.extension === null) {
      expect(file.can, name).toBe(false)
      return
    }
    expect(faultsOf(file.extension.content), name).toEqual([])
    const content = checked(file.extension.content)
    const lines = shows(content, ran.doc)
    expect(lines[0], name).toBe(`On the scenario "${ran.scenario.name}", the whole run:`)
    // An answer says something everywhere: no sentence, fact or plate of it reads as a dash, on the day's load and on one piece of work.
    for (const one of [ran, onePiece]) {
      for (const sentence of sentencesOf(fill(content, { run: one.run, reader: one.reader, graph: one.graph, doc: one.doc, scenario: one.scenario, at: 0 }))) expect(sentence, `${name} on "${one.scenario.name}"`).not.toContain('–')
    }
    const expects = file.expects
    if (expects === null) throw new Error(`${name} says nothing of the figure it shows`)
    if ('measure' in expects) {
      const value = measure(ran.run, expects.measure as MeasureId)
      expect(value, name).not.toBeNull()
      expect(lines.join('\n'), name).toContain(formatMeasure(expects.measure as MeasureId, value ?? 0))
      return
    }
    // The row of the shape that was asked about, with the figure the product's own table writes for it.
    const row = shapeRows(ran.run, ran.graph, 'name', false).find((one) => one.name === expects.shape)
    expect(row, name).toBeDefined()
    const field = fieldOf('shapes', expects.field)
    expect(field, name).toBeDefined()
    const filled = fill(checked({ card: { say: 'x' }, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name', expects.field] }] } }), { run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0 })
    const table = filled.dock?.blocks[0]
    const figure = table?.block === 'table' ? table.rows.find((one) => one.station === row?.id)?.cells[1] : undefined
    expect(figure, name).toBeTruthy()
    const line = lines.find((one) => one.trim().startsWith(`${expects.shape} |`) || one.includes(`| ${expects.shape} |`))
    expect(line, name).toBeDefined()
    expect(line, name).toContain(figure as string)
  })
})
