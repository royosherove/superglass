import { describe, expect, it } from 'vitest'
import { measure, readFactory } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { formatMeasure, formatShare, formatSpan, formatTokens } from '../../factory/words'
import { conceptById } from '../../model/defaults'
import { scenariosOf } from '../../model/factory'
import type { MeasureId } from '../../model/types'
import { SHAPE_COLUMNS, shapeRows, sortedWords } from '../../factory/simulate/shapeRows'
import type { ShapeRow } from '../../factory/simulate/shapeRows'
import { fill } from './fill'
import type { FillInput } from './fill'
import { checked, costsExtension, nothingTakesPart, ranOn, ranOnExample, ranWithInside } from './testing'
import type { Ran } from './testing'
import type { Filled, FilledTable } from './types'
import { NEW_SHAPE_FIELDS, SHAPE_FIELDS, SHAPE_MEASURES, VIEW_MEASURES } from './vocabulary'

/*
 * `fill`: a description and a run give plain data. Held on runs the product's engine makes (an example as it
 * ships, a small factory with a diagram inside a shape); no figure of a run is written down here: what is shown
 * is held to the record, and for the columns Simulate's table "Shapes" has, to that table itself.
 */

const inputOf = (ran: Ran, more: Partial<FillInput> = {}): FillInput => ({ run: ran.run, reader: ran.reader, graph: ran.graph, doc: ran.doc, scenario: ran.scenario, at: 0, ...more })

function tableOf(filled: Filled, place: 'dock' | 'panel' = 'dock', at = 0): FilledTable {
  const block = filled[place]?.blocks[at]
  if (!block || block.block !== 'table') throw new Error('No table there')
  return block
}

/** A described table with these columns, on a run. */
function described(ran: Ran, block: Record<string, unknown>, more: Partial<FillInput> = {}): FilledTable {
  return tableOf(fill(checked({ card: { say: 'A table.' }, dock: { blocks: [{ block: 'table', of: 'shapes', ...block }] } }), inputOf(ran, more)))
}

/** The cell Simulate's table writes for a column of a row. */
function simulateCell(row: ShapeRow, column: (typeof SHAPE_COLUMNS)[number]['id']): string {
  return column === 'name' ? row.name : column === 'ended' ? row.endedSay : row.cells[column]
}

/** The row of the main diagram a row's shape is drawn on there: itself, or the outermost shape it is inside. */
function onMain(rows: readonly ShapeRow[], row: ShapeRow): ShapeRow {
  let at = row
  while (at.under !== null) {
    const above = rows.find((one) => one.id === at.under)
    if (!above) break
    at = above
  }
  return at
}

const RUNS: ReadonlyArray<readonly [string, () => Ran]> = [
  ['the example "Ticket to merged pull request"', () => ranOnExample('ticket-to-pull-request')],
  ['the reference "Agent platform 2027"', () => ranOnExample('agent-platform-2027')],
  ['a small factory with a diagram inside a shape', ranWithInside],
]

describe('a described table of shapes IS Simulate\'s table "Shapes"', () => {
  it.each(RUNS)('for every column of SHAPE_COLUMNS, on %s: the label, the tooltip, the figure as said and the order when sorted by it, row for row', (_name, make) => {
    const ran = make()
    expect(SHAPE_COLUMNS).toHaveLength(11)
    for (const column of SHAPE_COLUMNS) {
      // A field of the contract under the column's own id: no column of the product's table is left out.
      expect(SHAPE_FIELDS.find((field) => field.id === column.id)?.column, column.id).toBe(column.id)
      for (const descending of [true, false]) {
        const order = column.id === 'name' ? (descending ? 'least' : 'most') : descending ? 'most' : 'least'
        const table = described(ran, { columns: [column.id], sort: column.id, order })
        const simulate = shapeRows(ran.run, ran.graph, column.id, descending)
        const where = `${column.id}, ${descending ? 'descending' : 'ascending'}`
        expect(simulate.length, where).toBeGreaterThan(2)
        // The head: Simulate's label and tooltip; a first click sorts as it does there (names from A, every other the largest first).
        expect(table.columns, where).toEqual([{ field: column.id, label: column.label, about: column.about, number: column.number, descendingFirst: column.id !== 'name' }])
        expect(table.sorted, where).toBe(sortedWords(column.id, descending))
        expect(table.sort, where).toEqual({ by: column.id, descending })
        expect(table.count, where).toBe(simulate.length)
        // The same shapes in the same order, each under the same row, holding as many rows, with the same cell.
        expect(
          table.rows.map((row) => [row.id, row.station, row.node, row.depth, row.under, row.holds, row.inside, row.cells[0]]),
          where,
        ).toEqual(simulate.map((row) => [row.id, row.id, row.nodeId, row.depth, row.under, row.holds, row.inside, simulateCell(row, column.id)]))
      }
    }
  })

  it('with all eleven columns side by side reads cell for cell as that table does', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const first = described(ran, { columns: SHAPE_COLUMNS.slice(0, 8).map((column) => column.id), sort: 'waited' })
    const second = described(ran, { columns: SHAPE_COLUMNS.slice(8).map((column) => column.id), sort: 'waited' })
    const simulate = shapeRows(ran.run, ran.graph, 'waited', true)
    expect(first.rows.map((row) => row.cells)).toEqual(simulate.map((row) => SHAPE_COLUMNS.slice(0, 8).map((column) => simulateCell(row, column.id))))
    expect(second.rows.map((row) => row.cells)).toEqual(simulate.map((row) => SHAPE_COLUMNS.slice(8).map((column) => simulateCell(row, column.id))))
  })
})

describe('the fields that are new here', () => {
  it('are six, and each is read from the same record and said by the product\'s words', () => {
    expect(NEW_SHAPE_FIELDS).toEqual(['kind', 'by', 'layer', 'worked', 'tokens', 'share'])
    const ran = ranOnExample('ticket-to-pull-request')
    const table = described(ran, { columns: ['name', ...NEW_SHAPE_FIELDS], sort: 'name' })
    expect(table.columns.map((column) => column.label)).toEqual(['Shape', 'Kind', 'By', 'Layer', 'Worked', 'Tokens', 'Share'])
    expect(table.rows.length).toBeGreaterThan(5)
    for (const row of table.rows) {
      const station = ran.graph.stations.get(row.id)
      const totals = ran.run.stations[row.id]
      const node = ran.doc.nodes[row.node ?? '']
      expect(row.cells).toEqual([
        station?.label,
        conceptById(station?.concept)?.name ?? 'Shape',
        station?.by,
        ran.doc.layers.find((layer) => layer.id === node.layerId)?.name,
        formatSpan(totals.worked),
        formatTokens(totals.tokens),
        formatShare(totals.cost / ran.run.totals.cost),
      ])
    }
    // The shares of the shapes add up to the whole run.
    const shares = table.rows.reduce((sum, row) => sum + ran.run.stations[row.id].cost / ran.run.totals.cost, 0)
    expect(shares).toBeCloseTo(1, 6)
  })

  it('sort as Simulate\'s columns do: a number the largest first, a text from A, the shapes inside a shape under it', () => {
    const ran = ranWithInside()
    const byTokens = described(ran, { columns: ['name', 'tokens'], sort: 'tokens' })
    expect(byTokens.sorted).toBe('sorted by Tokens')
    const outer = byTokens.rows.filter((row) => row.depth === 0).map((row) => ran.run.stations[row.id].tokens)
    expect(outer).toEqual([...outer].sort((a, b) => b - a))
    // The plan and the tool call are inside the coding agent, and follow it.
    const agent = byTokens.rows.findIndex((row) => row.id === 'agent')
    expect(byTokens.rows[agent].holds).toBe(2)
    expect(byTokens.rows.slice(agent + 1, agent + 3).map((row) => [row.under, row.depth, row.inside])).toEqual([
      ['agent', 1, 'inside Coding agent'],
      ['agent', 1, 'inside Coding agent'],
    ])
    const least = described(ran, { columns: ['name', 'tokens'], sort: 'tokens', order: 'least' })
    expect(least.sorted).toBe('sorted by Tokens, the least first')
    const byKind = described(ran, { columns: ['by', 'name'], sort: 'by' })
    expect(byKind.sorted).toBe('sorted by By')
    const who = byKind.rows.filter((row) => row.depth === 0).map((row) => row.cells[0])
    expect(who).toEqual([...who].sort((a, b) => a.localeCompare(b)))
    expect(described(ran, { columns: ['by'], sort: 'by', order: 'least' }).sorted).toBe('sorted by By, Z to A')
  })
})

describe('a table\'s rows', () => {
  it('are kept by "where": over and under a number, and "is" a text whatever its case', () => {
    const ran = ranOnExample('agent-platform-2027')
    const all = described(ran, { columns: ['name', 'arrived'] })
    const came = described(ran, { columns: ['name', 'arrived'], where: { field: 'arrived', is: 'over', value: 0 } })
    expect(came.rows.length).toBeGreaterThan(0)
    expect(came.rows.length).toBeLessThan(all.rows.length)
    expect(came.rows.map((row) => row.id).sort()).toEqual(all.rows.filter((row) => ran.run.stations[row.id].arrived > 0).map((row) => row.id).sort())
    const none = described(ran, { columns: ['name', 'arrived'], where: { field: 'arrived', is: 'under', value: 1 } })
    expect(none.rows.length + came.rows.length).toBe(all.rows.length)
    const agents = described(ran, { columns: ['name', 'by'], where: { field: 'by', is: 'is', value: 'AGENT' } })
    expect(agents.rows.length).toBeGreaterThan(0)
    for (const row of agents.rows) expect(ran.graph.stations.get(row.id)?.by).toBe('agent')
    expect(described(ran, { columns: ['name'], where: { field: 'arrived', is: 'is', value: -5 } }).rows).toEqual([])
  })

  it('are cut at "top", and the count and {count} say the rows the table has then, not those it left out', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const all = described(ran, { columns: ['name', 'cost'], sort: 'cost' })
    const three = described(ran, { columns: ['name', 'cost'], sort: 'cost', top: 3 })
    expect(three.rows.map((row) => row.id)).toEqual(all.rows.slice(0, 3).map((row) => row.id))
    expect(all.count).toBe(all.rows.length)
    expect(all.count).toBeGreaterThan(3)
    expect(three.count).toBe(3)
    // A "top" past the rows there are counts the rows there are.
    expect(described(ran, { columns: ['name'], top: 200 }).count).toBe(all.rows.length)
    const said = fill(checked({ card: { say: '{count} shapes are listed.' }, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name'], top: 3 }] } }), inputOf(ran))
    expect(said.card.say).toBe('3 shapes are listed.')
  })

  it('are the same rows however a person sorts them: a click on a column\'s head orders what "top" kept, and brings in no other shape', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const block = { columns: ['name', 'longestLine', 'cost'], sort: 'longestLine', top: 5 }
    const asDescribed = described(ran, block)
    expect(asDescribed.rows).toHaveLength(5)
    const kept = asDescribed.rows.map((row) => row.id)
    const byCost = shapeRows(ran.run, ran.graph, 'cost', true).map((row) => row.id)
    // The five dearest shapes are not the five with the longest lines: sorted by cost the table still lists the latter.
    expect([...byCost.slice(0, 5)].sort()).not.toEqual([...kept].sort())
    for (const sort of [{ by: 'cost', descending: true }, { by: 'name', descending: false }, { by: 'longestLine', descending: false }]) {
      const sorted = described(ran, block, { sorts: { 'dock.0': sort } })
      expect(sorted.sort, sort.by).toEqual(sort)
      expect(sorted.count, sort.by).toBe(5)
      expect(sorted.rows.map((row) => row.id).sort(), sort.by).toEqual([...kept].sort())
    }
    // In the person's order: the kept rows as Simulate's table orders them by that column.
    expect(described(ran, block, { sorts: { 'dock.0': { by: 'cost', descending: true } } }).rows.map((row) => row.id)).toEqual(byCost.filter((id) => kept.includes(id)))
    // What the card says of the table does not move with the click: the count, and the first row of the description's own order.
    const content = checked({ card: { say: '{count} shapes; the longest line is at {top.name}.' }, dock: { blocks: [{ block: 'table', of: 'shapes', ...block }] } })
    expect(fill(content, inputOf(ran, { sorts: { 'dock.0': { by: 'cost', descending: true } } })).card.say).toBe(fill(content, inputOf(ran)).card.say)
  })

  it('are listed with the main diagram when the shape they are inside did not pass "where"', () => {
    const ran = ranWithInside()
    const inner = described(ran, { columns: ['name', 'by'], where: { field: 'by', is: 'is', value: 'code' } })
    expect(inner.rows.map((row) => [row.id, row.depth, row.under, row.inside])).toEqual([['agent/tool', 0, null, 'inside Coding agent']])
  })

  it('follow how a person sorted them while the column is still there, and the description\'s own order when it is not', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const sorts = { 'dock.0': { by: 'waited', descending: false } }
    const kept = described(ran, { columns: ['name', 'cost', 'waited'], sort: 'cost' }, { sorts })
    expect(kept.sort).toEqual({ by: 'waited', descending: false })
    expect(kept.rows.map((row) => row.id)).toEqual(shapeRows(ran.run, ran.graph, 'waited', false).map((row) => row.id))
    const gone = described(ran, { columns: ['name', 'cost'], sort: 'cost' }, { sorts })
    expect(gone.sort).toEqual({ by: 'cost', descending: true })
    expect(gone.rows.map((row) => row.id)).toEqual(shapeRows(ran.run, ran.graph, 'cost', true).map((row) => row.id))
  })
})

describe('a sentence with places', () => {
  it('says each measure of the whole run as MEASURES says it, the scenario by name, the count and the first row', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    for (const id of VIEW_MEASURES) {
      const value = measure(ran.run, id)
      // Every measure the vocabulary has says something of a run: none is a dash on a run in which work was done.
      expect(value, id).not.toBeNull()
      const filled = fill(checked({ card: { say: `It is {measure.${id}}.` } }), inputOf(ran))
      expect(filled.card.say, id).toBe(`It is ${formatMeasure(id, value ?? 0)}.`)
    }
    const filled = fill(checked({ card: { say: '{scenario}: {count} shapes, {top.name} first with {top.cost}.' }, dock: { blocks: [{ block: 'table', of: 'shapes', columns: ['name'], sort: 'cost' }] } }), inputOf(ran))
    const first = shapeRows(ran.run, ran.graph, 'cost', true)[0]
    expect(filled.card.say).toBe(`${ran.scenario.name}: ${shapeRows(ran.run, ran.graph, 'cost', true).length} shapes, ${first.name} first with ${first.cells.cost}.`)
    expect(filled.scenario).toBe(scenariosOf(ran.doc)[0].name)
  })

  it('holds the measures that only a shape has to the engine: null for the whole run, and the named field is that shape\'s figure', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    expect(Object.keys(SHAPE_MEASURES)).toEqual(['line', 'busy'])
    const table = described(ran, { columns: ['name', ...Object.values(SHAPE_MEASURES)], sort: 'longestLine' })
    const first = table.rows[0]
    Object.entries(SHAPE_MEASURES).forEach(([id, field], at) => {
      expect(measure(ran.run, id as MeasureId), id).toBeNull()
      const there = measure(ran.run, id as MeasureId, first.station ?? '')
      expect(there, id).not.toBeNull()
      expect(first.cells[at + 1], field).toBe(formatMeasure(id as MeasureId, there ?? 0))
    })
  })

  it('works nothing out: what is no place stays as it was written', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(checked({ card: { say: '1 + 1 = {measure.done}, and 2 * 3 is not worked out.' } }), inputOf(ran))
    expect(filled.card.say).toBe(`1 + 1 = ${formatMeasure('done', ran.run.totals.done)}, and 2 * 3 is not worked out.`)
  })
})

describe('the example "Costs"', () => {
  const content = checked(costsExtension().content)

  it.each(RUNS)('on %s: the card, the table the dearest first, and three plates on the three dearest shapes', (_name, make) => {
    const ran = make()
    const filled = fill(content, inputOf(ran))
    expect(filled.empty).toBeNull()
    const cost = formatMeasure('cost', ran.run.totals.cost)
    const each = ran.run.totals.costPerDone === null ? '–' : formatMeasure('costPerDone', ran.run.totals.costPerDone)
    expect(filled.card.say).toBe(`${cost} in all. Finished: ${formatMeasure('done', ran.run.totals.done)}, at ${each} each.`)

    const byCost = shapeRows(ran.run, ran.graph, 'cost', true).filter((row) => row.arrived > 0)
    const table = tableOf(filled)
    expect(filled.dock?.title).toBe('Costs')
    expect(table.columns.map((column) => column.label)).toEqual(['Shape', 'Kind', 'Cost', 'Share', 'Worked', 'Waited'])
    expect(table.rows.map((row) => row.id)).toEqual(byCost.map((row) => row.id))
    expect(table.rows.map((row) => [row.cells[2], row.cells[5]])).toEqual(byCost.map((row) => [row.cells.cost, row.cells.waited]))

    // The dearest shapes, each with its cost and its share, on the shape of the main diagram that holds it: three shapes of the stage at the most.
    const rows = shapeRows(ran.run, ran.graph, 'name', false)
    const dearest = rows.filter((row) => row.cost > 0).sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name))
    expect(dearest.length).toBeGreaterThan(0)
    const stood = new Set<string>()
    const plates = dearest.flatMap((row) => {
      const outer = onMain(rows, row)
      if (stood.has(outer.id) || stood.size === 3) return []
      stood.add(outer.id)
      const title = outer === row ? row.name : `${outer.name}, inside: ${row.name}`
      return [{ station: row.id, node: outer.nodeId, on: outer.name, title, text: `${row.cells.cost}, ${formatShare(row.cost / ran.run.totals.cost)} of the run` }]
    })
    expect(filled.plates).toEqual(plates)
    expect(filled.card.facts).toEqual([
      { name: 'Dearest shape', value: dearest[0].name },
      { name: 'Its share', value: formatShare(dearest[0].cost / ran.run.totals.cost) },
      { name: 'Tokens', value: formatMeasure('tokens', ran.run.totals.tokens) },
    ])
  })

  it('puts the plate of a shape inside another on the shape of the stage that holds it, names the inner one, and gives a shape of the stage one plate', () => {
    const ran = ranWithInside()
    // The plan costs, and is inside the coding agent: on the main diagram its plate stands on the agent, which is what is lit.
    const main = fill(content, inputOf(ran)).plates
    expect(main.map((plate) => [plate.station, plate.node, plate.on, plate.title]).sort()).toEqual([
      ['agent/plan', 'agent', 'Coding agent', 'Coding agent, inside: Plan'],
      ['reviewer', 'reviewer', 'Reviewer', 'Reviewer'],
    ])
    // Two shapes inside one shape of the stage: the first of the rule speaks there, and the other gets no second plate on it.
    const arrivals = fill(checked({ card: { say: 'x' }, plates: { by: 'arrived', top: 5, line: '{arrived} arrived' } }), inputOf(ran)).plates
    expect(arrivals.filter((plate) => plate.node === 'agent')).toHaveLength(1)
    expect(new Set(arrivals.map((plate) => plate.node)).size).toBe(arrivals.length)
    // With the diagram inside the coding agent on the stage, the plates stand on its own shapes, by their own names.
    const inside = fill(content, inputOf(ran, { scope: 'agent' })).plates
    expect(inside.map((plate) => [plate.station, plate.node, plate.on, plate.title])).toEqual([['agent/plan', 'plan', 'Plan', 'Plan']])
  })

  it('lays the plates of a rule the least first on the shapes that have its number, never on one that has none', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(checked({ card: { say: 'x' }, plates: { by: 'busy', order: 'least', top: 5, line: 'Busy {busy}' } }), inputOf(ran))
    // A shape with no limit has no "busy": it is neither the most nor the least busy.
    const known = shapeRows(ran.run, ran.graph, 'name', false).flatMap((row) => (row.busy === null ? [] : [row.busy]))
    expect(known.length).toBeGreaterThan(5)
    expect(known.length).toBeLessThan(ran.graph.stations.size)
    const values = filled.plates.map((plate) => ran.run.stations[plate.station].busy)
    expect(values).toEqual([...known].sort((a, b) => a - b).slice(0, 5))
  })

  it('with no run says so, has an empty table and no plates, and does not throw', () => {
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(content, inputOf(ran, { run: null, reader: null }))
    expect(filled.empty).toEqual({ title: 'There is no run to read yet.', hint: 'Press Space to play the scenario in hand.' })
    expect(tableOf(filled).rows).toEqual([])
    expect(tableOf(filled).count).toBe(0)
    expect(tableOf(filled).columns).toHaveLength(6)
    expect(filled.plates).toEqual([])
    expect(filled.card.say).toBe('– in all. Finished: –, at – each.')
    expect(filled.card.facts.map((fact) => fact.value)).toEqual(['–', '–', '–'])
  })

  it('for a run that no work entered says so, has an empty table and no plates', () => {
    // The scenario lists two pieces of work, both after its clock has ended: the engine's run of it holds none.
    const doc = factoryDoc([{ id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600 }, { id: 'agent', label: 'Agent', by: 'agent', takes: 60 }], [{ id: 'toAgent', from: 'tickets', to: 'agent' }])
    const ran = ranOn(doc, scenario({ starts: [{ at: { node: 'tickets' }, when: 7200, count: 2 }], clock: { lasts: 3600 } }))
    expect(ran.run.totals.started).toBe(0)
    const filled = fill(content, inputOf(ran))
    expect(filled.empty).toEqual({ title: 'No work entered in this run.', hint: 'The scenario in hand sends nothing here: choose another, or give it a start.' })
    expect(tableOf(filled).rows).toEqual([])
    expect(tableOf(filled).count).toBe(0)
    expect(filled.plates).toEqual([])
    expect(filled.card.facts.map((fact) => fact.value)).toEqual(['–', '–', '–'])
  })

  it('on a drawing in which nothing takes part says so in the words Simulate uses', () => {
    const doc = nothingTakesPart()
    const graph = readFactory(doc)
    const ran = ranOnExample('ticket-to-pull-request')
    const filled = fill(content, { run: ran.run, reader: ran.reader, graph, doc, scenario: scenariosOf(doc)[0], at: 0 })
    expect(filled.empty?.title).toBe('Nothing here takes part in a run.')
    expect(tableOf(filled).rows).toEqual([])
    expect(filled.plates).toEqual([])
    // And with no run at all: the same sentence, since no press of Play would bring one.
    expect(fill(content, { run: null, reader: null, graph, doc, scenario: scenariosOf(doc)[0], at: 0 }).empty).toEqual({ title: 'Nothing here takes part in a run.', hint: 'Draw a shape that sends work, and one it goes to.' })
  })
})
