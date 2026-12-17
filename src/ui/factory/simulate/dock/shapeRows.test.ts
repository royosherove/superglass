import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../../../art/registry'
import { readFactory, readRun, simulate, summarize } from '../../../../factory/engine'
import { DAY, factoryDoc, scenario } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import { formatCount, formatMoney, formatShare, formatSpan } from '../../../../factory/words'
import { scenariosOf } from '../../../../model/factory'
import type { ArchDocument, FactoryRun, Scenario, ScenarioChange, StationTotals } from '../../../../model/types'
import { readSummary } from '../../../../model/validate'
import { loadSample } from '../../../../samples'
import { batchWithInbox, lineWithReviewer, runOf } from '../model/fixtures'
import { FIRST_COLUMN, knownColumn, rowsAbove, SHAPE_COLUMNS, shapeRows, sortedWords, unfoldedRows } from './shapeRows'
import type { ShapeRow } from './shapeRows'
import { itByTheClock } from '../../../../testing/time'

/**
 * The rows of the Shapes table (docs/design/ai-factory-spec.md, 10.4), on runs the engine makes (15.3). No figure
 * of a run is pinned: a row is held to the record it was made from, and to the order it was asked for. No record
 * is altered either: where a test needs a run with something particular about it, the drawing is what brings it
 * about (two shapes alike for equal waiting, a shape drawn after the run), and a record of an earlier build
 * comes through the product's own reader of old files.
 */

/** An example as it ships. */
function example(id: string): ArchDocument {
  const doc = loadSample(id, CLASSIC_THEME)
  if (!doc) throw new Error(`The example "${id}" did not load`)
  return doc
}

/** How many pieces of work a scenario lists. */
function listed(one: Scenario): number {
  return (one.starts ?? []).reduce((sum, start) => sum + (start.count ?? 1), 0)
}

/**
 * A source, a shape with a diagram inside (two steps), an end; and a zone, which takes no part. `more`: what was
 * drawn in the main diagram after that.
 */
function withInside(more: { shapes?: readonly ShapeSpec[]; connectors?: readonly ConnectorSpec[] } = {}) {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, inside: 'tools' },
      { id: 'merged', label: 'Merged', by: 'system' },
      { id: 'zone', label: 'Sandbox', kind: 'zone' },
      ...(more.shapes ?? []),
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toMerged', from: 'agent', to: 'merged' },
      ...(more.connectors ?? []),
    ],
    {
      tools: {
        shapes: [
          { id: 'plan', label: 'Plan', by: 'agent', workers: 1, takes: 300, varies: 0.5 },
          { id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 2400, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } },
        ],
        connectors: [{ id: 'toTool', from: 'plan', to: 'tool' }],
      },
    },
  )
}

/**
 * Two reviews with the same numbers behind one source that sends every pull request to both, and a join after
 * them. Neither review's time varies, so each pull request waits as long at the one as at the other: the run has
 * two shapes where work waited equally long. `drawn`: the two in the order they are drawn in. A pull request
 * comes every ten minutes and a review takes fifteen, so both fall behind.
 */
function twoAlike(drawn: readonly ['correctness' | 'security', 'correctness' | 'security']): ArchDocument {
  const reviews: Record<'correctness' | 'security', ShapeSpec> = {
    correctness: { id: 'correctness', label: 'Correctness review', by: 'agent', workers: 1, takes: 900, varies: 0 },
    security: { id: 'security', label: 'Security review', by: 'agent', workers: 1, takes: 900, varies: 0 },
  }
  return factoryDoc(
    [
      { id: 'prs', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1, sends: 'all' },
      ...drawn.map((id) => reviews[id]),
      { id: 'merged', label: 'Merged', by: 'system', joins: true },
    ],
    [
      ...drawn.map((id): ConnectorSpec => ({ id: `to-${id}`, from: 'prs', to: id })),
      ...drawn.map((id): ConnectorSpec => ({ id: `from-${id}`, from: id, to: 'merged' })),
    ],
  )
}

/**
 * A kept run as a build before the first revision of the model wrote it into a file (3.4), made from what the
 * engine keeps of a run today: no `version`, no `part` and no what-if; the time of the work that was done in the
 * four parts of then, each a sum over that work; nothing told of flawed work; and at a shape no wait outside the
 * hours, no hold and no catch. The table never meets this file: it meets what `readSummary` makes of it.
 */
function fileFromBefore(run: FactoryRun): unknown {
  const { version: _version, part: _part, whatIf: _whatIf, totals, stations, ...rest } = summarize(run, 'Kept before', '2026-11-02T09:00:00.000Z')
  const { escaped: _escaped, time, ...counted } = totals
  const summed = (each: number): number => each * totals.done
  const file = {
    ...rest,
    totals: {
      ...counted,
      time: {
        working: summed(time.working + time.withPeople),
        inLine: summed(time.forPeople + time.closed + time.inLine + time.forMachines + time.held),
        onPeople: summed(time.withPeople),
        onMachines: summed(time.working),
      },
    },
    stations: Object.fromEntries(Object.entries(stations).map(([id, { waitedClosed: _closed, held: _held, caught: _caught, ...row }]) => [id, row])),
  }
  // As it comes back from a file.
  return JSON.parse(JSON.stringify(file))
}

function ids(rows: readonly ShapeRow[]): string[] {
  return rows.map((row) => row.id)
}

describe('shapeRows', () => {
  const { run, graph } = runOf(lineWithReviewer())

  it('has one row for every shape that takes part, each with the numbers of the record', () => {
    const rows = shapeRows(run, graph, 'waited', true)
    expect(ids(rows).sort()).toEqual(['agent', 'merged', 'model', 'reviewer', 'tickets'])
    for (const row of rows) {
      const totals: StationTotals = run.stations[row.id]
      expect({
        arrived: row.arrived,
        finished: row.finished,
        longestLine: row.longestLine,
        longestWait: row.longestWait,
        waited: row.waited,
        waitedClosed: row.waitedClosed,
        busy: row.busy,
        cost: row.cost,
        caught: row.caught,
      }).toEqual({
        arrived: totals.arrived,
        finished: totals.finished,
        longestLine: totals.longestLine,
        longestWait: totals.longestWait,
        waited: totals.waited,
        waitedClosed: totals.waitedClosed,
        busy: totals.busy,
        cost: totals.cost,
        caught: totals.caught,
      })
      expect(row.depth).toBe(0)
      expect(row.inside).toBeUndefined()
      expect(row.under).toBeNull()
      expect(row.holds).toBe(0)
      // Nothing is compared: no row has a line "was".
      expect(row.was).toBeUndefined()
    }
    expect(rows.find((row) => row.id === 'reviewer')?.name).toBe('Reviewer')
  })

  it('says every time, sum and share as the rest of the interface does, and a dash for a shape with no limit', () => {
    for (const row of shapeRows(run, graph, 'waited', true)) {
      const totals = run.stations[row.id]
      expect(row.cells).toEqual({
        arrived: formatCount(totals.arrived),
        finished: formatCount(totals.finished),
        longestLine: formatCount(totals.longestLine),
        longestWait: formatSpan(totals.longestWait),
        waited: formatSpan(totals.waited),
        waitedClosed: formatSpan(totals.waitedClosed),
        busy: totals.busy === null ? '–' : formatShare(totals.busy),
        cost: formatMoney(totals.cost),
        caught: formatCount(totals.caught),
      })
    }
    const rows = shapeRows(run, graph, 'waited', true)
    // The source and the end have no limit; the reviewer is one person.
    expect(rows.find((row) => row.id === 'merged')?.cells.busy).toBe('–')
    expect(rows.find((row) => row.id === 'reviewer')?.busy).not.toBeNull()
  })

  it('leads with "Waited", the largest first: the reviewer that falls behind', () => {
    expect(FIRST_COLUMN).toBe('waited')
    const rows = shapeRows(run, graph, FIRST_COLUMN, true)
    expect(rows[0].id).toBe('reviewer')
    // The first row is the shape the run calls its bottleneck: the one the card's "Waits most" names.
    expect(rows[0].id).toBe(run.totals.bottleneck)
    const waited = rows.map((row) => row.waited)
    expect(waited).toEqual([...waited].sort((a, b) => b - a))
  })

  it('leads with the bottleneck among shapes where work waited equally long', () => {
    // Among equals the engine names the one drawn first (`tallyRun`): by name "Correctness review" would lead both times.
    for (const drawn of [['security', 'correctness'], ['correctness', 'security']] as const) {
      const alike = runOf(twoAlike(drawn), { clock: { lasts: DAY } })
      const { correctness, security } = alike.run.stations
      // The drawing is what it says: work waited at both, and as long at the one as at the other.
      expect(security.waited, drawn[0]).toBeGreaterThan(0)
      expect(security.waited, drawn[0]).toBe(correctness.waited)
      expect(alike.run.totals.bottleneck, drawn[0]).toBe(drawn[0])
      const rows = ids(shapeRows(alike.run, alike.graph, 'waited', true))
      expect(rows[0], drawn[0]).toBe(drawn[0])
      expect(rows.slice(0, 2).sort(), drawn[0]).toEqual(['correctness', 'security'])
      // The other way round, and by any other column, the names decide as before.
      for (const [column, descending] of [['waited', false], ['arrived', true], ['finished', false]] as const) {
        const others = ids(shapeRows(alike.run, alike.graph, column, descending))
        expect(others.indexOf('correctness'), `${drawn[0]}, ${column}`).toBeLessThan(others.indexOf('security'))
      }
      expect(security.arrived, drawn[0]).toBe(correctness.arrived)
    }
  })

  it('has the eleven columns of the table in their order, "the longest" and "in all" in the tooltips', () => {
    expect(SHAPE_COLUMNS.map((column) => column.label)).toEqual(['Shape', 'Arrived', 'Finished', 'Line', 'Longest wait', 'Waited', 'of it closed', 'Busy', 'Cost', 'Caught', 'Ended'])
    expect(SHAPE_COLUMNS.map((column) => column.id)).toEqual(['name', 'arrived', 'finished', 'longestLine', 'longestWait', 'waited', 'waitedClosed', 'busy', 'cost', 'caught', 'ended'])
    const about = (id: string) => SHAPE_COLUMNS.find((column) => column.id === id)?.about ?? ''
    expect(about('longestLine')).toContain('The longest line')
    expect(about('waited')).toContain('in all')
    for (const column of SHAPE_COLUMNS) expect(column.about, column.id).not.toBe('')
  })

  it('says in words how it is sorted, for the header', () => {
    expect(sortedWords('waited', true)).toBe('sorted by Waited in all')
    expect(sortedWords('waited', false)).toBe('sorted by Waited in all, the least first')
    expect(sortedWords('longestLine', true)).toBe('sorted by Line, the longest')
    expect(sortedWords('name', false)).toBe('sorted by name')
    expect(sortedWords('name', true)).toBe('sorted by name, Z to A')
    // A column this build does not know is "Waited".
    expect(sortedWords('of it away', true)).toBe('sorted by Waited in all')
    expect(knownColumn('of it away')).toBe('waited')
    expect(knownColumn('caught')).toBe('caught')
  })

  it('sorts by any column, and the other way round when asked', () => {
    for (const column of ['arrived', 'finished', 'longestLine', 'longestWait', 'waited', 'waitedClosed', 'cost', 'caught'] as const) {
      const down = shapeRows(run, graph, column, true).map((row) => row[column])
      expect(down, column).toEqual([...down].sort((a, b) => b - a))
      const up = shapeRows(run, graph, column, false).map((row) => row[column])
      expect(up, column).toEqual([...up].sort((a, b) => a - b))
    }
    expect(shapeRows(run, graph, 'name', false).map((row) => row.name)).toEqual(['Coding agent', 'Merged', 'Model', 'Reviewer', 'Tickets'])
    expect(shapeRows(run, graph, 'name', true).map((row) => row.name)).toEqual(['Tickets', 'Reviewer', 'Model', 'Merged', 'Coding agent'])
  })

  it('keeps a shape with no limit after those with one under "Busy", whichever way it is sorted', () => {
    for (const descending of [true, false]) {
      const busy = shapeRows(run, graph, 'busy', descending).map((row) => row.busy)
      const firstNone = busy.indexOf(null)
      expect(firstNone).toBeGreaterThan(0)
      expect(busy.slice(firstNone).every((value) => value === null)).toBe(true)
      const limited = busy.slice(0, firstNone) as number[]
      expect(limited).toEqual([...limited].sort((a, b) => (descending ? b - a : a - b)))
    }
  })

  it('sorts by "Waited" when asked for a column it does not have', () => {
    expect(ids(shapeRows(run, graph, 'of it away', true))).toEqual(ids(shapeRows(run, graph, 'waited', true)))
  })

  it('says what part of the waiting fell outside the hours: a reviewer in office hours, in a stream day and night', () => {
    const reviewer = shapeRows(run, graph, 'waitedClosed', true).find((row) => row.id === 'reviewer')
    expect(reviewer?.waitedClosed).toBe(run.stations.reviewer.waitedClosed)
    // It is a part of the waiting there, never more.
    for (const row of shapeRows(run, graph, 'waited', true)) expect(row.waitedClosed, row.id).toBeLessThanOrEqual(row.waited)
  })

  it('says how visits ended as shares by outcome, each with its tone', () => {
    const batch = runOf(batchWithInbox())
    const rows = shapeRows(batch.run, batch.graph, 'waited', true)
    const reviewer = rows.find((row) => row.id === 'reviewer')
    expect(reviewer).toBeDefined()
    if (!reviewer) return
    const totals = batch.run.stations.reviewer
    expect(reviewer.ended.map((end) => end.outcome).sort()).toEqual(Object.keys(totals.outcomes).sort())
    expect(reviewer.ended.reduce((sum, end) => sum + end.share, 0)).toBeCloseTo(1, 9)
    for (const end of reviewer.ended) {
      expect(end.count).toBe(totals.outcomes[end.outcome])
      expect(end.share).toBeCloseTo(totals.outcomes[end.outcome] / totals.finished, 9)
    }
    expect(reviewer.ended.find((end) => end.outcome === 'approved')?.tone).toBe('good')
    expect(reviewer.ended.find((end) => end.outcome === 'rejected')?.tone).toBe('bad')
    expect(reviewer.endedSay).toBe(reviewer.ended.map((end) => `${end.name} ${formatShare(end.share)}`).join(', '))
    // "Ended" sorts by the share that ended badly: the reviewer is the only shape with a bad outcome of its own.
    const byEnded = shapeRows(batch.run, batch.graph, 'ended', true)
    const bad = (row: ShapeRow): number => row.ended.reduce((sum, end) => (end.tone === 'bad' ? sum + end.share : sum), 0)
    const shares = byEnded.filter((row) => row.ended.length > 0).map(bad)
    expect(shares).toEqual([...shares].sort((a, b) => b - a))
    expect(shares[0]).toBeGreaterThan(0)
  })

  it('lists the shapes of the diagram inside a shape under it, indented, and says what they are inside', () => {
    const doc = withInside()
    const inner = readFactory(doc)
    const record = simulate(inner, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    for (const descending of [true, false]) {
      for (const column of SHAPE_COLUMNS) {
        const rows = shapeRows(record, inner, column.id, descending)
        expect(ids(rows).sort(), column.id).toEqual(['agent', 'agent/plan', 'agent/tool', 'merged', 'tickets'])
        const at = ids(rows).indexOf('agent')
        // Its two inner shapes follow it directly, whatever the column.
        expect(ids(rows).slice(at + 1, at + 3).sort(), column.id).toEqual(['agent/plan', 'agent/tool'])
        for (const row of rows) {
          const inside = row.id.includes('/')
          expect(row.depth, row.id).toBe(inside ? 1 : 0)
          expect(row.inside, row.id).toBe(inside ? 'inside Coding agent' : undefined)
        }
      }
    }
    // Among themselves the inner shapes are sorted as the outer ones are.
    const rows = shapeRows(record, inner, 'waited', true)
    const [first, second] = rows.filter((row) => row.depth === 1)
    expect(first.waited).toBeGreaterThanOrEqual(second.waited)
    expect(rows.find((row) => row.id === 'agent/tool')?.nodeId).toBe('tool')
  })

  it('folds the shapes inside a shape under it: each row says what it is listed under and how many it holds', () => {
    const inner = readFactory(withInside())
    const record = simulate(inner, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    const rows = shapeRows(record, inner, 'waited', true)
    expect(Object.fromEntries(rows.map((row) => [row.id, [row.under, row.holds]]))).toEqual({
      tickets: [null, 0],
      agent: [null, 2],
      'agent/plan': ['agent', 0],
      'agent/tool': ['agent', 0],
      merged: [null, 0],
    })
    // Folded, the two inner rows are off the screen; unfolded, they follow their shape as they are listed.
    expect(ids(unfoldedRows(rows, new Set())).sort()).toEqual(['agent', 'merged', 'tickets'])
    expect(ids(unfoldedRows(rows, new Set(['agent'])))).toEqual(ids(rows))
    // Unfolding a row that holds nothing, or one that is not there, shows nothing more.
    expect(ids(unfoldedRows(rows, new Set(['merged', 'nowhere']))).sort()).toEqual(['agent', 'merged', 'tickets'])
    // What must be unfolded for a row to be on the screen.
    expect(rowsAbove(rows, 'agent/tool')).toEqual(['agent'])
    expect(rowsAbove(rows, 'agent')).toEqual([])
    expect(rowsAbove(rows, 'nowhere')).toEqual([])
  })

  it('folds a diagram inside a diagram inside a shape under each in turn', () => {
    const deep = readFactory(
      factoryDoc(
        [
          { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, inside: 'tools' },
          { id: 'merged', label: 'Merged', by: 'system' },
        ],
        [
          { id: 'toAgent', from: 'tickets', to: 'agent' },
          { id: 'toMerged', from: 'agent', to: 'merged' },
        ],
        {
          tools: { shapes: [{ id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 600, inside: 'steps' }], connectors: [] },
          steps: { shapes: [{ id: 'step', label: 'Step', by: 'code', workers: 1, takes: 60 }], connectors: [] },
        },
      ),
    )
    const rows = shapeRows(simulate(deep, scenario({ load: 'stream', clock: { lasts: DAY } })), deep, 'name', false)
    expect(ids(rows)).toEqual(['agent', 'agent/tool', 'agent/tool/step', 'merged', 'tickets'])
    expect(rows.map((row) => row.holds)).toEqual([2, 1, 0, 0, 0])
    expect(rows.find((row) => row.id === 'agent/tool/step')?.inside).toBe('inside Tool call')
    expect(rowsAbove(rows, 'agent/tool/step')).toEqual(['agent/tool', 'agent'])
    // An inner row is on the screen only while every row above it is unfolded.
    expect(ids(unfoldedRows(rows, new Set(['agent/tool'])))).toEqual(['agent', 'merged', 'tickets'])
    expect(ids(unfoldedRows(rows, new Set(['agent'])))).toEqual(['agent', 'agent/tool', 'merged', 'tickets'])
    expect(ids(unfoldedRows(rows, new Set(['agent', 'agent/tool'])))).toEqual(ids(rows))
  })

  it('has no row for a shape that takes no part, and a row of zeros for one the record does not know', () => {
    const inner = readFactory(withInside())
    expect(inner.stations.get('zone')?.role).toBe('none')
    const record = simulate(inner, scenario({ load: 'stream', clock: { lasts: DAY } }))
    // A shape drawn after the run was made: the table lists it at once, beside the last run's numbers, while the
    // next run is worked out. The record is of the drawing before it and does not know the shape.
    const drawnSince = readFactory(
      withInside({ shapes: [{ id: 'audit', label: 'Audit', by: 'code', workers: 1, takes: 60 }], connectors: [{ id: 'toAudit', from: 'merged', to: 'audit' }] }),
    )
    expect(drawnSince.stations.get('audit')?.role).not.toBe('none')
    expect(record.stations.audit).toBeUndefined()
    const rows = shapeRows(record, drawnSince, 'waited', true)
    expect(ids(rows)).not.toContain('zone')
    expect(ids(rows).sort()).toEqual(['agent', 'agent/plan', 'agent/tool', 'audit', 'merged', 'tickets'])
    const audit = rows.find((row) => row.id === 'audit')
    expect(audit?.cells).toEqual({
      arrived: '0',
      finished: '0',
      longestLine: '0',
      longestWait: formatSpan(0),
      waited: formatSpan(0),
      waitedClosed: formatSpan(0),
      busy: '–',
      cost: formatMoney(0),
      caught: '0',
    })
    expect(audit?.ended).toEqual([])
    expect(audit?.endedSay).toBe('nothing ended here')
    // The shapes the record knows keep its numbers.
    for (const row of rows) if (row.id !== 'audit') expect(row.cells.arrived, row.id).toBe(formatCount(record.stations[row.id].arrived))
    expect(rows.find((row) => row.id === 'agent')?.arrived).toBeGreaterThan(0)
  })

  it('the reader of a week of the reviewer line counts the started work as the run does', () => {
    expect(readRun(run, graph).totals().started).toBe(run.totals.started)
  })

  itByTheClock('is made in a few milliseconds for a week of the reviewer line, and reads nothing but the totals', () => {
    const started = performance.now()
    for (let i = 0; i < 50; i++) shapeRows(run, graph, 'waited', true)
    expect((performance.now() - started) / 50).toBeLessThan(5)
  })
})

describe('the row where work stopped moving (3.8)', () => {
  const inner = readFactory(withInside())
  const record = simulate(inner, scenario({ load: 'stream', clock: { lasts: DAY } }))

  it('leads the table whatever the column, and is the only one marked', () => {
    for (const [column, descending] of [['waited', true], ['name', false], ['arrived', false]] as const) {
      const plain = shapeRows(record, inner, column, descending)
      const rows = shapeRows(record, inner, column, descending, 'merged')
      expect(rows[0].id).toBe('merged')
      expect(rows.filter((row) => row.stopped).map((row) => row.id)).toEqual(['merged'])
      // The other rows keep their order.
      expect(ids(rows).slice(1)).toEqual(ids(plain).filter((id) => id !== 'merged'))
      expect(plain.some((row) => row.stopped)).toBe(false)
    }
  })

  it('inside another shape: the outer shape leads the table, and the row leads the rows inside it', () => {
    const rows = shapeRows(record, inner, 'name', false, 'agent/tool')
    // By name "Plan" comes before "Tool call", and "Coding agent" first anyway: by cost, the largest first, it would not.
    expect(ids(rows).slice(0, 3)).toEqual(['agent', 'agent/tool', 'agent/plan'])
    expect(rows.filter((row) => row.stopped).map((row) => row.id)).toEqual(['agent/tool'])
    const last = shapeRows(record, inner, 'name', true, 'agent/tool')
    expect(ids(last).slice(0, 3)).toEqual(['agent', 'agent/tool', 'agent/plan'])
    expect(ids(shapeRows(record, inner, 'name', true))[0]).not.toBe('agent')
  })

  it('changes nothing for a shape that is gone or takes no part', () => {
    const plain = ids(shapeRows(record, inner, 'waited', true))
    expect(ids(shapeRows(record, inner, 'waited', true, 'nowhere'))).toEqual(plain)
    expect(ids(shapeRows(record, inner, 'waited', true, 'zone'))).toEqual(plain)
    expect(ids(shapeRows(record, inner, 'waited', true, null))).toEqual(plain)
  })
})

describe('the line "was" under a row, while two runs are compared (10.4)', () => {
  const doc = lineWithReviewer()
  const second: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2 } }]
  const staged = runOf(doc, {}, second)
  const other = runOf(doc)

  it('has the other run\'s numbers in the same columns, and its own split of outcomes', () => {
    const rows = shapeRows(staged.run, staged.graph, 'waited', true, null, other.run.stations)
    expect(ids(rows).sort()).toEqual(['agent', 'merged', 'model', 'reviewer', 'tickets'])
    for (const row of rows) {
      const was = other.run.stations[row.id]
      expect(row.was?.cells, row.id).toEqual({
        arrived: formatCount(was.arrived),
        finished: formatCount(was.finished),
        longestLine: formatCount(was.longestLine),
        longestWait: formatSpan(was.longestWait),
        waited: formatSpan(was.waited),
        waitedClosed: formatSpan(was.waitedClosed),
        busy: was.busy === null ? '–' : formatShare(was.busy),
        cost: formatMoney(was.cost),
        caught: formatCount(was.caught),
      })
      expect(Object.fromEntries((row.was?.ended ?? []).map((end) => [end.outcome, end.count])), row.id).toEqual(Object.fromEntries(Object.entries(was.outcomes).filter(([, n]) => n > 0)))
      // The row itself is still the run on the stage.
      expect(row.cells.waited, row.id).toBe(formatSpan(staged.run.stations[row.id].waited))
    }
    // A second reviewer: the line at the reviewer is shorter than it was.
    expect(staged.run.stations.reviewer.waited).toBeLessThan(other.run.stations.reviewer.waited)
  })

  it('is sorted by the run on the stage, not by the run it is compared with', () => {
    const plain = ids(shapeRows(staged.run, staged.graph, 'waited', true))
    expect(ids(shapeRows(staged.run, staged.graph, 'waited', true, null, other.run.stations))).toEqual(plain)
  })

  it('has a line of zeros where the other run does not know the shape, and none when nothing is compared', () => {
    const rows = shapeRows(staged.run, staged.graph, 'waited', true, null, {})
    for (const row of rows) {
      expect(row.was?.cells.arrived, row.id).toBe('0')
      expect(row.was?.ended, row.id).toEqual([])
      expect(row.was?.endedSay, row.id).toBe('nothing ended here')
    }
    for (const row of shapeRows(staged.run, staged.graph, 'waited', true, null, null)) expect(row.was, row.id).toBeUndefined()
  })

  it('compared with a kept run from before the two newest fields, as the product reads an old file: nothing closed, nothing caught', () => {
    // What a build before the first revision kept of the other run, through the reader of old files (3.4).
    const kept = readSummary(fileFromBefore(other.run))
    // It was read as a record of then: made version 2, and not to be worked out again, so what was kept of it is
    // all the table has to compare with (`comparing.summary.stations`).
    expect(kept.version).toBe(2)
    expect(other.run.basis).not.toBe('')
    expect(kept.basis).toBe('')
    const rows = shapeRows(staged.run, staged.graph, 'waited', true, null, kept.stations)
    expect(ids(rows).sort()).toEqual(['agent', 'merged', 'model', 'reviewer', 'tickets'])
    for (const row of rows) {
      const then = other.run.stations[row.id]
      expect(row.was?.cells, row.id).toEqual({
        arrived: formatCount(then.arrived),
        finished: formatCount(then.finished),
        longestLine: formatCount(then.longestLine),
        longestWait: formatSpan(then.longestWait),
        waited: formatSpan(then.waited),
        waitedClosed: formatSpan(0),
        busy: then.busy === null ? '–' : formatShare(then.busy),
        cost: formatMoney(then.cost),
        caught: '0',
      })
      expect(Object.fromEntries((row.was?.ended ?? []).map((end) => [end.outcome, end.count])), row.id).toEqual(Object.fromEntries(Object.entries(then.outcomes).filter(([, n]) => n > 0)))
      // The row itself is the run on the stage, with what a record tells apart today.
      expect(row.waitedClosed, row.id).toBe(staged.run.stations[row.id].waitedClosed)
      expect(row.caught, row.id).toBe(staged.run.stations[row.id].caught)
    }
    // The reviewer keeps office hours: today's record of that run says how much of the waiting fell outside
    // them, and a record of then could not.
    expect(other.run.stations.reviewer.waitedClosed).toBeGreaterThan(0)
  })
})

describe('on the examples as they ship (16, checks 16 and 20)', () => {
  it('the reference: sorted by "Waited", the first row is the shape "Waits most" names', () => {
    const doc = example('agent-platform-2027')
    const graph = readFactory(doc)
    // No shape of the reference has a diagram inside: every row is on the screen, and none is listed under another.
    const scenarios = scenariosOf(doc)
    // "Month-end close", the scenario that lists forty; before it is drawn, the first that lists more than one.
    const forty = scenarios.find((one) => one.name === 'Month-end close') ?? scenarios.find((one) => listed(one) > 1)
    expect(forty).toBeDefined()
    if (!forty) return
    const run = simulate(graph, forty, { part: 'load' })
    const rows = shapeRows(run, graph, FIRST_COLUMN, true)
    expect(rows.every((row) => row.under === null && row.holds === 0)).toBe(true)
    expect(unfoldedRows(rows, new Set())).toEqual(rows)
    let takePart = 0
    for (const station of graph.stations.values()) if (station.role !== 'none') takePart++
    expect(rows).toHaveLength(takePart)
    expect(run.totals.bottleneck).not.toBeNull()
    expect(rows[0].id).toBe(run.totals.bottleneck)
    for (const row of rows) expect(row.waited, row.id).toBe(run.stations[row.id]?.waited ?? 0)
  })

  it('a slower model changes no luck: CI pipeline has in its row what it has in its "was", but for what the slower run did not get to', () => {
    const doc = example('ticket-to-pull-request')
    const graph = readFactory(doc)
    const ticket = scenariosOf(doc).find((one) => one.name === 'A ticket becomes a merged pull request')
    const slower = ticket?.whatIfs?.find((whatIf) => whatIf.name === 'A slower model')
    expect(slower).toBeDefined()
    if (!ticket || !slower) return
    const was = simulate(graph, ticket, { part: 'load' })
    const run = simulate(graph, ticket, { part: 'load', extra: { changes: slower.changes } })
    const ci = [...graph.stations.values()].find((station) => station.label === 'CI pipeline')
    expect(ci).toBeDefined()
    if (!ci) return
    const row = shapeRows(run, graph, 'waited', true, null, was.stations).find((one) => one.id === ci.id)
    expect(row?.was).toBeDefined()
    if (!row?.was) return
    // The line "was" is the other run's own: its arrivals and its split.
    expect(row.was.cells.arrived).toBe(formatCount(was.stations[ci.id].arrived))
    expect(Object.fromEntries(row.was.ended.map((end) => [end.outcome, end.count]))).toEqual(Object.fromEntries(Object.entries(was.stations[ci.id].outcomes).filter(([, n]) => n > 0)))
    // The slower run got to no more than the other did before the week ended: never more in the row than in its "was".
    expect(row.arrived).toBeLessThanOrEqual(was.stations[ci.id].arrived)
    for (const end of row.ended) expect(end.count, end.outcome).toBeLessThanOrEqual(was.stations[ci.id].outcomes[end.outcome] ?? 0)
  })
})
