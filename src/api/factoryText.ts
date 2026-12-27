import { adviseFactory, findingsAtRest, fixesFor, GROUP_WORDS, intendedWords, readDrawing } from '../factory/advice'
import { callAloneOps } from '../factory/advice/callAlone'
import { START_AGAIN_FIX } from '../factory/advice/startAgain'
import { behindSays } from './connectorRead'
import { quietOpening, saysNumbersUnderName, setsNumberOfLine, whileQuiet } from '../factory/whileQuiet'
import { saysNoWork } from '../model/saysNoWork'
import type { FactoryAsked } from './asked'
import type { Finding, Fix } from '../factory/advice'
import { bottleneckText, inLineAt } from '../factory/bottleneck'
import type { Tried } from '../factory/bottleneck'
import { officeWords } from '../factory/build'
import { compareTotals, insideLeftOut, MEASURES, PROBLEM_TITLES, checkScenario, readFactory, readRun } from '../factory/engine'
import type { CaseSummary, FactoryGraph, FactoryProblem, Link, RunReader, Station } from '../factory/engine'
import { findingsOf, sayExpectation } from '../factory/findings'
import type { RunFinding } from '../factory/findings'
import { traceText } from '../factory/observe'
import { describeChange, expectations, numbersNobodySet, resultsText, verdict } from '../factory/simulate'
import { constraintOf, sayWait, waitingAt, waitingText } from '../factory/waits'
import type { Waiting } from '../factory/waits'
import { chipWords, doerWords, formatClock, formatCount, formatMeasure, formatMoney, formatShare, formatSpan, formatTokens, kindName, linkTags, outcomeName, outcomeWords, setupLine, SIMULATED, startsWorkWords } from '../factory/words'
import { CONCEPT_GROUPS } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { BUILT_IN_SCENARIOS, DEFAULT_FACTORY_DOC, factoryOf, isTour, kindsOf, loadWords, nodeFactoryDefaults, resolveEdgeFactory, WORK_KINDS } from '../model/factory'
import { cleanerOf } from '../model/line'
import type {
  ArchDocument,
  DiagramContent,
  EdgeFactory,
  EdgeItem,
  EdgeRef,
  FactoryRun,
  ID,
  LinkRole,
  MeasureId,
  NodeFactory,
  NodeItem,
  NodeRef,
  RunTotals,
  Scenario,
  ScenarioChange,
  ScenarioCheck,
  ScenarioStep,
  Seconds,
  StationId,
  WhatIf,
} from '../model/types'
import { idSaid } from '../factory/advice/askedCall'
import { MOST_IDS_SHOWN, showSome } from './fields'
import { quoted as quotedCut, quotedWhole, saidBare, textSaid } from './labelSaid'
import type { ReadDown } from './readDown'
import { notChecked, notCompared, notTried } from './runCut'
import { statesOfLooks } from './lookStates'
import { lookWritten } from '../model/shapeDiffers'
import { logicNoted } from './loopSaid'
import { LIGHTS_BESIDE, SHOWS_ADDS, STARTS_AGAIN_FOR_AGENT } from './stepWords'
import { workToFollow } from './view'
import { callWaitsWords } from '../factory/words/callWaits'

/**
 * The AI factory side of a document as text (docs/design/ai-factory-spec.md, 12.2): how the diagram reads as a
 * factory with what is left to fix, a scenario with its numbered steps, and what a run came to. Written for a
 * language model and plain enough for a terminal; every id in it can be used in an operation. Pure: it runs in
 * Node and in the browser.
 *
 * Each text is put together here and written elsewhere, one writer a sentence (15.3): what is left to fix and
 * its fixes by advice (`src/factory/advice`), a run's headline by `src/factory/words`, the results by Simulate's
 * pure half (`src/factory/simulate`), what is worth a look by `src/factory/findings`, a trace by Observe's
 * (`src/factory/observe`). Where one of those has nothing to say, nothing is said in its place. Every time, sum
 * of money and count is said by `src/factory/words`, as on the screen.
 */

/* --------------------------------------------------------------------- words */

/** A name in the quotation marks of these texts: by the one function of the outline, with which they are read. */
function quoted(text: string): string {
  return quotedWhole(text)
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`
}

/** A number that is no count (how much a time varies): at most three decimals. */
function amount(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** The four things a connector can be, as they are said on screen. */
export const LINK_ROLE_WORDS: Record<LinkRole, string> = { flow: 'hand-off', call: 'call', uses: 'uses', link: 'relation' }

function outcomeList(outcomes: Record<string, number>): string {
  return Object.entries(outcomes)
    .map(([name, share]) => `${outcomeWords(name)} ${formatShare(share)}`)
    .join(', ')
}

/** Each run property of a shape, as a few words. */
const NODE_WORDS: { [K in keyof NodeFactory]: (value: NodeFactory[K], doc: ArchDocument) => string } = {
  role: (role) => ({ source: 'a source', work: 'works', wait: 'a waiting place', none: 'takes no part' })[role] ?? String(role),
  by: (by) => ({ agent: 'by an agent', code: 'by code', person: 'by a person', system: 'by the system' })[by] ?? String(by),
  workers: (workers) => (workers > 0 ? `${formatCount(workers)} at once` : 'no limit at once'),
  takes: (takes) => (takes > 0 ? formatSpan(takes) : 'no time'),
  varies: (varies) => `varies ${amount(varies)}`,
  hours: (hours) => (hours === 'office' ? 'office hours' : hours === 'closed' ? 'closed (does no work; what arrives waits)' : 'all hours'),
  holds: (holds) => (holds > 0 ? `holds ${formatCount(holds)} at most` : 'holds any number'),
  patience: (patience) => (patience > 0 ? `waits ${formatSpan(patience)} at most` : 'waits for ever'),
  gathers: (gathers) => (gathers > 0 ? `gathers ${formatCount(gathers)}` : 'gathers none'),
  joins: (joins) => (joins ? 'joins the parts' : 'does not join'),
  outcomes: (outcomes) => (Object.keys(outcomes).length > 0 ? `ends ${outcomeList(outcomes)}` : 'always ends done'),
  sends: (sends) => (sends === 'all' ? 'sends a copy each way' : 'sends one way'),
  laps: (laps) => (laps > 0 ? `${plural(laps, 'lap')} at most` : 'any number of laps'),
  makes: (makes, doc) => (makes ? `makes ${kindName(doc, makes, 2)}` : 'work leaves as it came'),
  every: (every) => startsWorkWords(every),
  cost: (cost) => `${formatMoney(cost)} a visit`,
  costPerHour: (cost) => `${formatMoney(cost)} an hour`,
  tokens: (tokens) => formatTokens(tokens),
  fails: (fails) => `crashes ${formatShare(fails)}`,
  resumes: (resumes) => (resumes ? 'carries on after a crash' : 'starts again after a crash'),
  flaws: (flaws) => `leaves ${formatShare(flaws)} flawed`,
  catches: (catches) => `catches ${formatShare(catches)} of flawed work`,
  budget: (budget) => (budget > 0 ? `budget ${formatMoney(budget)}` : 'no budget'),
  facts: (facts) =>
    Object.entries(facts)
      // The names a shape keeps for a trace came out of a trace: each is said as data, as the factory's text says
      // them (`traceNames`: one line, in quotes, 200 characters at the most); a fact that holds no name is not said.
      .filter(([key]) => key !== TRACE_NAMES || traceNames(facts).length > 0)
      // Every fact is said on one line: the white space of its value (a line break, a tab), and a control character
      // a file keeps (the next-line control ends a line for some readers), is one space before the value is cut.
      .map(([key, value]): [string, string] => [key, String(value).replace(/[\s\p{Cc}]+/gu, ' ').trim()])
      .map(([key, value]) => `${key}: ${key === TRACE_NAMES ? traceNames(facts).join(', ') : value.length > 60 ? `${value.slice(0, 60)}…` : value}`)
      .join('; '),
}

/** The order run properties are said in. */
const NODE_FIELDS = Object.keys(NODE_WORDS) as Array<keyof NodeFactory>

function nodeWord<K extends keyof NodeFactory>(key: K, value: NodeFactory[K], doc: ArchDocument): string {
  return NODE_WORDS[key](value, doc)
}

/** A partial set of run properties in words, in the fixed order: "6 at once, 50 min". */
function nodeFactoryWords(set: Partial<NodeFactory>, doc: ArchDocument): string[] {
  const out: string[] = []
  for (const key of NODE_FIELDS) {
    const value = set[key]
    if (value === undefined || value === null) continue
    const words = nodeWord(key, value as never, doc)
    if (words) out.push(key === 'facts' ? `said: ${words}` : words)
  }
  return out
}

/**
 * A connector's role with how many times a call is made ("call x8"), then what it asks for and carries
 * ("on failed", "share 30%", "carries pull requests"). `role` absent: only what was given (a scenario's change).
 */
function edgeWords(edge: Partial<EdgeFactory>, doc: ArchDocument, role: LinkRole | undefined = edge.role): { role: string; rest: string[] } {
  const times = edge.times !== undefined && edge.times !== 1 && (role === 'call' || role === undefined) ? `x${formatCount(edge.times)}` : ''
  const rest: string[] = []
  if (edge.on) rest.push(`on ${outcomeWords(edge.on)}`)
  // A call's share is the share of visits that make it; a hand-off's is its weight among the hand-offs that take the same work.
  if (edge.share !== undefined && edge.share !== 1) rest.push(role === 'call' ? `in ${formatShare(edge.share)} of visits` : `${WEIGHT}${amount(edge.share)}`)
  if (edge.carries) rest.push(`carries ${kindName(doc, edge.carries, 2)}`)
  if (edge.only) rest.push(`takes only ${kindName(doc, edge.only, 2)}`)
  if (edge.parks) rest.push(`the caller ${callWaitsWords(true)}`)
  return { role: [role ? LINK_ROLE_WORDS[role] : '', times].filter(Boolean).join(' '), rest }
}

/** How a hand-off's weight begins, where no graph is at hand to say what share of the work it comes to. */
const WEIGHT = 'weight '

/** A measured value as the words module says it (`formatMeasure`); a measure a run has no value for says so. */
function measureValue(id: MeasureId, value: number | null): string {
  return value === null || !MEASURES[id] ? 'nothing to measure' : formatMeasure(id, value)
}

function measureName(id: MeasureId): string {
  const name = MEASURES[id]?.name ?? id
  return name.charAt(0).toLowerCase() + name.slice(1)
}

/* --------------------------------------------------------------- the drawing */

function contentOf(doc: ArchDocument, diagram: ID | null | undefined): DiagramContent | undefined {
  return diagram ? doc.diagrams?.[diagram] : doc
}

function nodeName(doc: ArchDocument, ref: NodeRef): string {
  const node = contentOf(doc, ref.diagram)?.nodes[ref.node]
  return `${ref.node}${node ? ` ${quoted(node.label)}` : ' (not in the diagram)'}${ref.diagram ? ` in ${ref.diagram}` : ''}`
}

function edgeName(doc: ArchDocument, ref: EdgeRef, back = false): string {
  const content = contentOf(doc, ref.diagram)
  const edge = content?.edges[ref.edge]
  if (!content || !edge) return `${ref.edge} (not in the diagram)`
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  const a = `${edge.source.nodeId}${from ? ` ${quoted(from.label)}` : ''}`
  const b = `${edge.target.nodeId}${to ? ` ${quoted(to.label)}` : ''}`
  return `${back ? `${b} -> ${a}` : `${a} -> ${b}`} (${ref.edge}${back ? ', against its arrow' : ''}${ref.diagram ? `, in ${ref.diagram}` : ''})`
}

/** The shape a step leaves, as the outline names a shape: where its first connector starts as it is told. Null for a caption and a connector that is gone. */
export function leftBy(doc: ArchDocument, step: ScenarioStep): string | null {
  const hop = step.hops?.[0]
  const edge = hop ? contentOf(doc, hop.diagram)?.edges[hop.edge] : undefined
  if (!hop || !edge) return null
  return nodeName(doc, { node: (hop.back ? edge.target : edge.source).nodeId, ...(hop.diagram ? { diagram: hop.diagram } : {}) })
}

function stationName(station: Station | undefined, id: string): string {
  return station ? `${id} ${quoted(station.label)}` : id
}

/**
 * The run properties stored on a shape that differ from what its concept gives, in words, for the outline:
 * `6 at once, 50 min`. Empty when nothing was set, or what was set is what the default says anyway.
 */
export function shapeRunNotes(doc: ArchDocument, content: DiagramContent, node: NodeItem): string {
  return setOnShape(doc, content, node, true)
}

/** The same; without what was said about the shape (`facts`) when `facts` is false: those have lines of their own. */
function setOnShape(doc: ArchDocument, content: DiagramContent, node: NodeItem, facts: boolean): string {
  const stored = node.factory
  if (!stored || typeof stored !== 'object') return ''
  const defaults = nodeFactoryDefaults(content, node)
  const differs: Partial<NodeFactory> = {}
  for (const key of NODE_FIELDS) {
    if (key === 'facts' && !facts) continue
    const value = stored[key]
    if (value === undefined || value === null) continue
    if (JSON.stringify(value) !== JSON.stringify(defaults[key])) (differs as Record<string, unknown>)[key] = value
  }
  return nodeFactoryWords(differs, doc).join(', ')
}

/**
 * What a connector is in a run when it is not a plain hand-off, and what it asks for, for the outline:
 * `call x8`, `on failed`, `weight 30`. Empty for a hand-off that asks for nothing.
 */
export function connectorRunNotes(doc: ArchDocument, content: DiagramContent, edge: EdgeItem): string[] {
  const resolved = resolveEdgeFactory(content, edge)
  const words = edgeWords(resolved, doc)
  // A connector whose data flow is off is a relation for that reason, and the outline says "no data flow" already.
  const said = resolved.role === 'flow' || (resolved.role === 'link' && edge.factory?.role === undefined && edge.flow?.enabled === false)
  return said ? words.rest : [words.role, ...words.rest]
}

/* ------------------------------------------------ what is left to fix (8.5) */

/** A fix by its name; one that opens a menu, with what the menu offers: `Add a trigger in front of Agent (Chat message, New ticket)`. */
function fixName(fix: Fix): string {
  const choices = (fix.choices ?? []).map((choice) => choice.label)
  return choices.length > 0 ? `${fix.label} (${choices.join(', ')})` : fix.label
}

/** The fixes of a finding by name, in order, as one line: `Fixes: "Send failed work back to Coding agent" · "Let it end there"`. Empty for none. */
function fixesLine(fixes: readonly Fix[]): string {
  return fixes.length > 0 ? `Fixes: ${fixes.map((fix) => quoted(fixName(fix))).join(' · ')}` : ''
}

/**
 * Under a finding, for an agent: its fixes as operations, where they say them (a call alone's: callAlone.ts), or
 * the connector that a step which cannot happen waits behind (connectorRead.ts). Empty for every other finding.
 */
export function fixOps(finding: Pick<Finding, 'at' | 'code' | 'fixes'>, doc: ArchDocument, graph: FactoryGraph): string {
  if (!('scenario' in finding.at)) return ''
  return callAloneOps(finding.fixes, finding.at.scenario) || (finding.code === 'stepCannotHappen' ? behindSays(doc, graph, finding.at.scenario, finding.at.step) : '')
}

/** The lines under a finding: its fixes by name, then the same as operations where they say them. */
function fixLines(finding: Pick<Finding, 'at' | 'code' | 'fixes'>, doc: ArchDocument, graph: FactoryGraph): string[] {
  return [fixesLine(finding.fixes), fixOps(finding, doc, graph)].filter((line) => line !== '')
}

/** The order of the three groups of the list (8.5): what will not run, then what is worth fixing, then the ideas. */
const GROUP_PLACE: Record<Finding['level'], number> = { error: 0, warning: 1, hint: 2 }

/** A list in the order of its groups; within a group each finding keeps the place it came in. */
function byGroup(findings: readonly Finding[]): Finding[] {
  return findings
    .map((finding, place) => ({ finding, place }))
    .sort((a, b) => GROUP_PLACE[a.finding.level] - GROUP_PLACE[b.finding.level] || a.place - b.place)
    .map(({ finding }) => finding)
}

/** Where a finding is, for someone who has to go and change it with an operation: `shape n4`, `connector e7 in g1`, `scenario "Jump", step 2`. */
function findingPlace(doc: ArchDocument, finding: Pick<Finding, 'at'>): string {
  const at = finding.at
  if ('node' in at) return `shape ${at.node}${at.diagram ? ` in ${at.diagram}` : ''}`
  if ('edge' in at) return `connector ${at.edge}${at.diagram ? ` in ${at.diagram}` : ''}`
  const scenario = factoryOf(doc).scenarios.find((one) => one.id === at.scenario) ?? BUILT_IN_SCENARIOS.find((one) => one.id === at.scenario)
  const step = at.step === undefined || !scenario ? -1 : (scenario.steps ?? []).findIndex((one) => one.id === at.step)
  return `scenario ${scenario ? quoted(scenario.name) : at.scenario}${step >= 0 ? `, step ${step + 1}` : ''}`
}

/** A problem of the engine as a finding with no fixes: what stands in when the adviser cannot read a drawing. */
function plainFinding(problem: FactoryProblem, index: number): Finding {
  const at = problem.at
  return {
    id: `${problem.code}:${index}`,
    code: problem.code,
    level: problem.level,
    at,
    all: 'scenario' in at ? [] : [at],
    title: PROBLEM_TITLES[problem.code] ?? problem.code,
    say: problem.say,
    involves: { nodes: [...(problem.involves?.nodes ?? [])], edges: [...(problem.involves?.edges ?? [])] },
    ...(problem.outcome === undefined ? {} : { outcome: problem.outcome }),
    fixes: [],
    intendedAt: null,
  }
}

/** True for a finding about a scenario, not about the drawing. */
function aboutScenario(finding: Pick<Finding, 'at'>): boolean {
  return 'scenario' in finding.at
}

/**
 * What a scenario cannot do on the drawing as it is, as advice says it (8.5): a step that cannot happen, a step
 * whose connector is gone, something it names that is not there. Each with its fixes.
 */
export function scenarioFindings(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario): Finding[] {
  try {
    return adviseFactory(doc, graph, scenario).filter(aboutScenario)
  } catch {
    return checkScenario(graph, scenario).map(plainFinding)
  }
}

/**
 * What is left to fix: the one list of advice (`adviseFactory`, 8.5), which the dock "To fix", the strip and the
 * marks on the stage read too: what it finds in the drawing, and what each of the document's scenarios cannot do
 * on it. Every finding has its sentence and its fixes.
 *
 * In the order of the dock (8.5): what will not run, then what is worth fixing, then the ideas; within a group
 * as advice orders it, the drawing's in reading order of their shapes, then each scenario's by its steps. So the
 * first two of this list are the first two rows of the dock.
 *
 * Should the adviser not be able to read a drawing, the engine's own list stands in, in the engine's plain
 * sentences and with no fixes, so that a caller is still told what will not run.
 */
export function factoryProblems(document: ArchDocument, graph?: FactoryGraph, told?: readonly Scenario[]): Finding[] {
  const doc = flattenToRoot(document)
  const read = graph ?? readFactory(doc)
  // `told`: the scenarios whose findings are in the list, where not every one of the document's is asked.
  const scenarios = told ?? factoryOf(doc).scenarios
  try {
    return byGroup([...adviseFactory(doc, read).filter((finding) => !aboutScenario(finding)), ...scenarios.flatMap((scenario) => adviseFactory(doc, read, scenario).filter(aboutScenario))])
  } catch {
    return byGroup(whileQuiet(doc, [...read.problems, ...scenarios.flatMap((scenario) => checkScenario(read, scenario))].map(plainFinding)).said)
  }
}

/** What the dock says where nothing will not run and nothing is worth fixing (8.6), ideas or none. */
const NOTHING_TO_FIX = 'Nothing to fix.'

/**
 * The lines of the list "To fix", as the dock has it (8.6). What will not run and what is worth fixing, counted
 * in the heading as the strip counts them (2.5: never the ideas), each numbered, with its group, its sentence as
 * the dock says it, where it is, and under it its fixes by name; with neither, "Nothing to fix.". Then the ideas
 * under a line of their own, as the dock keeps them in a group apart, numbered on: a finding's number is its
 * place in the list (`factoryProblems`).
 */
function toFixLines(doc: ArchDocument, graph: FactoryGraph, findings: readonly Finding[]): string[] {
  const toFix = findings.filter((finding) => finding.level !== 'hint')
  const ideas = findings.filter((finding) => finding.level === 'hint')
  const count = (level: Finding['level']): number => toFix.filter((finding) => finding.level === level).length
  const counted = [count('error') > 0 ? `${formatCount(count('error'))} will not run` : '', count('warning') > 0 ? `${formatCount(count('warning'))} worth fixing` : ''].filter(Boolean)
  const numbered = (list: readonly Finding[], from: number, group: boolean): string[] =>
    list.flatMap((finding, index) => {
      const number = `${from + index + 1}. `
      return [`  ${number}${group ? `${GROUP_WORDS[finding.level]}: ` : ''}${oneLine(finding.say)} (${finding.code}, ${findingPlace(doc, finding)})`, ...fixLines(finding, doc, graph).map((line) => `  ${' '.repeat(number.length)}${line}`)]
    })
  const lines = toFix.length === 0 ? [NOTHING_TO_FIX] : [`To fix (${counted.join(', ')}):`, ...numbered(toFix, 0, true)]
  if (ideas.length > 0) lines.push('', `${GROUP_WORDS.hint} (${formatCount(ideas.length)}):`, ...numbered(ideas, toFix.length, false))
  if (findings.some((finding) => finding.intendedAt !== null)) lines.push('  To leave one as it is, mark it as intended: set the fact "intended.<its code>" to "yes" on its shape. "facts" replaces the shape\'s whole map: send its other facts with it.')
  return lines
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** What was marked as intended (8.5): every fact `intended.<code>` that says yes, by the shape it is on. */
function intendedLines(graph: FactoryGraph): string[] {
  const lines: string[] = []
  const seen = new Set<string>()
  for (const station of graph.stations.values()) {
    const key = `${station.diagram ?? ''}\n${station.nodeId}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const [name, value] of Object.entries(station.facts ?? {})) {
      if (!name.startsWith(INTENDED) || String(value).trim().toLowerCase() !== 'yes') continue
      lines.push(`  ${station.nodeId} ${quoted(station.label)}${station.diagram ? ` in ${station.diagram}` : ''}: ${intendedWords(name.slice(INTENDED.length))} (${name})`)
    }
  }
  return lines
}

const INTENDED = 'intended.'

/** What was said about a shape, without the marks of what is intended, which have a list of their own. */
function saidFacts(facts: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(facts).filter(([name]) => !name.startsWith(INTENDED) && name !== TRACE_NAMES))
}

/**
 * The fact that keeps the names a trace uses for a shape (docs/traces.md): the trace reader's `TRACE_NAMES_FACT`,
 * whose type holds this text to it; the reader itself is not loaded with this file.
 */
const TRACE_NAMES: typeof import('../factory/traces').TRACE_NAMES_FACT = 'Trace names'

/**
 * The control characters (U+0000 to U+001F, U+007F to U+009F), and every mark that turns the direction of the
 * text around it: the three single marks (left to right, right to left, Arabic letter), the embeddings and
 * overrides, and the isolates. A name that came out of a trace is said without them (`flatName`). Written by its
 * ranges and with no flag but `g`: a cleaning in one walk reads it one unit at a time.
 */
// oxlint-disable-next-line no-control-regex -- the control characters are what a name out of a trace must not hold
export const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

const spacedName = cleanerOf({ blanks: new RegExp(`${UNSEEN.source}|\\s`), tagBlock: true })

/**
 * A name that came out of a trace as one line of data: each unseen mark is a space, the marks of the tag block
 * go, a run of white space is one space, and no blank stands at its ends. One walk over the name, which may be
 * as long as the file it came in: a kept one here (`traceNames`), one of a recorded run by `quotedName` of
 * traces.ts.
 */
export const flatName = (name: string): string => spacedName(name).trim()

/**
 * The names a shape keeps for a trace, as the placing reads the fact (a comma between two): they come out of a
 * trace, so each is data: one line, 200 characters at the most, in quotes, and no character in it that is not
 * seen (`flatName`, as in a name of a recorded run).
 */
function traceNames(facts: Record<string, string>): string[] {
  const kept = facts[TRACE_NAMES]
  if (typeof kept !== 'string') return []
  return kept
    .split(',')
    .map(flatName)
    .filter((name) => name !== '')
    .map((name) => quoted(name.length > 200 ? `${name.slice(0, 199)}…` : name))
}

/** Who works at a shape, or what it is in a run: "an agent", "a source", "a waiting place". */
function doer(station: Station): string {
  if (station.role === 'source') return 'a source'
  if (station.role === 'wait') return 'a waiting place'
  return doerWords(station.by)
}

/**
 * One part: who does the work, its numbers as the stage says them under the shape (`setupLine`, asked of the
 * graph, so that a shape lends its units when a use ends at it, as on the stage; of a shape with a diagram
 * inside it says "work goes inside", and nothing here says that a second time), every way it
 * can end when there are several, what it costs, and, marked "set", what was set on the shape that differs
 * from the usual. Of a drawing in which nothing says how work runs only the numbers that were set are said, as under the
 * name on the stage (`saysNumbersUnderName`): the line where the shape stores one of its numbers, and what is
 * marked "set".
 */
function partLine(doc: ArchDocument, graph: FactoryGraph, station: Station): string {
  const content = contentOf(doc, station.diagram)
  const node = content?.nodes[station.nodeId]
  const said = [doer(station)]
  const line = setupLine(station, graph)
  const numbers = line && saysNumbersUnderName(doc, setsNumberOfLine(node?.factory, line.fields)) ? line.text : ''
  if (numbers) said.push(numbers)
  if (saysNumbersUnderName(doc, false)) {
    if (Object.keys(station.outcomes).length > 1) said.push(nodeWord('outcomes', station.outcomes, doc))
    // What it costs, but for what the numbers under the shape have said already (a computer's price an hour).
    const costs = [station.cost > 0 ? nodeWord('cost', station.cost, doc) : '', station.costPerHour > 0 ? nodeWord('costPerHour', station.costPerHour, doc) : '', station.tokens > 0 ? nodeWord('tokens', station.tokens, doc) : ''].filter((words) => words !== '' && !numbers.includes(words))
    if (costs.length > 0) said.push(costs.join(', '))
  }
  const set = content && node ? setOnShape(doc, content, node, false) : ''
  if (set) said.push(`set: ${set}`)
  return `${stationName(station, station.id)}${station.concept ? ` [${station.concept}]` : ''}: ${said.join(' · ')}`
}

/** True for a hand-off that asks for nothing and says nothing of itself. */
function isPlainHandOff(doc: ArchDocument, link: Link): boolean {
  return link.role === 'flow' && edgeWords(link, doc).rest.length === 0
}

/**
 * A connector that is not a plain hand-off: what it is and what it asks for, in the words of the outline, and
 * of the tags it carries on the stage (`linkTags`: "writes", "parks") those that say something more.
 */
function linkLine(doc: ArchDocument, graph: FactoryGraph, link: Link): string {
  const words = edgeWords(link, doc)
  const tags = linkTags(link, graph)
  // A hand-off that takes a share of its own carries it as a tag ("30%"): that says more than its weight does.
  const share = link.role === 'flow' ? tags.find((tag) => /^\d+(\.\d+)?%$/.test(tag.text.trim())) : undefined
  const said = [words.role, ...words.rest.filter((part) => !(share && part.startsWith(WEIGHT)))]
  const plain = (words: string): string => words.toLowerCase().replace(/×/g, 'x').replace(/\s+/g, ' ').trim()
  for (const tag of tags) {
    if (tag === share) {
      // After "as" an outcome is said by its name ("as changed"), not by what it is called by itself (`outcomeName`).
      said.push(`${tag.text.trim()} of what leaves ${graph.stations.get(link.from)?.label ?? link.from}${link.on ? ` as ${outcomeName(link.on)}` : ''}`)
      continue
    }
    const text = plain(tag.text)
    // A tag that names what the words have named (an outcome, a kind, how many times) is not said twice.
    const known = text === '' || (text === 'parks' && link.parks) || said.some((part) => plain(part).includes(text) || plain(part).includes(text.replace(/s$/, '')))
    if (!known) said.push(oneLine(tag.text))
  }
  // A loop that says its logic says it last, as on its line of the outline.
  said.push(...logicNoted(contentOf(doc, link.diagram)?.edges[link.edgeId]))
  const label = link.label.trim() ? ` ${quoted(link.label)}` : ''
  return `${link.id}${label}: ${stationName(graph.stations.get(link.from), link.from)} -> ${stationName(graph.stations.get(link.to), link.to)}: ${said.join(', ')}`
}

/** What stands under "Scenarios" for a drawing in which nothing says how work runs and that has none of its own. */
const NO_SCENARIO_OF_ITS_OWN = '  none of its own'

/**
 * The scenarios by name, each with its load in words: the document's own, then the one every document has. Of a
 * marked drawing (`picture`) the built-in one is left out: its words are a load that nobody set.
 */
function scenarioNames(doc: ArchDocument, picture: boolean): string[] {
  const own = factoryOf(doc).scenarios
  const line = (scenario: Scenario, builtIn: boolean): string => {
    const steps = (scenario.steps ?? []).length
    const told = steps > 0 && !isTour(scenario) ? `, told in ${plural(steps, 'step')}` : steps > 0 ? `, ${plural(steps, 'step')}` : ''
    const tried = (scenario.whatIfs ?? []).length
    return `  ${quoted(scenario.name)} (${scenario.id}${builtIn ? ', built in' : ''}): ${loadWords(doc, scenario)}${told}${tried > 0 ? `, ${plural(tried, 'what-if')}` : ''}`
  }
  const told = own.map((scenario) => line(scenario, false))
  if (picture) return told.length > 0 ? told : [NO_SCENARIO_OF_ITS_OWN]
  return [...told, ...BUILT_IN_SCENARIOS.map((scenario) => line(scenario, true))]
}

/** What the factory's text was asked to hold (src/api/asked.ts), with the scenario its word names. */
export interface FactoryTold {
  only?: FactoryAsked['only']
  scenario?: Scenario
}

/** What an answer with one scenario told ends with: "scenario" alone does not shorten it. */
const FOR_LESS = 'For less: "only": "findings" or "only": "scenarios".'

/** How many findings rest in a drawing in which nothing says how work runs: advice's count, and the engine's own list's where the adviser cannot read the drawing. */
function restingFindings(doc: ArchDocument, graph: FactoryGraph): number {
  try {
    return findingsAtRest(doc, graph)
  } catch {
    return whileQuiet(doc, graph.problems.map(plainFinding)).resting.length
  }
}

/** The findings' part of the text: what is left to fix and the ideas (the drawing's, and every scenario's of the document or the one asked for), then what was marked as intended. */
function findingsPart(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario | undefined): string[] {
  const lines = toFixLines(doc, graph, factoryProblems(doc, graph, scenario ? [scenario] : undefined))
  const intended = intendedLines(graph)
  return intended.length > 0 ? [...lines, '', 'Marked as intended', ...intended] : lines
}

/**
 * How the diagram reads as a factory (docs/design/ai-factory-spec.md, 12.2), in this order: the lines that read
 * the drawing; the parts by family, each with who does the work, its numbers and what was set on it; the
 * connectors that are not plain hand-offs; what is left to fix, numbered, each sentence as the dock says it with
 * its fixes by name under it, and the ideas apart; what was marked as intended; the scenarios by name with their
 * load in words. Then the runs that are kept, by name, the kinds of work and the office hours as Build says them
 * (`officeWords`).
 *
 * `told`: the findings alone or the scenarios alone ("only"), and one scenario told whole with the findings of
 * the others left out ("scenario"); with neither, the whole text as it always was.
 *
 * `read`: this document read as a factory, where the caller holds that reading already; it is read here otherwise.
 */
export function describeFactory(document: ArchDocument, told: FactoryTold = {}, read?: FactoryGraph): string {
  const doc = flattenToRoot(document)
  const graph = read ?? readFactory(doc)
  // A drawing in which nothing says how work runs says so first, in the whole answer and before its findings, and
  // nothing after it reads the drawing as a factory: not how it runs, and no scenario with a load that nobody set.
  const picture = saysNoWork(doc)
  const marked = picture ? [quietOpening(restingFindings(doc, graph)), ''] : []
  const findings = findingsPart(doc, graph, told.scenario)
  const scenarios = told.scenario ? toldWhole(doc, graph, told.scenario) : ['Scenarios', ...scenarioNames(doc, picture)]
  if (told.only === 'findings') return textSaid(`${[...marked, ...findings].join('\n')}\n`)
  if (told.only === 'scenarios') return textSaid(`${scenarios.join('\n')}\n`)
  const stations = [...graph.stations.values()]
  const taking = stations.filter((station) => station.role !== 'none')
  const apart = stations.filter((station) => station.role === 'none')
  // A drawing that is too large to run says so first, in the sentence of its one problem, and nothing of how it runs.
  const tooLarge = insideLeftOut(graph)
  const lines: string[] = picture ? marked.slice(0, 1) : tooLarge ? [tooLarge.say] : readDrawing(doc, graph)

  lines.push('', 'Parts')
  if (taking.length === 0) lines.push('  none take part')
  // By family, in the order of the library; a shape that is of no family comes last.
  const familyOf = (station: Station): string => (station.family && (CONCEPT_GROUPS as readonly string[]).includes(station.family) ? station.family : '')
  for (const family of [...CONCEPT_GROUPS, '']) {
    const members = taking.filter((station) => familyOf(station) === family)
    if (members.length === 0) continue
    lines.push(`  ${family || 'Other shapes'}`)
    for (const station of members) {
      lines.push(`    ${partLine(doc, graph, station)}`)
      const facts = saidFacts(station.facts ?? {})
      if (Object.keys(facts).length > 0) lines.push(`      said: ${nodeWord('facts', facts, doc)}`)
      // The names a trace uses for this shape are part of the diagram: a line of their own, each name in quotes.
      const inTraces = traceNames(station.facts ?? {})
      if (inTraces.length > 0) lines.push(`      ${TRACE_NAMES}: ${inTraces.join(', ')}`)
    }
  }
  if (apart.length > 0) lines.push(`  Take no part: ${apart.map((station) => stationName(station, station.id)).join(', ')}`)

  const special = [...graph.links.values()].filter((link) => !isPlainHandOff(doc, link))
  lines.push('', special.length > 0 ? 'Connectors that are not plain hand-offs' : 'Every connector is a plain hand-off.')
  for (const link of special) lines.push(`  ${linkLine(doc, graph, link)}`)

  lines.push('', ...findings, '', ...scenarios)

  // The runs kept in the document, by the name a later run is compared with.
  const kept = factoryOf(doc).kept
  if (kept.length > 0) lines.push('', 'Kept runs (compare a run with one by its name)', ...kept.map((run) => `  ${quoted(run.name)}: a run of ${quoted(run.scenarioName)}`))

  const own = factoryOf(doc).kinds
  lines.push(
    '',
    `Kinds of work: ${own.length > 0 ? `the document's own: ${own.map((kind) => `${kind.name} (${kind.id})`).join(', ')}; ` : ''}built in: ${WORK_KINDS.filter((kind) => !own.some((mine) => mine.id === kind.id))
      .map((kind) => kind.id)
      .join(', ')}`,
  )
  // As Build says them under "Works" for every shape that keeps office hours: "Mon to Fri, 9 to 17". A drawing
  // stores its hours whole, so the ones that were set are the ones that differ from the usual.
  const usual = DEFAULT_FACTORY_DOC.office
  const hoursSet = graph.office.from !== usual.from || graph.office.to !== usual.to || graph.office.weekends !== usual.weekends
  if (saysNumbersUnderName(doc, hoursSet)) lines.push(`Office hours: ${officeWords(graph.office)}`)
  if (told.scenario) lines.push('', FOR_LESS)
  return textSaid(`${lines.join('\n')}\n`)
}

/* ----------------------------------------------------------------- scenarios */

/** A change of a scenario or of a what-if in words: `describeChange` (10.6, rule 6), with when it holds and why. Empty until that is written. */
function changeLine(change: ScenarioChange, graph: FactoryGraph): string {
  const said = oneLine(describeChange(change, graph))
  if (!said) return ''
  const when =
    change.from !== undefined && change.until !== undefined
      ? `, from ${formatSpan(change.from)} until ${formatSpan(change.until)} in`
      : change.from !== undefined
        ? `, from ${formatSpan(change.from)} in`
        : change.until !== undefined
          ? `, until ${formatSpan(change.until)} in`
          : ''
  return `${said}${when}${change.say ? ` (${oneLine(change.say)})` : ''}`
}

/** A list of changes in words; for those `describeChange` has no words for yet, how many there are. */
function changeLines(changes: readonly ScenarioChange[], graph: FactoryGraph, indent: string): string[] {
  const said = changes.map((change) => changeLine(change, graph)).filter(Boolean)
  return said.map((line) => `${indent}- ${line}`)
}

/**
 * What a scenario expects, as the card and the results say it (`sayExpectation`): the sentence it was written
 * with, and after it the rule that is measured; with no sentence of its own, the rule: "Lead time of the slow
 * ones under 5 days".
 */
function expectationLine(check: ScenarioCheck, graph: FactoryGraph): string {
  const said = oneLine(sayExpectation(check, graph))
  if (!check.say?.trim()) return said
  const { say: _say, ...measured } = check
  return `${said} (${oneLine(sayExpectation(measured, graph))})`
}

/** A shape that a step brings onto the stage, by its id alone: the outline names every shape on a line of its own. */
function broughtId(doc: ArchDocument, ref: NodeRef): string {
  return `${idSaid(ref.node)}${contentOf(doc, ref.diagram)?.nodes[ref.node] ? '' : ' (not in the diagram)'}${ref.diagram ? ` in ${idSaid(ref.diagram)}` : ''}`
}

/**
 * What takes part in a step beside the work, by ids alone: the shapes as `broughtId` says one, then each
 * connector with the word before it and the same marks. What is no list or no reference is not said.
 */
function litIds(doc: ArchDocument, lights: unknown): string[] {
  const refs = (Array.isArray(lights) ? lights : []).flatMap((ref: unknown) => {
    if (typeof ref !== 'object' || ref === null) return []
    const { node, edge, diagram }: { node?: unknown; edge?: unknown; diagram?: unknown } = ref
    return diagram === undefined || typeof diagram === 'string' ? [{ node, edge, diagram }] : []
  })
  const shapes = refs.flatMap(({ node, diagram }) => (typeof node === 'string' ? [broughtId(doc, diagram === undefined ? { node } : { node, diagram })] : []))
  const connectors = refs.flatMap(({ node, edge, diagram }) => {
    if (typeof node === 'string' || typeof edge !== 'string') return []
    const there = Object.hasOwn(contentOf(doc, diagram)?.edges ?? {}, edge)
    return [`connector ${idSaid(edge)}${there ? '' : ' (not in the diagram)'}${diagram ? ` in ${idSaid(diagram)}` : ''}`]
  })
  return [...shapes, ...connectors]
}

/**
 * What a step holds beside its line, each part by the name of its field as an operation takes it: the shapes it
 * brings onto the stage, the shapes that it gives another look (each once, with the state that the step gives
 * it, and no name or colour of a look; after them, in round brackets, how many of its looks hold at that step
 * alone, where one does: `atStepAloneCounted`),
 * the shapes and connectors that take part in it beside the work,
 * the beginning of its notes and its camera in words. Empty for a step that has none. The whole of each stays
 * in the document.
 */
/** The most looks that a clause counts in digits. A file holds 200 looks a step; a document made in memory may hold more, and the clause then says `MORE_COUNTED`. */
const MOST_COUNTED = 9_999
const MORE_COUNTED = 'many'

/**
 * How many looks of a step hold at that step alone (`forThisStep`), for the clause of a text or of an answer: the
 * count, and the count as the clause says it ("1", "1,200", and fixed words past `MOST_COUNTED`, so that the
 * clause keeps its length whatever the looks hold). Of each look only what a file can hold is read
 * (`lookWritten`: own keys alone). Undefined where no look says it or `looks` is no list.
 */
export function atStepAloneCounted(looks: unknown): { count: number; said: string } | undefined {
  let count = 0
  for (const held of Array.isArray(looks) ? looks : []) if (lookWritten(held)?.forThisStep === true) count += 1
  if (count === 0) return undefined
  return { count, said: count > MOST_COUNTED ? MORE_COUNTED : count.toLocaleString('en-US') }
}

function besideStep(doc: ArchDocument, step: ScenarioStep): string {
  // A document made in memory may hold anything here: what is no list, no reference to a shape or no text is not said.
  const shows = Array.isArray(step.shows) ? step.shows.filter((ref) => typeof ref?.node === 'string') : []
  const looks = statesOfLooks(step.looks)
  const alone = atStepAloneCounted(step.looks)
  const lights = litIds(doc, step.lights)
  const notes = typeof step.notes === 'string' ? step.notes.trim() : ''
  const shot = step.shot === 'whole' ? 'whole' : step.shot && typeof step.shot === 'object' ? 'a camera of its own' : ''
  return [
    shows.length > 0 ? `shows: ${showSome(shows, (ref) => broughtId(doc, ref), MOST_IDS_SHOWN)}` : '',
    looks.length > 0 ? `looks: ${showSome(looks, ({ ref, state }) => `${broughtId(doc, ref)}${state === undefined ? '' : ` ${quotedWhole(state)}`}`, MOST_IDS_SHOWN)}${alone ? ` (${alone.said} at this step alone)` : ''}` : '',
    lights.length > 0 ? `lights: ${showSome(lights, (id) => id, MOST_IDS_SHOWN)}` : '',
    notes ? `notes: ${quotedCut(notes)}` : '',
    shot ? `shot: ${shot}` : '',
  ]
    .filter(Boolean)
    .join('; ')
}

/**
 * The steps of a scenario, numbered, one line each: the hop and the caption. A step with a hop and no caption
 * is no stop of its own (4.6): it is told with the step before it, and stands indented under it. Under a step
 * that brings shapes, gives shapes a look, names what takes part beside the work, has notes or a camera, one line more says them (`besideStep`): further in than the line
 * of its step and begun with the name of a field, so that nothing reads it as a step.
 */
function stepLines(doc: ArchDocument, scenario: Scenario): string[] {
  const steps = scenario.steps ?? []
  return steps.flatMap((step, index) => {
    const hops = (step.hops ?? []).map((hop) => `${edgeName(doc, hop, hop.back === true)}${hop.label ? ` as ${quoted(hop.label)}` : ''}`)
    const moves = hops.length > 0 ? hops.join(' and ') : `caption${step.at ? ` at ${nodeName(doc, step.at)}` : ''}`
    const again = step.startsAgain ? `the work starts again at ${leftBy(doc, step) ?? 'a connector that is not in the diagram'}; ` : ''
    const caption = saidBare(oneLine(step.say ?? ''))
    const folded = index > 0 && hops.length > 0 && caption === ''
    const indent = folded ? '   ' : ''
    const beside = besideStep(doc, step)
    return [`${indent}${index + 1}. ${step.title ? `[${saidBare(step.title)}] ` : ''}${again}${moves}${caption ? `: ${caption}` : ''}`, ...(beside ? [`${indent}    ${beside}`] : [])]
  })
}

/** Under the steps of a scenario: what "shows" does where a step brings shapes onto the stage, and what "lights" says where a step names any, each once. */
function showsLines(scenario: Scenario): string[] {
  const said = (key: 'shows' | 'lights'): boolean => (scenario.steps ?? []).some((step) => (step[key] ?? []).length > 0)
  return [...(said('shows') ? [SHOWS_ADDS] : []), ...(said('lights') ? [LIGHTS_BESIDE] : [])]
}

/** What a scenario lists to send, one line each, with the name a start gives its first piece of work. */
function startLines(doc: ArchDocument, scenario: Scenario): string[] {
  return (scenario.starts ?? []).map((start) => {
    const count = start.count ?? 1
    const what = `${formatCount(count)} ${start.kind ? kindName(doc, start.kind, count) : count === 1 ? 'piece of work' : 'pieces of work'}`
    const named = start.label?.trim() ? `; ${count > 1 ? 'the first is called' : 'it is called'} ${quoted(start.label)}` : ''
    return `    - ${what} at ${nodeName(doc, start.at)}, ${start.when > 0 ? `${formatSpan(start.when)} in` : 'at the start'}${named}`
  })
}

/** The lead of a scenario in words (2.3): by its name when its start has one; a tour has none. */
function leadWords(doc: ArchDocument, scenario: Scenario, graph: FactoryGraph): string {
  if (isTour(scenario)) return 'none: a tour tells the drawing, and nothing travels'
  const first = (scenario.starts ?? [])[0]
  if (first) return `${first.label?.trim() ? `${quoted(first.label)}, ` : ''}one ${first.kind ? kindName(doc, first.kind) : 'piece of work'} at ${nodeName(doc, first.at)}`
  const told = (scenario.steps ?? []).find((step) => (step.hops ?? []).length > 0)?.hops[0]
  if (told) {
    const content = contentOf(doc, told.diagram)
    const edge = content?.edges[told.edge]
    const from = edge ? (told.back ? edge.target.nodeId : edge.source.nodeId) : undefined
    if (from) return `one piece of work at ${nodeName(doc, { node: from, ...(told.diagram ? { diagram: told.diagram } : {}) })}, where the first step starts`
  }
  const entry = graph.entries[0]
  return entry === undefined ? 'one piece of work, and nothing starts work in this drawing yet' : `one piece of work at ${stationName(graph.stations.get(entry), entry)}, the first shape that starts work`
}

function scenarioLines(doc: ArchDocument, scenario: Scenario, builtIn: boolean, graph: FactoryGraph): string[] {
  const lines = [`Scenario ${quoted(scenario.name)} (${scenario.id}${builtIn ? ', built in' : ''}): ${loadWords(doc, scenario)}`]
  if (scenario.about?.trim()) lines.push(`  About: ${oneLine(scenario.about)}`)
  lines.push(`  The lead: ${leadWords(doc, scenario, graph)}`)
  const clock = scenario.clock
  const stream = scenario.load === 'stream'
  // A tour sends nothing (2.3), so nothing starts and nothing is left to luck: its load is said, and no more.
  if (isTour(scenario) && !stream) lines.push(`  The load: ${loadWords(doc, scenario)}: it sends nothing`)
  else lines.push(`  The load: ${loadWords(doc, scenario)}. Starts ${formatClock(clock, 0)} and runs ${clock.lasts > 0 ? `for ${formatSpan(clock.lasts)}` : stream ? 'for a working day of 8 h' : 'until the work has ended'}; run ${clock.seed}`)
  const starts = startLines(doc, scenario)
  if (starts.length > 0) lines.push(`  Sends${stream ? ', beside what the sources send' : ''}:`, ...starts)
  const steps = stepLines(doc, scenario)
  if (steps.length > 0) lines.push('  Steps:', ...[...steps, ...showsLines(scenario)].map((line) => `    ${line}`))
  else lines.push('  No steps: the work finds its own way by the rules of the shapes.')
  const changes = scenario.changes ?? []
  if (changes.length > 0) {
    const said = changeLines(changes, graph, '    ')
    lines.push(said.length > 0 ? '  Changes (what is different from the drawing):' : `  Changes (what is different from the drawing): ${plural(changes.length, 'change')}`, ...said)
  }
  for (const whatIf of scenario.whatIfs ?? []) {
    lines.push(`  What if ${quoted(whatIf.name)} (${whatIf.id})${whatIf.about?.trim() ? `: ${oneLine(whatIf.about)}` : ''}`)
    const said = changeLines(whatIf.changes ?? [], graph, '    ')
    lines.push(...(said.length > 0 ? said : [(whatIf.changes ?? []).length === 0 ? '    Nothing in it yet.' : `    ${plural(whatIf.changes.length, 'change')}`]))
  }
  // Headed as the results and the card head them ("Expected"): one word for an expectation in every text.
  if ((scenario.expects ?? []).length > 0) lines.push('  Expected:', ...scenario.expects.map((check) => `    - ${expectationLine(check, graph)}`))
  return lines
}

function isBuiltIn(scenario: Scenario): boolean {
  return BUILT_IN_SCENARIOS.some((builtIn) => builtIn.id === scenario.id)
}

/**
 * A scenario as it now is (docs/design/ai-factory-spec.md, 12.2): its name and what it is about, its lead, its
 * load in words, its steps numbered (a step that is told with the one before it indented), its own changes and
 * each what-if in words, what it expects, and every step that cannot happen on the drawing, with its fixes.
 * `read`: as `describeFactory` takes it.
 */
export function describeScenario(document: ArchDocument, scenario: Scenario, read?: FactoryGraph): string {
  const doc = flattenToRoot(document)
  return textSaid(`${toldWhole(doc, read ?? readFactory(doc), scenario).join('\n')}\n`)
}

/** The lines of a scenario told whole (`describeScenario`), on a document that is flat already. */
/** After the sentence of a step that cannot happen, for an agent: the field that starts the work again there, where that cures it. */
function fieldThatCures(finding: Pick<Finding, 'fixes'>): string {
  return finding.fixes.some((fix) => fix.id === START_AGAIN_FIX) ? ` ${STARTS_AGAIN_FOR_AGENT}` : ''
}

function toldWhole(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario): string[] {
  const lines = scenarioLines(doc, scenario, isBuiltIn(scenario), graph)
  const findings = scenarioFindings(doc, graph, scenario)
  if (findings.length > 0) {
    lines.push('  Cannot happen on the drawing as it is:')
    for (const finding of findings) lines.push(`    - ${oneLine(finding.say)}${fieldThatCures(finding)}`, ...fixLines(finding, doc, graph).map((line) => `      ${line}`))
  }
  return lines
}

/** The block the outline ends with: the document's scenarios, each with its load and numbered steps. Empty when it has none. */
export function scenarioOutline(document: ArchDocument): string[] {
  const doc = flattenToRoot(document)
  const scenarios = factoryOf(doc).scenarios
  if (scenarios.length === 0) return []
  const lines = ['Scenarios:']
  for (const scenario of scenarios) {
    lines.push(`  ${quoted(scenario.name)} (${scenario.id}): ${loadWords(doc, scenario)}${(scenario.changes ?? []).length > 0 ? `, ${plural(scenario.changes.length, 'change')}` : ''}${(scenario.expects ?? []).length > 0 ? `, ${plural(scenario.expects.length, 'expectation')}` : ''}`)
    for (const line of [...stepLines(doc, scenario), ...showsLines(scenario)]) lines.push(`    ${line}`)
  }
  return lines
}

/* ---------------------------------------------------------------------- runs */

/** The piece of work a trace is asked of: as `RunRequest.trace`, and "first" as it was written before a scenario had a lead. */
export type WorkAsked = 'lead' | 'first' | 'slowest' | 'costliest' | 'failed' | number

export interface DescribeRunOptions {
  /** The document the run was made on: with it the load is said in words, each finding has its fixes by name, and the last line says when every shape runs on usual numbers. */
  doc?: ArchDocument
  /** The what-if the run was made with, when the record's own copy of the scenario is not to be asked. */
  whatIf?: WhatIf | null
  /** The run this one is compared with (as drawn, with no what-if, with another what-if), read down: the results then say "was". */
  was?: ReadDown | null
  /** A second run of which only the totals are known (a kept run), or a run to compare a lead with: what it is called and what it came to. */
  compare?: { name: string; totals: RunTotals; note?: string }
  /** The piece of work to trace. */
  trace?: WorkAsked
  /** The scenario as the document has it, where the record's own copy is not to be asked: what a thing to try is offered on. */
  scenario?: Scenario
  /** The bottleneck's block then lists the things to try, each with its line to copy (ai-factory-toc.md, T8.1). */
  plays?: boolean
  /** A moment of the run in seconds, or "worst": the block then says what work waits for at that moment. */
  at?: Seconds | 'worst'
  /** What was tried on this run: the scenario's what-ifs that were worked out, and the trials of "Prove it". */
  trials?: readonly Tried[]
  /** The trials of "Prove it" were asked for: of a lead, of which there are none to make, the block then says why. */
  prove?: boolean
}

/**
 * The piece of work a trace is asked of, found in `reader.cases()` (4.2) by the rule a tab follows one by
 * (`workToFollow`): "lead" is the one the reader marks as the lead, a number is its place in the order of
 * entering ("Pull request 27" is 27), "slowest", "costliest" and "failed" the first of the list of all work in
 * that order. When there is none (a run with no lead, a number past the last, "failed" where nothing failed),
 * `none` says so in a sentence, with what can be asked for.
 */
export function workAsked(run: FactoryRun, reader: RunReader, asked: WorkAsked): { work: CaseSummary } | { none: string } {
  const cases = reader.cases()
  if (cases.length === 0) return { none: isTour(run.scenario) ? 'There is no piece of work to trace: a tour sends none.' : 'There is no piece of work to trace: none entered.' }
  const follow = asked === 'first' ? 'lead' : asked
  const work = workToFollow(cases, follow, run.ended)
  // "Failures first" puts what is still open, then what was done, after the failed: with nothing failed there is nothing to trace as failed.
  if (work && (follow !== 'failed' || work.fate === 'failed')) return { work }
  const numbers = cases.length === 1 ? 'the number 1' : `a number from 1 to ${cases.length}`
  if (follow === 'lead') return { none: `This run has no lead to trace. Ask for "slowest", "costliest", "failed" or ${numbers}.` }
  if (follow === 'failed') return { none: `Nothing failed in this run, so there is no failed piece of work to trace. Ask for "lead", "slowest", "costliest" or ${numbers}.` }
  return { none: `There is no piece of work number ${String(follow)} in this run: ${cases.length === 1 ? 'it has one, number 1' : `they are numbered 1 to ${cases.length}, in the order they entered`}.` }
}

/**
 * What the strip shows for a run (2.5), as `chipWords` writes it: before the headline the what-if the run was
 * made with ("What if: A second reviewer"), then the headline; for a tour asked for its lead, that nothing travels.
 */
export function stripWords(run: FactoryRun, graph: FactoryGraph): { before: string; text: string } {
  const chip = chipWords({ run, status: 'ready', graph, scenario: run.scenario, part: run.part === 'lead' ? 'lead' : 'load', advice: [], whatIf: run.whatIf?.name ?? null, alone: false, lastChange: null, now: 0 })
  return { before: chip.before, text: chip.text }
}

/**
 * The line every text of a run ends with (10.9): that it is simulated, with which luck, and, with the document,
 * how many shapes run on usual numbers ("All 34 shapes run on usual numbers."), as the results of a load end
 * (`numbersNobodySet` counts them and says it: one rule, so a lead's last line is the load's).
 */
function simulatedLine(run: FactoryRun, graph: FactoryGraph, doc: ArchDocument | undefined): string {
  const line = `${SIMULATED}, run ${run.seed}.`
  const numbers = doc ? numbersNobodySet(doc, graph) : null
  return numbers && numbers.unset > 0 ? `${line} ${numbers.say}` : line
}

/**
 * A run's text with a block laid in before the line that begins "Simulated in Superglass", a blank line after it. That
 * line stays the last of the run's own text, and what follows it stays after it ("About the scenario:", "Kept
 * as …"). A text with no such line (a tour, a run that no work entered) gets the block at its end. It is where a
 * count over many lucks stands (`withLucks` of ./lucks).
 */
export function withBlock(text: string, block: string): string {
  const lines = text.split('\n')
  let at = lines.length - 1
  while (at >= 0 && !lines[at].startsWith(SIMULATED)) at -= 1
  if (at < 0) return `${text.trimEnd()}\n\n${block}\n`
  lines.splice(at, 0, ...block.split('\n'), '')
  return lines.join('\n')
}

/** The sentence of each thing that an answer may not reach, in the order in which an answer says them. */
const UNREACHED_SAID = [['compared', notCompared], ['tried', notTried], ['checked', notChecked]] as const

/** Why an answer did not reach the run beside, what would be tried, or the checks: nothing of one that it reached. */
type Unreached = Partial<Record<(typeof UNREACHED_SAID)[number][0], string | null | undefined>>

/**
 * `text` with what its answer did not reach said, each once on a line of its own, laid in as `withBlock` lays a
 * block: said, not left out in silence. Where the answer reached everything it is the text as it is.
 */
export function withUnreached(text: string, why: Unreached): string {
  const said = UNREACHED_SAID.flatMap(([which, say]) => {
    const reason = why[which] ?? null
    return reason === null ? [] : [say(reason)]
  })
  return said.length > 0 ? withBlock(text, said.join('\n')) : text
}

/** The heading of what is worth a look, as the results head their own list: said here where no results stand to say it (a lead), and what their list is found by. */
const WORTH_A_LOOK = 'Worth a look:'

/** How the results head the shapes that waited most (10.9), and their one line where no work waited: by these the block is found in what they say. */
const WAITED_MOST = 'Waited most:'
const NONE_WAITED = 'No work waited at any shape.'

/**
 * The five shapes that waited most, as the results list them (`resultsText`, the one writer of those lines):
 * the block of their answer that is headed "Waited most:", or their one line that says no work waited. For a
 * lead, of which the results are not said whole. Empty where the results list no shapes (a run that came to nothing).
 */
function waitedMostLines(results: readonly string[]): string[] {
  const from = results.findIndex((line) => line.trim() === WAITED_MOST || line.trim() === NONE_WAITED)
  if (from < 0) return []
  const to = results.findIndex((line, index) => index > from && line.trim() === '')
  return results.slice(from, to < 0 ? results.length : to)
}

/** A text as its lines, without the empty ones at its ends. */
function linesOf(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  while (lines.length > 0 && lines[0].trim() === '') lines.shift()
  return lines
}

/**
 * The fixes a finding about a run brings: those of the finding about the drawing that says why (10.5), by name.
 * The finding's own outcome goes with it: of two bad ends at one shape each brings the fixes of its own.
 */
function fixesOfRunFinding(finding: RunFinding, doc: ArchDocument | undefined, graph: FactoryGraph): string {
  if (!doc || !finding.advice) return ''
  try {
    return fixesLine(fixesFor(finding.advice.code, finding.advice.at, doc, graph, finding.advice.outcome))
  } catch {
    return ''
  }
}

/**
 * The expectations of a run with their answers, for a lead, which has no card to say them: one line each, as the
 * results list them for a load ("- Merged within two hours: 1.2 h (met)"). What is expected and what the run
 * answered are Simulate's to say (`expectations`, in the words of `sayExpectation` and `sayAnswer`). Empty when
 * the scenario expects nothing.
 */
function expectedLines(run: FactoryRun, graph: FactoryGraph): string[] {
  const expected = expectations(run, graph)
  if (expected.length === 0) return []
  return ['Expected:', ...expected.map((one) => `- ${oneLine(one.say)}: ${oneLine(one.answer)}${one.met === null ? '' : one.met ? ' (met)' : ' (not met)'}`)]
}

/** The rows of a comparison with a run of which only the totals are known, as built: one line a measure that differs. */
function comparedLines(totals: RunTotals, other: NonNullable<DescribeRunOptions['compare']>): string[] {
  const lines = [`Compared with ${other.name}${other.note ? ` (${other.note})` : ''}:`]
  // A measure is a difference when the two runs say it differently: "2.7 days" beside "2.7 days" is none.
  const differing = compareTotals(totals, other.totals)
    .map((row) => ({ row, here: measureValue(row.measure, row.a), there: measureValue(row.measure, row.b) }))
    .filter(({ row, here, there }) => row.a !== row.b && here !== there)
  if (differing.length === 0) lines.push('  - no difference: the two runs came to the same.')
  for (const { row, here, there } of differing) {
    lines.push(`  - ${measureName(row.measure)}: ${here} in this run, ${there} there${row.better === null ? '' : row.better ? ' (better in this run)' : ' (worse in this run)'}`)
  }
  return lines
}

/**
 * What work waits for at a moment of a run, as the lines under "Waiting at …" (ai-factory-toc.md, T8.1), each
 * said by its one writer (src/factory/waits). `written`: the heading and a line a shape that holds work up, as
 * `waitingText` gives them. `kept`: after them, one line for each shape that waits there with its place kept
 * (an asker that keeps its place, and a machine, while its ask stands still) and is held up by one of those
 * shapes: the sentences of that shape's own card (`sayWait`, what the hover says), which no line of a shape that
 * holds work up says. They answer "why is this stuck right now, and what does it keep meanwhile?" (T8.4).
 *
 * The card is asked as the stage asks it, with the reader's answer of the moment in hand (the lead's ruling
 * 91 a): in a load it says how long so far ("Lead agent waits for an answer: 2.6 days so far", "The first for
 * 3.6 days: …"), and a shape where work waits for more than one thing has ONE card. One fact once in one text
 *, so the answer handed in holds only the waits no line of `written` has said:
 * - a wait that nothing holds up but time, and one whose end no line is written for, has its own line among
 *   `written` already (`waitingText` writes one for each);
 * - work that waits for a machine is said by the line of the shape that lends it, which names where it stands
 *   and for how long ("731 tasks at Swarm wait for one, the first for 25 min").
 */
export function waitingLines(run: FactoryRun, graph: FactoryGraph, reader: RunReader, time: Seconds): { written: string[]; kept: string[] } {
  const waiting = waitingAt(run, graph, reader, time)
  const ctx = { run, graph, reader }
  const written = linesOf(waitingText(waiting, ctx, { for: 'agent' }))
  const stops = new Map(waiting.stops.map((stop) => [stop.at, stop]))
  // What waits with its place kept for a shape that has a line above, and is not said by that line.
  const left = waiting.waits.filter((wait) => {
    if (wait.line || wait.keeps.length === 0 || wait.end === null) return false
    const stop = stops.get(wait.end)
    return stop !== undefined && !(wait.cause === 'machine' && stop.cause === 'machine')
  })
  const unsaid: Waiting = { ...waiting, waits: left }
  const kept: string[] = []
  const shapes = new Set<StationId>()
  for (const wait of left) {
    // One card a shape: whichever of its waits is handed in, the card is the same.
    if (shapes.has(wait.at)) continue
    shapes.add(wait.at)
    const card = sayWait(wait, ctx, unsaid)
    // The card's title and its lines are facts of their own: in one line each ends as a sentence does.
    const said = [card.title, ...card.lines]
      .map((part) => oneLine(part))
      .filter((part) => part !== '')
      .reduce((all, part) => (all === '' ? part : /[.!?…]$/.test(all) ? `${all} ${part}` : `${all}. ${part}`), '')
    if (said !== '' && !written.some((line) => oneLine(line).includes(said))) kept.push(`- ${/[.!?…]$/.test(said) ? said : `${said}.`}`)
  }
  return { written, kept }
}

/**
 * The bottleneck's block of a run's text (ai-factory-toc.md, T8.1), in the lines of its one writer
 * (`bottleneckText` of src/factory/bottleneck, for the agent: a thing to try with its line to copy, a moment
 * with its seconds): what limits how much a load gets done, whether that was tried and the worst moment, always;
 * the things to try, what work waits for at a moment and the trials when they are asked. Of a lead, which shows
 * what holds one piece of work and not what holds the factory back, only when something of it is asked (the
 * things to try, a moment, the trials): the block then says that sentence, which is why none is listed or tried.
 *
 * What work waits for at the moment asked is said by `waitingText` (src/factory/waits): where the block does not
 * hold those lines (a lead of which the block says nothing), they are said after it, so that "at" is answered
 * for every run. They stand at the margin, and under them what waits there with its place kept is said in its
 * own card's sentences (`waitingLines`). A moment after the end of the run is held to its end.
 * Empty without the document, which the writer reads, and where nobody has anything to say.
 * How many shapes run on usual numbers is the text's last line's to say, so the block is told that it is said.
 */
function bottleneckLines(run: FactoryRun, graph: FactoryGraph, reader: RunReader, options: DescribeRunOptions): string[] {
  // Of a lead nothing is tried, so no row is a trial: that the trials were asked for is handed in (`prove`).
  const asked = options.plays === true || options.at !== undefined || options.prove === true || (options.trials ?? []).some((row) => row.trial)
  if (!options.doc || (run.part !== 'load' && !asked)) return []
  const said = verdict(run, graph, reader, options.was ?? null)
  // Of a run made with a what-if, set beside the run with no what-if: how many stood in line at the end of
  // each, at the shape work waited at for longest in this one, so that a line that moved is said with both
  // counts, as the card says it. The other run's count was read off its record before the record was let go.
  const was = options.was ?? null
  const longest = run.totals.bottleneck
  const moved =
    run.whatIf && was && !was.whatIf && !was.asDrawn && was.inLine !== null && longest !== null
      ? { now: inLineAt(run, graph, reader, longest, run.ended), was: was.inLine }
      : undefined
  // A moment asked for is a moment of the run: one after its end is held to the end (a run request refuses it).
  const at = typeof options.at === 'number' ? Math.min(options.at, run.ended) : options.at
  let lines = linesOf(
    bottleneckText(run, graph, reader, said, {
      doc: options.doc,
      scenario: options.scenario ?? run.scenario,
      for: 'agent',
      ...(options.plays === undefined ? {} : { plays: options.plays }),
      ...(at === undefined ? {} : { at }),
      ...(options.trials === undefined ? {} : { trials: options.trials }),
      ...(moved === undefined ? {} : { lines: moved }),
      // The text's last line says how many shapes run on usual numbers: the block does not say it again.
      usualSaid: numbersNobodySet(options.doc, graph).unset > 0,
    }),
  )
  if (at !== undefined) {
    // The worst moment is the bottleneck's: where none is named there is none to ask of.
    const constraint = at === 'worst' ? constraintOf(run, graph, reader, said) : null
    const time = constraint ? (constraint.at !== null ? constraint.moment : null) : at === 'worst' ? null : at
    const { written: waiting, kept } = time === null ? { written: [], kept: [] } : waitingLines(run, graph, reader, time)
    if (waiting.length > 0 && !lines.some((line) => oneLine(line) === oneLine(waiting[0]))) lines.push(...waiting)
    // The lines under "Waiting at …" stand at the margin, as the block's other lists do (T8.1): their writer
    // gives them stepped in, and a thing to try's own second lines, which are stepped in on purpose, are not touched.
    const listed = new Set(waiting.slice(1))
    lines = lines.map((line) => (listed.has(line) ? line.trimStart() : line))
    // And under them, what waits there with its place kept, in its own card's sentences (T8.4).
    if (kept.length > 0 && waiting.length > 0) {
      const last = Math.max(...waiting.map((line) => lines.lastIndexOf(line.trimStart())), lines.findIndex((line) => oneLine(line) === oneLine(waiting[0])))
      if (last >= 0) lines.splice(last + 1, 0, ...kept)
    }
  }
  return lines
}

/**
 * What a run came to (docs/design/ai-factory-spec.md, 12.2). There is one `describeRun`, and it writes no
 * sentence about a run itself: it puts together what the one writer of each says.
 *
 * - First the headline the strip shows (`runHeadline`), after "What if: {name}" when the run was made with one.
 * - For a load: the results as Simulate copies them (`resultsText`): the scenario and its load, the what-if and
 *   its changes, the verdict and what changed against the run it is compared with, every row of the card with
 *   "was", what is worth a look, the expectations with their answers, the five shapes that waited most.
 * - What is worth a look (`findingsOf`, for a load with its bottleneck handed in, so that the findings about
 *   it stand among the others), each with its fixes by name (`fixesFor`) under it. A finding the results or the
 *   trace have said already is not said again: its fixes go under the line that says it. One the results have
 *   not said follows theirs under their heading "Worth a look:", so that the list is one; where they head no
 *   such list, and of a lead, the list is headed here.
 * - For a lead, which has no card: the expectations with their answers (`expectations`), as the results list
 *   them for a load, and then the shapes that waited most, in the lines the results give for that run.
 * - A comparison with a run of which only the totals are known (a kept run), as rows.
 * - With `trace`: the trace of that piece of work as Observe copies it (`traceText`), its rows indented.
 * - For a load, with the document: the bottleneck's block (`bottleneckText`, ai-factory-toc.md T8.1): what limits
 *   how much gets done, always; the things to try (`plays`), what work waits for at a moment (`at`) and what was
 *   tried (`trials`) when asked. For a lead only when one of the three is asked (`prove` says that the trials were).
 * - Last: "Simulated in Superglass, run 1." and, with the document, how many shapes run on usual numbers ("All
 *   34 shapes run on usual numbers."), once: the last line of the results for a load, the same sentence for a
 *   lead. A run that no work entered has no result, and is not called simulated.
 *
 * A tour asked for its lead has no run: the text is the strip's one sentence, "A tour in 8 steps: nothing travels".
 */
export function describeRun(run: FactoryRun, graph: FactoryGraph, options: DescribeRunOptions = {}): string {
  // A recorded run is not described here: its text is `importRun`'s (./traces), and no verdict, fix, bottleneck or
  // luck that this one says is true of a run that really happened. Whoever hands one in made a mistake in a program.
  if (run.source === 'recorded') throw new Error('describeRun says a simulated run: the text of a recorded run is written by importRun (src/api/traces.ts).')
  const strip = stripWords(run, graph)
  const headline = [strip.before, strip.text].filter(Boolean).join(' · ')
  if (run.part === 'lead' && isTour(run.scenario)) return textSaid(`${headline}\n`)

  const reader = readRun(run, graph)
  const whatIf = options.whatIf !== undefined ? options.whatIf : run.whatIf ? ((run.scenario.whatIfs ?? []).find((one) => one.id === run.whatIf?.id) ?? null) : null

  // What the results say. A load's are said whole; their last line is the text's last line, so it is taken from
  // where it stands. Of a lead, which has no card, they give the shapes that waited most and no more.
  const written = linesOf(resultsText(run, graph, reader, { was: options.was ?? null, whatIf, ...(options.doc ? { doc: options.doc } : {}) }))
  const results = run.part === 'lead' ? [] : written
  const waited = run.part === 'lead' ? waitedMostLines(written) : []
  let last = simulatedLine(run, graph, options.doc)
  if (results.length > 0 && results[results.length - 1].trimStart().startsWith(SIMULATED)) {
    last = results.pop()?.trim() ?? last
    while (results.length > 0 && results[results.length - 1].trim() === '') results.pop()
  }

  // The bottleneck of a load's record, handed to whoever says what is worth a look (the lead's ruling R7 of
  // ai-factory-toc.md, T9.6): the findings about it stand among the shared ones, in the run's text and in a trace.
  const held = run.part === 'load' && run.totals.started > 0 ? { constraint: constraintOf(run, graph, reader, verdict(run, graph, reader, options.was ?? null)) } : {}

  // The trace, when one is asked for: as Observe writes it, or the sentence that says there is no such piece of work.
  let trace: string[] = []
  let traced: number | null = null
  if (options.trace !== undefined) {
    const asked = workAsked(run, reader, options.trace)
    if ('work' in asked) traced = asked.work.case
    trace = 'none' in asked ? [asked.none] : linesOf(traceText(run, graph, reader, asked.work.case, held))
  }

  // What is worth a look. A finding that is said already gets its fixes under the line that says it.
  const own: string[] = []
  const under = (lines: string[], finding: RunFinding, fixes: string): boolean => {
    const say = oneLine(finding.say)
    const at = say === '' ? -1 : lines.findIndex((line) => oneLine(line).includes(say))
    if (at < 0) return false
    if (fixes && !oneLine(lines[at + 1] ?? '').startsWith(fixes)) lines.splice(at + 1, 0, `${' '.repeat(lines[at].length - lines[at].trimStart().length + 2)}${fixes}`)
    return true
  }
  // What limits how much gets done, and what work waits for: the block of its one writer, before the last line.
  const bottleneck = run.totals.started > 0 ? bottleneckLines(run, graph, reader, options) : []
  for (const finding of findingsOf(run, graph, reader, held)) {
    // The second line is named by the bottleneck's block ("A second line: …"): it is not said again above it (T6.2).
    if (finding.code === 'secondLine' && bottleneck.length > 0) continue
    const fixes = fixesOfRunFinding(finding, options.doc, graph)
    if (under(results, finding, fixes) || under(trace, finding, fixes)) continue
    own.push(`- ${oneLine(finding.say)}`)
    if (fixes) own.push(`  ${fixes}`)
  }
  // What the trace says is worth a look about its one piece of work gets its fixes too.
  if (traced !== null) for (const finding of findingsOf(run, graph, reader, { caseId: traced, ...held })) under(trace, finding, fixesOfRunFinding(finding, options.doc, graph))

  // What is worth a look is one list, said once (12.2; ai-factory-toc.md, T6.2: the findings about the
  // bottleneck follow the others). Where the results head it, a finding they have not said follows theirs,
  // under their heading; where they list nothing, and of a lead, it is headed here.
  const listed = results.findIndex((line) => line.trim() === WORTH_A_LOOK)
  if (own.length > 0 && listed >= 0) {
    let end = listed + 1
    while (end < results.length && results[end].trim() !== '') end += 1
    results.splice(end, 0, ...own)
  }

  const blocks: string[][] = [[headline]]
  if (results.length > 0) blocks.push(results)
  if (own.length > 0 && listed < 0) blocks.push([WORTH_A_LOOK, ...own])
  // The results of a load hold its expectations with their answers; a lead has no card, so they are said here.
  const expected = run.part === 'lead' ? expectedLines(run, graph) : []
  if (expected.length > 0) blocks.push(expected)
  // And the shapes that waited most, which a load's results end with: where the lead stood in a line.
  if (waited.length > 0) blocks.push(waited)
  if (options.compare) blocks.push(comparedLines(run.totals, options.compare))
  if (trace.length > 0) blocks.push(trace)
  if (bottleneck.length > 0) blocks.push(bottleneck)
  // A run that no work entered came to nothing: there is no result to call simulated.
  if (run.totals.started > 0) blocks.push([last])
  return textSaid(`${blocks.map((block) => block.join('\n')).join('\n\n')}\n`)
}

/** Every kind of work of a document, its own first, each marked as built in or not. */
export function kindList(document: ArchDocument): Array<{ id: string; name: string; color: string; glyph: string; builtIn: boolean }> {
  const doc = flattenToRoot(document)
  const own = new Set(factoryOf(doc).kinds.map((kind) => kind.id))
  return kindsOf(doc).map((kind) => ({ id: kind.id, name: kind.name, color: kind.color, glyph: kind.glyph, builtIn: !own.has(kind.id) }))
}
