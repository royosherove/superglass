import { describe, expect, it } from 'vitest'
import { outcomeTone, scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, Seconds, StationId } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { readFactory, readRun, simulate } from '../engine'
import type { CaseSummary, FactoryGraph, RunReader, SimulateOptions, Station } from '../engine'
import { recordEnd } from '../engine/measures'
import { batchWithInbox, doorway, lineWithReviewer, splitAndJoin, ticketToPr } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import { findingsOf } from '../findings'
import { lensBadgeOn } from '../lenses/badge'
import { formatClock, formatCount, formatMoney, formatSpan, formatTokens, kindName, outcomeWords } from '../words'
import {
  cells,
  findRow,
  GONE_TITLE,
  HELD,
  JOINED,
  listRows,
  logOf,
  LOOK_ORDER,
  LOOKS,
  opensAtFirst,
  ownFindingsOf,
  placeOf,
  problemsOf,
  problemsOfRun,
  rowAt,
  rowAtPlace,
  rowIdOf,
  sayRow,
  sayRun,
  sayShape,
  sayWork,
  tookOf,
  traceOf,
  traceText,
  visitsAt,
  waitsForAnswerSince,
  workedOnUpTo,
  workOf,
  workRowId,
} from './index'
import type { LogLine, SayContext, Trace, TraceRow } from './index'
import { sayRow as sayRowOfSay } from './say'
import { listRows as listRowsOfTrace, rowAt as rowAtOfTrace, traceOf as traceOfTrace } from './trace'

/**
 * The contract of Observe's pure half (docs/design/ai-factory-spec.md, 11.5): the names and the signatures
 * other modules call, and what each says, on records the product's engine makes from its own fixtures
 * (src/factory/engine/testcases.ts; 15.3). A sentence is held to the figures of the row, the piece of work or
 * the totals it is said of, so those tests do not move when the engine's rules of chance do (14.2).
 *
 * The figures themselves are pinned once (14.2, the second pass, 23 November 2026, after the engine's last
 * change of what a run comes to): the same sentences as snapshots, at the end of this file on the fixtures and
 * on the reference's "Month-end close", and in their own tests for the two small factories whose every time is
 * written there (a timer; a read and a write). Nowhere else in this file is a number of a run written.
 */

/** The signatures: an export that takes or gives anything else does not compile. */
const trace: (run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number, opts?: { fold?: boolean }) => Trace = traceOf
const rows: (trace: Trace, open: (row: TraceRow) => boolean) => TraceRow[] = listRows
const at: (trace: Trace, time: Seconds) => TraceRow | null = rowAt
const wrong: (trace: Trace, run: FactoryRun) => TraceRow[] = problemsOf
const row: (row: TraceRow, ctx: SayContext, at?: Seconds) => string = sayRow
const work: (c: CaseSummary, ctx: SayContext) => string = sayWork
const whole: (run: FactoryRun, graph: FactoryGraph) => string = sayRun
const log: (run: FactoryRun, reader: RunReader, station: StationId) => LogLine[] = logOf
const text: (run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number | null) => string = traceText

/* ------------------------------------------------------------------ the fixtures */

interface Made {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
  cases: readonly CaseSummary[]
  ctx: SayContext
}

function make(spec: CaseSpec, how: Parameters<typeof scenario>[0], opts?: SimulateOptions, concepts: Record<string, string> = {}): Made {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  // What a shape is, where a test needs it (a store of the family Context, 2.7): the kit's shapes are made of no concept.
  for (const [id, concept] of Object.entries(concepts)) doc.nodes[id].concept = concept
  const graph = readFactory(doc)
  const run = simulate(graph, scenario(how), opts)
  const reader = readRun(run, graph)
  const cases = reader.cases()
  const names = new Map(cases.map((one) => [one.case, one.name]))
  return { doc, graph, run, reader, cases, ctx: { doc, run, graph, workName: (caseId) => names.get(caseId) ?? 'A piece of work' } }
}

const FIXTURES: Record<string, { spec: () => CaseSpec; lasts: Seconds }> = {
  'a line with a reviewer': { spec: lineWithReviewer, lasts: 2 * DAY },
  'a batch with a call into an inbox': { spec: batchWithInbox, lasts: DAY },
  'a split and a join': { spec: splitAndJoin, lasts: 4 * HOUR },
  'a doorway': { spec: doorway, lasts: 4 * HOUR },
}

const made = new Map<string, Made>()
/** The load of a fixture: a stream for its time. Made once. */
function load(name: string): Made {
  let one = made.get(name)
  if (!one) made.set(name, (one = make(FIXTURES[name].spec(), { load: 'stream', clock: { lasts: FIXTURES[name].lasts } })))
  return one
}
/** The lead of a fixture: the one piece of work the scenario follows. */
function lead(name: string): Made {
  let one = made.get(`${name}, the lead`)
  if (!one) made.set(`${name}, the lead`, (one = make(FIXTURES[name].spec(), { load: 'stream', clock: { lasts: FIXTURES[name].lasts } }, { part: 'lead' })))
  return one
}
const NAMES = Object.keys(FIXTURES)

/**
 * The ticket fixture with its agent and its computers called what the shipped examples call them (the shape
 * that lends is named in the plural there), as a stream of four hours. Made once.
 */
function namedTicket(): Made {
  let one = made.get('the ticket fixture, named')
  if (!one) {
    const ticket = ticketToPr()
    const named: CaseSpec = { ...ticket, shapes: ticket.shapes.map((shape) => (shape.id === 'computers' ? { ...shape, label: 'Cloud computers' } : shape.id === 'agent' ? { ...shape, label: 'Coding agent' } : shape)) }
    made.set('the ticket fixture, named', (one = make(named, { load: 'stream', clock: { lasts: 4 * HOUR } })))
  }
  return one
}

const capitalized = (said: string): string => (said.length > 0 ? said[0].toUpperCase() + said.slice(1) : said)
const withArticle = (noun: string): string => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`
const labelOf = (graph: FactoryGraph, id: StationId): string => graph.stations.get(id)?.label ?? ''
/** Money and tokens as a sentence lists them, nothing for none. */
const money = (cost: number): string[] => (cost > 0 && formatMoney(cost) !== '$0' ? [formatMoney(cost)] : [])
const tokens = (count: number): string[] => (count >= 0.5 ? [`${formatTokens(count, { short: true })} ${Math.round(count) === 1 ? 'token' : 'tokens'}`] : [])
/** How a piece of work ended, as a sentence says it. */
const ended = (c: CaseSummary): string => (c.fate === 'open' ? 'still open' : c.fate === 'failed' ? (outcomeTone(c.outcome) === 'bad' ? outcomeWords(c.outcome) : 'failed') : c.fate)
const bad = (outcome: string | undefined): boolean => outcome !== undefined && (outcomeTone(outcome) === 'bad' || outcomeTone(outcome) === 'warn')
const everything = (): boolean => true

/** Every trace of a fixture, with the piece of work it is of. */
function traces(one: Made, fold = true): Array<{ c: CaseSummary; trace: Trace }> {
  return one.cases.map((c) => ({ c, trace: traceOf(one.run, one.graph, one.reader, c.case, { fold }) }))
}

/**
 * A piece of work as a sentence about a row calls it: what the list of all work calls it (4.2), its label as it
 * was written, else the kind it ended as and its number, written as the kind is ("pull request 27").
 */
function inSentence(one: Made, c: CaseSummary): string {
  const labelled = one.run.items.find((item) => item.id === c.case)?.label?.trim()
  return labelled ? c.name : `${kindName(one.doc, c.endedAs)} ${c.number}`
}

/* ------------------------------------------------------------------ the names */

describe('Observe, the pure half: the names other modules call', () => {
  const one = load('a line with a reviewer')

  it('has one reader of a trace and one writer of a visit: the ones of trace.ts and say.ts', () => {
    expect(traceOf).toBe(traceOfTrace)
    expect(listRows).toBe(listRowsOfTrace)
    expect(rowAt).toBe(rowAtOfTrace)
    expect(sayRow).toBe(sayRowOfSay)
    expect(typeof row).toBe('function')
  })

  it('reads the rows of a piece of work, lists the open ones and finds the one a moment falls in', () => {
    const first = one.cases[0]
    expect(first).toBeDefined()
    const read = trace(one.run, one.graph, one.reader, first.case)
    const listed = rows(read, everything)
    expect(listed.length).toBeGreaterThan(1)
    expect(listed.length).toBe(read.rows.size)
    expect(rows(read, opensAtFirst(read))[0].id).toBe(workRowId(first.case))
    const found = at(read, listed[1].start)
    expect(found !== null && read.rows.has(found.id)).toBe(true)
    for (const listedRow of listed) {
      expect(findRow(read, listedRow.id)).toBe(listedRow)
      const place = placeOf(read, listedRow.id)
      expect(place === null ? null : rowAtPlace(read, place)?.id).toBe(listedRow.id)
    }
    for (const span of one.reader.caseOf(first.case).spans) {
      const id = rowIdOf(span, one.graph)
      expect(id === null ? span.kind : findRow(read, id)?.spans.includes(span.id)).toBe(id === null ? 'move' : true)
    }
  })

  it('answers the others with words and with lines', () => {
    expect(whole(one.run, one.graph)).toMatch(/^\S.*\.$/)
    expect(work(one.cases[0], one.ctx)).toMatch(/^Entered .*\.$/)
    expect(log(one.run, one.reader, 'agent').length).toBeGreaterThan(0)
    expect(text(one.run, one.graph, one.reader, null)).toContain('\nWork\n')
    expect(text(one.run, one.graph, one.reader, one.cases[0].case)).toContain('\nTrace\n')
    for (const found of wrong(trace(one.run, one.graph, one.reader, one.cases[0].case), one.run)) expect(found.id).not.toBe(workRowId(one.cases[0].case))
  })

  it('the forms the first wave calls still answer, beside the specification’s', () => {
    const rowsOfWork = workOf(one.run, one.graph, one.doc)
    expect(rowsOfWork).toHaveLength(one.cases.length)
    // sayRun given the view's own context; sayWork given a row of the view's own list; traceText given its sentences and rows.
    expect(sayRun(one.run, one.ctx)).toBe(sayRun(one.run, one.graph))
    expect(sayWork(rowsOfWork[0], one.ctx)).toBe(sayWork(one.cases[0], one.ctx))
    const handed = traceText({ run: 'The run.', findings: ['One thing.'], rows: rowsOfWork.slice(0, 2) })
    expect(handed.split('\n')).toEqual(['The run.', '', 'Worth a look', '- One thing.', '', 'Work', expect.stringMatching(/^- /), expect.stringMatching(/^- /), ''])
    // What the folder has for the view beside 11.5: the looks, the list and the view's own findings, the shape's words and the cells.
    expect(LOOK_ORDER.every((look) => LOOKS[look].id === look)).toBe(true)
    expect(Array.isArray(ownFindingsOf(one.run, one.graph, one.reader, { doc: one.doc }))).toBe(true)
    expect(problemsOfRun(one.run, one.graph)).toEqual(problemsOfRun(one.run, one.graph, undefined))
    expect(sayShape(one.graph.stations.get('reviewer') as never, one.ctx)).toContain('in office hours')
    expect(cells.cost(0)).toBe('–')
    expect(HELD.timer).toBe('for a timer')
    expect(tookOf(visitsAt(one.run, one.graph, 'agent'))).not.toBeNull()
  })
})

/* ------------------------------------------------------------------ sayRun */

describe('sayRun(run, graph): the run in a sentence (11.4)', () => {
  it.each(NAMES)('%s, the load: how many, how they ended, what it cost, as the totals have it', (name) => {
    const { run, graph, ctx } = load(name)
    const totals = run.totals
    expect(totals.started).toBeGreaterThan(1)
    const how = [
      totals.done > 0 ? `${formatCount(totals.done)} done` : 'none done',
      totals.failed > 0 ? `${formatCount(totals.failed)} failed` : '',
      totals.dropped > 0 ? `${formatCount(totals.dropped)} dropped` : '',
      totals.open > 0 ? `${formatCount(totals.open)} still open` : '',
    ].filter((part) => part !== '')
    const said = [`${formatCount(totals.started)} pieces of work in ${formatSpan(recordEnd(run))}: ${how.join(', ')}.`]
    if (money(totals.cost).length > 0) said.push(totals.costPerDone !== null && totals.done > 0 ? `${formatMoney(totals.cost)}, ${formatMoney(totals.costPerDone)} for each one done.` : `${formatMoney(totals.cost)}.`)
    if (totals.tokens >= 0.5) said.push(`${capitalized(tokens(totals.tokens)[0])}.`)
    expect(sayRun(run, graph)).toBe(said.join(' '))
    // Of several pieces of work the two forms say one sentence.
    expect(sayRun(run, ctx)).toBe(sayRun(run, graph))
  })

  it.each(NAMES)('%s, the lead: the piece of work by the name its own row has, how it ended and where, after how long, and the money', (name) => {
    const { run, graph, reader, cases, ctx } = lead(name)
    expect(run.part).toBe('lead')
    expect(cases).toHaveLength(1)
    const c = cases[0]
    expect(c.lead).toBe(true)
    const own = traceOf(run, graph, reader, c.case)
    expect(own.rows.get(own.root)?.title).toBe(c.name)
    const took = (c.ended ?? recordEnd(run)) - c.born
    expect(sayRun(run, graph)).toBe(`${[`${c.name}: ${ended(c)} at ${labelOf(graph, c.at)} after ${formatSpan(took)}`, ...money(c.cost)].join(', ')}.`)
    expect(sayRun(run, graph)).not.toMatch(/piece of work/)
    // The first wave's form goes on saying it as a count.
    expect(sayRun(run, ctx)).toMatch(/^1 piece of work, /)
  })

  it('a load in which one piece of work entered is said as that piece of work', () => {
    const one = make(lineWithReviewer(), { load: 'stream', clock: { lasts: 60 } })
    expect(one.run.part).toBe('load')
    expect(one.cases).toHaveLength(1)
    expect(sayRun(one.run, one.graph).startsWith(`${one.cases[0].name}: `)).toBe(true)
  })

  it('a tour sends nothing (2.3): its run is said as a run no work entered', () => {
    const tour = make(lineWithReviewer(), { steps: [{ id: 't1', hops: [], say: 'This is the line.' }] }, { part: 'lead' })
    expect(tour.cases).toHaveLength(0)
    expect(tour.run.totals.started).toBe(0)
    expect(sayRun(tour.run, tour.graph)).toBe(recordEnd(tour.run) > 0 ? `No work entered in ${formatSpan(recordEnd(tour.run))}.` : 'No work entered.')
    expect(traceText(tour.run, tour.graph, tour.reader, null)).toBe(`${sayRun(tour.run, tour.graph)}\n`)
  })
})

/* ------------------------------------------------------------------ sayWork */

describe('sayWork(c, ctx): one piece of work of the engine’s list in a sentence', () => {
  it.each(NAMES)('%s: where it entered and as what, how it ended and where, after how long, and what it ended as when that changed', (name) => {
    const one = load(name)
    const rowsOfWork = new Map(workOf(one.run, one.graph, one.doc).map((workRow) => [workRow.case, workRow]))
    expect(one.cases.length).toBeGreaterThan(5)
    for (const c of one.cases) {
      const inside = (id: StationId): string => {
        const parent = one.graph.stations.get(id)?.parent
        return parent ? `${labelOf(one.graph, id)}, inside ${labelOf(one.graph, parent)},` : labelOf(one.graph, id)
      }
      const entered = `Entered ${formatClock(one.run, c.born)} as ${withArticle(kindName(one.doc, c.kind))} at ${inside(c.source).replace(/,$/, '')}.`
      const took = (c.ended ?? recordEnd(one.run)) - c.born
      const became = c.endedAs !== c.kind ? `, as ${withArticle(kindName(one.doc, c.endedAs))}` : ''
      expect(sayWork(c, one.ctx)).toBe(`${entered} ${capitalized(ended(c))} at ${inside(c.at)}${took > 0 ? ` after ${formatSpan(took)}` : ' at once'}${became}.`)
      // The list of the first wave says the same of the same piece of work.
      const workRow = rowsOfWork.get(c.case)
      expect(workRow).toBeDefined()
      if (workRow) expect(sayWork(workRow, one.ctx)).toBe(sayWork(c, one.ctx))
    }
  })
})

/* ------------------------------------------------------------------ the rows, and sayRow's table */

describe('the rows of a piece of work on the fixtures', () => {
  it.each(NAMES)('%s: the piece of work’s own row is titled as the list of all work names it', (name) => {
    const one = load(name)
    for (const { c, trace: read } of traces(one)) {
      const own = read.rows.get(read.root)
      expect(own?.title).toBe(c.name)
      expect(own?.name).toBe(c.name)
    }
  })

  it('a named piece of work is titled by its label, in the list and on its own row', () => {
    const named = make(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, label: 'Acme, March close' }] })
    const c = named.cases[0]
    expect(c.name).toBe('Acme, March close')
    const read = traceOf(named.run, named.graph, named.reader, c.case)
    expect(read.rows.get(read.root)?.title).toBe('Acme, March close')
    expect(sayRun(named.run, named.graph).startsWith('Acme, March close: ')).toBe(true)
    expect(logOf(named.run, named.reader, 'agent', named.graph)[0].work).toBe('Acme, March close')
  })

  it('a piece of work whose name ends with a mark of its own keeps it: what is said of it begins a sentence', () => {
    // Seen by the tab's engineer on the reference ("What people see, what the agents did"): "…the Acme close?: done at …".
    const asked = make(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, label: 'Where are we on the Acme close?' }] })
    const c = asked.cases[0]
    const took = formatSpan((c.ended ?? recordEnd(asked.run)) - c.born)
    expect(sayRun(asked.run, asked.graph)).toBe(`${[`Where are we on the Acme close? ${capitalized(ended(c))} at ${labelOf(asked.graph, c.at)} after ${took}`, ...money(c.cost)].join(', ')}.`)
    const read = traceOf(asked.run, asked.graph, asked.reader, c.case)
    expect(sayRow(read.rows.get(read.root) as TraceRow, { ...asked.ctx, trace: read })).toBe(`${[`Where are we on the Acme close? ${capitalized(ended(c))} after ${took}`, ...money(c.cost), ...tokens(c.tokens)].join(', ')}.`)
    expect(sayRun(asked.run, asked.graph)).not.toContain('?:')
  })

  it('a row whose shape the drawing has lost is titled by what the run says it was called, else as a shape that is gone', () => {
    const one = lead('a line with a reviewer')
    const spec = lineWithReviewer()
    const later = readFactory(factoryDoc(spec.shapes.filter((shape) => shape.id !== 'reviewer'), spec.connectors.filter((connector) => connector.from !== 'reviewer' && connector.to !== 'reviewer')))
    expect(one.run.names.reviewer).toBe('Reviewer')
    const stale = traceOf(one.run, later, readRun(one.run, later), one.cases[0].case)
    const lost = [...stale.rows.values()].find((staleRow) => staleRow.station === 'reviewer')
    expect(lost?.title).toBe('Reviewer')
    expect(sayRow(lost as TraceRow, { ...one.ctx, graph: later })).toMatch(/^Reviewer worked on /)
    // A run that does not say what its shapes were called (a run kept before runs had names).
    const nameless: FactoryRun = { ...one.run, names: {} }
    const old = traceOf(nameless, later, readRun(nameless, later), one.cases[0].case)
    expect([...old.rows.values()].find((oldRow) => oldRow.station === 'reviewer')?.title).toBe(GONE_TITLE)
  })
})

describe('sayRow: every row of 11.5’s table, said of a real row of that kind', () => {
  /** How many rows of each kind of the table were said: the test at the end holds that none was left out. */
  const seen: Record<string, number> = {}
  const count = (kind: string): void => {
    seen[kind] = (seen[kind] ?? 0) + 1
  }
  /** The four fixtures, and the ticket fixture with its agent and its computers called what the shipped examples call them. */
  const all = [...NAMES.map((name) => load(name)), namedTicket()]

  it('a visit that ended, a visit with a wait, a visit that was held, a stay inside a shape, a unit in use', () => {
    for (const one of all) {
      for (const { c, trace: read } of traces(one)) {
        for (const visit of listRows(read, everything)) {
          const say = sayRow(visit, { ...one.ctx, trace: read })
          const kinds = new Set(visit.segments.map((segment) => (segment.kind === 'out' ? 'work' : segment.kind)))
          const length = (kind: 'wait' | 'hold' | 'work'): Seconds => visit.segments.filter((segment) => (segment.kind === 'out' ? 'work' : segment.kind) === kind).reduce((sum, segment) => sum + (segment.end - segment.start), 0)
          const name = inSentence(one, c)
          // What a visit did once its work began: the time it was worked on, which is
          // the card's figure at its last moment, and apart from it the time it only kept its place for an answer.
          const workedOn = workedOnUpTo(visit, read, visit.end)
          const waitedThere = formatSpan(length('work') - workedOn) !== formatSpan(0)
          const did = (it: string): string =>
            waitedThere ? `worked on ${it} for ${formatSpan(workedOn)} and waited ${formatSpan(length('work') - workedOn)} for an answer` : `worked on ${it} for ${formatSpan(length('work'))}`
          if (visit.type === 'uses') {
            // A unit that is still in use where the record ends is said as it stands there.
            if (!(visit.end < recordEnd(one.run))) continue
            // 11.5: "Coding agent had a Cloud computer for 16 min: $0.13.": one unit of the shape, though the shape is called "Cloud computers".
            expect(visit.title).toBe('Cloud computers')
            expect(read.rows.get(visit.parent ?? '')?.title).toBe('Coding agent')
            expect(say).toBe(`Coding agent had a Cloud computer for ${formatSpan(visit.end - visit.start)}${money(visit.cost).length > 0 ? `: ${money(visit.cost)[0]}` : ''}.`)
            // And as it stood half-way through.
            const half = (visit.end - visit.start) / 2
            if (half > 0) expect(sayRow(visit, { ...one.ctx, trace: read }, visit.start + half)).toBe(`Coding agent has a Cloud computer: ${formatSpan(half)} so far.`)
            count('a unit in use')
          } else if (visit.type === 'inside' && visit.outcome !== undefined && kinds.size === 1 && kinds.has('work')) {
            let under = 0
            for (const todo = [...visit.children]; todo.length > 0; under++) todo.push(...(read.rows.get(todo.pop() as string)?.children ?? []))
            expect(say).toBe(`${capitalized(visit.title)} had ${name} for ${formatSpan(visit.end - visit.start)}, in ${formatCount(under)} ${under === 1 ? 'row' : 'rows'}: ${outcomeWords(visit.outcome)}.`)
            count('a stay inside a shape')
          } else if (visit.type !== 'visit' || visit.call || visit.outcome === undefined || !(length('work') > 0)) {
            continue
          } else if (kinds.size === 1) {
            expect(say).toBe(`${capitalized(visit.title)} ${did(name)}: ${outcomeWords(visit.outcome)}.`)
            count(waitedThere ? 'a visit that waited for an answer' : 'a visit that ended')
          } else if (kinds.size === 2 && kinds.has('wait') && visit.segments[0].kind === 'wait') {
            expect(say).toBe(`${capitalized(name)} stood in line at ${visit.title} for ${formatSpan(length('wait'))}, then ${visit.title} ${did('it')}: ${outcomeWords(visit.outcome)}.`)
            count('a visit with a wait')
          }
        }
      }
    }
    expect(seen['a visit that ended']).toBeGreaterThan(10)
    expect(seen['a visit that waited for an answer']).toBeGreaterThan(0)
    expect(seen['a visit with a wait']).toBeGreaterThan(10)
    expect(seen['a stay inside a shape']).toBeGreaterThan(10)
    expect(seen['a unit in use']).toBeGreaterThan(0)
  })

  it('a stay inside a shape while its work still stands in line at the doorway is said as a visit in a line is, and "has" once it is in', () => {
    let stood = 0
    for (const one of all) {
      for (const { c, trace: read } of traces(one)) {
        for (const stay of listRows(read, everything)) {
          const door = stay.segments[0]
          if (stay.type !== 'inside' || !door || door.kind !== 'wait' || !(door.end > door.start) || !(stay.end > door.end)) continue
          const ctx: SayContext = { ...one.ctx, trace: read }
          const name = inSentence(one, c)
          // In the line: the words of "A visit with a wait" while it waits (11.5: "with `at`, a row that has not ended is said as it stands then").
          const waiting = (door.start + door.end) / 2
          expect(sayRow(stay, ctx, waiting)).toBe(`${capitalized(name)} is in line at ${stay.title}: ${formatSpan(waiting - door.start)} so far.`)
          // Inside: the shape has it, since the stay began.
          const within = (door.end + stay.end) / 2
          expect(sayRow(stay, ctx, within)).toBe(`${capitalized(stay.title)} has ${name}: ${formatSpan(within - stay.start)} so far.`)
          stood++
        }
      }
    }
    expect(stood).toBeGreaterThan(0)
  })

  it('a visit that made calls is said by its own trace: another piece of work’s says nothing of it, and its own with the calls unfolded says the same', () => {
    const batch = load('a batch with a call into an inbox')
    const read = traces(batch)
    let told = 0
    read.forEach(({ c, trace: own }, k) => {
      const other = read[(k + 1) % read.length].trace
      const unfolded = traceOf(batch.run, batch.graph, batch.reader, c.case, { fold: false })
      for (const step of listRows(own, everything)) {
        if (step.type !== 'visit' || step.call || !step.segments.some((segment) => segment.kind === 'out')) continue
        for (const moment of [undefined, (step.start + step.end) / 2]) {
          // With a trace that does not hold the row: what the row's own stretches say, as with no trace at all.
          expect(sayRow(step, { ...batch.ctx, trace: other }, moment)).toBe(sayRow(step, batch.ctx, moment))
          expect(sayRow(step, { ...batch.ctx, trace: unfolded }, moment)).toBe(sayRow(step, { ...batch.ctx, trace: own }, moment))
        }
        told++
      }
    })
    expect(told).toBeGreaterThan(10)
  })

  it('held: for the other parts at a join, and for a timer at a waiting place that keeps work on purpose', () => {
    const split = load('a split and a join')
    let parts = 0
    for (const { c, trace: read } of traces(split)) {
      for (const held of listRows(read, everything)) {
        if (held.type !== 'visit' || held.segments.length !== 1 || held.segments[0].kind !== 'hold' || held.segments[0].reason !== 'parts' || !(held.end > held.start) || !(held.end < recordEnd(split.run))) continue
        // It ended as the parts agreed, or, where it became part of the one that went on, it joined the others.
        const how = held.outcome !== undefined ? outcomeWords(held.outcome) : 'joined the others'
        expect(sayRow(held, { ...split.ctx, trace: read })).toBe(`${capitalized(inSentence(split, c))} was held at ${held.title} for the other parts for ${formatSpan(held.end - held.start)}: ${how}.`)
        expect(sayRow(held, { ...split.ctx, trace: read }, (held.start + held.end) / 2)).toBe(`${capitalized(inSentence(split, c))} is held at ${held.title} for the other parts: ${formatSpan((held.end - held.start) / 2)} so far.`)
        parts++
      }
    }
    expect(parts).toBeGreaterThan(0)
    // A waiting place that keeps work for five minutes before whoever serves it may take it.
    const timed = make(
      {
        shapes: [
          { id: 'src', label: 'Requests', role: 'source', by: 'system' },
          { id: 'cool', label: 'Cooling off', role: 'wait', by: 'system', takes: 300 },
          { id: 'desk', label: 'Desk', by: 'person', takes: 60 },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'cool' },
          { id: 'e2', from: 'cool', to: 'desk' },
        ],
      },
      {},
    )
    const read = traceOf(timed.run, timed.graph, timed.reader, timed.cases[0].case)
    const kept = [...read.rows.values()].find((timedRow) => timedRow.station === 'cool')
    expect(kept?.segments.map((segment) => [segment.kind, segment.reason])).toEqual([['hold', 'timer']])
    const name = inSentence(timed, timed.cases[0])
    expect(sayRow(kept as TraceRow, { ...timed.ctx, trace: read }, 120)).toBe(`${capitalized(name)} is held at Cooling off for a timer: ${formatSpan(120 - (kept as TraceRow).start)} so far.`)
    expect(sayRow(kept as TraceRow, { ...timed.ctx, trace: read })).toBe(`${capitalized(name)} was held at Cooling off for a timer for ${formatSpan(300)}: ${outcomeWords((kept as TraceRow).outcome ?? 'done')}.`)
    // To the figure (14.2, the second pass): every time of this small factory is written above, and nothing in it is chance.
    expect([sayRow(kept as TraceRow, { ...timed.ctx, trace: read }, 120), sayRow(kept as TraceRow, { ...timed.ctx, trace: read })]).toMatchInlineSnapshot(`
      [
        "Task 1 is held at Cooling off for a timer: 2 min so far.",
        "Task 1 was held at Cooling off for a timer for 5 min: done.",
      ]
    `)
  })

  it('a visit under way: said as it stands at a moment before its end', () => {
    const one = load('a line with a reviewer')
    let said = 0
    for (const { c, trace: read } of traces(one).slice(0, 20)) {
      for (const visit of listRows(read, everything)) {
        if (visit.type !== 'visit' || visit.call || visit.segments.length === 0 || visit.segments[0].kind !== 'work' || !(visit.end > visit.start)) continue
        const first = visit.segments[0]
        const moment = (first.start + first.end) / 2
        expect(sayRow(visit, { ...one.ctx, trace: read }, moment)).toBe(`${capitalized(visit.title)} is working on ${inSentence(one, c)}: ${formatSpan(moment - first.start)} so far.`)
        said++
      }
    }
    expect(said).toBeGreaterThan(10)
  })

  it('a step that keeps its place while its ask stands in the inbox waits for an answer, as the stage card says it, and is worked on while the reviewer has the ask', () => {
    const batch = load('a batch with a call into an inbox')
    let waited = 0
    let answered = 0
    for (const { c, trace: read } of traces(batch)) {
      // The ask of this piece of work: where it stood in the inbox, and where the reviewer had it in hand.
      const stood = batch.run.spans.find((span) => span.case === c.case && span.kind === 'wait' && span.at === 'inbox' && span.end - span.start > 600)
      if (!stood) continue
      const time = (stood.start + stood.end) / 2
      const step = listRows(read, everything).find((listed) => listed.type === 'visit' && !listed.call && listed.station === 'step' && listed.start <= time && time < listed.end)
      expect(step, c.name).toBeDefined()
      if (!step) continue
      // The card's second line there is "At Explain the exceptions, waiting for an answer for …", with this figure: since the ask went out.
      expect(sayRow(step, { ...batch.ctx, trace: read }, time), c.name).toBe(`${capitalized(inSentence(batch, c))} is at Explain the exceptions, waiting for an answer: ${formatSpan(time - stood.start)} so far.`)
      expect(waitsForAnswerSince(step, read, time), c.name).not.toBeNull()
      // A row knows only the rows directly under it: with no trace at hand it is said as its own stretch has it.
      expect(sayRow(step, batch.ctx, time), c.name).toMatch(/^Explain the exceptions is working on /)
      expect(waitsForAnswerSince(step, undefined, time)).toBeNull()
      waited++
      const reading = batch.run.spans.find((span) => span.case === c.case && span.kind === 'work' && span.at === 'reviewer' && span.start >= stood.end && span.end - span.start > 10)
      if (!reading) continue
      // The reviewer has the ask in hand: something of the step is being worked on.
      const moment = (reading.start + reading.end) / 2
      expect(waitsForAnswerSince(step, read, moment), c.name).toBeNull()
      // For how long it has been worked on, from the record: its own work before the ask went out, and the reviewer's
      // since they took the ask. The time the ask stood in the inbox is not in it ("worked on for …" on the card).
      const own = batch.run.spans.find((span) => span.item === step.item && span.kind === 'work' && span.at === 'step' && span.start <= stood.start && span.end >= moment)
      const ask = batch.run.items.find((item) => item.id === stood.item)
      expect(own !== undefined && ask !== undefined, c.name).toBe(true)
      if (!own || !ask) continue
      const worked = ask.born - own.start + (moment - reading.start)
      expect(workedOnUpTo(step, read, moment), c.name).toBeCloseTo(worked, 6)
      expect(sayRow(step, { ...batch.ctx, trace: read }, moment), c.name).toBe(`Explain the exceptions is working on ${inSentence(batch, c)}: ${formatSpan(worked)} so far.`)
      // With no trace at hand: since its work began, the time in the inbox with it.
      expect(sayRow(step, batch.ctx, moment), c.name).toBe(`Explain the exceptions is working on ${inSentence(batch, c)}: ${formatSpan(moment - own.start)} so far.`)
      expect(moment - own.start - worked, c.name).toBeGreaterThan(600)
      answered++
    }
    expect(waited).toBeGreaterThan(5)
    // Few asks are answered inside the day: the reviewer keeps office hours.
    expect(answered).toBeGreaterThan(0)
    // Before any call is out a step is working, with the trace at hand as without it.
    const first = traces(batch).flatMap(({ trace: read }) => listRows(read, everything).filter((listed) => listed.type === 'visit' && !listed.call && listed.station === 'step' && listed.segments[0]?.kind === 'work').map((listed) => ({ listed, read })))[0]
    expect(first).toBeDefined()
    const early = (first.listed.segments[0].start + first.listed.segments[0].end) / 2
    expect(waitsForAnswerSince(first.listed, first.read, early)).toBeNull()
    expect(sayRow(first.listed, { ...batch.ctx, trace: first.read }, early)).toMatch(/^Explain the exceptions is working on /)
  })

  it('a call, and a fold of the calls one visit made to one shape', () => {
    const one = load('a line with a reviewer')
    let calls = 0
    let folds = 0
    for (const c of one.cases.slice(0, 20)) {
      const unfolded = traceOf(one.run, one.graph, one.reader, c.case, { fold: false })
      for (const call of listRows(unfolded, everything)) {
        if (!call.call || call.type !== 'visit' || call.outcome === undefined || bad(call.outcome)) continue
        const caller = unfolded.rows.get(call.parent ?? '')
        if (!caller || caller.call) continue
        const took = call.end - call.start
        expect(sayRow(call, { ...one.ctx, trace: unfolded })).toBe(`${capitalized(caller.title)} called ${call.title}: ${[took > 0 ? formatSpan(took) : 'at once', ...tokens(call.tokensAll), ...money(call.costAll)].join(', ')}.`)
        calls++
      }
      const folded = traceOf(one.run, one.graph, one.reader, c.case)
      for (const fold of listRows(folded, everything)) {
        if (fold.type !== 'fold') continue
        const caller = folded.rows.get(fold.parent ?? '')
        if (!caller || caller.call) continue
        expect(Object.keys(fold.outcomes ?? {}).some(bad)).toBe(false)
        const sum = fold.segments.reduce((total, segment) => total + (segment.end - segment.start), 0)
        const times = fold.count === 2 ? 'twice' : `${formatCount(fold.count ?? 0)} times`
        expect(sayRow(fold, { ...one.ctx, trace: folded })).toBe(`${capitalized(caller.title)} called ${fold.title} ${times}: ${[`${formatSpan(sum)} in all`, ...money(fold.costAll)].join(', ')}.`)
        // Folded and unfolded, the same calls: the fold stands for every call it was made of.
        expect(findRow(folded, `v${fold.item}:${fold.station}:1`) === fold || fold.count === undefined || fold.count >= 3).toBe(true)
        folds++
      }
    }
    expect(calls).toBeGreaterThan(10)
    expect(folds).toBeGreaterThan(5)
  })

  it('a read and a write: an agent that reads its context and writes to its memory', () => {
    const one = make(
      {
        shapes: [
          { id: 'src', label: 'Chat message', role: 'source', by: 'system', makes: 'request' },
          { id: 'loop', label: 'Agent loop', by: 'agent', takes: 40 },
          { id: 'files', label: 'Client files', by: 'system', takes: 0.3 },
          { id: 'memory', label: 'Long-term memory', by: 'system', takes: 0.385 },
          { id: 'policy', label: 'Access policy', by: 'code', takes: 0.05 },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'loop' },
          { id: 'c1', from: 'loop', to: 'files', role: 'call', carries: 'context' },
          { id: 'c2', from: 'loop', to: 'memory', role: 'call', carries: 'memory' },
          { id: 'c3', from: 'loop', to: 'files', role: 'call', carries: 'file' },
          { id: 'c4', from: 'loop', to: 'memory', role: 'call', carries: 'lesson' },
          { id: 'c5', from: 'loop', to: 'policy', role: 'call', carries: 'context' },
        ],
      },
      {},
      undefined,
      // 2.7: a store is a shape of the family Context that takes part. The policy is none.
      { files: 'file-context', memory: 'long-term-memory' },
    )
    const read = traceOf(one.run, one.graph, one.reader, one.cases[0].case)
    const calls = listRows(read, everything).filter((callRow) => callRow.call)
    const said = calls.map((callRow) => sayRow(callRow, { ...one.ctx, trace: read }))
    // The specification's two sentences (11.5), and 2.7's rule for the rest: a file is written, anything else that
    // comes into a store reads it (a lesson too), and a shape that is no store is called whatever the call carries.
    const verbs: Record<string, string> = { 'files:context': 'read', 'memory:memory': 'wrote to', 'files:file': 'wrote to', 'memory:lesson': 'read', 'policy:context': 'called' }
    expect(calls.map((callRow) => `${callRow.station}:${callRow.kind}`).sort()).toEqual(Object.keys(verbs).sort())
    calls.forEach((callRow, k) => expect(said[k]).toBe(`Agent loop ${verbs[`${callRow.station}:${callRow.kind}`]} ${callRow.title}: ${formatSpan(callRow.end - callRow.start)}.`))
    // One word means one thing on one screen: at each store the rows say as many reads and writes as the lens "Memory and context" counts there.
    for (const store of ['files', 'memory', 'policy']) {
      const badge = lensBadgeOn(one.graph, 'memory', one.graph.stations.get(store) as Station, one.reader, recordEnd(one.run))?.text ?? ''
      const counted = (word: string): number => Number(new RegExp(`(\\d+) ${word}s?\\b`).exec(badge)?.[1] ?? 0)
      const here = calls.filter((callRow) => callRow.station === store).map((callRow) => sayRow(callRow, { ...one.ctx, trace: read }))
      expect(here.filter((sentence) => / read /.test(sentence)).length, `${store}: ${badge}`).toBe(counted('read'))
      expect(here.filter((sentence) => / wrote to /.test(sentence)).length, `${store}: ${badge}`).toBe(counted('write'))
    }
    expect(lensBadgeOn(one.graph, 'memory', one.graph.stations.get('files') as Station, one.reader, recordEnd(one.run))?.text).toMatch(/1 read, 1 write/)
    // To the figure (14.2, the second pass): every time of this small factory is written above, and nothing in it is chance.
    // The memory's 0.385 s is said as "0.38 s" of one call and "0.39 s" of the other: the two begin at different moments,
    // the difference of two clock times leaves the last bit apart, and the words module rounds what it is given to two
    // places. Pinned as the product says it; the lead is told (the words are src/factory/words').
    expect(said).toMatchInlineSnapshot(`
      [
        "Agent loop read Client files: 0.3 s.",
        "Agent loop wrote to Long-term memory: 0.38 s.",
        "Agent loop wrote to Client files: 0.3 s.",
        "Agent loop read Long-term memory: 0.39 s.",
        "Agent loop called Access policy: 0.05 s.",
      ]
    `)
  })
})

/* ------------------------------------------------------------------ what went wrong */

describe('problemsOf(trace, run): the rows of a trace where something went wrong', () => {
  it.each(NAMES)('%s: every row that ended badly or with a warning, in order of start, and never the piece of work’s own row', (name) => {
    const one = load(name)
    /**
     * An ask that stood at a waiting place and only says the answer it got: no span of
     * its own says how it ended. It is not a second thing that went wrong: the visit that answered is the one.
     */
    const answered = (listed: TraceRow): boolean =>
      listed.type === 'visit' && listed.call && listed.station !== null && one.graph.stations.get(listed.station)?.role === 'wait' && !listed.spans.some((id) => one.run.spans[id]?.outcome !== undefined)
    let handedDown = 0
    for (const { c, trace: read } of traces(one)) {
      const found = problemsOf(read, one.run)
      const expected = listRows(read, everything).filter(
        (listed) => listed.id !== read.root && (listed.type === 'fold' ? Object.entries(listed.outcomes ?? {}).some(([outcome, times]) => times > 0 && bad(outcome)) : bad(listed.outcome) && !answered(listed)),
      )
      expect(found.map((problem) => problem.id).sort()).toEqual(expected.map((listed) => listed.id).sort())
      for (const listed of listRows(read, everything)) {
        if (!answered(listed) || !bad(listed.outcome)) continue
        handedDown++
        // The row beside it, of the same ask: the visit that gave the answer is among what went wrong.
        expect(found.some((problem) => problem.item === listed.item && problem.parent === listed.parent && problem.outcome === listed.outcome), listed.id).toBe(true)
      }
      for (let k = 1; k < found.length; k++) expect(found[k].start).toBeGreaterThanOrEqual(found[k - 1].start)
      expect(found.some((problem) => problem.id === workRowId(c.case))).toBe(false)
      // Work that ended badly has the row it ended in among them.
      if (c.fate === 'failed' && bad(c.outcome)) expect(found.length).toBeGreaterThan(0)
    }
    // The fixture with an inbox has asks that were rejected: the rule above is held on real rows.
    if (name === 'a batch with a call into an inbox') expect(handedDown).toBeGreaterThan(0)
  })

  it.each(NAMES)('%s: against the list for all work (problems.ts): what that one finds for a piece of work is here, and what is here beside it is a stay around a visit that failed inside', (name) => {
    const one = load(name)
    let checked = 0
    for (const { c, trace: read } of traces(one)) {
      const mine = problemsOf(read, one.run)
      const theirs = problemsOfRun(one.run, one.graph, c.case).filter((problem) => problem.case === c.case && problem.row !== null)
      const shown = new Set(theirs.map((problem) => findRow(read, problem.row as string)?.id))
      for (const id of shown) expect(mine.some((problem) => problem.id === id)).toBe(true)
      for (const problem of mine) {
        if (shown.has(problem.id)) continue
        expect(problem.type).toBe('inside')
        expect(mine.some((other) => other !== problem && other.station !== null && other.station.startsWith(`${problem.station}/`) && other.outcome === problem.outcome)).toBe(true)
      }
      checked += mine.length
    }
    if (name !== 'a line with a reviewer') expect(checked).toBeGreaterThan(0)
  })

  it('a fold is there when one of the calls it stands for ended badly', () => {
    // Three calls of which the model fails two in five; and an agent that may go round three times and gives up.
    const one = make(
      {
        shapes: [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 300 },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, takes: 60, laps: 2 },
          { id: 'model', label: 'Model', by: 'system', takes: 5, outcomes: { done: 0.6, failed: 0.4 } },
          { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.5, failed: 0.5 } },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'c1', from: 'agent', to: 'model', role: 'call', times: 4, carries: 'model-call' },
          { id: 'e2', from: 'agent', to: 'ci' },
          { id: 'e3', from: 'ci', to: 'end', on: 'passed' },
          { id: 'e4', from: 'ci', to: 'agent', on: 'failed' },
        ],
      },
      { load: 'stream', clock: { lasts: 4 * HOUR } },
    )
    let folds = 0
    for (const { trace: read } of traces(one)) {
      const found = problemsOf(read, one.run)
      for (const fold of listRows(read, everything)) {
        if (fold.type !== 'fold') continue
        const failed = Object.entries(fold.outcomes ?? {}).some(([outcome, times]) => times > 0 && bad(outcome))
        expect(found.includes(fold)).toBe(failed)
        if (failed) folds++
      }
    }
    expect(folds).toBeGreaterThan(0)
  })

  it.each([
    ['carried on after a minute', true],
    ['started again', false],
  ] as const)('a visit that crashed and %s ended plainly: the row the engine’s mark fell in is there, and nothing else', (_how, resumes) => {
    // Half the visits to the agent crash (R14); every one ends as done, so only the mark says that something went wrong.
    const one = make(
      {
        shapes: [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 300 },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, takes: 60, fails: 0.5, resumes },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'end' },
        ],
      },
      { load: 'stream', clock: { lasts: 2 * HOUR } },
    )
    const crashes = one.run.marks.filter((mark) => mark.kind === 'crash' && mark.item !== undefined)
    expect(crashes.length).toBeGreaterThan(2)
    let crashed = 0
    let plain = 0
    for (const { c, trace: read } of traces(one)) {
      const found = problemsOf(read, one.run)
      const own = crashes.filter((mark) => one.run.items[mark.item as number].case === c.case)
      // Nothing ended badly here: without a mark nothing went wrong.
      expect(listRows(read, everything).some((listed) => bad(listed.outcome))).toBe(false)
      if (own.length === 0) {
        expect(found).toEqual([])
        plain++
        continue
      }
      expect(found.map((problem) => [problem.station, problem.outcome])).toEqual([['agent', 'done']])
      for (const mark of own) {
        expect(found[0].start).toBeLessThanOrEqual(mark.time)
        expect(found[0].end).toBeGreaterThanOrEqual(mark.time)
      }
      crashed++
    }
    expect(crashed).toBeGreaterThan(2)
    expect(plain).toBeGreaterThan(2)
  })
})

/* ------------------------------------------------------------------ a shape's log */

describe('logOf(run, reader, station): a shape’s log', () => {
  it.each(NAMES)('%s: a line for each visit, the latest first, with the name the list gives the piece of work', (name) => {
    const one = load(name)
    const names = new Map(one.cases.map((c) => [c.case, c.name]))
    const end = recordEnd(one.run)
    const read = new Map<number, Trace>()
    /** The row of a visit in the trace of its piece of work, as the dock lists it (calls unfolded: every visit has its own row). */
    const rowOf = (visit: { case: number; row: string }): TraceRow | undefined => {
      let known = read.get(visit.case)
      if (!known) read.set(visit.case, (known = traceOf(one.run, one.graph, one.reader, visit.case, { fold: false })))
      return known.rows.get(visit.row)
    }
    let lines = 0
    let answered = 0
    for (const station of one.graph.stations.keys()) {
      const visits = visitsAt(one.run, one.graph, station)
      const logged = logOf(one.run, one.reader, station, one.graph)
      expect(logged).toHaveLength(visits.length)
      logged.forEach((line, k) => {
        const visit = visits[visits.length - 1 - k]
        expect({ ...line, outcome: '' }).toEqual({ time: visit.start, case: visit.case, work: names.get(visit.case), took: (visit.end ?? end) - visit.start, outcome: '', working: visit.end === null })
        if (k > 0) expect(line.time).toBeLessThanOrEqual(logged[k - 1].time)
        // How it ended: as the visit's row in the trace says it, so the log and the dock say one thing.
        // (Work entering at a source is the one visit the two word apart: its row reads "entered", which is the trace's own word; the log has the engine's "done".)
        const row = rowOf(visit)
        if (row && row.type === 'visit' && row.outcome !== 'entered') expect(line.outcome, `${station}, ${visit.row}`).toBe(row.joined === true ? 'joined' : (row.outcome ?? 'open'))
        // An ask that only stood at a waiting place ended as the answer it got; the engine's count of that shape, which `visitsAt` keeps, says "done".
        if (line.outcome !== visit.outcome) {
          expect(one.graph.stations.get(station)?.role).toBe('wait')
          expect([visit.call, visit.outcome, visit.worked]).toEqual([true, 'done', 0])
          answered++
        }
      })
      // Without the drawing: what the spans show. Never more lines, and the same lines where every visit left a span.
      const bare = logOf(one.run, one.reader, station)
      expect(bare.length).toBeLessThanOrEqual(logged.length)
      const spans = one.run.spans.filter((span) => span.at === station && span.kind !== 'move' && span.via === undefined)
      expect(bare.length > 0).toBe(spans.length > 0)
      lines += logged.length
    }
    expect(lines).toBeGreaterThan(one.cases.length)
    expect(answered > 0).toBe(name === 'a batch with a call into an inbox')
    expect(logOf(one.run, one.reader, 'no such shape', one.graph)).toEqual([])
  })

  it('a visit that is under way where the record ends is working, and has taken the time up to there', () => {
    const one = load('a line with a reviewer')
    const open = logOf(one.run, one.reader, 'reviewer', one.graph).filter((line) => line.working)
    expect(open.length).toBeGreaterThan(0)
    for (const line of open) {
      expect(line.outcome).toBe('open')
      expect(line.took).toBeCloseTo(recordEnd(one.run) - line.time, 6)
    }
  })
})

/* ------------------------------------------------------------------ the trace as text */

describe('traceText(run, graph, reader, caseId): the trace as text (11.9)', () => {
  /** A line of the text for a row: its name with its chips, then what its columns say. */
  const lineOf = (listed: TraceRow): string => {
    let name = listed.title
    if (listed.type === 'uses') name += ' in use'
    if (listed.type === 'fold') name += ` ×${listed.count}`
    if (listed.lap > 1) name += `, lap ${listed.lap}`
    if (listed.part) name += `, part ${listed.part[0]} of ${listed.part[1]}`
    return `${'  '.repeat(listed.depth)}- ${name}`
  }

  it.each(NAMES)('%s, one piece of work: the run’s sentence, what is worth a look, then a line for EVERY row, calls folded, each under the row it is under', (name) => {
    const one = load(name)
    for (const c of [one.cases[0], one.cases.find((other) => other.fate === 'failed') ?? one.cases[one.cases.length - 1]]) {
      const said = traceText(one.run, one.graph, one.reader, c.case)
      const parts = said.trimEnd().split('\n\n')
      expect(parts[0]).toBe(sayRun(one.run, one.graph))
      const findings = findingsOf(one.run, one.graph, one.reader, { caseId: c.case })
      expect(parts.length).toBe(findings.length > 0 ? 3 : 2)
      if (findings.length > 0) expect(parts[1].split('\n')).toEqual(['Worth a look', ...findings.map((finding) => `- ${finding.say}`)])
      const listed = listRows(traceOf(one.run, one.graph, one.reader, c.case), everything)
      const lines = parts[parts.length - 1].split('\n')
      expect(lines[0]).toBe('Trace')
      expect(lines.slice(1)).toHaveLength(listed.length)
      listed.forEach((listedRow, k) => expect(lines[1 + k].startsWith(lineOf(listedRow))).toBe(true))
      expect(lines[1].startsWith(`- ${c.name}: `)).toBe(true)
      expect(said.endsWith('\n')).toBe(true)
      expect(said).not.toMatch(/\t| \n|[*_#`|]/)
    }
  })

  it.each(NAMES)('%s, all work: the run’s sentence, what is worth a look, then a line a piece of work in order of entering, with how it ended and where', (name) => {
    const one = load(name)
    const said = traceText(one.run, one.graph, one.reader, null)
    const parts = said.trimEnd().split('\n\n')
    expect(parts[0]).toBe(sayRun(one.run, one.graph))
    const findings = findingsOf(one.run, one.graph, one.reader)
    expect(parts.length).toBe(findings.length > 0 ? 3 : 2)
    if (findings.length > 0) expect(parts[1].split('\n')).toEqual(['Worth a look', ...findings.map((finding) => `- ${finding.say}`)])
    const lines = parts[parts.length - 1].split('\n')
    expect(lines[0]).toBe('Work')
    expect(lines.slice(1)).toHaveLength(one.cases.length)
    one.cases.forEach((c, k) => {
      const how = c.fate === 'open' ? 'still open' : outcomeWords(c.outcome)
      const parent = one.graph.stations.get(c.at)?.parent
      const where = parent ? `${labelOf(one.graph, c.at)}, inside ${labelOf(one.graph, parent)}` : labelOf(one.graph, c.at)
      const columns = [`${how} at ${where}`, formatSpan((c.ended ?? recordEnd(one.run)) - c.born), ...money(c.cost), ...tokens(c.tokens)]
      expect(lines[1 + k]).toBe(`- ${c.name}: ${columns.join(', ')}`)
      if (k > 0) expect(c.born).toBeGreaterThanOrEqual(one.cases[k - 1].born)
    })
    expect(said).not.toMatch(/: open\b/)
  })

  it('the lead: its own sentence, then its trace', () => {
    const one = lead('a line with a reviewer')
    const c = one.cases[0]
    const said = traceText(one.run, one.graph, one.reader, c.case)
    expect(said.startsWith(`${c.name}: `)).toBe(true)
    expect(said).toContain('\n\nTrace\n')
    expect(said).toMatch(/\n {4}- Model ×\d+: \d+ done, /)
  })

  it('a piece of work the run does not have: the run’s sentence, and no trace of nothing', () => {
    for (const one of [lead('a line with a reviewer'), load('a line with a reviewer')]) {
      const missing = Math.max(...one.run.items.map((item) => item.id)) + 1000
      expect(traceText(one.run, one.graph, one.reader, missing)).toBe(`${sayRun(one.run, one.graph)}\n`)
    }
  })

  it('how a row ended is what the trace says of it: the answer an ask got, done for a wait that is over, joined the others', () => {
    // The fixture with an inbox: the ask's line under the step says the reviewer's answer, as the line beside it does.
    const inbox = load('a batch with a call into an inbox')
    let asks = 0
    for (const { c, trace: read } of traces(inbox)) {
      const lines = traceText(inbox.run, inbox.graph, inbox.reader, c.case).split('\n')
      for (const listed of listRows(read, everything)) {
        if (listed.station !== 'inbox' || listed.type !== 'visit' || listed.outcome === undefined) continue
        const columns = [outcomeWords(listed.outcome), formatSpan(listed.end - listed.start), ...money(listed.costAll), ...tokens(listed.tokensAll)]
        expect(lines).toContain(`${'  '.repeat(listed.depth)}- Inbox: ${columns.join(', ')}`)
        asks++
      }
    }
    expect(asks).toBeGreaterThan(10)
    // The parts of a split that became one with the part that went on: "joined the others", in the text and in the sentence.
    const split = load('a split and a join')
    let joined = 0
    for (const { c, trace: read } of traces(split)) {
      const lines = traceText(split.run, split.graph, split.reader, c.case).split('\n')
      for (const listed of listRows(read, everything)) {
        if (listed.joined !== true) continue
        expect(listed.outcome).toBeUndefined()
        expect(lines.some((line) => line.startsWith(`${'  '.repeat(listed.depth)}- ${listed.title}`) && line.includes(`: ${JOINED}, ${formatSpan(listed.end - listed.start)}`)), `${c.name}, ${listed.id}`).toBe(true)
        expect(sayRow(listed, { ...split.ctx, trace: read }).endsWith(`: ${JOINED}.`)).toBe(true)
        joined++
      }
    }
    expect(joined).toBeGreaterThan(5)
  })
})

/* ------------------------------------------------------------------ the second pass: to the figure */

/**
 * The second pass of 14.2 (step 4): the sentences with a number in them, pinned as snapshots now that the
 * engine's rules of a run are pinned (its note "Pin again" of 23 November 2026, 16:38; `ENGINE_VERSION` 2).
 * Every figure below is what the engine gives, read by running it: none is copied from the specification or
 * from a note. A snapshot here moves when a rule of the engine or a fixture of testcases.ts does, and with
 * nothing else: read the difference, and when it is the engine's doing pin again with
 * `npx vitest run src/factory/observe/index.test.ts -u`.
 */

/** A text without its part "Worth a look": those sentences are the shared findings' (src/factory/findings), which their own tests pin. */
const withoutFindings = (said: string): string =>
  said
    .split('\n\n')
    .filter((part) => !part.startsWith('Worth a look\n'))
    .join('\n\n')

describe('the sentences to the figure, on the engine’s fixtures (14.2, the second pass)', () => {
  it('the run in a sentence: the load and the lead of each fixture', () => {
    const said: Record<string, string> = {}
    for (const name of NAMES) {
      said[`${name}, the load`] = sayRun(load(name).run, load(name).graph)
      said[`${name}, the lead`] = sayRun(lead(name).run, lead(name).graph)
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "a batch with a call into an inbox, the lead": "Event 1: done at Sent after 7 min, $0.30.",
        "a batch with a call into an inbox, the load": "140 pieces of work in 1 day: 28 done, 4 failed, 54 dropped, 54 still open. $9.60, $0.34 for each one done. 640k tokens.",
        "a doorway, the lead": "Task 1: done at Shipped after 2 min, $4.",
        "a doorway, the load": "29 pieces of work in 4 h: 28 done, 1 still open. $108, $3.86 for each one done.",
        "a line with a reviewer, the lead": "Pull request 1: done at Merged after 30 min, $0.99.",
        "a line with a reviewer, the load": "153 pieces of work in 2 days: 48 done, 105 still open. $150.54, $3.14 for each one done. 11M tokens.",
        "a split and a join, the lead": "Pull request 1: done at merge after 2.1 min, $1.20.",
        "a split and a join, the load": "15 pieces of work in 4 h: 14 done, 1 failed. $18, $1.29 for each one done.",
      }
    `)
  })

  it('a piece of work in a sentence: of each fixture the first to enter, and the first that failed, that was dropped and that is still open', () => {
    const said: Record<string, string> = {}
    for (const name of NAMES) {
      const one = load(name)
      const picks: Array<[string, CaseSummary | undefined]> = [
        ['the first to enter', one.cases[0]],
        ['the first that failed', one.cases.find((c) => c.fate === 'failed')],
        ['the first that was dropped', one.cases.find((c) => c.fate === 'dropped')],
        ['the first still open', one.cases.find((c) => c.fate === 'open')],
      ]
      for (const [which, c] of picks) if (c) said[`${name}, ${which}`] = `${c.name}. ${sayWork(c, one.ctx)}`
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "a batch with a call into an inbox, the first still open": "Event 56. Entered Mon 17:36 as an event at Mailbox. Still open at Explain the exceptions after 15 h.",
        "a batch with a call into an inbox, the first that failed": "Event 7. Entered Mon 10:28 as an event at Mailbox. Rejected at Explain the exceptions after 8.4 min.",
        "a batch with a call into an inbox, the first that was dropped": "Event 6. Entered Mon 10:24 as an event at Mailbox. Dropped at Filter at once.",
        "a batch with a call into an inbox, the first to enter": "Event 1. Entered Mon 09:00 as an event at Mailbox. Done at Sent after 7 min.",
        "a doorway, the first still open": "Task 29. Entered Mon 12:59 as a task at Changes. Still open at Compile, inside Build, after 5.3 s.",
        "a doorway, the first to enter": "Task 1. Entered Mon 09:00 as a task at Changes. Done at Shipped after 2 min.",
        "a line with a reviewer, the first still open": "Pull request 49. Entered Mon 23:15 as a task at Tickets. Still open at Reviewer after 1.4 days, as a pull request.",
        "a line with a reviewer, the first to enter": "Pull request 1. Entered Mon 09:00 as a task at Tickets. Done at Merged after 30 min, as a pull request.",
        "a split and a join, the first that failed": "Pull request 4. Entered Mon 09:56 as a pull request at pr. Rejected at gate after 5.2 min.",
        "a split and a join, the first to enter": "Pull request 1. Entered Mon 09:00 as a pull request at pr. Done at merge after 2.1 min.",
      }
    `)
  })

  it('a row of each kind of 11.5’s table: the first of its kind, in the order of the fixtures, of the work and of the rows', () => {
    const said: Record<string, string> = {}
    const first = (kind: string, sentence: () => string): void => {
      if (!(kind in said)) said[kind] = sentence()
    }
    for (const one of [...NAMES.map((name) => load(name)), namedTicket()]) {
      const end = recordEnd(one.run)
      for (const { trace: read } of traces(one)) {
        const ctx: SayContext = { ...one.ctx, trace: read }
        const own = read.rows.get(read.root)
        if (own && own.outcome !== undefined) first('the piece of work’s own row', () => sayRow(own, ctx))
        for (const listed of listRows(read, everything)) {
          // A row that is under way where the record ends is said as it stands there: the rows of the table are those that ended.
          if (listed === own || !(listed.end < end)) continue
          const middle = (listed.start + listed.end) / 2
          if (listed.type === 'uses') {
            first('a unit in use', () => sayRow(listed, ctx))
            if (listed.end > listed.start) first('a unit in use, half-way', () => sayRow(listed, ctx, middle))
          } else if (listed.type === 'inside') {
            if (listed.outcome !== undefined) first('a stay inside a shape', () => sayRow(listed, ctx))
            if (listed.end > listed.start) first('a stay inside a shape, half-way', () => sayRow(listed, ctx, middle))
            // Work that has not gone in yet stands in line at the doorway, and is said as at any shape.
            const door = listed.segments[0]
            if (door && door.kind === 'wait' && door.end - door.start > 10) first('a stay inside a shape, while its work stands in line at the doorway', () => sayRow(listed, ctx, (door.start + door.end) / 2))
          } else if (listed.type === 'fold') {
            first('a fold', () => sayRow(listed, ctx))
          } else if (listed.type !== 'visit') {
            continue
          } else if (listed.call) {
            const caller = read.rows.get(listed.parent ?? '')
            if (listed.outcome === undefined || !caller) continue
            if (bad(listed.outcome)) first('a call that ended badly', () => sayRow(listed, ctx))
            else if (caller.call) first('a call through another shape', () => sayRow(listed, ctx))
            else {
              first('a call', () => sayRow(listed, ctx))
              if (listed.end > listed.start) first('a call, half-way', () => sayRow(listed, ctx, middle))
            }
          } else if (listed.joined === true) {
            first('a visit at which the work joined other work', () => sayRow(listed, ctx))
          } else if (listed.outcome === undefined) {
            continue
          } else if (!(listed.waited > 0) && !(listed.held > 0)) {
            if (listed.worked > 0) {
              first(bad(listed.outcome) ? 'a visit that ended badly' : 'a visit that ended', () => sayRow(listed, ctx))
              if (listed.segments[0].kind === 'work' && listed.segments[0].end > listed.segments[0].start) first('a visit under way', () => sayRow(listed, ctx, (listed.segments[0].start + listed.segments[0].end) / 2))
            } else if (one.graph.stations.get(listed.station ?? '')?.role === 'source') first('work entering at a source', () => sayRow(listed, ctx))
            else first(bad(listed.outcome) ? 'a visit of no length that ended badly' : 'a visit of no length', () => sayRow(listed, ctx))
          } else if (listed.waited > 0 && listed.worked > 0 && !(listed.held > 0) && listed.segments[0].kind === 'wait') {
            first('a visit with a wait', () => sayRow(listed, ctx))
            first('a visit with a wait, while it stands in line', () => sayRow(listed, ctx, (listed.segments[0].start + listed.segments[0].end) / 2))
          } else if (listed.held > 0 && !(listed.waited > 0) && !(listed.worked > 0)) {
            const why = listed.segments.find((segment) => segment.kind === 'hold')?.reason
            const kind = why ? `held ${HELD[why]}` : 'held'
            first(kind, () => sayRow(listed, ctx))
            first(`${kind}, half-way`, () => sayRow(listed, ctx, middle))
          } else if (listed.held > 0 && listed.worked > 0 && !(listed.waited > 0)) {
            first('a visit that was held, then worked on', () => sayRow(listed, ctx))
          } else if (listed.held > 0 && listed.worked > 0 && listed.waited > 0) {
            first('a visit that stood in line, was held, then worked on', () => sayRow(listed, ctx))
          }
        }
      }
    }
    // A step that keeps its place while its call waits: the first ask that stood in the inbox for over ten minutes, half-way through that.
    const batch = load('a batch with a call into an inbox')
    for (const { c, trace: read } of traces(batch)) {
      const stood = batch.run.spans.find((span) => span.case === c.case && span.kind === 'wait' && span.at === 'inbox' && span.end - span.start > 600)
      if (!stood) continue
      const time = (stood.start + stood.end) / 2
      const step = listRows(read, everything).find((listed) => listed.type === 'visit' && !listed.call && listed.station === 'step' && listed.start <= time && time < listed.end)
      if (!step) continue
      first('a step that waits for an answer', () => `${formatClock(batch.run, time)}. ${sayRow(step, { ...batch.ctx, trace: read }, time)}`)
      // And the same step once the reviewer has the ask in hand: worked on for the time before the ask and since, the wait left out.
      const reading = batch.run.spans.find((span) => span.case === c.case && span.kind === 'work' && span.at === 'reviewer' && span.start >= stood.end && span.end - span.start > 10)
      if (!reading) continue
      const moment = (reading.start + reading.end) / 2
      first('a step whose ask is being answered', () => `${formatClock(batch.run, moment)}. ${sayRow(step, { ...batch.ctx, trace: read }, moment)}`)
      // And once it has ended: the wait said apart from the work; without the trace at hand, the visit's own stretches.
      if (!(step.end < recordEnd(batch.run))) continue
      first('a step that waited for an answer, once it has ended', () => sayRow(step, { ...batch.ctx, trace: read }))
      first('a step that waited for an answer, once it has ended, said without its trace', () => sayRow(step, batch.ctx))
      break
    }
    expect(said).toMatchInlineSnapshot(`
      {
        "a call": "Coding agent called Model: 6.8 s, 4k tokens, $0.03.",
        "a call that ended badly": "Explain the exceptions called Inbox: rejected at once.",
        "a call, half-way": "Coding agent is calling Model: 3.4 s so far.",
        "a fold": "Coding agent called Model 3 times: 18 s in all, $0.09.",
        "a stay inside a shape": "Build had task 1 for 1 min, in 3 rows: passed.",
        "a stay inside a shape, half-way": "Build has task 1: 30 s so far.",
        "a stay inside a shape, while its work stands in line at the doorway": "Task 2 is in line at Build: 26 s so far.",
        "a step that waited for an answer, once it has ended": "Explain the exceptions worked on event 22 for 8.3 min and waited 12 min for an answer: done.",
        "a step that waited for an answer, once it has ended, said without its trace": "Explain the exceptions worked on event 22 for 20 min: done.",
        "a step that waits for an answer": "Mon 12:03. Event 22 is at Explain the exceptions, waiting for an answer: 6.1 min so far.",
        "a step whose ask is being answered": "Mon 12:13. Explain the exceptions is working on event 22: 4.2 min so far.",
        "a unit in use": "Coding agent had a Cloud computer for 11 min: $0.09.",
        "a unit in use, half-way": "Coding agent has a Cloud computer: 5.5 min so far.",
        "a visit at which the work joined other work": "Pull request 1 was held at router for the other parts for 1 min: joined the others.",
        "a visit of no length": "Pull request 1 came to Merged: done.",
        "a visit that ended": "Coding agent worked on pull request 1 for 10 min: done.",
        "a visit that ended badly": "Explain the exceptions worked on event 7 for 8.4 min: rejected.",
        "a visit that stood in line, was held, then worked on": "Pull request 2 stood in line at Coding agent for 30 min and was held for a machine for 10 s, then Coding agent worked on it for 12 min: done.",
        "a visit that was held, then worked on": "Pull request 1 was held at Coding agent for a machine for 10 s, then Coding agent worked on it for 11 min: done.",
        "a visit under way": "Coding agent is working on pull request 1: 1.3 min so far.",
        "a visit with a wait": "Pull request 2 stood in line at Reviewer for 16 min, then Reviewer worked on it for 15 min: approved.",
        "a visit with a wait, while it stands in line": "Pull request 2 is in line at Reviewer: 8.1 min so far.",
        "held for the other parts": "Pull request 1 was held at router for the other parts for 30 s: approved.",
        "held for the other parts, half-way": "Pull request 1 is held at router for the other parts: 15 s so far.",
        "the piece of work’s own row": "Pull request 1: done after 30 min, $0.99, 72k tokens.",
        "work entering at a source": "Pull request 1 entered at Tickets.",
      }
    `)
  })

  it('the trace as text: the lead of "a line with a reviewer", and for all work of "a doorway" its first lines', () => {
    const one = lead('a line with a reviewer')
    expect(withoutFindings(traceText(one.run, one.graph, one.reader, one.cases[0].case))).toMatchInlineSnapshot(`
      "Pull request 1: done at Merged after 30 min, $0.99.

      Trace
      - Pull request 1: done, 30 min, $0.99, 72k tokens
        - Tickets: entered, 0 s
        - Coding agent: done, 10 min, $0.99, 72k tokens
          - Model ×3: 3 done, 18 s, $0.09, 12k tokens
        - Reviewer: approved, 20 min
        - Merged: done, 0 s
      "
    `)
    const door = load('a doorway')
    const lines = withoutFindings(traceText(door.run, door.graph, door.reader, null)).split('\n')
    expect(lines.slice(0, lines.indexOf('Work') + 7).join('\n')).toMatchInlineSnapshot(`
      "29 pieces of work in 4 h: 28 done, 1 still open. $108, $3.86 for each one done.

      Work
      - Task 1: done at Shipped, 2 min, $4
      - Task 2: done at Shipped, 2.9 min, $4
      - Task 3: done at Shipped, 2 min, $4
      - Task 4: done at Shipped, 2 min, $4
      - Task 5: done at Shipped, 2 min, $4
      - Task 6: done at Someone looks, 7 min, $4"
    `)
    // A piece of work that failed inside a shape and went to a person: every row of it, each under the row it is under.
    const looked = door.cases.find((c) => c.at === 'bad' && c.fate === 'done')
    expect(looked).toBeDefined()
    if (looked) expect(withoutFindings(traceText(door.run, door.graph, door.reader, looked.case))).toMatchInlineSnapshot(`
      "29 pieces of work in 4 h: 28 done, 1 still open. $108, $3.86 for each one done.

      Trace
      - Task 6: done, 7 min, $4
        - Changes: entered, 0 s
        - Build: passed, 1 min, $2
          - Start: entered, 0 s
          - Compile: done, 40 s, $2
          - Test: passed, 20 s
        - Build again: failed, 1 min, $2
          - Start: entered, 0 s
          - Compile: done, 40 s, $2
          - Test: failed, 20 s
        - Someone looks: done, 5 min
      "
    `)
  })
})

/**
 * The reference as it ships (src/samples/factory/agentPlatform.ts), "Month-end close": what the engine gives
 * where the specification's pictures of Observe (11.2, 11.4) say "2.1 days, $0.72" for the lead and "4.4 days …
 * $70.40, $1.76 for each one done. 1.8M tokens" for the load. Those were written before the engine and the
 * example had their numbers; these are read from the engine. They move when the example's numbers or a rule of
 * the engine do: read the difference, pin again with `-u`, and tell the lead, who keeps the specification's
 * pictures, and the walk (`requests/spec-the-walk.md`), which reads this trace.
 */
describe('the reference, "Month-end close": the sentences the specification prints of it (11.2, 11.4), to the figure', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const told = scenariosOf(doc).find((one) => one.name === 'Month-end close')
  const read = (part: 'lead' | 'load'): { run: FactoryRun; reader: RunReader; cases: readonly CaseSummary[]; first: CaseSummary; ctx: SayContext } => {
    if (!told) throw new Error('the reference has no scenario "Month-end close"')
    const run = simulate(graph, told, { part })
    const reader = readRun(run, graph)
    const cases = reader.cases()
    const names = new Map(cases.map((one) => [one.case, one.name]))
    const first = cases.find((one) => one.lead)
    if (!first) throw new Error('the run has no lead')
    return { run, reader, cases, first, ctx: { doc, run, graph, workName: (caseId) => names.get(caseId) ?? 'A piece of work' } }
  }

  it('the lead: the run in a sentence, its story in a sentence, and its trace as text', () => {
    const { run, reader, cases, first, ctx } = read('lead')
    expect(cases).toHaveLength(1)
    expect(first.name).toBe('Acme, March close')
    expect([sayRun(run, graph), sayWork(first, ctx)]).toMatchInlineSnapshot(`
      [
        "Acme, March close: done at File and notify after 1 day, $0.79.",
        "Entered Mon 09:00 as a task at Month-end. Done at File and notify after 1 day.",
      ]
    `)
    expect(withoutFindings(traceText(run, graph, reader, first.case))).toMatchInlineSnapshot(`
      "Acme, March close: done at File and notify after 1 day, $0.79.

      Trace
      - Acme, March close: done, 1 day, $0.79, 60k tokens
        - Month-end: entered, 0 s
        - Fetch ledgers: done, 6 s
          - Ledger system: done, 1 s
        - Wait for documents: done, 1 day
        - Classify documents: done, 2.3 min, $0.35, 24k tokens
          - Cloud computers in use: 2.1 min, $0.02
          - LLM gateway: done, 6 s, $0.03, 4k tokens
            - AWS Bedrock: done, 6 s, $0.03, 4k tokens
          - Access policy: allowed, 0.05 s
            - Client files: done, 0.05 s
        - Reconcile: done, 5 s
        - Explain exceptions: done, 2.6 min, $0.44, 36k tokens
          - Cloud computers in use: 2.4 min, $0.02
          - LLM gateway ×4: 4 done, 24 s, $0.12, 16k tokens
            - AWS Bedrock ×4: 4 done, 24 s, $0.12, 16k tokens
        - Reviewer approves: approved, 20 min
          - Inbox: approved, 0 s
          - Reviewer: approved, 20 min
            - Review app: done, 1 s
        - File and notify: done, 7 s
          - Filing system: done, 1 s
          - Client app: done, 1 s
      "
    `)
  })

  it('the load: forty pieces of work; the run in a sentence; the lead among them, with its trace as text and its repeated calls folded', () => {
    const { run, reader, cases, first, ctx } = read('load')
    expect(cases).toHaveLength(40)
    expect(first.name).toBe('Acme, March close')
    expect([sayRun(run, graph), sayWork(first, ctx)]).toMatchInlineSnapshot(`
      [
        "40 pieces of work in 3.3 days: 40 done. $35.29, $0.88 for each one done. 2.7M tokens.",
        "Entered Mon 09:00 as a task at Month-end. Done at File and notify after 2.2 days.",
      ]
    `)
    expect(withoutFindings(traceText(run, graph, reader, first.case))).toMatchInlineSnapshot(`
      "40 pieces of work in 3.3 days: 40 done. $35.29, $0.88 for each one done. 2.7M tokens.

      Trace
      - Acme, March close: done, 2.2 days, $0.79, 60k tokens
        - Month-end: entered, 0 s
        - Fetch ledgers: done, 6 s
          - Ledger system: done, 1 s
        - Wait for documents: done, 1 day
        - Classify documents: done, 2.3 min, $0.35, 24k tokens
          - Cloud computers in use: 2.1 min, $0.02
          - LLM gateway: done, 6 s, $0.03, 4k tokens
            - AWS Bedrock: done, 6 s, $0.03, 4k tokens
          - Access policy: allowed, 0.05 s
            - Client files: done, 0.05 s
        - Reconcile: done, 5 s
        - Explain exceptions: done, 3 min, $0.44, 36k tokens
          - Cloud computers in use: 2.4 min, $0.02
          - LLM gateway ×4: 4 done, 24 s, $0.12, 16k tokens
            - AWS Bedrock ×4: 4 done, 24 s, $0.12, 16k tokens
        - Reviewer approves: approved, 1.2 days
          - Inbox: approved, 1.1 days
          - Reviewer: approved, 20 min
            - Review app: done, 1 s
        - File and notify: done, 7 s
          - Filing system: done, 1 s
          - Client app: done, 1 s
      "
    `)
    // Check 21 of the specification's 16: a trace of the reference has repeated calls folded (Explain exceptions asks four times).
    const trace = traceOf(run, graph, reader, first.case)
    expect(listRows(trace, everything).filter((listed) => listed.type === 'fold').map((fold) => `${fold.title} ×${fold.count}`)).toEqual(['LLM gateway ×4', 'AWS Bedrock ×4'])
    expect([trace.rows.size, traceOf(run, graph, reader, first.case, { fold: false }).rows.size]).toEqual([23, 29])
    // 11.5's table on the trace 11.2 draws: every row of the lead among the forty in its sentence, each under the row it is under.
    expect(listRows(trace, everything).map((listed) => `${'  '.repeat(listed.depth)}${sayRow(listed, { ...ctx, trace })}`)).toMatchInlineSnapshot(`
      [
        "Acme, March close: done after 2.2 days, $0.79, 60k tokens.",
        "  Acme, March close entered at Month-end.",
        "  Fetch ledgers worked on Acme, March close for 6 s: done.",
        "    Fetch ledgers called Ledger system: 1 s.",
        "  Acme, March close stood in line at Wait for documents for 31 s and was held for a timer for 1 day: done.",
        "  Acme, March close was held at Classify documents for a machine for 10 s, then Classify documents worked on it for 2.1 min: done.",
        "    Classify documents had a Cloud computer for 2.1 min: $0.02.",
        "    Classify documents called LLM gateway: 6 s, 4k tokens, $0.03.",
        "      Classify documents called AWS Bedrock through LLM gateway: 6 s, 4k tokens, $0.03.",
        "    Classify documents called Access policy: 0.05 s.",
        "      Classify documents read Client files through Access policy: 0.05 s.",
        "  Reconcile worked on Acme, March close for 5 s: done.",
        "  Acme, March close stood in line at Explain exceptions for 27 s and was held for a machine for 10 s, then Explain exceptions worked on it for 2.4 min: done.",
        "    Explain exceptions had a Cloud computer for 2.4 min: $0.02.",
        "    Explain exceptions called LLM gateway 4 times: 24 s in all, $0.12.",
        "      Explain exceptions called AWS Bedrock through LLM gateway 4 times: 24 s in all, $0.12.",
        "  Acme, March close was held at Reviewer approves for an answer for 1.2 days: approved.",
        "    Reviewer approves called Inbox: 1.1 days.",
        "    Reviewer approves called Reviewer through Inbox: 20 min.",
        "      Reviewer approves called Review app through Reviewer: 1 s.",
        "  File and notify worked on Acme, March close for 7 s: done.",
        "    File and notify called Filing system: 1 s.",
        "    File and notify called Client app: 1 s.",
      ]
    `)
    // The log of Inbox (11.4; check 22) says of each ask the answer it got, as its row in the dock does:
    // the gate's own count. The engine's count of the inbox, which `visitsAt` keeps, has every one of them as done.
    const ends = (lines: ReadonlyArray<{ outcome: string }>): Record<string, number> => {
      const counted: Record<string, number> = {}
      for (const line of lines) counted[line.outcome] = (counted[line.outcome] ?? 0) + 1
      return counted
    }
    expect([ends(logOf(run, reader, 'n_inbox', graph)), ends(logOf(run, reader, 'n_gate', graph)), ends(visitsAt(run, graph, 'n_inbox'))]).toMatchInlineSnapshot(`
      [
        {
          "approved": 40,
          "changed": 8,
        },
        {
          "approved": 40,
          "changed": 8,
        },
        {
          "done": 48,
        },
      ]
    `)
    const asked = listRows(trace, everything).find((listed) => listed.station === 'n_inbox')
    expect(asked && logOf(run, reader, 'n_inbox', graph).find((line) => line.case === first.case && line.time === asked.start)?.outcome).toBe(asked?.outcome)
    // The gate, as 11.2 draws it: held for the answer, ended as the answer.
    const gate = listRows(trace, everything).find((listed) => listed.title === 'Reviewer approves')
    expect(gate && sayRow(gate, { ...ctx, trace })).toMatchInlineSnapshot(`"Acme, March close was held at Reviewer approves for an answer for 1.2 days: approved."`)
    expect(gate && sayRow(gate, { ...ctx, trace }, (gate.start + gate.end) / 2)).toMatchInlineSnapshot(`"Acme, March close is held at Reviewer approves for an answer: 14 h so far."`)
  })
})

/**
 * The reference, "An approval that waits over a weekend". The lead
 * agent keeps its place, and its computer, while its ask stands in the reviewer's inbox from Friday evening to
 * Monday morning. One account of that visit: what the stage card says of it at a moment (`waitsForAnswerSince`
 * and `workedOnUpTo`, which the card's two functions are), its row while it is under way, and its row once it
 * has ended. Pinned as the engine gives it; it moves with the example's numbers, as the test above does.
 */
describe('the reference, "An approval that waits over a weekend": a step that keeps its place while its call waits', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const told = scenariosOf(doc).find((one) => one.name === 'An approval that waits over a weekend')

  it.each(['lead', 'load'] as const)('the %s: waiting for an answer while the ask stands in the inbox; worked on, and the wait apart, once it has ended', (part) => {
    if (!told) throw new Error('the reference has no scenario "An approval that waits over a weekend"')
    const run = simulate(graph, told, { part })
    const reader = readRun(run, graph)
    const first = reader.cases().find((one) => one.lead)
    if (!first) throw new Error('the run has no lead')
    const trace = traceOf(run, graph, reader, first.case)
    const ctx: SayContext = { doc, run, graph, workName: () => first.name, trace }
    const rows = listRows(trace, everything)
    const step = rows.find((listed) => listed.depth === 1 && listed.title === 'Lead agent')
    const ask = rows.find((listed) => listed.call && listed.title === 'Inbox')
    const answer = rows.find((listed) => listed.call && listed.title === 'Reviewer')
    if (!step || !ask || !answer) throw new Error('the trace has no step, no ask or no answer')
    const waiting = (ask.start + ask.end) / 2
    const answering = (answer.start + answer.end) / 2
    expect([
      `${formatClock(run, waiting)}. ${sayRow(step, ctx, waiting)}`,
      `${formatClock(run, answering)}. ${sayRow(step, ctx, answering)}`,
      sayRow(step, ctx),
      // Without the trace at hand a row knows only its own stretches: the old sentence, which no caller in the app asks for.
      sayRow(step, { ...ctx, trace: undefined }),
    ]).toMatchInlineSnapshot(`
      [
        "Sun 01:33. Refund for Acme is at Lead agent, waiting for an answer: 1.3 days so far.",
        "Mon 09:10. Lead agent is working on Refund for Acme: 17 min so far.",
        "Refund for Acme was held at Lead agent for a machine for 10 s, then Lead agent worked on it for 31 min and waited 2.6 days for an answer: done.",
        "Refund for Acme was held at Lead agent for a machine for 10 s, then Lead agent worked on it for 2.6 days: done.",
      ]
    `)
    // One account: what it was worked on for is the card's figure at its last moment, and with the wait it comes to the time from its first work to its end.
    const worked = workedOnUpTo(step, trace, step.end)
    const working = step.segments.filter((segment) => segment.kind === 'work' || segment.kind === 'out').reduce((sum, segment) => sum + (segment.end - segment.start), 0)
    expect(sayRow(step, ctx)).toContain(`then Lead agent worked on it for ${formatSpan(worked)} and waited ${formatSpan(working - worked)} for an answer: done.`)
    expect(waitsForAnswerSince(step, trace, waiting)).toBe(ask.start)
    expect(waitsForAnswerSince(step, trace, answering)).toBeNull()
    // The engine's own account of the piece of work (`TimeSplit`, 3.1): the people were away for nearly all of that wait, and it was worked on for the rest.
    expect(working - worked).toBeGreaterThanOrEqual(first.time.closed)
    expect(worked).toBeLessThanOrEqual(first.time.working + first.time.withPeople)
    // The ask's own row says where the wait was, with the answer it got; the trace as text has the same line.
    expect([sayRow(ask, ctx), sayRow(answer, ctx)]).toMatchInlineSnapshot(`
      [
        "Lead agent called Inbox through Ask a person: 2.6 days.",
        "Lead agent called Reviewer through Ask a person and Inbox: 20 min.",
      ]
    `)
    expect(traceText(run, graph, reader, first.case)).toContain(`\n      - Inbox: ${outcomeWords(ask.outcome ?? '')}, ${formatSpan(ask.end - ask.start)}\n`)
  })
})
