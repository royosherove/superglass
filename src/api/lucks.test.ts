import { describe, expect, it } from 'vitest'
import { batchWithInbox, lineWithReviewer } from '../factory/engine/testcases'
import type { CaseSpec } from '../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import { luckOf, lucksText, namerOf, pairOf, sayPair, summaryOf, tallyDigest, tallyOf } from '../factory/lucks'
import type { LuckTally } from '../factory/lucks'
import type { ArchDocument, Scenario } from '../model/types'
import { loadSample } from '../samples'
import { askedOf, FactoryRequestError, readRunRequest } from './factory'
import { runScenario } from '../testing/workedRun'
import type { RunReport, RunRequest } from './factory'
import { askedOf as askedOfIndex, countLucks as countLucksIndex, withLucks as withLucksIndex } from './index'
import { countLucks, withLucks } from './lucks'
import type { LucksCounted, LucksNone } from './lucks'

/*
 * Many lucks at once, for a program: a run request's "lucks",
 * and what `withLucks` lays into the answer of `runScenario`. Held on the fixtures every view tests on
 * (src/factory/engine/testcases.ts) against the pure half's own count (src/factory/lucks), and once on a shipped
 * example, the reference's mail day. The counts of the other shipped examples are pinned in ONE file,
 * src/factory/lucks/shipped.test.ts: none is pinned here but that one.
 */

const NOW = '2026-11-24T03:00:00.000Z'

/** A fixture as a document with scenarios of its own. */
function withScenarios(spec: CaseSpec, scenarios: Scenario[]): ArchDocument {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios, kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** "A line with a reviewer", two days of it with two what-ifs and an expectation; the same told once; and a tour of the drawing. */
function reviewed(seed?: number): ArchDocument {
  const days = scenario({
    id: 'days',
    name: 'Two days',
    load: 'stream',
    clock: seed === undefined ? { lasts: 2 * DAY } : { lasts: 2 * DAY, seed },
    expects: [{ measure: 'leadTime', is: 'under', value: 3 * 3600 }],
    whatIfs: [
      { id: 'w_second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      { id: 'w_slow', name: 'A slower model', changes: [{ target: { node: 'model' }, set: { takes: 18 } }] },
    ],
  })
  const one = scenario({ id: 'one', name: 'One ticket' })
  const tour = scenario({ id: 'tour', name: 'Round the line', steps: [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }, { id: 't2', hops: [], say: 'A person reads every one.', at: { node: 'reviewer' } }] })
  return withScenarios(lineWithReviewer(), [days, one, tour])
}

/** "A batch with a call into an inbox": three days of mail with two expectations. */
function batched(): ArchDocument {
  const days = scenario({
    id: 'days',
    name: 'Three days of mail',
    load: 'stream',
    clock: { lasts: 3 * DAY },
    expects: [{ measure: 'leadTime', is: 'under', value: 60 }, { measure: 'cost', is: 'under', value: 1_000_000, say: 'It stays cheap.' }],
  })
  return withScenarios(batchWithInbox(), [days])
}

/** The pure half's own count of what a report was asked: the lucks `first` to `first + of - 1`, each worked out whole. */
function countOf(report: RunReport, of: number, bare = false): LuckTally {
  const asked = askedOf(report)
  if (!asked) throw new Error('not a report of runScenario')
  const first = asked.scenario.clock?.seed ?? 1
  const { whatIf: _whatIf, ...none } = asked.options
  const options = bare ? none : asked.options
  return tallyOf(Array.from({ length: of }, (_, index) => summaryOf(asked.graph, asked.scenario, { ...options, seed: first + index })), asked.scenario)
}

/** Why a request is refused, as the reader says it. */
function refused(input: unknown): string {
  try {
    readRunRequest(input)
  } catch (error) {
    expect(error).toBeInstanceOf(FactoryRequestError)
    return (error as Error).message
  }
  throw new Error('not refused')
}

/** What a run's text says of other luck, in the words of the one writer of each: the bottleneck's block under "Cannot say:" (`cannotSay` of src/factory/waits), and the card's note of a run of few pieces of work (10.3). */
const TRY_OTHER_LUCK = 'One run. Different chances change this: run it again.'
const FEW_PIECES = 'Few pieces of work: different chances change this a good deal.'

/** A run's own text as an answer says it that says what other lucks give: its line "Cannot say:" no longer sends the reader to try another luck. */
const noTry = (text: string): string => noFew(text.replace(`\nCannot say: ${TRY_OTHER_LUCK}\n`, '\n').replace(`\nCannot say: ${TRY_OTHER_LUCK} `, '\nCannot say: '))

/** …and no longer says the card's note of few pieces of work: the count says exactly how much luck changes. */
const noFew = (text: string): string => text.replace(`\n\n${FEW_PIECES}\n\n`, '\n\n').replace(` ${FEW_PIECES}`, '').replace(`${FEW_PIECES} `, '')

/** The lines of a text, and where its block of a count begins and ends. */
function blockOf(text: string): { lines: string[]; from: number; to: number } {
  const lines = text.split('\n')
  const from = lines.findIndex((line) => line.startsWith('Over ') || line.startsWith('No runs were counted.'))
  let to = from
  while (to < lines.length && lines[to] !== '') to += 1
  return { lines, from, to }
}

describe('a run request: "lucks"', () => {
  it('is a whole number from 2 to 200, read and kept as it is', () => {
    expect(readRunRequest({ lucks: 40 })).toEqual({ lucks: 40 })
    expect(readRunRequest({ lucks: 2, seed: 4 })).toEqual({ lucks: 2, seed: 4 })
    expect(readRunRequest({ lucks: 200 })).toEqual({ lucks: 200 })
    // Not said, or said as nothing: not there.
    expect(readRunRequest({ lucks: null })).toEqual({})
    expect(readRunRequest({ lucks: undefined })).toEqual({})
  })

  it('refuses anything else, saying what is allowed', () => {
    expect(refused({ lucks: 500 })).toBe('"lucks" must be a whole number from 2 to 200, not 500.')
    expect(refused({ lucks: 201 })).toBe('"lucks" must be a whole number from 2 to 200, not 201.')
    expect(refused({ lucks: 1 })).toBe('"lucks" must be a whole number from 2 to 200, not 1.')
    expect(refused({ lucks: 0 })).toBe('"lucks" must be a whole number from 2 to 200, not 0.')
    expect(refused({ lucks: -40 })).toBe('"lucks" must be a whole number from 2 to 200, not -40.')
    expect(refused({ lucks: 2.5 })).toBe('"lucks" must be a whole number from 2 to 200, not 2.5.')
    expect(refused({ lucks: Number.NaN })).toBe('"lucks" must be a whole number from 2 to 200, not NaN.')
    expect(refused({ lucks: '40' })).toBe('"lucks" must be a whole number from 2 to 200, not "40".')
    expect(refused({ lucks: true })).toBe('"lucks" must be a whole number from 2 to 200, not true.')
    expect(refused({ lucks: [40] })).toBe('"lucks" must be a whole number from 2 to 200, not a list.')
  })

  it('stands in the list a refusal names, before "import"', () => {
    expect(refused({ luck: 40 })).toBe('Unknown field "luck". Fields here: "scenario", "seed", "asDrawn", "part", "whatIf", "compare", "keep", "trace", "plays", "at", "prove", "lucks", "import", "phase".')
  })
})

describe('runScenario stays one run', () => {
  it('answers a request with "lucks" what it answers without: no count, the same text', () => {
    const doc = reviewed()
    for (const request of [{}, { scenario: 'Two days', seed: 3 }, { whatIf: 'A second reviewer' }, { part: 'lead' }, { scenario: 'Round the line' }, { keep: 'baseline', trace: 'slowest' }] as RunRequest[]) {
      const plain = runScenario(doc, request, NOW)
      const asked = runScenario(doc, { ...request, lucks: 40 }, NOW)
      expect(asked).toEqual(plain)
      expect('lucks' in asked).toBe(false)
    }
  })

  it('withLucks with no "lucks" answers the report as it is, the very object', async () => {
    const doc = reviewed()
    const report = runScenario(doc, { whatIf: 'A second reviewer' }, NOW)
    const was = structuredClone(report)
    expect(await withLucks(report, undefined)).toBe(report)
    expect(await withLucks(report, null)).toBe(report)
    expect(report).toEqual(was)
    expect('lucks' in report).toBe(false)
  })

  it('remembers for its report what the run was asked with, and for no other object', () => {
    const doc = reviewed()
    const plain = runScenario(doc, { seed: 5 }, NOW)
    const asked = askedOf(plain)
    expect(asked?.scenario.id).toBe('days')
    expect(asked?.options).toEqual({ part: 'load', asDrawn: false, seed: 5 })
    expect(asked?.beside).toBe(false)
    expect(asked?.graph.basis).toBe(plain.basis)
    // A what-if is set beside the same run with none unasked; beside anything else it is not.
    expect(askedOf(runScenario(doc, { whatIf: 'A second reviewer' }, NOW))).toMatchObject({ options: { part: 'load', asDrawn: false, whatIf: 'w_second' }, beside: true })
    expect(askedOf(runScenario(doc, { whatIf: 'A second reviewer', compare: 'asDrawn' }, NOW))?.beside).toBe(false)
    expect(askedOf(runScenario(doc, { whatIf: 'A second reviewer', compare: 'A slower model' }, NOW))?.beside).toBe(false)
    expect(askedOf(runScenario(doc, { part: 'lead' }, NOW))?.options).toEqual({ part: 'lead', asDrawn: false })
    // A copy, and an answer that came over HTTP, are not the object that was made.
    expect(askedOf({ ...plain })).toBeUndefined()
    expect(askedOf(JSON.parse(JSON.stringify(plain)) as RunReport)).toBeUndefined()
  })

  it('has the new names on the face of src/api', () => {
    expect(withLucksIndex).toBe(withLucks)
    expect(countLucksIndex).toBe(countLucks)
    expect(askedOfIndex).toBe(askedOf)
  })
})

describe('withLucks: the count beside the one run', () => {
  it('answers the counts of the pure half over the scenario\'s own lucks, and lays its block before the last line', async () => {
    const doc = batched()
    const plain = runScenario(doc, {}, NOW)
    const report = runScenario(doc, {}, NOW)
    expect(await withLucks(report, 12)).toBe(report)
    const tally = countOf(report, 12)
    const asked = askedOf(report)
    if (!asked) throw new Error('not remembered')
    const lucks = report.lucks as LucksCounted
    expect(lucks.of).toBe(12)
    expect([lucks.from, lucks.to]).toEqual([1, 12])
    expect(lucks.same).toBe(tally.same)
    expect(lucks.digest).toBe(tallyDigest(tally))
    // The groups, the most common first; of two alike, the worse.
    const said = [...tally.groups].sort((a, b) => b.seeds.length - a.seeds.length)
    expect(lucks.verdict.map((row) => [row.group, row.count, row.lucks])).toEqual(said.map((group) => [group.id, group.seeds.length, group.seeds]))
    expect(lucks.verdict.reduce((sum, row) => sum + row.count, 0)).toBe(12)
    for (const row of lucks.verdict) {
      const group = tally.groups.find((one) => one.id === row.group)
      expect(row.at ?? []).toEqual((group?.shapes ?? []).map((shape) => ({ shape: shape.at, name: namerOf(asked.graph)(shape.at), count: shape.seeds.length })))
    }
    // Each expectation in the scenario's order, said as the run's own checks say it.
    expect(lucks.checks.map((check) => check.say)).toEqual(report.checks.map((check) => check.say))
    expect(lucks.checks).toEqual(tally.checks.map((check, index) => ({ say: report.checks[index].say, met: check.met.length, notMet: check.notMet.length, unknown: check.unknown.length, notOn: check.notMet })))
    for (const check of lucks.checks) expect(check.met + check.notMet + check.unknown).toBe(12)
    expect(lucks.spread.done).toEqual([tally.ranges.done?.least, tally.ranges.done?.most])
    expect(lucks.spread.leadTime).toEqual(tally.ranges.leadTypical === null ? null : [tally.ranges.leadTypical.least, tally.ranges.leadTypical.most])
    expect(lucks.spread.leadTimeSlow).toEqual(tally.ranges.leadSlow === null ? null : [tally.ranges.leadSlow.least, tally.ranges.leadSlow.most])
    expect(lucks.spread.costEach).toEqual(tally.ranges.costPerDone === null ? null : [tally.ranges.costPerDone.least, tally.ranges.costPerDone.most])
    expect(lucks.spread.ended).toEqual([tally.ranges.ended?.least, tally.ranges.ended?.most])
    expect([lucks.worst, lucks.typical, lucks.best]).toEqual([tally.order[0], tally.order[5], tally.order[11]])
    expect(lucks.luck.seed).toBe(1)
    expect(lucks.luck.betterThan).toBe(tally.order.indexOf(1))
    expect(lucks.without).toBeUndefined()

    // The block is the pure half's, to the letter, and stands before the line that begins "Simulated in Superglass".
    const { lines, from, to } = blockOf(report.text)
    expect(lines.slice(from, to)).toEqual(lucksText({ tally, scenario: asked.scenario, graph: asked.graph, stage: 1 }).split('\n'))
    expect(lines[from - 1]).toBe('')
    expect(lines[to]).toBe('')
    expect(lines[to + 1].startsWith('Simulated in Superglass, run 1.')).toBe(true)
    // Without the block the text is what it was, to the letter, but for the one sentence that sends its reader to
    // try another luck; and nothing else of the answer has changed.
    expect(plain.text).toContain(`\nCannot say: ${TRY_OTHER_LUCK}`)
    expect([...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')).toBe(noTry(plain.text))
    const { lucks: _lucks, text: _text, ...rest } = report
    const { text: _plainText, ...plainRest } = plain
    expect(rest).toEqual(plainRest)
  })

  it('counts the request\'s own luck among them, with the report\'s own totals to the last digit', async () => {
    const doc = reviewed()
    for (const request of [{}, { seed: 5 }, { whatIf: 'A second reviewer', seed: 3 }, { asDrawn: true }] as RunRequest[]) {
      const report = runScenario(doc, request, NOW)
      const counted = await countLucks(report, 6)
      if (!counted) throw new Error('not counted')
      const own = luckOf(counted.tally, report.seed)
      expect(own?.totals).toStrictEqual(report.totals)
      expect(own?.ended).toBe(report.ended)
      expect(own?.stopped).toBe(report.stopped)
      expect(own?.checks).toEqual(report.checks.map((check) => ({ value: check.value, passed: check.passed })))
    }
  })

  it('counts the scenario\'s own lucks whatever "seed" names, and says how that luck stands', async () => {
    const doc = reviewed()
    const report = await withLucks(runScenario(doc, { seed: 4 }, NOW), 6)
    const lucks = report.lucks as LucksCounted
    expect(report.seed).toBe(4)
    expect([lucks.of, lucks.from, lucks.to]).toEqual([6, 1, 6])
    expect(lucks.digest).toBe(tallyDigest(countOf(report, 6)))
    expect(lucks.digest).toBe(((await withLucks(runScenario(doc, {}, NOW), 6)).lucks as LucksCounted).digest)
    expect(lucks.luck.seed).toBe(4)
    expect(lucks.luck.standing).not.toBe('none')
    const { lines, to } = blockOf(report.text)
    expect(lines[to - 1].startsWith('- Run 4, the one above: ')).toBe(true)
    expect(lines[to + 1].startsWith('Simulated in Superglass, run 4.')).toBe(true)

    // A luck that is not one of those counted is said so, and is still the run that is answered.
    const outside = await withLucks(runScenario(doc, { seed: 77 }, NOW), 5)
    expect((outside.lucks as LucksCounted).luck).toEqual({ seed: 77, standing: 'none' })
    expect(outside.text).toContain('- Run 77, the one above: not one of the 5 runs counted (1 to 5).')
    expect(outside.totals).toEqual(runScenario(doc, { seed: 77 }, NOW).totals)

    // A scenario whose own luck is 7: runs 7 to 11.
    const seven = await withLucks(runScenario(reviewed(7), {}, NOW), 5)
    expect(seven.seed).toBe(7)
    expect([(seven.lucks as LucksCounted).from, (seven.lucks as LucksCounted).to]).toEqual([7, 11])
    expect(seven.text).toContain('Over 5 runs (7 to 11):')
    expect((seven.lucks as LucksCounted).luck.standing).not.toBe('none')
  })

  it('says no order among lucks that all give the same run: the luck is one of them, and better than none', async () => {
    // No chance anywhere: every time is fixed and there is one way on.
    const fixed: CaseSpec = {
      shapes: [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 0 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600, varies: 0, cost: 0.9, tokens: 60_000 },
        { id: 'merged', label: 'Merged', by: 'system' },
      ],
      connectors: [{ id: 'toAgent', from: 'tickets', to: 'agent' }, { id: 'toMerged', from: 'agent', to: 'merged' }],
    }
    const steady = scenario({ id: 'steady', name: 'A steady day', load: 'stream', clock: { lasts: DAY }, expects: [{ measure: 'leadTime', is: 'under', value: 3600 }] })
    const doc = withScenarios(fixed, [steady])
    for (const request of [{}, { seed: 5 }] as RunRequest[]) {
      const report = await withLucks(runScenario(doc, request, NOW), 12)
      const lucks = report.lucks as LucksCounted
      expect(lucks.same).toBe(true)
      // The text says no order: no line on where the luck of the run stands.
      const { lines, from, to } = blockOf(report.text)
      expect(lines.slice(from, to)).toEqual(['Over 12 runs (1 to 12):', '- Every run comes out the same: nothing here is left to chance.'])
      // Neither does the data: the luck is among those counted, and is said better than none of them.
      expect(lucks.luck).toEqual({ seed: request.seed ?? 1, standing: 'among' })
    }
    // A luck that is not one of those counted is said so, as everywhere.
    const outside = await withLucks(runScenario(doc, { seed: 77 }, NOW), 12)
    expect((outside.lucks as LucksCounted).luck).toEqual({ seed: 77, standing: 'none' })
    // Where the lucks differ the order stands, with how many the luck is better than.
    const mixed = (await withLucks(runScenario(reviewed(), {}, NOW), 6)).lucks as LucksCounted
    expect(mixed.same).toBe(false)
    expect(typeof mixed.luck.betterThan).toBe('number')
  })

  it('with a what-if counts the same lucks with none too, and says the pair; beside anything else it does not', async () => {
    const doc = reviewed()
    const report = await withLucks(runScenario(doc, { whatIf: 'A second reviewer' }, NOW), 8)
    const asked = askedOf(report)
    if (!asked) throw new Error('not remembered')
    const tally = countOf(report, 8)
    const without = countOf(report, 8, true)
    const pair = pairOf(tally, without)
    if (!pair) throw new Error('no pair')
    const lucks = report.lucks as LucksCounted
    expect(lucks.digest).toBe(tallyDigest(tally))
    expect(lucks.without?.digest).toBe(tallyDigest(without))
    expect(lucks.without?.digest).toBe(((await withLucks(runScenario(doc, {}, NOW), 8)).lucks as LucksCounted).digest)
    expect(lucks.without?.verdict.reduce((sum, row) => sum + row.count, 0)).toBe(8)
    expect(lucks.without?.checks).toEqual(without.checks.map((check, index) => ({ say: report.checks[index].say, met: check.met.length, notMet: check.notMet.length, unknown: check.unknown.length, notOn: check.notMet })))
    expect(lucks.without?.pair).toEqual({ number: pair.row, more: pair.more.length, less: pair.less.length, same: pair.same.length, unknown: pair.unknown.length })
    // The block: the count, then the pair's sentence as the card says it, then the rest.
    const name = namerOf(asked.graph)
    const own = lucksText({ tally, scenario: asked.scenario, graph: asked.graph, stage: 1 }).split('\n')
    const { lines, from, to } = blockOf(report.text)
    expect(lines.slice(from, to)).toEqual([...own.slice(0, 2), `- ${sayPair(pair, without, name)}`, ...own.slice(2)])
    expect(lines[to + 1].startsWith('Simulated in Superglass, run 1.')).toBe(true)

    for (const compare of ['asDrawn', 'A slower model']) {
      const other = await withLucks(runScenario(doc, { whatIf: 'A second reviewer', compare }, NOW), 8)
      expect((other.lucks as LucksCounted).digest).toBe(lucks.digest)
      expect((other.lucks as LucksCounted).without).toBeUndefined()
      const block = blockOf(other.text)
      expect(block.lines.slice(block.from, block.to)).toEqual(own)
    }
  })

  it('counts nothing where chance plays no part, and says why in one line', async () => {
    const doc = reviewed()
    const said = async (request: RunRequest): Promise<{ report: RunReport; plain: RunReport }> => ({ report: await withLucks(runScenario(doc, request, NOW), 40), plain: runScenario(doc, request, NOW) })

    // The lead's part of a load.
    const lead = await said({ part: 'lead' })
    expect(lead.report.lucks).toEqual({ of: 0, why: 'One piece of work goes the main way: chance plays no part.' } satisfies LucksNone)
    const block = blockOf(lead.report.text)
    expect(block.lines.slice(block.from, block.to)).toEqual(['No runs were counted. One piece of work goes the main way: chance plays no part.'])
    expect(block.lines[block.to + 1].startsWith('Simulated in Superglass, run 1.')).toBe(true)
    expect([...block.lines.slice(0, block.from), ...block.lines.slice(block.to + 1)].join('\n')).toBe(lead.plain.text)

    // A scenario of one piece of work, asked for its load or not at all.
    for (const request of [{ scenario: 'One ticket' }, { scenario: 'One ticket', part: 'load' }] as RunRequest[]) {
      const one = await said(request)
      expect(one.report.lucks).toEqual({ of: 0, why: 'One piece of work goes the main way: chance plays no part.' })
      expect(one.report.text).toContain('\n\nNo runs were counted. One piece of work goes the main way: chance plays no part.\n\nSimulated in Superglass, run 1.')
    }

    // A tour has no run and no last line: its one sentence, then why.
    const tour = await said({ scenario: 'Round the line' })
    expect(tour.report.lucks).toEqual({ of: 0, why: 'This scenario is a tour: chance plays no part.' })
    expect(tour.report.text).toBe(`${tour.plain.text.trimEnd()}\n\nNo runs were counted. This scenario is a tour: chance plays no part.\n`)

    // Everything else of each answer is what it was.
    for (const { report, plain } of [lead, tour]) {
      const { lucks: _lucks, text: _text, ...rest } = report
      const { text: _plainText, ...plainRest } = plain
      expect(rest).toEqual(plainRest)
    }
  })

  it('counts nothing on a drawing in which nothing takes part, and says the verdict\'s own sentence', async () => {
    const doc = factoryDoc([{ id: 'note', role: 'none' }], [])
    doc.factory = { scenarios: [scenario({ id: 'days', name: 'Days', load: 'stream', clock: { lasts: DAY } })], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const plain = runScenario(doc, {}, NOW)
    const report = await withLucks(runScenario(doc, {}, NOW), 40)
    expect(report.lucks).toEqual({ of: 0, why: 'Nothing here takes part in a run.' })
    expect(report.text).toBe(`${plain.text.trimEnd()}\n\nNo runs were counted. Nothing here takes part in a run.\n`)
  })

  it('leaves a kept run as a plain keep makes it, and its line after the last line', async () => {
    const doc = reviewed()
    const plain = runScenario(doc, { keep: 'baseline' }, NOW)
    const report = await withLucks(runScenario(doc, { keep: 'baseline' }, NOW), 6)
    expect(report.kept).toEqual(plain.kept)
    const lines = report.text.trimEnd().split('\n')
    expect(lines[lines.length - 1]).toBe('Kept as "baseline": compare a later run with it ("compare": "baseline").')
    expect(lines[lines.length - 2]).toBe('')
    expect(lines[lines.length - 3].startsWith('Simulated in Superglass, run 1.')).toBe(true)
    const { from, to } = blockOf(report.text)
    expect(lines[to + 1].startsWith('Simulated in Superglass, run 1.')).toBe(true)
    expect([...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')).toBe(noTry(plain.text).trimEnd())
  })

  it('refuses a number that is not allowed in the reader\'s words, and a report that runScenario did not make', async () => {
    const doc = reviewed()
    const report = runScenario(doc, {}, NOW)
    for (const [lucks, shown] of [[500, '500'], [1, '1'], [0, '0'], [2.5, '2.5']] as Array<[number, string]>) {
      const failed = await withLucks(report, lucks).then(() => null, (error: unknown) => error)
      expect(failed).toBeInstanceOf(FactoryRequestError)
      expect((failed as Error).message).toBe(`"lucks" must be a whole number from 2 to 200, not ${shown}.`)
    }
    expect('lucks' in report).toBe(false)
    const copy = await withLucks({ ...report }, 5).then(() => null, (error: unknown) => error)
    expect(copy).toBeInstanceOf(Error)
    expect(copy).not.toBeInstanceOf(FactoryRequestError)
    expect((copy as Error).message).toContain('the very report runScenario returned')
  })

  it('works one count out at a time: a second waits for the first, and both are right', async () => {
    const doc = reviewed()
    const order: string[] = []
    const long = withLucks(runScenario(doc, {}, NOW), 30).then((report) => {
      order.push('thirty')
      return report
    })
    // Asked while the first is worked out: two lucks would be done long before thirty if the two ran side by side.
    const short = withLucks(runScenario(doc, { whatIf: 'A slower model' }, NOW), 2).then((report) => {
      order.push('two')
      return report
    })
    const [thirty, two] = await Promise.all([long, short])
    expect(order).toEqual(['thirty', 'two'])
    expect((thirty.lucks as LucksCounted).digest).toBe(tallyDigest(countOf(thirty, 30)))
    expect((two.lucks as LucksCounted).digest).toBe(tallyDigest(countOf(two, 2)))
    expect((two.lucks as LucksCounted).without?.digest).toBe(tallyDigest(countOf(two, 2, true)))
    // A count that fails does not hold up the next.
    await expect(withLucks(runScenario(doc, {}, NOW), 1000)).rejects.toBeInstanceOf(FactoryRequestError)
    expect(((await withLucks(runScenario(doc, {}, NOW), 2)).lucks as LucksCounted).of).toBe(2)
  })

  it('calls a count off when whoever asked for it has gone: the report is answered as it is, and the next count does not wait', async () => {
    const doc = reviewed()
    const plain = runScenario(doc, {}, NOW)
    // Gone at the fourth time of asking, between two slices of a run: it is not asked again, and nothing is counted.
    let times = 0
    const report = runScenario(doc, {}, NOW)
    const answer = await withLucks(report, 200, () => (times += 1) > 3)
    expect(times).toBe(4)
    expect(answer).toBe(report)
    expect(answer).toEqual(plain)
    expect('lucks' in answer).toBe(false)
    // A count that waits in the line when its asker goes is not begun; the one asked after it is whole and right.
    const order: string[] = []
    let gone = false
    const first = withLucks(runScenario(doc, {}, NOW), 30).then((one) => {
      order.push('thirty')
      return one
    })
    const left = withLucks(runScenario(doc, {}, NOW), 200, () => gone).then((one) => {
      order.push('left')
      return one
    })
    const next = withLucks(runScenario(doc, {}, NOW), 2).then((one) => {
      order.push('two')
      return one
    })
    gone = true
    const [thirty, none, two] = await Promise.all([first, left, next])
    expect(order).toEqual(['thirty', 'left', 'two'])
    expect((thirty.lucks as LucksCounted).digest).toBe(tallyDigest(countOf(thirty, 30)))
    expect('lucks' in none).toBe(false)
    expect(none.text).toBe(plain.text)
    expect((two.lucks as LucksCounted).digest).toBe(tallyDigest(countOf(two, 2)))
    // With nobody to say so a count is never called off; and a number that is not allowed is refused all the same.
    expect(((await withLucks(runScenario(doc, {}, NOW), 2, () => false)).lucks as LucksCounted).of).toBe(2)
    await expect(withLucks(runScenario(doc, {}, NOW), 1000, () => true)).rejects.toBeInstanceOf(FactoryRequestError)
  })

  it('is not moved by a change made to the document while it counts: the lucks are asked as the one run was', async () => {
    const doc = reviewed()
    const report = runScenario(doc, {}, NOW)
    const expected = tallyDigest(countOf(report, 10))
    const counting = withLucks(report, 10)
    // The document is changed in the turn after the count began: the reviewer works alone no more, and the scenario is gone.
    doc.nodes.reviewer.factory = { ...doc.nodes.reviewer.factory, workers: 9 }
    if (doc.factory) doc.factory.scenarios = []
    expect(((await counting).lucks as LucksCounted).digest).toBe(expected)
  })
})

describe('on a shipped example: the reference\'s mail day', () => {
  it('says the forty as the card counts them, and gives way to the event loop while it counts', async () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no example')
    const request = { scenario: 'Every email, then in batches' }
    const plain = runScenario(doc, request, NOW)
    const report = runScenario(doc, request, NOW)
    // Turns of the event loop while the count is worked out: whatever else waits is answered meanwhile.
    let turns = 0
    let counting = true
    const spin = (): void => {
      if (!counting) return
      turns += 1
      setImmediate(spin)
    }
    setImmediate(spin)
    await withLucks(report, 40)
    counting = false
    expect(turns).toBeGreaterThanOrEqual(40)

    const lucks = report.lucks as LucksCounted
    expect([lucks.of, lucks.from, lucks.to, lucks.same]).toEqual([40, 1, 40, false])
    expect(lucks.verdict.map((row) => [row.group, row.count])).toEqual([['keepsUp', 37], ['fallsBehind', 3]])
    expect(lucks.verdict[1].lucks).toEqual([4, 15, 20])
    expect(lucks.verdict[1].at).toEqual([{ shape: 'n_inbox', name: 'Inbox', count: 3 }])
    expect(lucks.verdict[0].lucks).toHaveLength(37)
    expect(lucks.checks).toEqual([
      { say: 'Times a person was needed under 20', met: 40, notMet: 0, unknown: 0, notOn: [] },
      { say: 'Cost for each one done under $0.60', met: 39, notMet: 1, unknown: 0, notOn: [20] },
    ])
    expect(lucks.luck).toEqual({ seed: 1, standing: 'among', betterThan: 26 })
    expect([lucks.worst, lucks.typical, lucks.best]).toEqual([20, 24, 32])
    expect(lucks.digest).toBe(tallyDigest(countOf(report, 40)))
    const { lines, from, to } = blockOf(report.text)
    expect(lines.slice(from, to)).toEqual([
      'Over 40 runs (1 to 40):',
      '- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).',
      '- Expected: Times a person was needed under 20: met on all 40.',
      '- Expected: Cost for each one done under $0.60: met on 39 (not on run 20).',
      '- Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.',
      '- Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.',
    ])
    expect(lines[to + 1]).toBe('Simulated in Superglass, run 1. 30 of 39 shapes run on usual numbers.')
    expect([...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')).toBe(noTry(plain.text))
  })

  it('does not send its reader to try another luck above a count of forty: that one sentence goes, and the rest of its line stays', async () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no example')
    const request = { scenario: 'Every email, then in batches' }
    const plain = runScenario(doc, request, NOW)
    // One run alone says it, in the words of its one writer, and goes on in the same line.
    const REST = 'This run lasts a working day: a line that forms overnight cannot show. Change "Runs for" under Load in Simulate.'
    const was = plain.text.split('\n').find((line) => line.startsWith('Cannot say: ')) ?? ''
    expect(was.startsWith(`Cannot say: ${TRY_OTHER_LUCK} ${REST} `)).toBe(true)
    const report = await withLucks(runScenario(doc, request, NOW), 40)
    const { lines, from, to } = blockOf(report.text)
    expect(lines[from]).toBe('Over 40 runs (1 to 40):')
    // The answer that counts forty runs: nothing of "try it", and the line is the one it was without that sentence.
    expect(report.text).not.toContain('Different chances change this')
    expect(report.text).not.toContain('One luck.')
    expect(lines.filter((line) => line.startsWith('Cannot say: '))).toEqual([`Cannot say: ${was.slice(`Cannot say: ${TRY_OTHER_LUCK} `.length)}`])
    // Every other line of the run's own text is the line it was, but for the card's note of few pieces of work:
    // above a count it goes, though these forty differ, and the rest of its line stays.
    const own = [...lines.slice(0, from), ...lines.slice(to + 1)]
    const before = plain.text.split('\n')
    expect(own).toHaveLength(before.length)
    expect(plain.text).toContain(` ${FEW_PIECES}\n`)
    expect(own.filter((line, index) => line !== before[index])).toEqual([before.find((line) => line.endsWith(FEW_PIECES))?.slice(0, -FEW_PIECES.length - 1), ...lines.filter((line) => line.startsWith('Cannot say: '))])
    expect(report.text).not.toContain(FEW_PIECES)
  })
})

describe('an answer that says what other lucks give does not say of other luck what its own block denies', () => {
  it('where the sentence stands alone after "Cannot say:" the line goes, and no empty line is left doubled', async () => {
    const doc = reviewed()
    const plain = runScenario(doc, {}, NOW)
    const alone = (text: string): string => text.replace(/\nCannot say: [^\n]*\n/, `\nCannot say: ${TRY_OTHER_LUCK}\n`)
    expect(alone(plain.text)).not.toBe(plain.text)
    const report = runScenario(doc, {}, NOW)
    report.text = alone(report.text)
    await withLucks(report, 6)
    expect(report.text).not.toContain('Cannot say')
    expect(report.text).not.toContain('\n\n\n')
    const { lines, from, to } = blockOf(report.text)
    expect([...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')).toBe(alone(plain.text).replace(`\nCannot say: ${TRY_OTHER_LUCK}\n`, '\n'))
    // Behind another sentence of that line it goes too, and the two around it stand a space apart.
    const between = runScenario(doc, {}, NOW)
    between.text = between.text.replace(/\nCannot say: [^\n]*\n/, `\nCannot say: 2 of 4 shapes run on usual numbers. ${TRY_OTHER_LUCK} Work has no price here.\n`)
    await withLucks(between, 6)
    expect(between.text).toContain('\nCannot say: 2 of 4 shapes run on usual numbers. Work has no price here.\n')
  })

  it('where nothing is counted because chance plays no part the sentence goes too; a count that was called off leaves the text as it was', async () => {
    const doc = reviewed()
    // The lead's part asked with a moment: the bottleneck's block is said, and with it what one run cannot say.
    const plain = runScenario(doc, { part: 'lead', at: 60 }, NOW)
    expect(plain.text).toContain(`\nCannot say: ${TRY_OTHER_LUCK}`)
    const lead = await withLucks(runScenario(doc, { part: 'lead', at: 60 }, NOW), 40)
    expect(lead.lucks).toEqual({ of: 0, why: 'One piece of work goes the main way: chance plays no part.' })
    expect(lead.text).toContain('\nNo runs were counted. One piece of work goes the main way: chance plays no part.\n')
    expect(lead.text).not.toContain('Different chances change this')
    const block = blockOf(lead.text)
    expect([...block.lines.slice(0, block.from), ...block.lines.slice(block.to + 1)].join('\n')).toBe(noTry(plain.text))
    // Nobody reads a count that was called off: nothing is counted and nothing of the text is touched.
    const left = await withLucks(runScenario(doc, {}, NOW), 200, () => true)
    expect('lucks' in left).toBe(false)
    expect(left.text).toBe(runScenario(doc, {}, NOW).text)
    expect(left.text).toContain(TRY_OTHER_LUCK)
  })

  it('where every luck gives the same run the note that other luck changes a run of few pieces of work goes; where the lucks differ it stays', async () => {
    // No chance anywhere: every time is fixed and there is one way on. 73 pieces of work in the day: under a hundred.
    const fixed: CaseSpec = {
      shapes: [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 0 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600, varies: 0, cost: 0.9, tokens: 60_000 },
        { id: 'merged', label: 'Merged', by: 'system' },
      ],
      connectors: [{ id: 'toAgent', from: 'tickets', to: 'agent' }, { id: 'toMerged', from: 'agent', to: 'merged' }],
    }
    const doc = withScenarios(fixed, [scenario({ id: 'steady', name: 'A steady day', load: 'stream', clock: { lasts: DAY } })])
    const plain = runScenario(doc, {}, NOW)
    // One run alone says it, as a line of its own between two empty ones.
    expect(plain.text).toContain(`\n\n${FEW_PIECES}\n\n`)
    const report = await withLucks(runScenario(doc, {}, NOW), 12)
    expect((report.lucks as LucksCounted).same).toBe(true)
    const { lines, from, to } = blockOf(report.text)
    expect(lines.slice(from, to)).toEqual(['Over 12 runs (1 to 12):', '- Every run comes out the same: nothing here is left to chance.'])
    expect(report.text.toLowerCase()).not.toContain('other luck')
    expect(report.text).not.toContain('\n\n\n')
    expect([...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')).toBe(plain.text.replace(`${FEW_PIECES}\n\n`, ''))
    // Said at the end of another line, it leaves that line as it was before it.
    const shared = runScenario(doc, {}, NOW)
    shared.text = shared.text.replace(`\n\n${FEW_PIECES}\n`, `\n\n1 still open at the end, for 2 h. ${FEW_PIECES}\n`)
    await withLucks(shared, 12)
    expect(shared.text).toContain('\n\n1 still open at the end, for 2 h.\n\n')
    expect(shared.text.toLowerCase()).not.toContain('other luck')
    // Lucks that differ: the count says by how much, and the note goes there too.
    const mixed = await withLucks(runScenario(reviewed(), {}, NOW), 6)
    expect((mixed.lucks as LucksCounted).same).toBe(false)
    expect(mixed.text).not.toContain(FEW_PIECES)
  })
})
