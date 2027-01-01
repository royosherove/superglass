import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The texts are put together from what other modules write (12.2). Each of those writers is the real one here,
// unless a test says what it is to answer: so the putting together can be tried on answers of a known shape.
const fake = vi.hoisted(() => ({
  results: null as string | null,
  trace: null as string | null,
  findings: null as Array<Record<string, unknown>> | null,
  /** What is worth a look about one piece of work alone (`findingsOf` with `caseId`). */
  caseFindings: null as Array<Record<string, unknown>> | null,
  adviceFails: false,
  /** The bottleneck's block of a run's text (`bottleneckText`). */
  bottleneck: null as string | null,
}))
vi.mock('../factory/bottleneck', async (original) => {
  const real = await original<typeof import('../factory/bottleneck')>()
  return { ...real, bottleneckText: (...args: Parameters<typeof real.bottleneckText>) => fake.bottleneck ?? real.bottleneckText(...args) }
})
vi.mock('../factory/simulate', async (original) => {
  const real = await original<typeof import('../factory/simulate')>()
  return { ...real, resultsText: (...args: Parameters<typeof real.resultsText>) => fake.results ?? real.resultsText(...args) }
})
vi.mock('../factory/observe', async (original) => {
  const real = await original<typeof import('../factory/observe')>()
  return { ...real, traceText: (...args: Parameters<typeof real.traceText>) => fake.trace ?? real.traceText(...args) }
})
vi.mock('../factory/findings', async (original) => {
  const real = await original<typeof import('../factory/findings')>()
  return { ...real, findingsOf: (...args: Parameters<typeof real.findingsOf>) => (args[3]?.caseId !== undefined ? (fake.caseFindings ?? fake.findings) : fake.findings) ?? real.findingsOf(...args) }
})
vi.mock('../factory/advice', async (original) => {
  const real = await original<typeof import('../factory/advice')>()
  return {
    ...real,
    adviseFactory: (...args: Parameters<typeof real.adviseFactory>) => {
      if (fake.adviceFails) throw new Error('This drawing cannot be read.')
      return real.adviseFactory(...args)
    },
  }
})

import { adviseFactory, fixesFor, intendedWords, readDrawing } from '../factory/advice'
import type { Finding, Fix } from '../factory/advice'
import { bottleneckText } from '../factory/bottleneck'
import { officeWords } from '../factory/build'
import { readFactory, readRun, simulate } from '../factory/engine'
import type { CaseSummary, FactoryGraph } from '../factory/engine'
import { batchWithInbox, doorway, lineWithReviewer } from '../factory/engine/testcases'
import type { CaseSpec } from '../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import { findingsOf, sayAnswer, sayExpectation } from '../factory/findings'
import { traceText } from '../factory/observe'
import { describeChange, numbersNobodySet, resultsText, verdict, verdictText } from '../factory/simulate'
import { constraintOf } from '../factory/waits'
import { runHeadline, setupLine } from '../factory/words'
import { CONCEPT_GROUPS } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { loadWords } from '../model/factory'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument, FactoryRun, Scenario } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { factoryReport, FactoryRequestError, readRunRequest, runScenario, scenarioBeats, scenarioList, scenarioNamed, withKeptRun, withKeptRunsOf } from './factory'
import { describeFactory, describeRun, describeScenario, factoryProblems, stripWords, workAsked } from './factoryText'
import type { DescribeRunOptions } from './factoryText'
import { startsAgainBy } from './stepWords'
import { applyOps, createFromOps } from './ops'
import { describeDocument } from './outline'
import { workToFollow } from './view'

/**
 * The texts of the AI factory side (docs/design/ai-factory-spec.md, 12.2 and 12.3). Two kinds of drawing stand
 * under them: the worked example of the agent skill, built with the very files the skill ships, and the
 * fixtures every view tests on (`src/factory/engine/testcases.ts`), on records the product's engine makes.
 */

const OPS = JSON.parse(readFileSync(new URL('../../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8')) as unknown[]
const STORY = JSON.parse(readFileSync(new URL('../../skills/superglass/examples/ticket-line.scenario.json', import.meta.url), 'utf8')) as Record<string, unknown>

function line(): ArchDocument {
  const made = createFromOps('Ticket line', OPS).doc
  return applyOps(made, [{ ...STORY, op: 'setScenario', scenario: 'Ticket to merged pull request' }]).doc
}

/** One of the examples the app ships with. */
function sampleDoc(id: string): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`There is no example called ${id}.`)
  return doc
}

/** A fixture as a document with scenarios of its own. */
function withScenarios(spec: CaseSpec, scenarios: Scenario[]): ArchDocument {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios, kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** "A line with a reviewer", two days of it, with two what-ifs; and a tour of the same drawing. */
function reviewed(): { doc: ArchDocument; graph: FactoryGraph; days: Scenario } {
  const days = scenario({
    id: 'days',
    name: 'Two days',
    load: 'stream',
    clock: { lasts: 2 * DAY },
    whatIfs: [
      { id: 'w_second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      { id: 'w_slow', name: 'A slower model', changes: [{ target: { node: 'model' }, set: { takes: 18 } }] },
    ],
  })
  const tour = scenario({ id: 'tour', name: 'Round the line', steps: [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }, { id: 't2', hops: [], say: 'A person reads every one.', at: { node: 'reviewer' } }] })
  const doc = withScenarios(lineWithReviewer(), [days, tour])
  return { doc, graph: readFactory(doc), days }
}

/** "A batch with a call into an inbox": one answer in ten is "rejected", which has no way on, so work fails there. */
function batched(): { doc: ArchDocument; graph: FactoryGraph; days: Scenario } {
  const days = scenario({
    id: 'days',
    name: 'Three days of mail',
    load: 'stream',
    clock: { lasts: 3 * DAY },
    expects: [{ measure: 'leadTime', is: 'under', value: 60 }, { measure: 'cost', is: 'under', value: 1_000_000, say: 'It stays cheap.' }],
  })
  const doc = withScenarios(batchWithInbox(), [days])
  return { doc, graph: readFactory(doc), days }
}

/** The place of each group in the list of what is left to fix (8.5). */
const GROUP_PLACE = { error: 0, warning: 1, hint: 2 } as const

/** True for two findings that are one row: the same code, at the same place, in the same words. */
function sameFinding(a: Finding, b: Finding): boolean {
  return a.code === b.code && a.say === b.say && JSON.stringify(a.at) === JSON.stringify(b.at)
}

/** The lines of a text that say something, without their indent. */
function said(text: string): string[] {
  return text
    .split('\n')
    .map((one) => one.trim())
    .filter((one) => one !== '')
}

/** True when every line of `part` stands in `text`, in the same order. */
function holdsWhole(text: string, part: string): boolean {
  const lines = said(text)
  let at = 0
  for (const wanted of said(part)) {
    at = lines.indexOf(wanted, at)
    if (at < 0) return false
    at += 1
  }
  return true
}

function fixNames(fixes: readonly Fix[]): string {
  return fixes.map((fix) => JSON.stringify((fix.choices ?? []).length > 0 ? `${fix.label} (${(fix.choices ?? []).map((choice) => choice.label).join(', ')})` : fix.label)).join(' · ')
}

/**
 * Every line the writers of 12.2 give for a run: the strip's headline, the results, what is worth a look with
 * its fixes, the trace, the bottleneck's block of a load (`bottleneckText`: ai-factory-toc.md, T8.1), and the
 * line that says it is simulated. `describeRun` may say nothing else.
 */
function writersLines(run: FactoryRun, graph: FactoryGraph, doc: ArchDocument, options: DescribeRunOptions = {}): Set<string> {
  const reader = readRun(run, graph)
  const lines = new Set<string>(['Worth a look:', simulatedWith(run, graph, doc)])
  const add = (text: string): void => said(text).forEach((one) => lines.add(one))
  const strip = stripWords(run, graph)
  add([strip.before, strip.text].filter(Boolean).join(' · '))
  const whatIf = run.whatIf ? ((run.scenario.whatIfs ?? []).find((one) => one.id === run.whatIf?.id) ?? null) : null
  if (run.part !== 'lead') add(resultsText(run, graph, reader, { was: options.was ?? null, whatIf, doc }))
  // Of a lead the results give the shapes that waited most, and no more.
  else waitedBlock(resultsText(run, graph, reader, { was: null, whatIf, doc })).forEach((one) => lines.add(one))
  // What is worth a look: of a load with its bottleneck handed in (R7), as the run's text and a trace hand it in.
  const held = run.part === 'load' && run.totals.started > 0 ? { constraint: constraintOf(run, graph, reader, verdict(run, graph, reader, options.was ?? null)) } : {}
  for (const finding of findingsOf(run, graph, reader, held)) {
    add(`- ${finding.say}`)
    const fixes = finding.advice ? fixesFor(finding.advice.code, finding.advice.at, doc, graph, finding.advice.outcome) : []
    if (fixes.length > 0) add(`Fixes: ${fixNames(fixes)}`)
  }
  if (run.part === 'lead' && run.checks.length > 0) {
    lines.add('Expected:')
    for (const one of expectedOf(run, graph)) lines.add(one)
  }
  if (options.trace !== undefined) {
    const asked = workAsked(run, reader, options.trace)
    add('none' in asked ? asked.none : traceText(run, graph, reader, asked.work.case, held))
  }
  // The bottleneck's block: of a load always; of a lead when something of it is asked. For the agent.
  if (run.part === 'load' || options.plays === true || options.at !== undefined) {
    // How many shapes run on usual numbers is the last line's to say: the block is told so.
    add(bottleneckText(run, graph, reader, verdict(run, graph, reader, options.was ?? null), { doc, scenario: options.scenario ?? run.scenario, for: 'agent', ...(options.plays ? { plays: true } : {}), ...(options.at === undefined ? {} : { at: options.at }), ...(options.trials ? { trials: options.trials } : {}), usualSaid: numbersNobodySet(doc, graph).unset > 0 }))
  }
  return lines
}

/** The block of the results that lists the shapes that waited most (10.9): its heading and its rows, or the one line that says no work waited. */
function waitedBlock(results: string): string[] {
  return (
    results
      .split(/\n{2,}/)
      .map((block) => said(block))
      .find((block) => block[0] === 'Waited most:' || block[0] === 'No work waited at any shape.') ?? []
  )
}

/** The last line of every text of a run (10.9): that it is simulated, with which luck, and how many shapes run on usual numbers, as the results of a load end. */
function simulatedWith(run: FactoryRun, graph: FactoryGraph, doc: ArchDocument): string {
  const numbers = numbersNobodySet(doc, graph)
  return numbers.unset > 0 ? `Simulated in Superglass, run ${run.seed}. ${numbers.say}` : `Simulated in Superglass, run ${run.seed}.`
}

/** The expectations of a run with their answers, one line each, in the words of the one writer of each (`sayExpectation`, `sayAnswer`). */
function expectedOf(run: FactoryRun, graph: FactoryGraph): string[] {
  return run.checks.map((entry) => {
    const said = sayExpectation(entry.check, graph)
    return `- ${said.charAt(0).toUpperCase()}${said.slice(1)}: ${sayAnswer(entry, run, graph)}${entry.passed === null ? '' : entry.passed ? ' (met)' : ' (not met)'}`
  })
}

beforeEach(() => {
  fake.results = null
  fake.trace = null
  fake.findings = null
  fake.caseFindings = null
  fake.adviceFails = false
  fake.bottleneck = null
})

describe('describeFactory (12.2, first row)', () => {
  it('says, in this order: the lines that read the drawing, the parts by family, the connectors that are not plain hand-offs, what is left to fix, the scenarios', () => {
    const doc = line()
    const graph = readFactory(doc)
    const text = describeFactory(doc)
    // The first lines are advice's reading of the drawing, as Build's tab says it.
    expect(text.startsWith(`${readDrawing(doc, graph).join('\n')}\n\nParts\n`)).toBe(true)
    const places = ['\nParts\n', '\nConnectors that are not plain hand-offs\n', '\nTo fix (', '\nScenarios\n', '\nKinds of work: ', '\nOffice hours: '].map((heading) => text.indexOf(heading))
    expect(places.every((place) => place > 0)).toBe(true)
    expect([...places].sort((a, b) => a - b)).toEqual(places)

    // A part: who does the work, its numbers as the stage says them under the shape, how it can end, what it costs, and, marked, what was set on it.
    const numbers = (id: string): string => setupLine(graph.stations.get(id)!)!.text
    expect(text).toContain(`  Harnesses\n    n2 "Coding agent" [claude-code]: an agent · ${numbers('n2')} · $0.90 a visit, 60,000 tokens · set: 2 at once, 3 laps at most\n`)
    expect(text).toContain(`  People\n    n4 "Reviewer" [reviewer]: a person · ${numbers('n4')} · ends approved 80%, sent back with changes 20% · set: 30 min\n`)
    expect(text).toContain(`  Triggers\n    n1 "Ticket" [new-ticket]: a source · ${numbers('n1')}\n`)
    expect(text).toContain('    n5 "Merged" [pull-request]: a system\n')
    // The plain hand-offs (e1, e2) are not listed; one that asks for an outcome is.
    expect(text).toContain('  e4 "red": n3 "CI" -> n2 "Coding agent": hand-off, on failed\n')
    expect(text).not.toMatch(/^ {2}e1[: ]/m)
    expect(text).not.toMatch(/^ {2}e2[: ]/m)
    expect(text).toContain(`  "Ticket to merged pull request" (s1): ${loadWords(doc, doc.factory!.scenarios[0])}, told in 6 steps\n  "A working day" (builtin:day, built in): `)
    expect(text).toContain('Kinds of work: built in: request, event, signal, task,')
    // The office hours as Build says them under "Works" (`officeWords`): one writer, one wording.
    expect(text).toContain(`Office hours: ${officeWords({ from: 9, to: 17, weekends: false })}\n`)
    expect(text).toContain('Office hours: Mon to Fri, 9 to 17\n')
    // Nothing of the text it was before.
    for (const gone of ['will run', 'What would not run', 'Nothing stands in the way', 'set on the shape']) expect(text).not.toContain(gone)
  })

  it('lists what is left to fix as advice has it: numbered, each sentence as the dock says it, its fixes by name under it', () => {
    const doc = line()
    const graph = readFactory(doc)
    const findings = adviseFactory(doc, graph)
    expect(findings.length).toBeGreaterThan(0)
    const text = describeFactory(doc)
    const first = findings[0]
    expect(text).toContain(`\nTo fix (1 worth fixing):\n  1. Worth fixing: ${first.say} (${first.code}, shape n2)\n     Fixes: ${fixNames(first.fixes)}\n`)
    expect(first.fixes.length).toBeGreaterThan(0)
    // The engine has a sentence of its own for the same thing: it is not said.
    for (const problem of graph.problems) expect(text).not.toContain(problem.say)
  })

  it('on "A line to finish" has exactly the sentences advice gives, and the same list as data', () => {
    const sample = sampleDoc('line-to-finish')
    const doc = flattenToRoot(sample)
    const graph = readFactory(doc)
    const findings = adviseFactory(doc, graph)
    const text = describeFactory(sample)
    const listed = [...text.matchAll(/^ {2}(\d+)\. (Will not run|Worth fixing|Ideas): (.*) \((\w+), [^()]*\)$/gm)]
    expect(listed.map((match) => match[3])).toEqual(findings.map((finding) => finding.say))
    expect(listed.map((match) => Number(match[1]))).toEqual(findings.map((_, index) => index + 1))
    expect(listed.map((match) => match[4])).toEqual(findings.map((finding) => finding.code))
    // The three the example ships with (7.4, H): a loop with no limit, a bad outcome with no way on, shapes no work can get to.
    expect(findings.map((finding) => finding.code).sort()).toEqual(['badEndsHere', 'loopWithoutLimit', 'unreached'])
    for (const finding of findings) expect(text).toContain(`${finding.say} (${finding.code}, shape ${'node' in finding.at ? finding.at.node : ''})\n     Fixes: ${fixNames(finding.fixes)}\n`)

    const report = factoryReport(sample)
    expect(report.text).toBe(text)
    expect(report.problems).toEqual(
      findings.map((finding) => ({
        level: finding.level,
        group: 'Worth fixing',
        code: finding.code,
        title: finding.title,
        say: finding.say,
        at: finding.at,
        ...(finding.outcome === undefined ? {} : { outcome: finding.outcome }),
        fixes: finding.fixes.map((fix) => fix.label),
        canBeIntended: finding.intendedAt !== null,
      })),
    )
  })

  it('leaves out what was marked as intended, and lists it as a decision', () => {
    const { doc } = applyOps(line(), [{ op: 'updateShape', shape: 'Coding agent', factory: { facts: { 'intended.badEndsHere': 'yes', owner: 'Platform' } } }])
    const text = describeFactory(doc)
    expect(text).toContain('\nNothing to fix.\n')
    expect(text).toContain(`\nMarked as intended\n  n2 "Coding agent": ${intendedWords('badEndsHere')} (intended.badEndsHere)\n`)
    // What was said about the shape stays with the shape; the mark is not said there a second time.
    expect(text).toContain('      said: owner: Platform\n')
    expect(factoryReport(doc).problems).toEqual([])
    expect(describeFactory(line())).not.toContain('Marked as intended')
  })

  it('names calls, uses and relations, the shapes that take no part, the document\'s own kinds and its office hours', () => {
    const { doc } = applyOps(line(), [
      { op: 'addShape', concept: 'model', label: 'Model' },
      { op: 'addShape', concept: 'computer', label: 'Sandbox' },
      { op: 'addShape', kind: 'note', label: 'Remember the audit' },
      { op: 'connect', from: 'Coding agent', to: 'Model', factory: { times: 8 } },
      { op: 'connect', from: 'Coding agent', to: 'Sandbox' },
      { op: 'connect', from: 'Remember the audit', to: 'CI' },
      { op: 'setWorkKind', id: 'tax-form', name: 'tax form' },
      { op: 'setFactory', office: { from: 8, to: 18.5, weekends: true } },
    ])
    const text = describeFactory(doc)
    expect(text).toMatch(/\n {2}e\d+: n2 "Coding agent" -> n6 "Model": call x8/)
    expect(text).toMatch(/\n {2}e\d+: n2 "Coding agent" -> n7 "Sandbox": uses/)
    expect(text).toMatch(/\n {2}e\d+: n8 "Remember the audit" -> n3 "CI": relation/)
    expect(text).toContain('  Take no part: n8 "Remember the audit"')
    expect(text).toContain("Kinds of work: the document's own: tax form (tax-form); built in: request,")
    expect(text).toContain(`Office hours: ${officeWords({ from: 8, to: 18.5, weekends: true })}\n`)
    expect(text).toContain('Office hours: Every day, 8 to 18:30\n')
    for (const gone of ['08:00', 'weekends too', 'not at weekends']) expect(text).not.toContain(gone)
  })

  it("says a hand-off's share as what it is: a weight, and with the graph the share of the work it comes to", () => {
    const doc = factoryDoc(
      [
        { id: 'in', label: 'In', role: 'source', by: 'system', every: 600 },
        { id: 'sort', label: 'Sort', by: 'code' },
        { id: 'few', label: 'Few', by: 'person', outcomes: { approved: 0.5, changed: 0.5 } },
        { id: 'most', label: 'Most', by: 'code' },
        { id: 'model', label: 'Model', by: 'system' },
        { id: 'again', label: 'Again', by: 'code' },
        { id: 'aside', label: 'Aside', by: 'code' },
      ],
      [
        { id: 'toSort', from: 'in', to: 'sort' },
        { id: 'toFew', from: 'sort', to: 'few', share: 30 },
        { id: 'toMost', from: 'sort', to: 'most', share: 70 },
        { id: 'ask', from: 'sort', to: 'model', role: 'call', share: 0.25 },
        { id: 'backA', from: 'few', to: 'again', on: 'changed', share: 30 },
        { id: 'backB', from: 'few', to: 'aside', on: 'changed', share: 70 },
      ],
    )
    const text = describeFactory(doc)
    // Of what leaves with one outcome: after "as" the outcome's name (`outcomeName`), "on" what it is called by itself.
    expect(text).toContain('  backA: few "Few" -> again "Again": hand-off, on sent back with changes, 30% of what leaves Few as changed\n')
    expect(text).not.toContain('as sent back with changes')
    // The tag the connector carries on the stage, in a sentence; never "3000%".
    expect(text).toContain('  toFew: sort "Sort" -> few "Few": hand-off, 30% of what leaves Sort\n')
    expect(text).toContain('  toMost: sort "Sort" -> most "Most": hand-off, 70% of what leaves Sort\n')
    expect(text).toContain('  ask: sort "Sort" -> model "Model": call, in 25% of visits')
    expect(text).not.toMatch(/\d{3,}%/)
    // The outline has no graph to ask: it says the weight.
    const outline = describeDocument(doc)
    expect(outline).toMatch(/-> few "Few" \(toFew, weight 30\)/)
    expect(outline).toMatch(/-> model "Model" \(ask, [^)]*call, in 25% of visits\)/)
  })

  it('says so when there is nothing to fix, when every connector is a plain hand-off, and when nothing takes part', () => {
    const { doc } = createFromOps('Two', [
      { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
      { op: 'addShape', concept: 'service', label: 'Orders' },
      { op: 'connect', from: 'Ticket', to: 'Orders' },
    ])
    const text = describeFactory(doc)
    expect(text).toContain('\nEvery connector is a plain hand-off.\n')
    expect(text).toContain(adviseFactory(doc, readFactory(doc)).length === 0 ? '\nNothing to fix.\n' : '\nTo fix (')
    const empty = describeFactory(createFromOps('Empty', []).doc)
    expect(empty).toContain('Parts\n  none take part')
    expect(empty).toContain('\nNothing to fix.\n')
  })

  it('still says what will not run when the adviser cannot read a drawing: the engine\'s list stands in, with no fixes', () => {
    const doc = line()
    const graph = readFactory(doc)
    fake.adviceFails = true
    const list = factoryProblems(doc)
    expect(list.map((finding) => [finding.code, finding.level, finding.say])).toEqual(graph.problems.map((problem) => [problem.code, problem.level, problem.say]))
    expect(list.every((finding) => finding.fixes.length === 0 && finding.intendedAt === null)).toBe(true)
    expect(factoryReport(doc).problems.map((problem) => problem.fixes)).toEqual(list.map(() => []))
  })

  it('lists what is left to fix in the order of the dock (8.5): what will not run, then what is worth fixing, then the ideas', () => {
    // Check 13's state: a connector that two stories name is deleted.
    const ticket = structuredClone(flattenToRoot(sampleDoc('ticket-to-pull-request'))) as ArchDocument
    delete ticket.edges.e_pull_request_to_ci
    const graph = readFactory(ticket)
    const list = factoryProblems(ticket)
    expect(list.map((finding) => GROUP_PLACE[finding.level])).toEqual(list.map((finding) => GROUP_PLACE[finding.level]).sort((a, b) => a - b))
    expect(list[0]).toMatchObject({ level: 'error', code: 'stepWithoutConnector' })
    expect(list.filter((finding) => finding.level === 'error').length).toBeGreaterThan(1)
    expect(list.some((finding) => finding.level === 'warning' && !('scenario' in finding.at))).toBe(true)
    // With a scenario in hand the dock lists advice's rows for it: every one is in this list, in the dock's order.
    const stories = ticket.factory!.scenarios
    expect(stories.length).toBeGreaterThan(1)
    for (const story of stories) {
      const dock = adviseFactory(ticket, graph, story)
      expect(dock[0].level, story.name).toBe('error')
      const places = dock.map((row) => list.findIndex((finding) => sameFinding(finding, row)))
      expect(places.every((place) => place >= 0), story.name).toBe(true)
      expect([...places].sort((a, b) => a - b), story.name).toEqual(places)
    }
    // The data and the text are that list: the text numbers it as it stands, so "the first two" are the dock's.
    const report = factoryReport(ticket)
    expect(report.problems.map((problem) => [problem.level, problem.say])).toEqual(list.map((finding) => [finding.level, finding.say]))
    const numbered = [...report.text.matchAll(/^ {2}(\d+)\. (?:(Will not run|Worth fixing): )?(.*) \((\w+), [^()]*\)$/gm)]
    expect(numbered.map((match) => [Number(match[1]), match[2], match[3]])).toEqual(list.map((finding, index) => [index + 1, finding.level === 'error' ? 'Will not run' : 'Worth fixing', finding.say]))
    const count = (level: Finding['level']): number => list.filter((finding) => finding.level === level).length
    expect(report.text).toContain(`\nTo fix (${count('error')} will not run, ${count('warning')} worth fixing):\n  1. Will not run: ${list[0].say} (stepWithoutConnector, scenario ${JSON.stringify(stories[0].name)}, step `)
  })

  it('holds what each scenario of the document cannot do, and keeps the ideas apart, numbered on', () => {
    const reference = structuredClone(flattenToRoot(sampleDoc('agent-platform-2027'))) as ArchDocument
    delete reference.edges.e_file_to_filing
    const close = scenarioNamed(reference, 'Month-end close')
    const gone = adviseFactory(reference, readFactory(reference), close).find((finding) => finding.code === 'stepWithoutConnector')!
    expect(gone.say).toMatch(/^Step \d+ names a connector that is not in the drawing\.$/)
    const report = factoryReport(reference)
    // What will not run comes first, though it is a scenario's and the drawing's own findings are read before it.
    expect(report.problems[0]).toEqual({ level: 'error', group: 'Will not run', code: 'stepWithoutConnector', title: gone.title, say: gone.say, at: gone.at, fixes: gone.fixes.map((fix) => fix.label), canBeIntended: false })
    const levels = report.problems.map((problem) => problem.level)
    expect(levels.map((level) => GROUP_PLACE[level])).toEqual(levels.map((level) => GROUP_PLACE[level]).sort((a, b) => a - b))
    const count = (level: Finding['level']): number => levels.filter((one) => one === level).length
    expect([count('error'), count('warning'), count('hint')].every((one) => one > 0)).toBe(true)
    const text = describeFactory(reference)
    expect(text).toBe(report.text)
    expect(text).toContain(`\nTo fix (${count('error')} will not run, ${count('warning')} worth fixing):\n  1. Will not run: ${gone.say} (stepWithoutConnector, scenario "Month-end close", step ${gone.say.match(/\d+/)![0]})\n     Fixes: ${fixNames(gone.fixes)}\n`)
    // The heading counts what the strip counts (2.5: never the ideas); the ideas have a line of their own.
    const idea = report.problems.find((problem) => problem.level === 'hint')!
    expect(text).toContain(`\n\nIdeas (${count('hint')}):\n  ${count('error') + count('warning') + 1}. ${idea.say} (${idea.code}, `)
    expect(text).not.toMatch(/\nTo fix \([^)\n]*idea/)
    expect(text).not.toContain('. Ideas: ')
  })

  it('with ideas only says "Nothing to fix." as the dock does, and lists the ideas under a line of their own (8.6, check 8)', () => {
    for (const id of ['agent-platform-2027', 'ai-software-factory']) {
      const sample = sampleDoc(id)
      const doc = flattenToRoot(sample)
      const ideas = adviseFactory(doc, readFactory(doc))
      expect(ideas.every((finding) => finding.level === 'hint'), id).toBe(true)
      // The reference keeps its one idea about Reviewer; another example may lose its ideas.
      if (id === 'agent-platform-2027') expect(ideas.length, id).toBeGreaterThan(0)
      const text = describeFactory(sample)
      if (ideas.length === 0) {
        expect(text, id).toContain('\n\nNothing to fix.\n\n')
        expect(text, id).not.toContain('Ideas (')
        continue
      }
      expect(text, id).toContain(`\n\nNothing to fix.\n\nIdeas (${ideas.length}):\n  1. ${ideas[0].say} (${ideas[0].code}, `)
      expect(text, id).not.toContain('To fix (')
      // Each idea numbered, with its sentence as the dock says it and its fixes by name under it; the same list as data.
      const listed = [...text.matchAll(/^ {2}(\d+)\. (.*) \((\w+), [^()]*\)$/gm)]
      expect(listed.map((match) => [Number(match[1]), match[2], match[3]]), id).toEqual(ideas.map((finding, index) => [index + 1, finding.say, finding.code]))
      for (const finding of ideas) expect(text, id).toContain(`${finding.say} (${finding.code}, `)
      expect(text, id).toContain(`\n     Fixes: ${fixNames(ideas[0].fixes)}\n`)
      expect(factoryReport(sample).problems.map((problem) => [problem.group, problem.say]), id).toEqual(ideas.map((finding) => ['Ideas', finding.say]))
    }
  })

  it('says of a part with a diagram inside what the stage says under it, once', () => {
    const spec = doorway()
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    const graph = readFactory(doc)
    expect(setupLine(graph.stations.get('first')!, graph)?.text).toBe('work goes inside')
    const inside = (text: string): string[][] =>
      text
        .split('\n')
        .filter((line) => line.includes('work goes inside'))
        .map((line) => line.split(' · ').filter((part) => /inside/.test(part)))
    const doorways = inside(describeFactory(doc))
    expect(doorways).toEqual([['work goes inside'], ['work goes inside']])
    // On an example that ships with diagrams inside its shapes, too.
    const shipped = inside(describeFactory(sampleDoc('ai-software-factory')))
    expect(shipped.length).toBeGreaterThan(1)
    for (const parts of shipped) expect(parts).toEqual(['work goes inside'])
  })

  it('lists the parts by family, in the order of the library', () => {
    const text = describeFactory(sampleDoc('agent-platform-2027'))
    const from = text.indexOf('\nParts\n')
    const headings = text
      .slice(from + 1, text.indexOf('\n\n', from + 1))
      .split('\n')
      .filter((one) => /^ {2}\S/.test(one) && !one.startsWith('  Take no part'))
      .map((one) => one.trim())
    expect(headings.length).toBeGreaterThan(3)
    expect(headings).toEqual([...CONCEPT_GROUPS, 'Other shapes'].filter((family) => headings.includes(family)))
  })
})

describe('describeScenario (12.2, second row)', () => {
  it('gives the name, what it is about, the lead, the load in words, the steps numbered and what it expects', () => {
    const doc = line()
    const story = doc.factory!.scenarios[0]
    expect(describeScenario(doc, story)).toBe(
      [
        `Scenario "Ticket to merged pull request" (s1): ${loadWords(doc, story)}`,
        '  About: One ticket becomes a merged pull request; CI is red once.',
        '  The lead: one piece of work at n1 "Ticket", where the first step starts',
        `  The load: ${loadWords(doc, story)}. Starts Mon 09:00 and runs until the work has ended; run 1`,
        '  Steps:',
        '    1. n1 "Ticket" -> n2 "Coding agent" (e1): The agent picks the ticket up and writes the change.',
        '    2. n2 "Coding agent" -> n3 "CI" (e2): CI runs on the branch.',
        '    3. n3 "CI" -> n2 "Coding agent" (e4): CI is red: the change goes back to the agent.',
        '    4. n2 "Coding agent" -> n3 "CI" (e2): The agent fixes it and CI runs again.',
        '    5. n3 "CI" -> n4 "Reviewer" (e3): CI is green: a reviewer gets the pull request.',
        '    6. n4 "Reviewer" -> n5 "Merged" (e5): The reviewer approves, and it is merged.',
        '  Expected:',
        '    - Merged within two hours (Lead time under 2 h)',
        '',
      ].join('\n'),
    )
    // An expectation is said by its one writer, as the card and the results say it: its own sentence, then the rule that is measured.
    const [check] = story.expects
    const { say: _say, ...rule } = check
    expect(sayExpectation(check, readFactory(doc))).toBe('Merged within two hours')
    expect(sayExpectation(rule, readFactory(doc))).toBe('Lead time under 2 h')
  })

  it('says what is listed with the lead\'s name, a step that is told with the one before it, a caption, and what cannot happen with its fixes', () => {
    const { doc } = applyOps(line(), [
      {
        op: 'setScenario',
        scenario: 'Busy',
        load: 'stream',
        starts: [{ at: 'Ticket', when: 600, count: 5, kind: 'incident' }],
        steps: [{ hop: 'Ticket -> Coding agent', say: 'In.' }, { hop: 'Coding agent -> CI' }, { hop: 'approved', say: 'Straight to merged.', title: 'Skip' }, { say: 'Nothing moves.', at: 'Merged' }],
        changes: [{ shape: 'Reviewer', set: { workers: 6 }, say: 'Six reviewers' }],
        expects: [{ measure: 'line', at: 'Reviewer', is: 'under', value: 10 }, { measure: 'cost', is: 'under', value: 50 }],
        clock: { day: 4, hour: 18, lasts: 86_400, seed: 3 },
      },
    ])
    const busy = doc.factory!.scenarios[1]
    const text = describeScenario(doc, busy)
    expect(text).toContain(`Scenario "Busy" (s2): ${loadWords(doc, busy)}\n`)
    expect(text).toContain('  The lead: one incident at n1 "Ticket"\n')
    expect(text).toContain(`  The load: ${loadWords(doc, busy)}. Starts Fri 18:00 and runs for 1 day; run 3\n`)
    expect(text).toContain('  Sends, beside what the sources send:\n    - 5 incidents at n1 "Ticket", 10 min in\n')
    // A step with a hop and no caption is no stop of its own (4.6): it stands indented under the step before it.
    expect(text).toContain('    1. n1 "Ticket" -> n2 "Coding agent" (e1): In.\n       2. n2 "Coding agent" -> n3 "CI" (e2)\n')
    expect(text).toContain('    3. [Skip] n4 "Reviewer" -> n5 "Merged" (e5): Straight to merged.\n')
    expect(text).toContain('    4. caption at n5 "Merged": Nothing moves.\n')
    // With no sentence of its own an expectation is the rule, in the words of its one writer.
    expect(text).toContain(`  Expected:\n    - ${sayExpectation(busy.expects[0], readFactory(doc))}\n    - ${sayExpectation(busy.expects[1], readFactory(doc))}\n`)
    // Headed as a run's text and the card head them: never "Expects" or "checks".
    expect(text).not.toContain('Expects')
    expect(text).toContain('    - Longest line at Reviewer under 10\n    - Cost under $50\n')
    // What cannot happen is said as advice says it, with its fixes by name: the same sentences the list of scenarios gives.
    const problems = scenarioList(doc).scenarios[1].problems
    expect(problems.length).toBeGreaterThan(0)
    const cannot = adviseFactory(doc, readFactory(doc), busy).filter((finding) => 'scenario' in finding.at)
    expect(problems).toEqual(cannot.map((finding) => finding.say))
    // The step starts where the work is not, at a shape that can start work: an agent reads the operation that starts it again there.
    expect(text).toContain(`  Cannot happen on the drawing as it is:\n    - ${cannot[0].say}\n      Fixes: ${fixNames(cannot[0].fixes)}\n      ${startsAgainBy(busy.id, busy.steps[2].id)}\n`)
    // Its own change in words, as the card says a change (`describeChange`), with the sentence it was given.
    expect(busy.changes).toHaveLength(1)
    expect(text).toContain(`  Changes (what is different from the drawing):\n    - ${describeChange(busy.changes[0], readFactory(doc))} (Six reviewers)\n`)
  })

  it('says a scenario of captions only is a tour with no lead, and names a listed lead', () => {
    const { doc } = reviewed()
    const tour = describeScenario(doc, doc.factory!.scenarios[1])
    expect(tour).toContain('Scenario "Round the line" (tour): a tour\n')
    expect(tour).toContain('  The lead: none: a tour tells the drawing, and nothing travels\n')
    expect(tour).toContain('  The load: a tour: it sends nothing\n')
    expect(tour).not.toContain('luck')
    expect(tour).toContain('    1. caption at tickets "Tickets": Tickets come in here.\n')
    expect(describeFactory(doc)).toContain('  "Round the line" (tour): a tour, 2 steps\n')

    const named = withScenarios(lineWithReviewer(), [scenario({ id: 'forty', name: 'Forty', starts: [{ at: { node: 'tickets' }, when: 0, count: 40, label: 'Acme, March close' }] })])
    const text = describeScenario(named, named.factory!.scenarios[0])
    expect(text).toContain('Scenario "Forty" (forty): 40 at once\n')
    expect(text).toContain('  The lead: "Acme, March close", one piece of work at tickets "Tickets"\n')
    expect(text).toContain('    - 40 pieces of work at tickets "Tickets", at the start; the first is called "Acme, March close"\n')
    // A count is said as everywhere in the app: a thousand with its comma.
    const many = withScenarios(lineWithReviewer(), [scenario({ id: 'many', name: 'Many', starts: [{ at: { node: 'tickets' }, when: 0, count: 1000 }] })])
    expect(describeScenario(many, many.factory!.scenarios[0])).toContain('    - 1,000 pieces of work at tickets "Tickets", at the start\n')
  })

  it('names each what-if, and says a what-if with no change has nothing in it yet', () => {
    const { doc, graph, days } = reviewed()
    const empty = withScenarios(lineWithReviewer(), [{ ...days, whatIfs: [{ id: 'w_none', name: 'Later', changes: [] }] }])
    const text = describeScenario(doc, days)
    // Each what-if's changes in words, as the card says a change (`describeChange`): never how many there are.
    const [second, slow] = days.whatIfs!
    expect(text).toContain(`  What if "A second reviewer" (w_second)\n    - ${describeChange(second.changes[0], graph)}\n`)
    expect(text).toContain(`  What if "A slower model" (w_slow)\n    - ${describeChange(slow.changes[0], graph)}\n`)
    expect(text).not.toMatch(/\d+ changes?\n/)
    expect(describeScenario(empty, empty.factory!.scenarios[0])).toContain('  What if "Later" (w_none)\n    Nothing in it yet.\n')
  })

  it("on the reference says the scenario's own changes and each what-if in words (describeChange)", () => {
    const doc = flattenToRoot(sampleDoc('agent-platform-2027'))
    const graph = readFactory(doc)
    const words = (text: string): string => text.replace(/\s+/g, ' ').trim()
    // The scenario's own changes: "Every email, then in batches" has some.
    const mail = scenarioNamed(doc, 'Every email, then in batches')
    expect(mail.changes.length).toBeGreaterThan(0)
    const told = describeScenario(doc, mail).split('\n')
    const own = told.indexOf('  Changes (what is different from the drawing):')
    expect(own).toBeGreaterThan(0)
    mail.changes.forEach((change, index) => expect(told[own + 1 + index].startsWith(`    - ${words(describeChange(change, graph))}`), told[own + 1 + index]).toBe(true))
    // Each what-if: the change of "A second reviewer" of "Month-end close".
    const close = scenarioNamed(doc, 'Month-end close')
    const second = (close.whatIfs ?? []).find((one) => one.name === 'A second reviewer')!
    expect(second.changes.length).toBeGreaterThan(0)
    const lines = describeScenario(doc, close).split('\n')
    const at = lines.findIndex((one) => one.startsWith(`  What if "A second reviewer" (${second.id})`))
    expect(at).toBeGreaterThan(0)
    second.changes.forEach((change, index) => expect(lines[at + 1 + index].startsWith(`    - ${words(describeChange(change, graph))}`), lines[at + 1 + index]).toBe(true))
    for (const scenario of [mail, close]) expect(describeScenario(doc, scenario)).not.toMatch(/^ +\d+ changes?$/m)
  })
})

describe('describeRun (12.2, third row): the one', () => {
  it('begins with the headline the strip shows, for the lead and for the load', () => {
    const { doc, graph, days } = reviewed()
    const lead = simulate(graph, days, { part: 'lead' })
    const load = simulate(graph, days, { part: 'load' })
    expect(describeRun(lead, graph, { doc }).split('\n')[0]).toBe(runHeadline(lead, graph))
    expect(describeRun(load, graph, { doc }).split('\n')[0]).toBe(runHeadline(load, graph))
    expect(runHeadline(lead, graph)).not.toBe(runHeadline(load, graph))
    // Said once: no other line of the text is the headline.
    for (const run of [lead, load]) expect(said(describeRun(run, graph, { doc })).filter((one) => one === runHeadline(run, graph))).toHaveLength(1)
  })

  it('with a what-if begins "What if: " and its name, then the headline of the run it was made with', () => {
    const { doc, graph, days } = reviewed()
    const report = runScenario(doc, { scenario: 'Two days', whatIf: 'a second reviewer' })
    const plain = runScenario(doc, { scenario: 'Two days' })
    expect(report.whatIf).toBe('A second reviewer')
    expect(plain.whatIf).toBeNull()
    // Compared with no what-if unasked, as the stage compares a what-if (5.3); a run with no what-if with nothing.
    expect(report.comparison).toMatchObject({ with: 'no what-if', what: 'noWhatIf', sameBasis: true })
    expect(report.comparison?.rows.find((row) => row.measure === 'done')).toMatchObject({ here: report.totals.done, there: plain.totals.done, better: true })
    expect(plain.comparison).toBeUndefined()
    // A lead with a what-if too, as rows, since it has no card.
    expect(runScenario(doc, { scenario: 'Two days', part: 'lead', whatIf: 'A slower model' }).text).toContain('\nCompared with no what-if:\n')
    expect(report.text.split('\n')[0]).toBe(`What if: A second reviewer · ${report.headline}`)
    expect(plain.text.split('\n')[0]).toBe(plain.headline)
    // The what-if's changes are in the run: two reviewers get more done than one.
    expect(report.totals.done).toBeGreaterThan(plain.totals.done)
    // By its id too; and the record says which what-if it was made with.
    expect(runScenario(doc, { scenario: 'days', whatIf: 'w_second' }).totals).toEqual(report.totals)
    const run = simulate(graph, days, { whatIf: 'w_second', extra: { changes: days.whatIfs![0].changes } })
    expect(describeRun(run, graph, { doc }).startsWith(`What if: A second reviewer · ${runHeadline(run, graph)}\n`)).toBe(true)
  })

  it('holds what the results and the trace say whole, and says nothing of a run that no writer of 12.2 wrote', () => {
    const { doc, graph, days } = batched()
    for (const part of ['lead', 'load'] as const) {
      const run = simulate(graph, days, { part })
      const reader = readRun(run, graph)
      for (const trace of [undefined, 'lead', 'slowest', 'costliest', 'failed', 2, 100_000] as const) {
        const text = describeRun(run, graph, { doc, ...(trace === undefined ? {} : { trace }) })
        if (part === 'load') expect(holdsWhole(text, resultsText(run, graph, reader, { was: null, whatIf: null, doc })), `the results, ${String(trace)}`).toBe(true)
        if (trace !== undefined) {
          const asked = workAsked(run, reader, trace)
          expect(holdsWhole(text, 'none' in asked ? asked.none : traceText(run, graph, reader, asked.work.case)), `the trace, ${part}, ${String(trace)}`).toBe(true)
        }
        // Every line is one of a writer's; the headline is the first, and "Simulated" is said once, last.
        const allowed = writersLines(run, graph, doc, trace === undefined ? {} : { trace })
        for (const one of said(text)) expect(allowed.has(one), `${part}, ${String(trace)}: ${one}`).toBe(true)
        const lines = said(text)
        expect(lines.filter((one) => one.startsWith('Simulated in Superglass'))).toHaveLength(1)
        expect(lines[lines.length - 1].startsWith(`Simulated in Superglass, run ${run.seed}.`)).toBe(true)
        expect(text.endsWith('\n')).toBe(true)
        // The bottleneck's block of a load stands whole, in its writer's lines; of a lead nothing is said unasked.
        const usual = numbersNobodySet(doc, graph)
        const block = bottleneckText(run, graph, reader, verdict(run, graph, reader), { doc, scenario: run.scenario, for: 'agent', usualSaid: usual.unset > 0 })
        if (part === 'load') expect(holdsWhole(text, block), `the bottleneck, ${String(trace)}`).toBe(true)
        else if (said(block).length > 0) expect(text).not.toContain(said(block)[0])
        // One fact once in one text: how many shapes run on usual numbers is said by the last line alone.
        if (usual.unset > 0) expect(text.split(usual.say).length - 1, `usual numbers, ${part}, ${String(trace)}`).toBe(1)
      }
      // Asked for the things to try and for a moment, the same holds: every line is its writer's, and the block stands whole.
      const asked = { plays: true, at: 3600 } as const
      const more = describeRun(run, graph, { doc, ...asked })
      const allowed = writersLines(run, graph, doc, asked)
      for (const one of said(more)) expect(allowed.has(one), `${part}, asked: ${one}`).toBe(true)
      expect(holdsWhole(more, bottleneckText(run, graph, reader, verdict(run, graph, reader), { doc, scenario: run.scenario, for: 'agent', ...asked, usualSaid: numbersNobodySet(doc, graph).unset > 0 })), `the bottleneck asked, ${part}`).toBe(true)
      expect(said(more).pop()?.startsWith(`Simulated in Superglass, run ${run.seed}.`)).toBe(true)
    }
  })

  it('puts the writers\' answers together: fixes under the finding the results name, the trace before the last line, which is said once', () => {
    const sample = flattenToRoot(sampleDoc('line-to-finish'))
    const graph = readFactory(sample)
    const run = simulate(graph, scenarioNamed(sample, 'A working day'))
    const ended = '7 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there.'
    const open = '3 pieces of work were still in the factory when the run stopped, 2 of them at Reviewer.'
    const round = '4 pieces of work went round again, most of them from Reviewer back to Coding agent. The most laps were 3.'
    fake.findings = [
      { id: 'f1', code: 'endedBadly', level: 'bad', say: ended, at: 'n_ci', advice: { code: 'badEndsHere', at: { node: 'n_ci' } } },
      { id: 'f2', code: 'stillOpen', level: 'warn', say: open },
      { id: 'f3', code: 'wentRound', level: 'warn', say: round },
    ]
    fake.results = ['A working day, a stream for a working day', '', 'Keeps up.', 'Done: 5 of 20 (was 4)', '', 'Worth a look:', `- ${ended}`, `- ${open}`, '', 'Reviewer: waited 5.2 h', '', 'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.', ''].join('\n')
    fake.trace = ['20 pieces of work in 8 h.', '', 'Trace', '- Pull request 1: done, 50 min', '  - CI pipeline: passed, 10 min', ''].join('\n')
    fake.bottleneck = ['The bottleneck: Reviewer. Too few at once.', 'Not tried yet.', 'Worst moment: Mon 10:56 (6,960 s in): 4 in line at Reviewer.', ''].join('\n')
    const fixes = fixesFor('badEndsHere', { node: 'n_ci' }, sample, graph)
    expect(fixes.length).toBeGreaterThan(1)
    expect(describeRun(run, graph, { doc: sample, trace: 'lead' })).toBe(
      [
        runHeadline(run, graph),
        '',
        'A working day, a stream for a working day',
        '',
        'Keeps up.',
        'Done: 5 of 20 (was 4)',
        '',
        'Worth a look:',
        `- ${ended}`,
        `  Fixes: ${fixNames(fixes)}`,
        `- ${open}`,
        // A finding neither the results nor the trace has said follows the results' own, under their heading:
        // what is worth a look is one list, and the heading is said once.
        `- ${round}`,
        '',
        'Reviewer: waited 5.2 h',
        '',
        '20 pieces of work in 8 h.',
        '',
        'Trace',
        '- Pull request 1: done, 50 min',
        '  - CI pipeline: passed, 10 min',
        '',
        // The bottleneck's block, in its writer's lines: after the trace, before the one line that says it is simulated.
        'The bottleneck: Reviewer. Too few at once.',
        'Not tried yet.',
        'Worst moment: Mon 10:56 (6,960 s in): 4 in line at Reviewer.',
        '',
        'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.',
        '',
      ].join('\n'),
    )

    // The lead has no card: what is worth a look stands by itself with its fixes, and the last line is said here.
    const lead = simulate(graph, scenarioNamed(sample, 'A working day'), { part: 'lead' })
    expect(describeRun(lead, graph, { doc: sample })).toBe([runHeadline(lead, graph), '', 'Worth a look:', `- ${ended}`, `  Fixes: ${fixNames(fixes)}`, `- ${open}`, `- ${round}`, '', 'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.', ''].join('\n'))
    // Without the document nothing can be said of fixes or of usual numbers.
    expect(describeRun(lead, graph)).toBe([runHeadline(lead, graph), '', 'Worth a look:', `- ${ended}`, `- ${open}`, `- ${round}`, '', 'Simulated in Superglass, run 1.', ''].join('\n'))

    // A load whose results head no such list: what is worth a look is headed here, once, after them.
    fake.results = ['A working day, a stream for a working day', '', 'Keeps up.', '', 'Reviewer: waited 5.2 h', '', 'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.', ''].join('\n')
    expect(describeRun(run, graph, { doc: sample })).toBe(
      [
        runHeadline(run, graph),
        '',
        'A working day, a stream for a working day',
        '',
        'Keeps up.',
        '',
        'Reviewer: waited 5.2 h',
        '',
        'Worth a look:',
        `- ${ended}`,
        `  Fixes: ${fixNames(fixes)}`,
        `- ${open}`,
        `- ${round}`,
        '',
        'The bottleneck: Reviewer. Too few at once.',
        'Not tried yet.',
        'Worst moment: Mon 10:56 (6,960 s in): 4 in line at Reviewer.',
        '',
        'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.',
        '',
      ].join('\n'),
    )
  })

  it('gives what the trace says is worth a look about its one piece of work its fixes too', () => {
    const sample = flattenToRoot(sampleDoc('line-to-finish'))
    const graph = readFactory(sample)
    const lead = simulate(graph, scenarioNamed(sample, 'A working day'), { part: 'lead' })
    const ended = 'Pull request 1 ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there.'
    fake.findings = []
    // The results say nothing here, so that the layout is the trace's alone.
    fake.results = ''
    fake.caseFindings = [{ id: 'c1', code: 'endedBadly', level: 'bad', say: ended, at: 'n_ci', cases: [0], advice: { code: 'badEndsHere', at: { node: 'n_ci' } } }]
    fake.trace = ['Pull request 1: failed at CI pipeline after 20 min.', '', 'Worth a look', `- ${ended}`, '', 'Trace', '- Pull request 1: failed, 20 min', ''].join('\n')
    const fixes = fixesFor('badEndsHere', { node: 'n_ci' }, sample, graph)
    expect(describeRun(lead, graph, { doc: sample, trace: 'lead' })).toBe(
      [runHeadline(lead, graph), '', 'Pull request 1: failed at CI pipeline after 20 min.', '', 'Worth a look', `- ${ended}`, `  Fixes: ${fixNames(fixes)}`, '', 'Trace', '- Pull request 1: failed, 20 min', '', 'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.', ''].join('\n'),
    )
  })

  it('at a shape with two bad outcomes and no way on for either, gives each finding the fixes of its own outcome', () => {
    // An agent before the check, so that advice offers "Send … back to Coding agent" for each of the two.
    const days = scenario({ id: 'days', name: 'Two days', load: 'stream', clock: { lasts: 2 * DAY } })
    const doc = withScenarios(
      {
        shapes: [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
          { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 3 },
          { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.5, failed: 0.2, rejected: 0.3 } },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'ci' },
          { id: 'e3', from: 'ci', to: 'end', on: 'passed' },
        ],
      },
      [days],
    )
    const graph = readFactory(doc)
    const run = simulate(graph, days, { part: 'load' })
    const reader = readRun(run, graph)
    /** The line under the one that says a finding. */
    const under = (text: string, say: string): string => {
      const lines = text.split('\n')
      const at = lines.findIndex((one) => one.includes(say))
      return at < 0 ? `nothing says “${say}”` : (lines[at + 1] ?? '').trim()
    }
    // The run's two rows at CI pipeline, as the shared findings say them, each with the outcome it is about.
    const rows = findingsOf(run, graph, reader).filter((one) => one.code === 'endedBadly' && one.at === 'ci')
    expect(rows.map((one) => one.advice?.outcome).sort()).toEqual(['failed', 'rejected'])
    const text = describeRun(run, graph, { doc })
    for (const row of rows) expect(under(text, row.say).startsWith(`Fixes: "Send ${row.advice?.outcome} work back to Coding agent"`), `${row.id}: ${under(text, row.say)}`).toBe(true)

    // The trace of a piece of work that was rejected: what is worth a look about it brings the fix for rejected work.
    const rejected = rows.find((one) => one.advice?.outcome === 'rejected')
    const work = reader.cases().find((one) => one.case === rejected?.cases?.[0])
    if (!work) throw new Error('the row about rejected work names the pieces of work')
    const [about] = findingsOf(run, graph, reader, { caseId: work.case }).filter((one) => one.code === 'endedBadly')
    expect(about.advice).toEqual({ code: 'badEndsHere', at: { node: 'ci' }, outcome: 'rejected' })
    expect(under(describeRun(run, graph, { doc, trace: work.number }), about.say)).toMatch(/^Fixes: "Send rejected work back to Coding agent"/)
  })

  it("says a lead's expectations with their answers, in the words of their one writer; a load's are the results' to say", () => {
    const one = scenario({
      id: 'one',
      name: 'One ticket',
      expects: [{ measure: 'leadTime', is: 'under', value: 2 * DAY, say: 'Reviewed within two days.' }, { measure: 'cost', is: 'under', value: 0.01 }, { measure: 'busy', is: 'under', value: 0.5 }],
    })
    const doc = withScenarios(lineWithReviewer(), [one])
    const graph = readFactory(doc)
    const lead = simulate(graph, one, { part: 'lead' })
    expect(lead.checks.map((entry) => entry.passed)).toEqual([true, false, null])
    const text = describeRun(lead, graph, { doc, trace: 'lead' })
    // One line each, as the results list them for a load: met, not met, and what cannot be said with neither.
    expect(text).toContain(`\n\nExpected:\n${expectedOf(lead, graph).join('\n')}\n\n`)
    expect(text).toContain(`\n- Reviewed within two days: ${sayAnswer(lead.checks[0], lead, graph)} (met)\n`)
    expect(text).toContain(`\n- Cost under $0.01: ${sayAnswer(lead.checks[1], lead, graph)} (not met)\n`)
    expect(text).toContain(`\n- How busy under 50%: ${sayAnswer(lead.checks[2], lead, graph)}\n`)
    expect(sayAnswer(lead.checks[2], lead, graph)).toContain('cannot be said')
    // After the headline and what is worth a look, before the trace and the last line.
    const lines = said(text)
    expect(lines[0]).toBe(runHeadline(lead, graph))
    expect(lines.indexOf('Expected:')).toBeLessThan(lines.indexOf('Trace'))
    expect(lines[lines.length - 1].startsWith('Simulated in Superglass, run 1.')).toBe(true)
    // Every line is still a writer's.
    const allowed = writersLines(lead, graph, doc, { trace: 'lead' })
    for (const line of lines) expect(allowed.has(line), line).toBe(true)
    // The same through a request, which runs the lead of a scenario that has no load.
    expect(runScenario(doc, { scenario: 'One ticket' }).text).toContain(`\nExpected:\n${expectedOf(lead, graph).join('\n')}\n`)

    // A load's expectations stand in its results: nothing is listed a second time.
    const load = simulate(graph, { ...one, load: 'stream' }, { part: 'load' })
    fake.results = ['Scenario: One ticket', '', 'Keeps up.', '', 'Expected:', '- Reviewed within two days: 1 day (met)', '', 'Simulated in Superglass, run 1.'].join('\n')
    expect(said(describeRun(load, graph, { doc })).filter((line) => line === 'Expected:')).toHaveLength(1)
    fake.results = ''
    expect(said(describeRun(load, graph, { doc }))).not.toContain('Expected:')
    fake.results = null
    // A scenario that expects nothing has no such list.
    expect(describeRun(simulate(graph, scenario({ id: 'plain', name: 'Plain' }), { part: 'lead' }), graph, { doc })).not.toContain('Expected')
  })

  it('lists the shapes that waited most for a lead too, in the lines the results give for it, after its expectations', () => {
    // On fixed answers of the results: their block that is headed "Waited most:", whole, and no other line of theirs.
    const sample = flattenToRoot(sampleDoc('line-to-finish'))
    const graph = readFactory(sample)
    const lead = simulate(graph, scenarioNamed(sample, 'A working day'), { part: 'lead' })
    const last = 'Simulated in Superglass, run 1. All 11 shapes run on usual numbers.'
    const waited = ['Waited most:', '- Reviewer: 5 min waited in all, the longest line 1, the longest wait 5 min', '- CI pipeline: 10 s waited in all, the longest line 1, the longest wait 10 s']
    fake.findings = []
    fake.results = ['Scenario: A working day, its lead alone', 'No what-if', '', 'Done in 41 min, $1.23.', '', 'Done: 1 of 1', 'Waits most: Reviewer', '', ...waited, '', last].join('\n')
    expect(describeRun(lead, graph, { doc: sample })).toBe([runHeadline(lead, graph), '', ...waited, '', last, ''].join('\n'))
    // Where no work waited, the results' one line.
    fake.results = ['Scenario: A working day, its lead alone', '', 'Done: 1 of 1', '', 'No work waited at any shape.', '', last].join('\n')
    expect(describeRun(lead, graph, { doc: sample })).toBe([runHeadline(lead, graph), '', 'No work waited at any shape.', '', last, ''].join('\n'))
    // Results that list no shapes say nothing of waiting, and nothing is said in their place.
    fake.results = ['Scenario: A working day, its lead alone', '', 'Done: 1 of 1'].join('\n')
    expect(describeRun(lead, graph, { doc: sample })).toBe([runHeadline(lead, graph), '', last, ''].join('\n'))

    // On the real writers: after the expectations and before the trace, what the results give for that very run.
    fake.results = null
    fake.findings = null
    const one = scenario({ id: 'one', name: 'One ticket', expects: [{ measure: 'leadTime', is: 'under', value: 2 * DAY }] })
    const doc = withScenarios(lineWithReviewer(), [one])
    const read = readFactory(doc)
    const run = simulate(read, one, { part: 'lead' })
    const block = waitedBlock(resultsText(run, read, readRun(run, read), { was: null, whatIf: null, doc }))
    expect(block.length).toBeGreaterThan(0)
    const text = describeRun(run, read, { doc, trace: 'lead' })
    expect(holdsWhole(text, block.join('\n'))).toBe(true)
    const lines = said(text)
    expect(lines.indexOf('Expected:')).toBeLessThan(lines.indexOf(block[0]))
    expect(lines.indexOf(block[0])).toBeLessThan(lines.indexOf('Trace'))
    // A load's results hold that block already: it is said once.
    const load = simulate(read, { ...one, load: 'stream' }, { part: 'load' })
    expect(said(describeRun(load, read, { doc })).filter((line) => line === 'Waited most:' || line === 'No work waited at any shape.')).toHaveLength(1)
  })

  it('a run that no work entered has no result, and is not called simulated', () => {
    const { doc } = createFromOps('Note', [{ op: 'addShape', kind: 'note', label: 'Only a note' }])
    const report = runScenario(madeToSayWork(doc))
    expect(report.totals.started).toBe(0)
    expect(report.text.split('\n')[0]).toBe(report.headline)
    expect(report.text).not.toContain('Simulated')
    expect(report.cases).toEqual([])
  })

  it('a kept run, of which only the totals are known, is compared as rows', () => {
    const { doc, graph, days } = reviewed()
    const run = simulate(graph, days)
    const other = simulate(graph, days, { seed: 7 })
    const text = describeRun(run, graph, { doc, compare: { name: 'the kept run "Baseline"', totals: other.totals, note: 'the factory or the scenario has changed since it was kept' } })
    expect(text).toMatch(/\nCompared with the kept run "Baseline" \(the factory or the scenario has changed since it was kept\):\n {2}- /)
    expect(describeRun(run, graph, { doc, compare: { name: 'the kept run "Same"', totals: run.totals } })).toContain('\nCompared with the kept run "Same":\n  - no difference: the two runs came to the same.\n')
    // A measure is a difference when the two runs say it differently: a cent's hundredth apart, two sums read the same.
    const close = describeRun(run, graph, { doc, compare: { name: 'the kept run "Close"', totals: { ...run.totals, cost: run.totals.cost + 0.0001, done: run.totals.done + 1 } } })
    const rows = close.slice(close.indexOf('Compared with the kept run "Close":')).split('\n').filter((line) => line.startsWith('  - '))
    const measures = rows.map((row) => row.slice(4, row.indexOf(':')))
    expect(measures).toContain('done')
    expect(measures).not.toContain('cost')
    expect(rows[0]).toBe(`  - done: ${run.totals.done} in this run, ${run.totals.done + 1} there (worse in this run)`)
  })
})

describe('a run by its part, with a what-if (12.3)', () => {
  it('the two parts of one scenario give different records and the same lead', () => {
    const { doc, graph, days } = reviewed()
    const lead = runScenario(doc, { scenario: 'Two days', part: 'lead' })
    const load = runScenario(doc, { scenario: 'Two days', part: 'load' })
    expect(lead.part).toBe('lead')
    expect(load.part).toBe('load')
    expect(lead.totals.started).toBe(1)
    expect(load.totals.started).toBeGreaterThan(1)
    expect(lead.text).not.toBe(load.text)
    expect(lead.cases).toEqual([1])
    expect(load.cases.slice(0, 3)).toEqual([1, 2, 3])
    // The lead is in both runs, and it is the same piece of work: the reader marks one in each.
    const marked = (part: 'lead' | 'load'): CaseSummary[] => {
      const run = simulate(graph, days, { part })
      return readRun(run, graph).cases().filter((one) => one.lead)
    }
    const [alone] = marked('lead')
    const [among] = marked('load')
    expect(marked('lead')).toHaveLength(1)
    expect(marked('load')).toHaveLength(1)
    expect([among.number, among.name, among.kind, among.source, among.born]).toEqual([alone.number, alone.name, alone.kind, alone.source, alone.born])
    // With nothing said the part is the load when the scenario has one, else the lead.
    expect(runScenario(doc, { scenario: 'Two days' }).part).toBe('load')
    expect(runScenario(line()).part).toBe('lead')
    expect(runScenario(line(), { scenario: 'A working day' }).part).toBe('load')
    // Asked for by name, the lead of a stream is one piece of work, whatever the scenario's length.
    expect(lead.headline).toBe(runHeadline(simulate(graph, days, { part: 'lead' }), graph))
  })

  it('compares with the same run as drawn, with no what-if, or with another what-if; a what-if\'s name wins over a kept run\'s', () => {
    const { doc } = reviewed()
    const plain = runScenario(doc, { scenario: 'Two days' })
    const second = runScenario(doc, { scenario: 'Two days', whatIf: 'A second reviewer', compare: 'noWhatIf' })
    expect(second.comparison).toMatchObject({ with: 'no what-if', what: 'noWhatIf', sameBasis: true })
    expect(second.comparison?.rows.find((row) => row.measure === 'done')).toMatchObject({ here: second.totals.done, there: plain.totals.done, better: true })
    const slower = runScenario(doc, { scenario: 'Two days', whatIf: 'A slower model' })
    const against = runScenario(doc, { scenario: 'Two days', whatIf: 'A second reviewer', compare: 'a slower model' })
    expect(against.comparison).toMatchObject({ with: 'A slower model', what: 'whatIf' })
    expect(against.comparison?.rows.find((row) => row.measure === 'done')).toMatchObject({ here: second.totals.done, there: slower.totals.done })
    const drawn = runScenario(doc, { scenario: 'Two days', whatIf: 'A second reviewer', compare: 'asDrawn' })
    expect(drawn.comparison).toMatchObject({ with: 'the factory as drawn', what: 'asDrawn' })
    expect(drawn.comparison?.rows.find((row) => row.measure === 'done')).toMatchObject({ there: runScenario(doc, { scenario: 'Two days', asDrawn: true }).totals.done })
    // A kept run that has the name of a what-if: the what-if is meant.
    const kept = withKeptRun(doc, { ...runScenario(doc, { scenario: 'Two days', keep: 'A slower model' }).kept! })
    expect(runScenario(kept, { scenario: 'Two days', compare: 'A slower model' }).comparison?.what).toBe('whatIf')
    expect(runScenario(kept, { scenario: 'Two days', whatIf: 'none', compare: 'A slower model' }).whatIf).toBeNull()
    // A lead has no card, so what it is compared with is said as rows.
    const lead = runScenario(doc, { scenario: 'Two days', part: 'lead', whatIf: 'A slower model', compare: 'noWhatIf' })
    expect(lead.text).toContain('\nCompared with no what-if:\n  - ')
    expect(lead.part).toBe('lead')
  })

  it('"slowest", "costliest" and "failed" name the piece of work the list of all work puts first in that order', () => {
    const { doc, graph, days } = batched()
    const run = simulate(graph, days)
    const reader = readRun(run, graph)
    const cases = reader.cases()
    const took = (one: CaseSummary): number => (one.ended ?? run.ended) - one.born
    const first = (order: (a: CaseSummary, b: CaseSummary) => number, among = cases): CaseSummary => [...among].sort((a, b) => order(a, b) || a.number - b.number)[0]
    const failed = cases.filter((one) => one.fate === 'failed')
    expect(failed.length).toBeGreaterThan(0)
    const expected = {
      lead: cases.find((one) => one.lead)!,
      slowest: first((a, b) => took(b) - took(a)),
      costliest: first((a, b) => b.cost - a.cost),
      failed: first((a, b) => took(b) - took(a), failed),
    }
    for (const [word, work] of Object.entries(expected) as Array<['lead' | 'slowest' | 'costliest' | 'failed', CaseSummary]>) {
      const asked = workAsked(run, reader, word)
      expect('work' in asked ? asked.work.case : asked.none, word).toBe(work.case)
      // The same piece of work a tab follows for that word.
      expect(workToFollow(cases, word, run.ended)?.case, word).toBe(work.case)
      const traced = traceText(run, graph, reader, work.case)
      expect(holdsWhole(runScenario(doc, { scenario: 'days', trace: word }).text, traced), word).toBe(true)
    }
    // A number is a piece of work's place in the order of entering, from 1; "first" is what the lead was called before.
    const third = workAsked(run, reader, 3)
    expect('work' in third && third.work.number).toBe(3)
    expect(workAsked(run, reader, 'first')).toEqual(workAsked(run, reader, 'lead'))
  })

  it('says so, and throws nothing, when the piece of work asked for is not there', () => {
    const { doc, graph, days } = reviewed()
    const run = simulate(graph, days)
    const reader = readRun(run, graph)
    const count = reader.cases().length
    // Nothing fails on this line: every review ends approved.
    expect(run.totals.failed).toBe(0)
    expect(workAsked(run, reader, 'failed')).toEqual({ none: `Nothing failed in this run, so there is no failed piece of work to trace. Ask for "lead", "slowest", "costliest" or a number from 1 to ${count}.` })
    expect(runScenario(doc, { scenario: 'Two days', trace: 'failed' }).text).toContain('\nNothing failed in this run, so there is no failed piece of work to trace.')
    expect(workAsked(run, reader, 0)).toEqual({ none: `There is no piece of work number 0 in this run: they are numbered 1 to ${count}, in the order they entered.` })
    expect(runScenario(doc, { scenario: 'Two days', trace: count + 1 }).text).toContain(`\nThere is no piece of work number ${count + 1} in this run: they are numbered 1 to ${count}, in the order they entered.\n`)
  })

  it('a tour asked for its lead has no run: the answer says that nothing travels', () => {
    const { doc } = reviewed()
    const report = runScenario(doc, { scenario: 'Round the line', part: 'lead', trace: 'lead' })
    expect(report.headline).toBe('A tour in 2 steps: nothing travels')
    expect(report.text).toBe('A tour in 2 steps: nothing travels\n')
    expect(report).toMatchObject({ part: 'lead', whatIf: null, cases: [] })
    expect(report.totals.started).toBe(0)
    // A tour lists nothing and is no stream: with nothing said, its part is the lead.
    expect(runScenario(doc, { scenario: 'tour' }).text).toBe('A tour in 2 steps: nothing travels\n')
  })

  it('refuses what it cannot do, each time saying what would have been accepted', () => {
    const { doc } = reviewed()
    const refusal = (request: Parameters<typeof runScenario>[1]): string => {
      try {
        runScenario(doc, request)
      } catch (error) {
        expect(error).toBeInstanceOf(FactoryRequestError)
        return (error as Error).message
      }
      throw new Error('not refused')
    }
    expect(refusal({ scenario: 'Two days', whatIf: 'A third reviewer' })).toBe(
      '"whatIf" "A third reviewer" is not the name or the id of a what-if of this scenario, or "none". Did you mean "A second reviewer"? What-ifs of "Two days": "A second reviewer", "A slower model".',
    )
    expect(refusal({ scenario: 'Round the line', whatIf: 'Anything' })).toContain('"Round the line" has no what-ifs yet: add one with the operation setScenario ("addWhatIf").')
    expect(refusal({ scenario: 'Two days', whatIf: 'A second reviewer', asDrawn: true })).toContain('send "asDrawn" or "whatIf": "A second reviewer", not both')
    expect(refusal({ scenario: 'Two days', compare: 'noWhatIf' })).toContain('This run has no what-if, so "compare": "noWhatIf" would compare it with itself. Send "whatIf" too (What-ifs of "Two days": "A second reviewer", "A slower model".)')
    expect(refusal({ scenario: 'Two days', whatIf: 'w_slow', compare: 'A slower model' })).toContain('is the what-if this run is made with, so there is nothing to compare: compare with "noWhatIf", "asDrawn" or another what-if.')
    expect(refusal({ scenario: 'Two days', compare: 'last week' })).toBe(
      '"compare" "last week" is not "asDrawn", "noWhatIf", the name of a what-if of this scenario or the name of a kept run. What-ifs of "Two days": "A second reviewer", "A slower model". No run has been kept in this diagram yet: keep one with "keep": "<a name>".',
    )
    expect(refusal({ scenario: 'Two days', asDrawn: true, compare: 'asDrawn' })).toContain('already the factory as drawn')
    expect(refusal({ scenario: 'Nope' })).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram. Scenarios: "Two days" (days), "Round the line" (tour), "A working day" (builtin:day).')

    // Whoever calls it without reading the request first is refused the same way, in the same words.
    expect(refusal({ scenario: 'Two days', part: 'all' as never })).toBe('"part" must be "lead" or "load" (the scenario\'s lead alone, or everything it sends), not "all".')
    expect(refusal({ scenario: 'Two days', trace: 'last' as never })).toContain('"trace" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work')
    expect(refusal({ scenario: 'Two days', sed: 1 } as never)).toContain('Unknown field "sed".')

    const unread = (input: unknown): string => {
      try {
        readRunRequest(input)
      } catch (error) {
        expect(error).toBeInstanceOf(FactoryRequestError)
        return (error as Error).message
      }
      throw new Error('not refused')
    }
    expect(unread({ part: 'all' })).toBe('"part" must be "lead" or "load" (the scenario\'s lead alone, or everything it sends), not "all".')
    expect(unread({ trace: 'last' })).toBe('"trace" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 is the first that entered), not "last".')
    expect(unread({ trace: 1.5 })).toContain('"trace" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work')
    expect(unread({ whatIf: 7 })).toBe('"whatIf" must be the name or the id of one of the scenario\'s what-ifs, or "none", not 7.')
    expect(unread({ sed: 1 })).toBe('Unknown field "sed". Fields here: "scenario", "seed", "asDrawn", "part", "whatIf", "compare", "keep", "trace", "plays", "at", "prove", "lucks", "import", "phase".')
    expect(unread({ seed: 1.5 })).toContain('"seed" must be a whole number')
    expect(unread('run it')).toContain('Send an object: { "scenario", "seed", "asDrawn", "part", "whatIf", "compare", "keep", "trace", "plays", "at", "prove", "lucks", "import", "phase" }, all optional')
  })

  it('reads a request whole, and what a client of before sends still works', () => {
    expect(readRunRequest({ scenario: 'A', seed: 3, part: 'load', whatIf: 'A second reviewer', compare: 'noWhatIf', keep: '  Run  one ', trace: 'slowest' })).toEqual({ scenario: 'A', seed: 3, part: 'load', whatIf: 'A second reviewer', compare: 'noWhatIf', keep: 'Run one', trace: 'slowest' })
    expect(readRunRequest({ trace: 27 })).toEqual({ trace: 27 })
    // A number written as text is a number, as a tab's "follow" reads it; 0 names no piece of work and is refused.
    expect(readRunRequest({ trace: '27' })).toEqual({ trace: 27 })
    expect(readRunRequest({ trace: ' Slowest ' })).toEqual({ trace: 'slowest' })
    expect(() => readRunRequest({ trace: 0 })).toThrow('"trace" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 is the first that entered), not 0.')
    expect(() => readRunRequest({ trace: -3 })).toThrow(FactoryRequestError)
    expect(readRunRequest(undefined)).toEqual({})
    // "first" was the lead's name before a scenario had one; "asDrawn" compares as it did.
    expect(readRunRequest({ asDrawn: true, trace: 'first' })).toEqual({ asDrawn: true, trace: 'lead' })
    const { doc, graph, days } = reviewed()
    const old = runScenario(doc, readRunRequest({ scenario: 'Two days', compare: 'asDrawn', trace: 'first' }))
    expect(old.comparison?.with).toBe('the factory as drawn')
    const run = simulate(graph, days)
    const reader = readRun(run, graph)
    expect(holdsWhole(old.text, traceText(run, graph, reader, reader.cases().find((one) => one.lead)!.case))).toBe(true)
  })
})

describe('on the reference, "Agent platform 2027" (check 29)', () => {
  it('runs "Month-end close" by its part with the what-if "A second reviewer", and says the strip\'s headline first', () => {
    const doc = sampleDoc('agent-platform-2027')
    const flat = flattenToRoot(doc)
    const graph = readFactory(flat)
    const close = scenarioNamed(flat, 'Month-end close')
    const second = (close.whatIfs ?? []).find((one) => one.name === 'A second reviewer')!
    const report = runScenario(doc, { scenario: 'Month-end close', part: 'load', whatIf: 'A second reviewer' })
    expect(report).toMatchObject({ part: 'load', whatIf: 'A second reviewer', scenario: { name: 'Month-end close', builtIn: false } })
    // Forty are listed, and the load is all of them.
    expect(report.totals.started).toBe(40)
    // The what-if goes to the engine by its id (`SimulateOptions.whatIf`), which lays its changes in itself; and it
    // is the run the app's store asks of the engine for the stage, which lays them over once more.
    expect(report.totals).toEqual(simulate(graph, close, { part: 'load', whatIf: second.id }).totals)
    const staged = simulate(graph, close, { part: 'load', whatIf: second.id, extra: { changes: second.changes } })
    expect(report.totals).toEqual(staged.totals)
    expect(report.totals).not.toEqual(simulate(graph, close, { part: 'load' }).totals)
    expect(report.headline).toBe(runHeadline(staged, graph))
    expect(report.text.split('\n')[0]).toBe(`What if: A second reviewer · ${runHeadline(staged, graph)}`)
    // The lead is one piece of work, and by default the part is the load, since forty are listed.
    const lead = runScenario(doc, { scenario: 'Month-end close', part: 'lead' })
    expect(lead.totals.started).toBe(1)
    expect(lead.text.split('\n')[0]).toBe(lead.headline)
    // Both parts end on one sentence: simulated, with which luck, and how many shapes run on usual numbers (some
    // of the reference's were given numbers, so it is not "All").
    const last = (text: string): string => said(text)[said(text).length - 1]
    expect(last(report.text)).toBe(simulatedWith(staged, graph, flat))
    expect(last(lead.text)).toBe(last(report.text))
    expect(last(lead.text)).toMatch(/^Simulated in Superglass, run 1\. \d+ of \d+ shapes run on usual numbers\.$/)
    // A what-if on the stage is compared with no what-if unasked (5.3), and so is a run asked with one: the text
    // says what the card says, the verdict with what changed and "was" on every row. Asking for it says the same.
    const plain = simulate(graph, close, { part: 'load' })
    const reader = readRun(staged, graph)
    expect(report.comparison).toMatchObject({ with: 'no what-if', what: 'noWhatIf' })
    expect(report.text).toBe(runScenario(doc, { scenario: 'Month-end close', part: 'load', whatIf: 'A second reviewer', compare: 'noWhatIf' }).text)
    expect(holdsWhole(report.text, resultsText(staged, graph, reader, { was: plain, whatIf: second, doc: flat }))).toBe(true)
    expect(report.text).toContain('\nCompared with no what-if.\n')
    // The verdict is the card's sentence, a line of its own with what changed after it.
    const verdictLine = report.text.split('\n').find((line) => line.startsWith(verdictText(verdict(staged, graph, reader, plain))))
    expect(verdictLine).toBeDefined()
    expect(verdictLine).toMatch(/, was /)
    expect(report.text).toMatch(/\nDone: 40 of 40 \(was 40\)\n/)
    expect(report.text.split('\n').filter((line) => /^(Done|Lead time|Waits most|People|Cost): /.test(line)).every((line) => line.includes('(was '))).toBe(true)
    // With no what-if nothing is compared unasked, and the verdict stands alone on its line.
    const drawn = runScenario(doc, { scenario: 'Month-end close', part: 'load' })
    expect(drawn.comparison).toBeUndefined()
    expect(drawn.text).toContain(`\n${verdictText(verdict(plain, graph, readRun(plain, graph)))}\n`)
    expect(drawn.text).not.toContain('(was ')
    // The lead has no card: neither the verdict nor its rows. It does list the shapes that waited most, as the
    // results give them for the lead alone.
    expect(lead.text).not.toContain('\nDone: ')
    const alone = simulate(graph, close, { part: 'lead' })
    const waited = waitedBlock(resultsText(alone, graph, readRun(alone, graph), { was: null, whatIf: null, doc: flat }))
    expect(waited.length).toBeGreaterThan(0)
    expect(holdsWhole(lead.text, waited.join('\n'))).toBe(true)
    expect(runScenario(doc, { scenario: 'Month-end close' }).part).toBe('load')
    // The tour of the platform sends nothing.
    expect(runScenario(doc, { scenario: 'The platform, part by part' }).text).toMatch(/^A tour in \d+ steps: nothing travels\n$/)
  })
})

describe('what the texts may import (12, first paragraph)', () => {
  it('the engine, the words and the pure folders, each by its own path: no store of a browser, nothing of the interface', () => {
    for (const file of ['factoryText.ts', 'factory.ts', 'outline.ts', 'check.ts', 'checkShared.ts', 'readingNotes.ts', 'pictureNames.ts', 'index.ts']) {
      const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
      const paths = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1])
      expect(paths.length, file).toBeGreaterThan(0)
      for (const from of paths) {
        // The crossings src/layering.test.ts names for the check: the scene's own pure rules of a name on a shape.
        if ((file === 'check.ts' || file === 'pictureNames.ts') && /^\.\.\/scene\/(nodes\/(labelLayout|labelText|textFit)|names\/(nameRules|textsAndNotes)|sankey\/labelPlace)$/.test(from)) continue
        expect(from, `${file} imports ${from}`).not.toMatch(/^\.\.\/factory$|^\.\.\/factory\/(index|runStore|playback|stage|runtime)$|^\.\.\/ui\/|^\.\.\/store\/|^\.\.\/scene\/|^\.\.\/remote\/|^react|^zustand|^three/)
      }
    }
  })
})

describe('the outline', () => {
  it('says what was set for a run on a shape, what a connector asks for, and lists the scenarios with their steps', () => {
    const outline = describeDocument(line())
    expect(outline).toContain('  n2 "Coding agent" [claude-code, art] at 160,60, in a run: 2 at once, 3 laps at most')
    expect(outline).toContain('    -> n2 "Coding agent" (e4 "red", on failed)')
    expect(outline).toContain(
      ['', 'Scenarios:', '  "Ticket to merged pull request" (s1): one piece of work, 1 expectation', '    1. n1 "Ticket" -> n2 "Coding agent" (e1): The agent picks the ticket up and writes the change.'].join('\n'),
    )
  })

  it('names a call and its times, and says nothing where there is nothing to say', () => {
    const { doc } = createFromOps('Calls', [
      { op: 'addShape', concept: 'claude-code', label: 'Agent', factory: { workers: 1 } },
      { op: 'addShape', concept: 'model', label: 'Model' },
      { op: 'connect', from: 'Agent', to: 'Model', factory: { times: 8 } },
    ])
    const outline = describeDocument(doc)
    expect(outline).toContain('-> n2 "Model" (e1, call x8)')
    // One at once is what the concept says anyway: nothing was changed, so nothing is said.
    expect(outline).not.toContain('in a run')
    expect(outline).not.toContain('Scenarios:')
    const plain = describeDocument(createFromOps('Plain', [{ op: 'addShape', concept: 'service', label: 'Orders' }, { op: 'addShape', concept: 'service', label: 'Billing' }, { op: 'connect', from: 'Orders', to: 'Billing' }]).doc)
    expect(plain).toContain('    -> n2 "Billing" (e1)')
  })

  it('says a scenario\'s load as everything else does', () => {
    const { doc } = reviewed()
    const outline = describeDocument(doc)
    expect(outline).toContain(`  "Two days" (days): ${loadWords(doc, doc.factory!.scenarios[0])}\n`)
    expect(outline).toContain('  "Round the line" (tour): a tour\n    1. caption at tickets "Tickets": Tickets come in here.\n')
  })
})

describe('the factory as data, and a run on request', () => {
  it('factoryReport lists what takes part with its resolved numbers and what was set', () => {
    const report = factoryReport(line())
    expect(report.shapes.map((shape) => shape.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5'])
    expect(report.shapes[1]).toMatchObject({ node: 'n2', diagram: null, label: 'Coding agent', concept: 'claude-code', role: 'work', by: 'agent', workers: 2, takes: 600, laps: 3, set: ['workers', 'laps'] })
    expect(report.connectors[3]).toMatchObject({ id: 'e4', from: 'n3', to: 'n2', role: 'flow', is: 'hand-off', on: 'failed', set: false })
    expect(report.entries).toEqual(['n1'])
    expect(report.kinds[0]).toEqual({ id: 'request', name: 'request', color: '#45b6ff', glyph: 'message-square', builtIn: true })
    expect(report.problems.map((problem) => [problem.code, problem.group, problem.canBeIntended])).toEqual([['badEndsHere', 'Worth fixing', true]])
    expect(report.problems[0].fixes.length).toBeGreaterThan(0)
    expect(report.text).toBe(describeFactory(line()))
  })

  it('scenarioList gives the document\'s own first, then the built-in ones, marked', () => {
    const { scenarios } = scenarioList(line())
    expect(scenarios.map((scenario) => [scenario.id, scenario.builtIn])).toEqual([['s1', false], ['builtin:day', true]])
    expect(scenarios[0].problems).toEqual([])
    expect(scenarios[0].text).toContain('    6. n4 "Reviewer" -> n5 "Merged" (e5)')
  })

  it('runScenario works the first scenario out by default, the same every time', () => {
    const doc = line()
    const report = runScenario(doc)
    expect(report.scenario).toEqual({ id: 's1', name: 'Ticket to merged pull request', builtIn: false })
    expect(report).toMatchObject({ part: 'lead', whatIf: null, seed: 1, asDrawn: false, stopped: 'finished', cases: [1] })
    expect(report.totals).toMatchObject({ started: 1, done: 1, failed: 0 })
    expect(report.stations.n3).toMatchObject({ label: 'CI' })
    expect(report.checks).toEqual([{ say: 'Merged within two hours', value: report.totals.leadTime?.typical, passed: true }])
    // The headline is the strip's, and the text begins with it.
    const graph = readFactory(doc)
    expect(report.headline).toBe(runHeadline(simulate(graph, doc.factory!.scenarios[0], { part: 'lead' }), graph))
    expect(report.text.startsWith(`${report.headline}\n`)).toBe(true)
    expect(runScenario(line()).totals).toEqual(report.totals)
    expect(runScenario(line()).text).toBe(report.text)
    expect(report.kept).toBeUndefined()
  })

  it('a run of a scenario with a step that cannot happen says so after the run, as advice says it but for the quotation marks around a shape, with its fixes', () => {
    const { doc } = applyOps(line(), [{ op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'Ticket -> Coding agent', say: 'In.' }, { hop: 'approved', say: 'Straight to merged.' }] }])
    const jump = doc.factory!.scenarios[1]
    const cannot = adviseFactory(doc, readFactory(doc), jump).filter((finding) => 'scenario' in finding.at)
    expect(cannot.length).toBeGreaterThan(0)
    const report = runScenario(doc, { scenario: 'Jump' })
    expect(cannot.map((finding) => finding.say)).toEqual(['Step 2 starts at Reviewer, but the work is at Coding agent then.'])
    expect(report.problems).toEqual(['Step 2 starts at "Reviewer", but the work is at "Coding agent" then.'])
    // A fix that names a shape names it as this text names every shape: in quotation marks.
    expect(report.text).toContain(`\nAbout the scenario:\n  - ${report.problems[0]}\n    Fixes: "Open the step in Story" · "Start the work again at \\"Reviewer\\"" · "Remove the step"\n`)
    // It stands after the run's own text, which still begins with the strip's headline and ends by saying it is simulated.
    const lines = said(report.text)
    expect(lines[0]).toBe(report.headline)
    expect(lines.filter((one) => one.startsWith('Simulated in Superglass'))).toHaveLength(1)
    expect(lines.indexOf('About the scenario:')).toBeGreaterThan(lines.findIndex((one) => one.startsWith('Simulated in Superglass')))
    // A scenario with nothing of the sort has no such block.
    expect(runScenario(doc).text).not.toContain('About the scenario')
  })

  it('another seed is other luck; as drawn leaves the changes out; a comparison says which is better', () => {
    const { doc } = applyOps(line(), [{ op: 'setScenario', scenario: 'Six reviewers', load: 'stream', clock: { lasts: 8 * 3600 }, changes: [{ shape: 'Reviewer', set: { workers: 6 } }] }])
    const run = runScenario(doc, { scenario: 'six reviewers', compare: 'asDrawn' })
    const drawn = runScenario(doc, { scenario: 's2', asDrawn: true })
    expect(run.totals.done).toBeGreaterThan(drawn.totals.done)
    expect(run.comparison?.with).toBe('the factory as drawn')
    expect(run.comparison?.rows.find((row) => row.measure === 'done')).toEqual({ measure: 'done', name: 'Done', unit: 'count', here: run.totals.done, there: drawn.totals.done, better: true })
    expect(runScenario(doc, { scenario: 's2', seed: 9 }).totals).not.toEqual(run.totals)
    expect(runScenario(doc, { scenario: 's2', seed: 9 }).text).toContain('\nSimulated in Superglass, run 9.')
  })

  it('a run that is kept comes back as a summary, goes into the document, and can be compared with by name', () => {
    const doc = line()
    const report = runScenario(doc, { scenario: 'A working day', keep: 'Baseline' }, '2026-11-23T10:00:00.000Z')
    expect(report.kept).toMatchObject({ name: 'Baseline', scenarioId: 'builtin:day', scenarioName: 'A working day', keptAt: '2026-11-23T10:00:00.000Z', seed: 1, asDrawn: false })
    expect(report.text).toContain('\nKept as "Baseline": compare a later run with it ("compare": "Baseline").\n')
    const kept = withKeptRun(doc, report.kept!)
    expect(doc.factory!.kept).toEqual([])
    expect(kept.factory!.kept).toHaveLength(1)
    // The factory's text and its data name the kept runs, so that an agent knows what "compare" takes.
    expect(describeFactory(kept)).toContain('\nKept runs (compare a run with one by its name)\n  "Baseline": a run of "A working day"\n')
    expect(factoryReport(kept).kept).toEqual([{ id: report.kept!.id, name: 'Baseline', scenario: 'A working day', keptAt: '2026-11-23T10:00:00.000Z' }])
    expect(describeFactory(doc)).not.toContain('Kept runs')
    expect(factoryReport(doc).kept).toEqual([])
    const again = runScenario(kept, { scenario: 'A working day', seed: 7, compare: 'baseline' })
    expect(again.comparison).toMatchObject({ with: 'Baseline', what: 'kept', sameBasis: true })
    expect(again.text).toContain('Compared with the kept run "Baseline":')
    // Kept again under the same name: the one before it is replaced; past twenty the oldest goes.
    expect(withKeptRun(kept, { ...report.kept!, id: 'k_other' }).factory!.kept.map((entry) => entry.id)).toEqual(['k_other'])
    let many = kept
    for (let i = 0; i < 25; i++) many = withKeptRun(many, { ...report.kept!, id: `k${i}`, name: `Run ${i}` })
    expect(many.factory!.kept).toHaveLength(20)
    expect(many.factory!.kept[19].name).toBe('Run 24')
  })

  it('an earlier state of the document that undo brings back holds the runs that are kept now', () => {
    // The order that lost one: a design change, then a run is kept, then the change is taken back.
    const before = line()
    const changed = applyOps(before, [{ op: 'updateShape', shape: 'Reviewer', factory: { workers: 3 } }]).doc
    const report = runScenario(changed, { keep: 'Baseline' }, '2026-11-23T10:00:00.000Z')
    const kept = withKeptRun(changed, report.kept!)
    const undone = withKeptRunsOf(before, kept)
    expect(undone.factory!.kept.map((entry) => entry.name)).toEqual(['Baseline'])
    expect(undone.nodes.n4.factory).toEqual(before.nodes.n4.factory)
    expect(undone.factory!.scenarios).toEqual(before.factory!.scenarios)
    // Neither document was touched, and nothing is shared between the two.
    expect(before.factory!.kept).toEqual([])
    expect(undone.factory!.kept[0]).not.toBe(kept.factory!.kept[0])
    // The kept run can still be compared with; the factory is not the one it was kept on.
    const compared = runScenario(undone, { compare: 'baseline' })
    expect(compared.comparison).toMatchObject({ with: 'Baseline', sameBasis: false })
    expect(compared.text).toContain('Compared with the kept run "Baseline" (the factory or the scenario has changed since it was kept):')

    // A document that had no AI factory part gets one only when there is a kept run to hold.
    const plain = createFromOps('Plain', OPS).doc
    expect(plain.factory).toBeUndefined()
    const held = withKeptRunsOf(plain, withKeptRun(plain, report.kept!))
    expect(held.factory).toEqual({ scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [report.kept] })
    expect(parseDocument(serializeDocument(held)).warnings).toEqual([])
    expect(withKeptRunsOf(plain, plain)).toBe(plain)
    expect(withKeptRunsOf(plain, before)).toBe(plain)
    // A run that was dropped or replaced since does not come back with an undo either.
    expect(withKeptRunsOf(kept, before).factory!.kept).toEqual([])
    const replaced = withKeptRun(kept, { ...report.kept!, id: 'k_later', seed: 9 })
    expect(withKeptRunsOf(kept, replaced).factory!.kept.map((entry) => entry.id)).toEqual(['k_later'])
    // Nothing to carry: the same document comes back.
    expect(withKeptRunsOf(kept, kept)).toBe(kept)
  })

  it('a name means the document\'s own scenario before a built-in one of the same name', () => {
    // Changing a built-in scenario makes a copy of the same name in the document; the list then has both.
    const doc = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:day', steps: ['Ticket -> Coding agent'] }]).doc
    expect(scenarioList(doc).scenarios.map((scenario) => [scenario.id, scenario.name])).toEqual([['s1', 'Ticket to merged pull request'], ['s2', 'A working day'], ['builtin:day', 'A working day']])
    expect(scenarioNamed(doc, 'A working day').id).toBe('s2')
    expect(scenarioNamed(doc, 'a  working DAY').id).toBe('s2')
    expect(runScenario(doc, { scenario: 'a working day' }).scenario).toEqual({ id: 's2', name: 'A working day', builtIn: false })
    // Its id still means the built-in one, as it is.
    expect(scenarioNamed(doc, 'builtin:day').steps).toEqual([])
    // "builtin:one", the built-in scenario of before, is read as that one, and so is its name of before: what was
    // written against the tools as built still reads (12.3).
    expect(scenarioNamed(doc, 'builtin:one').id).toBe('builtin:day')
    expect(runScenario(line(), { scenario: 'builtin:one' }).scenario).toEqual({ id: 'builtin:day', name: 'A working day', builtIn: true })
    expect(scenarioNamed(doc, 'One piece of work').id).toBe('builtin:day')
    expect(scenarioNamed(doc, ' one  piece of WORK ').id).toBe('builtin:day')
    expect(runScenario(line(), { scenario: 'One piece of work' }).scenario).toEqual({ id: 'builtin:day', name: 'A working day', builtIn: true })
    // A scenario of the document that is called so is the one the name means.
    const called = applyOps(line(), [{ op: 'setScenario', scenario: 'One piece of work', steps: ['Ticket -> Coding agent'] }]).doc
    expect(scenarioNamed(called, 'One piece of work')).toMatchObject({ id: 's2', name: 'One piece of work' })
    // Any other name that names nothing is refused, with the scenarios that are there.
    expect(() => scenarioNamed(doc, 'One piece of cake')).toThrow(FactoryRequestError)
    expect(() => scenarioNamed(doc, 'One piece of cake')).toThrow(/Scenarios: "Ticket to merged pull request" \(s1\), /)
    expect(scenarioNamed(doc, undefined).id).toBe('s1')
  })

  it('counts the steps the playback of a scenario stops at: its told steps, else the hops of its lead', () => {
    const doc = line()
    expect(scenarioBeats(doc, scenarioNamed(doc, 's1'))).toBe(6)
    const free = scenarioBeats(doc, scenarioNamed(doc, 'builtin:day'))
    expect(free).toBeGreaterThan(1)
    // Nothing travels where nothing sends work in: no steps.
    const { doc: note } = createFromOps('Note', [{ op: 'addShape', kind: 'note', label: 'Only a note' }])
    expect(scenarioBeats(note, scenarioNamed(note, undefined))).toBe(0)
  })
})
