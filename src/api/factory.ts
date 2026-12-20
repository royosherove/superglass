import { GROUP_WORDS } from '../factory/advice'
import type { Finding } from '../factory/advice'
import { cardSentence, inLineAt, playsFor, proofAsks, triedRows } from '../factory/bottleneck'
import type { Offer, PlayContext, Tried } from '../factory/bottleneck'
import { compareTotals, insideLeftOut, MEASURES, readFactory, readRun, simulate, summarize as summarizeRun } from '../factory/engine'
import type { FactoryGraph, RunCame, RunReader, SimulateOptions } from '../factory/engine'
import type { Beat } from '../factory/engine/types'
import { findingsOf } from '../factory/findings'
import { verdict } from '../factory/simulate'
import { nameNow } from '../factory/words/callWaits'
import type { RecordedFacts } from '../factory/traces'
import { changedShape, constraintOf, groundOf } from '../factory/waits'
import type { Constraint, TriedRun } from '../factory/waits'
import { flattenToRoot } from '../model/diagrams'
import { cleanText } from '../model/line'
import { docAsOf } from '../model/phases'
import { BUILT_IN_SCENARIOS, DEFAULT_FACTORY_DOC, factoryOf, hasLoad, isTour, scenariosOf } from '../model/factory'
import { scenarioMeant } from '../model/scenarioNamed'
import type { ArchDocument, FactoryDoc, FactoryRun, MeasureId, NodeFactory, RunOutgrew, RunSummary, RunTotals, Scenario, Seconds, StationTotals, WhatIf } from '../model/types'
import { MARKED_LINE, partWhileMarked } from '../factory/picture'
import { notMeantToRun } from '../model/notMeantToRun'
import type { FactoryAsked } from './asked'
import { closest, isRecord, show, showSome } from './fields'
import { phaseMeant } from './phases'
import { PHASE_NOT_KEPT, runOfPhaseSaid } from './roadmapText'
import { describeFactory, describeRun, describeScenario, factoryProblems, fixOps, kindList, LINK_ROLE_WORDS, scenarioFindings, stripWords, waitingLines, withBlock } from './factoryText'
import { readDown, readOf, recordOf } from './readDown'
import type { AskedOfRecord, ReadDown, RunWorked } from './readDown'
import { cutShort, notChecked, notCompared, notTried, outgrewItsSize, whyApart, whyCut, whyUnchecked } from './runCut'
import { quoted, sayShape, textSaid, withShapesSaid } from './labelSaid'
import type { LucksReport } from './lucks'
import { moviesNamed, moviesTold } from './movieTold'
import type { MovieTold } from './movieTold'
import { FOLLOW_ORDERS, readFollow } from './view'

/**
 * The AI factory side of a document for a program (docs/design/ai-factory-spec.md, 12.3): how the diagram reads
 * as a factory with what is left to fix, its scenarios, and a run worked out here and now. Pure and without a
 * browser: the server, the command line and the MCP server all answer from these, so a run is the same whoever
 * asks for it, and it is said in the sentences a person reads in the app.
 */

/** Most runs a document keeps to compare with (the oldest goes first). */
export const KEPT_RUNS_LIMIT = 20

/** A request that cannot be answered, with a sentence for whoever made it. */
export class FactoryRequestError extends Error {
  /** The HTTP status it maps to. */
  readonly status = 400

  constructor(message: string) {
    super(message)
    this.name = 'FactoryRequestError'
  }
}

export interface FactoryShape extends NodeFactory {
  /** The shape as a run knows it: its id; inside another shape's diagram, "doorway/inner". */
  id: string
  node: string
  /** The sub-diagram it is in; null for the main diagram. */
  diagram: string | null
  label: string
  concept?: string
  family?: string
  zone: string | null
  /** The run properties that are stored on the shape itself; the others come from its concept. */
  set: string[]
}

export interface FactoryConnector {
  id: string
  edge: string
  diagram: string | null
  from: string
  to: string
  label: string
  /** flow (a hand-off), call, uses or link (a relation). */
  role: string
  /** The role as it is said on screen. */
  is: string
  carries: string
  on: string
  share: number
  times: number
  parks: boolean
  /** True when the role is stored on the connector; false when the rules chose it. */
  set: boolean
}

/** One thing that is left to fix, as advice says it (docs/design/ai-factory-spec.md, 8.5): what the dock "To fix" lists. */
export interface FactoryProblemInfo {
  /** error: "Will not run". warning: "Worth fixing". hint: "Ideas". */
  level: Finding['level']
  /** The same, as the dock's heading says it. */
  group: string
  code: string
  /** The short name: "No way on". */
  title: string
  /** The sentence, as the dock says it. */
  say: string
  /** The shape, the connector or the scenario (and its step) it is about. */
  at: Finding['at']
  /** The outcome it is about, where it is about one. */
  outcome?: string
  /** Its fixes by name, in order: the first is the one the app applies first. One that is a place to go, by its name too. */
  fixes: string[]
  /** For an agent, where the fixes can be sent as they are (a call alone's): one line that gives them as operations. */
  ops?: string
  /** True when it can be left as it is by marking it as intended: the fact "intended.<code>" set to "yes" on its shape. */
  canBeIntended: boolean
}

/**
 * The part of the report that every answer holds, whatever was asked ("only", "scenario"): the text, and as
 * data the parts the text holds.
 */
export interface FactoryPart {
  /** The findings the text says, sentence for sentence, in its order: none where the text is of the scenarios by name alone. */
  problems: FactoryProblemInfo[]
  /** The scenario that was asked for ("scenario"), told whole. Absent where none was. */
  scenarios?: ScenarioInfo[]
  /** The movies, each told whole: what was asked with "only": "movies". Absent in every other answer. */
  movies?: MovieTold[]
  /** For a drawing that is marked as not meant to run as a factory: the line that says so, and how the mark is taken off. Absent for every other. */
  marked?: string
  /** The same, as text. */
  text: string
}

export interface FactoryReport extends FactoryPart {
  /** Every shape that takes part in a run, with its resolved numbers. */
  shapes: FactoryShape[]
  /** The shapes that take no part: zones, notes, titles. */
  apart: Array<{ id: string; label: string }>
  connectors: FactoryConnector[]
  kinds: ReturnType<typeof kindList>
  office: FactoryDoc['office']
  /** Where work starts, in reading order. */
  entries: string[]
  /**
   * What is left to fix: advice's one list, of the drawing and of each scenario of the document, in the dock's
   * order: what will not run, then what is worth fixing, then the ideas. The text numbers them in this order.
   */
  problems: FactoryProblemInfo[]
  /** The runs kept in the document, oldest first: a run is compared with one by its name ("compare"). */
  kept: Array<{ id: string; name: string; scenario: string; keptAt: string }>
  /** Fingerprint of everything a run depends on. */
  basis: string
}

function problemInfo(finding: Finding, doc: ArchDocument, graph: FactoryGraph): FactoryProblemInfo {
  const info: FactoryProblemInfo = {
    level: finding.level,
    group: GROUP_WORDS[finding.level],
    code: finding.code,
    title: finding.title,
    say: finding.say,
    at: finding.at,
    fixes: finding.fixes.map((fix) => fix.label),
    canBeIntended: finding.intendedAt !== null,
  }
  if (finding.outcome !== undefined) info.outcome = finding.outcome
  const ops = fixOps(finding, doc, graph)
  if (ops !== '') info.ops = ops
  return info
}

/**
 * How the diagram reads as a factory, as data and as text: the text's list "To fix" is `problems`, sentence for
 * sentence. `asked` (src/api/asked.ts): "only" gives the findings or the scenarios alone, as text and as the
 * data of that part; "scenario" tells one scenario whole and leaves out the findings of the others.
 * @throws FactoryRequestError for a "scenario" that names none, with the scenarios there are
 */
export function factoryReport(document: ArchDocument): FactoryReport
export function factoryReport(document: ArchDocument, asked: FactoryAsked): FactoryPart
export function factoryReport(document: ArchDocument, asked: FactoryAsked = {}): FactoryPart {
  const doc = flattenToRoot(document)
  const graph = readFactory(doc)
  const scenario = asked.scenario === undefined ? undefined : scenarioNamed(doc, asked.scenario)
  if (asked.only === 'movies') return { problems: [], ...moviesTold(document, scenario) }
  const told = { text: describeFactory(doc, { only: asked.only, scenario }, graph) + (asked.only === undefined && !scenario ? moviesNamed(document) : ''), ...(scenario || asked.only === 'scenarios' ? { scenarios: (scenario ? [scenario] : scenariosOf(doc)).map((one) => scenarioInfo(doc, graph, one)) } : {}), ...(notMeantToRun(doc) ? { marked: MARKED_LINE } : {}) }
  if (asked.only === 'scenarios') return { problems: scenario ? scenarioFindings(doc, graph, scenario).map((finding) => problemInfo(finding, doc, graph)) : [], ...told }
  const problems = factoryProblems(doc, graph, scenario ? [scenario] : undefined).map((finding) => problemInfo(finding, doc, graph))
  if (asked.only === 'findings') return { problems, ...told }
  const shapes: FactoryShape[] = []
  const apart: FactoryReport['apart'] = []
  for (const station of graph.stations.values()) {
    if (station.role === 'none') {
      apart.push({ id: station.id, label: station.label })
      continue
    }
    const node = (station.diagram ? doc.diagrams?.[station.diagram] : doc)?.nodes[station.nodeId]
    const shape: FactoryShape = {
      id: station.id,
      node: station.nodeId,
      diagram: station.diagram,
      label: station.label,
      role: station.role,
      by: station.by,
      workers: station.workers,
      takes: station.takes,
      varies: station.varies,
      hours: station.hours,
      holds: station.holds,
      patience: station.patience,
      gathers: station.gathers,
      joins: station.joins,
      outcomes: { ...station.outcomes },
      sends: station.sends,
      laps: station.laps,
      makes: station.makes,
      every: station.every,
      cost: station.cost,
      costPerHour: station.costPerHour,
      tokens: station.tokens,
      fails: station.fails,
      resumes: station.resumes,
      flaws: station.flaws,
      catches: station.catches,
      budget: station.budget,
      facts: { ...station.facts },
      zone: station.zone,
      set: node?.factory ? Object.keys(node.factory) : [],
    }
    if (station.concept !== undefined) shape.concept = station.concept
    if (station.family !== undefined) shape.family = station.family
    shapes.push(shape)
  }
  const connectors: FactoryConnector[] = [...graph.links.values()].map((link) => {
    const edge = (link.diagram ? doc.diagrams?.[link.diagram] : doc)?.edges[link.edgeId]
    return {
      id: link.id,
      edge: link.edgeId,
      diagram: link.diagram,
      from: link.from,
      to: link.to,
      label: link.label,
      role: link.role,
      is: LINK_ROLE_WORDS[link.role],
      carries: link.carries,
      on: link.on,
      share: link.share,
      times: link.times,
      parks: link.parks,
      set: edge?.factory?.role !== undefined,
    }
  })
  const report: FactoryReport = {
    shapes,
    apart,
    connectors,
    kinds: kindList(doc),
    office: { ...graph.office },
    entries: [...graph.entries],
    problems,
    kept: factoryOf(doc).kept.map((run) => ({ id: run.id, name: run.name, scenario: run.scenarioName, keptAt: run.keptAt })),
    basis: graph.basis,
    ...told,
  }
  return report
}

export interface ScenarioInfo extends Scenario {
  /** True for the one every document has ("A working day"): it is not in the document. */
  builtIn: boolean
  /** What about it cannot happen on the drawing as it is, one sentence each, as advice says it. */
  problems: string[]
  /** The scenario in words: what it sends, its numbered steps, its changes and checks, and what cannot happen. */
  text: string
}

/** The scenarios of a document, its own first, then the built-in ones (marked), as data and as text. */
export function scenarioList(document: ArchDocument): { scenarios: ScenarioInfo[]; text: string } {
  const doc = flattenToRoot(document)
  const graph = readFactory(doc)
  const scenarios = scenariosOf(doc).map((scenario) => scenarioInfo(doc, graph, scenario))
  return { scenarios, text: scenarios.map((scenario) => scenario.text).join('\n') }
}

/** One scenario as data and as text, on a document that is flat already. */
function scenarioInfo(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario): ScenarioInfo {
  return {
    ...(JSON.parse(JSON.stringify(scenario)) as Scenario),
    builtIn: BUILT_IN_SCENARIOS.some((builtIn) => builtIn.id === scenario.id),
    problems: scenarioFindings(doc, graph, scenario).map((finding) => finding.say),
    text: describeScenario(doc, scenario, graph),
  }
}

/**
 * The scenario an id or a name means, among the document's own and the built-in ones. The rule and the sentences
 * that refuse are `scenarioMeant`'s (src/model/scenarioNamed.ts), which a described view's text reads too; here
 * a refusal is thrown as a request that cannot be answered.
 */
export function scenarioNamed(document: ArchDocument, reference: string | undefined): Scenario {
  const meant = scenarioMeant(scenariosOf(flattenToRoot(document)), reference, { show, closest })
  if ('refused' in meant) throw new FactoryRequestError(meant.refused)
  return meant.scenario
}

/**
 * How many steps the playback of a scenario stops at, which is what a `beat` counts (0 the first): the steps of
 * a told scenario, else the hops of its first piece of work. It is read from the same record the app puts on
 * the stage, so a step that is not there can be refused before a picture of it is asked for.
 *
 * `part`: the part the stage plays. The lead (the default) is what Build and Story step through, and what a
 * picture of a step shows unless it is asked for the load.
 *
 * Null when the run outgrows the engine's limits: the app then works it out in less detail, and how many steps
 * that leaves is the app's to say.
 */
export function scenarioBeats(document: ArchDocument, scenario: Scenario, part: RunPart = 'lead'): number | null {
  return beatsOfScenario(document, scenario, part)?.length ?? null
}

/** The stops a scenario is played in, as the engine works them out (a movie's time line is counted in them); null as `scenarioBeats` says. */
export function beatsOfScenario(document: ArchDocument, scenario: Scenario, part: RunPart = 'lead'): readonly Beat[] | null {
  const graph = readFactory(flattenToRoot(document))
  const run = simulate(graph, scenario, { part })
  return run.stopped === 'tooBig' ? null : readRun(run, graph).beats()
}

/** The part of a scenario a run is of (docs/design/ai-factory-spec.md, 2.3): its lead alone, or everything it sends. */
export type RunPart = 'lead' | 'load'

/**
 * The piece of work to trace: the scenario's lead, the number of a piece of work in the order of entering (from
 * 1: "Pull request 27" is 27), or the one that took longest, cost most or failed.
 */
export type RunTrace = 'lead' | number | 'slowest' | 'costliest' | 'failed'

/** What `POST /api/diagrams/:id/runs` takes (docs/design/ai-factory-spec.md, 12.3). Everything is optional. */
export interface RunRequest {
  /** The scenario's id or name. Default: the document's first scenario, else the built-in "A working day". */
  scenario?: string
  /** Instead of the scenario's own seed: other luck. */
  seed?: number
  /**
   * How many lucks the answer counts over, from 2 to 200 (`withLucks` of ./lucks): the scenario's own luck and the
   * ones after it, whatever "seed" says. The run that is answered stays the one run of "seed", and the answer then
   * says on how many of the lucks the verdict and each expectation hold. The app's card counts 40.
   */
  lucks?: number
  /** Leave the scenario's changes and every what-if out: the factory as it is drawn. */
  asDrawn?: boolean
  /** "lead": the scenario's lead alone. "load": everything it sends. Default: the load when the scenario has one, else the lead. */
  part?: RunPart
  /** The name or the id of one of the scenario's what-ifs to run with, or "none". Default: none. */
  whatIf?: string
  /**
   * What the answer compares this run with: "asDrawn", "noWhatIf", the name of one of the scenario's what-ifs,
   * or the name of a kept run (a what-if's name wins over a kept run's). Default: a run made with a what-if is
   * compared with no what-if, as the stage compares a what-if unasked (5.3); any other run with nothing.
   */
  compare?: string
  /** A name to keep this run's summary in the document under, to compare with later. */
  keep?: string
  /** The answer then has the trace of that piece of work. "first" is still read, as "lead". */
  trace?: RunTrace
  /** The answer then has the things to try on the bottleneck, each with the change `setScenario` takes (ai-factory-toc.md, T8.2). */
  plays?: boolean
  /** A moment of the run in seconds, or "worst": the answer then says what work waits for at that moment. */
  at?: number | 'worst'
  /** The answer then has the trials of "Prove it": the bottleneck's own lever and one more at once, each worked out on the engine alone. */
  prove?: boolean
  /**
   * The text of a trace file of a real run and the file's name: the answer is then of that recorded run (`importRun`
   * of ./traces; docs/traces.md), which nothing here simulates. With it only "trace" may be sent.
   */
  import?: { text: string; name: string }
  /** The id or the name of a phase: the run is then of the drawing as of that phase (the model's `docAsOf`). Not together with "keep". */
  phase?: string
}

const RUN_FIELDS = ['scenario', 'seed', 'asDrawn', 'part', 'whatIf', 'compare', 'keep', 'trace', 'plays', 'at', 'prove', 'lucks', 'import', 'phase']
const RUN_PARTS: readonly RunPart[] = ['lead', 'load']

/** A run request as it was sent, checked. @throws FactoryRequestError saying which field and what would have been accepted */
export function readRunRequest(input: unknown): RunRequest {
  if (input === undefined || input === null) return {}
  if (!isRecord(input)) throw new FactoryRequestError(`Send an object: { ${RUN_FIELDS.map((key) => `"${key}"`).join(', ')} }, all optional; got ${show(input)}.`)
  const unknown = Object.keys(input).find((key) => !RUN_FIELDS.includes(key))
  if (unknown !== undefined) throw new FactoryRequestError(`Unknown field "${unknown}". Fields here: ${RUN_FIELDS.map((key) => `"${key}"`).join(', ')}.`)
  const request: RunRequest = {}
  const text = (key: 'scenario' | 'whatIf' | 'compare' | 'keep' | 'phase', what: string, read: (value: string) => string = (value) => value): string | undefined => {
    const value = input[key]
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'string' || value.length > 200 || read(value).trim() === '') throw new FactoryRequestError(`"${key}" must be ${what}, not ${show(value)}.`)
    return read(value)
  }
  request.scenario = text('scenario', 'the id or the name of a scenario')
  request.phase = text('phase', 'the id or the name of a phase')
  if (input.seed !== undefined && input.seed !== null) {
    if (typeof input.seed !== 'number' || !Number.isSafeInteger(input.seed)) throw new FactoryRequestError(`"seed" must be a whole number, not ${show(input.seed)}.`)
    request.seed = input.seed
  }
  if (input.lucks !== undefined && input.lucks !== null) {
    if (typeof input.lucks !== 'number' || !Number.isInteger(input.lucks) || input.lucks < 2 || input.lucks > 200) throw new FactoryRequestError(`"lucks" must be a whole number from 2 to 200, not ${show(input.lucks)}.`)
    request.lucks = input.lucks
  }
  if (input.asDrawn !== undefined && input.asDrawn !== null) {
    if (typeof input.asDrawn !== 'boolean') throw new FactoryRequestError(`"asDrawn" must be true or false, not ${show(input.asDrawn)}.`)
    request.asDrawn = input.asDrawn
  }
  if (input.part !== undefined && input.part !== null) {
    const part = typeof input.part === 'string' ? input.part.trim().toLowerCase() : input.part
    if (part !== 'lead' && part !== 'load') throw new FactoryRequestError(`"part" must be ${RUN_PARTS.map((one) => `"${one}"`).join(' or ')} (the scenario's lead alone, or everything it sends), not ${show(input.part)}.`)
    request.part = part
  }
  request.whatIf = text('whatIf', 'the name or the id of one of the scenario\'s what-ifs, or "none"')
  request.compare = text('compare', '"asDrawn", "noWhatIf", the name of one of the scenario\'s what-ifs or the name of a kept run')
  // Read as a drawing keeps a name, in the 200 units that a name has: the file that holds the run is then read as it was written.
  request.keep = text('keep', 'a name to keep this run under', (name) => cleanText(name, 'name'))?.replace(/\s+/g, ' ').trim()
  if (input.trace !== undefined && input.trace !== null) {
    // Read as a tab's "follow" is (`readFollow`): the four words, "first" as the lead (what the tools took before
    // a scenario had one, 12.3), a number from 1, also written as text. 0 names no piece of work and is refused
    // like any other: the refusal says how they are numbered.
    const trace = readFollow(typeof input.trace === 'string' ? input.trace.trim().toLowerCase() : input.trace)
    if (trace === undefined) throw new FactoryRequestError(`"trace" must be ${FOLLOW_ORDERS.map((one) => `"${one}"`).join(', ')} or the number of a piece of work (1 is the first that entered), not ${show(input.trace)}.`)
    request.trace = trace
  }
  // The three of the chapter "What work waits for" (ai-factory-toc.md, T8.2).
  for (const key of ['plays', 'prove'] as const) {
    const value = input[key]
    if (value === undefined || value === null) continue
    if (typeof value !== 'boolean') throw new FactoryRequestError(`"${key}" must be true or false, not ${show(value)}.`)
    request[key] = value
  }
  if (input.at !== undefined && input.at !== null) {
    const at = typeof input.at === 'string' ? input.at.trim().toLowerCase() : input.at
    if (at !== 'worst' && !(typeof at === 'number' && Number.isFinite(at) && at >= 0)) throw new FactoryRequestError(`"at" must be a moment of the run in seconds (0 or more) or "worst", not ${show(input.at)}.`)
    request.at = at
  }
  if (input.import !== undefined && input.import !== null) {
    // A recorded run's file. What was sent is never shown back: it may be the text of a file. `readImportRequest`
    // of ./traces says the same two sentences, and refuses every other field beside it but "trace".
    const given = input.import
    const shape = '"import" must be an object with "text" (the text of a trace file) and "name" (the file\'s name, without its folders).'
    if (!isRecord(given)) throw new FactoryRequestError(shape)
    const other = Object.keys(given).find((key) => key !== 'text' && key !== 'name')
    if (other !== undefined) throw new FactoryRequestError(`Unknown field ${show(other)} in "import". Fields there: "text", "name".`)
    if (typeof given.text !== 'string' || typeof given.name !== 'string' || given.name.trim() === '') throw new FactoryRequestError(shape)
    request.import = { text: given.text, name: given.name }
  }
  for (const key of Object.keys(request) as Array<keyof RunRequest>) if (request[key] === undefined) delete request[key]
  return request
}

export interface RunComparison {
  /** What this run is compared with: "the factory as drawn", "no what-if", a what-if's name, or the name of a kept run. */
  with: string
  /** asDrawn, noWhatIf, whatIf or kept. */
  what: 'asDrawn' | 'noWhatIf' | 'whatIf' | 'kept'
  /** For a kept run: false when the factory or the scenario has changed since it was kept. */
  sameBasis: boolean
  rows: Array<{ measure: MeasureId; name: string; unit: string; here: number | null; there: number | null; better: boolean | null }>
  /** Why the two were not compared, where one of them ended too big (the working time of the request, a limit of the engine; a kept run when it was kept): `rows` is then empty. */
  why?: string
}

/**
 * One thing to try, as data: a row of `playsFor` (src/factory/bottleneck) without the play's own function. `offer`:
 * what it would change here; null with `not`, which says why it does not fit.
 */
export interface RunPlay {
  id: string
  /** Which of the playbook's five it stands under: 1 find it, 2 get the most out of it, 3 pace the rest to it, 4 add to it, 5 look again. */
  of: 1 | 2 | 3 | 4 | 5
  name: string
  offer: Offer | null
  not: string | null
  tried: Tried | null
}

export interface RunReport {
  scenario: { id: string; name: string; builtIn: boolean }
  /** The part that was run: the scenario's lead alone, or everything it sends. */
  part: RunPart
  /** The name of the what-if it was run with; null for none. */
  whatIf: string | null
  seed: number
  asDrawn: boolean
  /** Why it stopped: finished, timeUp, stalled or tooBig. */
  stopped: string
  /** Of a run that stopped as tooBig alone: what it outgrew (`RunOutgrew`), `workingTime` where the request's time ran out. */
  outgrew?: RunOutgrew
  /** How long it went on, in scenario seconds. */
  ended: number
  /** Fingerprint of the factory it ran on: the same basis, scenario and seed give the same run. */
  basis: string
  /** The headline the strip shows for this run: "40 of 40 done in 4.4 days, $1.76 each". For a tour asked for its lead: "A tour in 8 steps: nothing travels". */
  headline: string
  totals: RunTotals
  /** What it came to at each shape, by the shape's id in a run. */
  stations: Record<string, StationTotals & { label: string }>
  checks: Array<{ say: string; value: number | null; passed: boolean | null }>
  /** What about the scenario cannot happen on the drawing, as advice says it. */
  problems: string[]
  /** The pieces of work that entered, by number in the order of entering (for "trace"); at most the first 200. */
  cases: number[]
  comparison?: RunComparison
  /** Present when the run was asked to be kept: its summary as it goes into the document. */
  kept?: RunSummary
  /**
   * What limits how much this run got done, for a load (ai-factory-toc.md, T8.2): the shape's label, or null where
   * none is named; the kind; the card's sentence; the worst moment, in seconds of the run.
   */
  bottleneck?: { at: string | null; kind: string | null; say: string; moment: Seconds }
  /** With "plays": the things to try on the bottleneck in the playbook's order, the ones that do not fit with why not. */
  plays?: RunPlay[]
  /** With "at": what work waits for at that moment, a line a shape that holds work up. */
  waiting?: string[]
  /** With "prove": what each trial came to; and the what-ifs of the scenario that were tried before. */
  trials?: Tried[]
  /** Where the run of a trial or a what-if that was asked ended too big, or the working time of the request did not reach it: why, of the first such. Those are in no row. */
  notTried?: { why: string }
  /** Where the run ended too big and its scenario has checks: why none of them was judged. Each check then has no figure and is neither met nor not met. */
  notChecked?: { why: string }
  /**
   * Of a recorded run alone (`importRun` of ./traces): what the trace says of itself (when it began, its file, what
   * was placed, the table of names with null for no shape, the pairs with no connector, what is not known) and the
   * lines of its block in the text. Then there is no comparison, kept run, bottleneck, plays, waiting or trials,
   * and `text` is that run's own: nothing in it is simulated.
   */
  recorded?: RecordedFacts & { lines: string[] }
  /**
   * With "lucks", once `withLucks` (./lucks) has counted: on how many of the lucks the verdict and each expectation
   * hold, as ids and numbers; or `{ of: 0, why }` where chance plays no part. `text` then has the count's block
   * before its line "Simulated in Superglass …". `runScenario` itself never sets it.
   */
  lucks?: LucksReport
  /**
   * The run in the sentences the app says: first the headline the strip shows, for a load the results with the
   * verdict, what is worth a look with its fixes by name, the trace when asked, and that it is simulated.
   */
  text: string
}

const AS_DRAWN = /^as[\s-]?drawn$/i
const NO_WHAT_IF = /^no[\s-]?what[\s-]?if$/i
const NONE = /^none$/i

function sameName(a: string, b: string): boolean {
  return a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** The what-ifs of a scenario by name, for a refusal: `"A second reviewer", "No human review"`. */
function whatIfNames(scenario: Scenario): string {
  const all = scenario.whatIfs ?? []
  return all.length > 0 ? `What-ifs of ${show(scenario.name)}: ${all.map((one) => show(one.name)).join(', ')}.` : `${show(scenario.name)} has no what-ifs yet: add one with the operation setScenario ("addWhatIf").`
}

/** The what-if of a scenario an id or a name means, or a name the app gave it before; undefined when it has none of them. */
function findWhatIf(scenario: Scenario, reference: string): WhatIf | undefined {
  const all = scenario.whatIfs ?? []
  return all.find((one) => one.id === reference) ?? all.find((one) => sameName(one.name, reference)) ?? all.find((one) => sameName(one.name, nameNow(reference)))
}

/**
 * The what-if a run is asked with: null for none (nothing said, or "none"), else the one of that id or name.
 * @throws FactoryRequestError with the names that are there
 */
function whatIfNamed(scenario: Scenario, reference: string | undefined): WhatIf | null {
  if (reference === undefined) return null
  const found = findWhatIf(scenario, reference)
  if (found) return found
  if (NONE.test(reference.trim())) return null
  const near = closest(reference, (scenario.whatIfs ?? []).map((one) => one.name))
  throw new FactoryRequestError(
    `"whatIf" ${show(reference)} is not the name or the id of a what-if of this scenario, or "none".${near.length > 0 ? ` Did you mean ${near.map((name) => show(name)).join(' or ')}?` : ''} ${whatIfNames(scenario)}`,
  )
}

/**
 * How a run is asked of the engine (`SimulateOptions`, 4.2): its part, and the what-if by its id. The engine lays
 * the what-if's changes over the scenario's own, each for the whole run (R16), and says in the record which
 * what-if it was made with; as drawn leaves out both. So the record is the one the app puts on the stage for
 * that part and that what-if.
 */
function simulateOptions(part: RunPart, whatIf: WhatIf | null, asDrawn: boolean, seed: number | undefined): SimulateOptions {
  const options: SimulateOptions = { part, asDrawn }
  if (seed !== undefined) options.seed = seed
  if (whatIf && !asDrawn) options.whatIf = whatIf.id
  return options
}

/**
 * What a run was asked with, remembered for its report: the drawing as it was read, the scenario, the options the
 * engine was asked with, and whether the run was set beside the same run with no what-if.
 */
export interface RunAsked {
  graph: FactoryGraph
  scenario: Scenario
  options: SimulateOptions
  beside: boolean
}

/** What each report of `runScenario` was asked with: by the report itself, and gone with it. */
const ASKED = new WeakMap<RunReport, RunAsked>()

/**
 * What the run of a report was asked of the engine with, so that more runs can be asked exactly as that one was
 * (a count over many lucks: `withLucks` of ./lucks) with no second reading of the document. Of the very object
 * `runScenario` returned; undefined for any other (a copy, an answer that came over HTTP, a recorded run's).
 */
export function askedOf(report: RunReport): RunAsked | undefined {
  return ASKED.get(report)
}

/** What the run with no what-if is called in the list of what was tried, as the stage calls it beside a what-if. */
const NO_WHAT_IF_NAME = 'No what-if'

/** A line of a list as data: without the dash it is listed with. */
function unlisted(line: string): string {
  return line.trim().replace(/^[-•]\s+/, '')
}

/**
 * What was tried on a scenario's load, worked out here with the engine alone (ai-factory-toc.md, T8.2 and T5.5):
 * the server keeps no session, so "tried" is what this request has a whole record of. Always: the run itself and
 * the run it is compared with, where that is the run with no what-if or one with another what-if. With `more`
 * (the things to try or the trials are asked): the run with no what-if and every what-if of the scenario, each
 * worked out, so that what an agent added and ran before stands in the list. With `prove`: the trials of "Prove
 * it" (`proofAsks`), worked out and written nowhere. They are of the scenario's own ground, as the
 * app's are: asked of the bottleneck of the run with no what-if, each that one change alone. A run
 * request refuses "prove" beside a what-if, so that one answer never says trials of one ground in the text of
 * another run; a caller that hands a what-if in here all the same gets the trials of the scenario's own ground.
 *
 * The rows are made by the view's pure half (`triedRows`), as the dock "Tried" makes them from the runtime's
 * trail; the row of a what-if that changes exactly one shape says which (`at`, by `changedShape`, the reading the
 * runtime's trail has). A trial is a row that is in no file (`whatIf` null), after them,
 * in the order `proofAsks` lists them, each with the shape it changed (`at`), which is how their readers tell
 * them apart (`shownBy`, `saySure`): the trial of the bottleneck's own lever is that thing to try's what-if (its
 * `play`, not marked `trial`: in the app it stays in the scenario, here nothing is written), and is left out
 * where the scenario has a what-if of that thing to try already, which was worked out with the others; every
 * other trial is marked `trial` and named "Trial: …".
 */
/** The rows of what was tried, and why one or more are in no row (`whyCut`): its run ended too big, or the working time of the request ran out before it. Null where every one was worked out whole. */
interface TriedInTime {
  rows: Tried[]
  why: string | null
}

/** A run as a row of what was tried is made of it: what it came to, and its bottleneck. */
interface TriedOf {
  came: RunCame
  constraint: Constraint | null
}

function* triedOn(
  graph: FactoryGraph,
  scenario: Scenario,
  run: FactoryRun,
  constraint: Constraint,
  given: { part: RunPart; whatIf: WhatIf | null; seed: number | undefined; now: string; more: boolean; prove: boolean; held: ReadonlyArray<{ beside: ReadDown; whatIf: WhatIf | null }> },
): Generator<RunWanted, TriedInTime, RunWorked> {
  const { part, whatIf, seed, now } = given
  // The working time of the request ran out: no further run is asked for.
  let late = false
  let why: string | null = null
  /** A run that ended too big is no row: the first such says why, and one that the working time cut ends the trying. */
  const missed = (ended: Pick<FactoryRun, 'outgrew'>, which: 'beside' | 'tried'): void => {
    why ??= whyCut(ended.outgrew, which)
    if (ended.outgrew === 'workingTime') late = true
  }
  /** A run that is worked out for a row is wanted read down, with its bottleneck: nothing holds its record when the next run is asked for. */
  const down = { constraint: true, lineAt: null }
  const triedOf = (worked: RunWorked): TriedOf => {
    const came = readOf(worked)
    return { came, constraint: came.constraint }
  }
  const own: TriedOf = { came: run, constraint }
  const heldOf = (of: WhatIf | null): TriedOf | null => {
    const beside = given.held.find((one) => (one.whatIf?.id ?? null) === (of?.id ?? null))?.beside
    return beside ? { came: beside, constraint: beside.constraint } : null
  }
  let tried: Tried[] = []
  // The run with no what-if, where this request has one: the run itself, or the one it is set beside.
  let base: TriedOf | null = whatIf === null ? own : heldOf(null)
  if (part === 'load') {
    // One ground for every row: they are all worked out now, on the scenario's own changes as they stand, by the
    // one fingerprint the runtime's trail and the reader of the rows have.
    const ground = groundOf(scenario)
    const rowOf = (read: TriedOf, of: WhatIf | null): TriedRun => {
      // The one shape a what-if changes, by the reading the runtime's trail has: a row
      // says the same shape wherever it was made. None for the run with no what-if, and for a what-if of several.
      const at = changedShape(of, graph)
      return {
        whatIf: of?.id ?? null,
        name: of?.name ?? NO_WHAT_IF_NAME,
        ground,
        summary: summarizeRun(read.came, of?.name ?? NO_WHAT_IF_NAME, now),
        constraint: read.constraint,
        ...(at === undefined ? {} : { at }),
      }
    }
    /** What this request has of a what-if already: the run itself, or one it was handed. */
    const inHand = (of: WhatIf | null): TriedOf | null => ((of?.id ?? null) === (whatIf?.id ?? null) ? own : heldOf(of))
    const trail: TriedRun[] = []
    for (const of of [null, ...(scenario.whatIfs ?? [])]) {
      const read = inHand(of) ?? (given.more && !late ? triedOf(yield { graph, scenario, options: simulateOptions(part, of, false, seed), down }) : null)
      if (!read) continue
      if (cutShort(read.came)) {
        missed(read.came, of === null ? 'beside' : 'tried')
        continue
      }
      trail.push(rowOf(read, of))
      if (of === null) base = read
    }
    // With the drawing handed in, as the dock and the browser's export hand it: a round
    // before would be named by its changes in words. Nothing is kept here, and every row above is of one ground.
    tried = triedRows(scenario, trail, [], graph)
  }
  if (given.prove && !late) {
    // "Prove it" is of the scenario's own ground (as the app's is): the trials are asked
    // of the bottleneck of the run with NO what-if, and each is that one change alone, whichever what-if the run
    // itself was made with. So the trials, the run they are compared with ("was") and what is said of them are of
    // one ground: a trial on top of a what-if, set beside the run with none, would call the what-if's gain its own.
    const ground = base ?? triedOf(yield { graph, scenario, options: simulateOptions(part, null, false, seed), down })
    const taken = new Set((scenario.whatIfs ?? []).map((one) => one.id))
    if (cutShort(ground.came)) missed(ground.came, 'beside')
    // With that run's shapes handed in, the other shapes are tried the busiest first. A ground that ended too big has no bottleneck to ask them of.
    for (const [index, ask] of late || ground.constraint === null ? [] : proofAsks(ground.constraint, graph, scenario, null, ground.came.stations).entries()) {
      // The thing to try's own what-if is in the scenario and has its numbers: that is its trial.
      if (ask.play !== null && tried.some((row) => !row.trial && row.whatIf !== null && row.play === ask.play && row.totals !== null)) continue
      // A what-if for this one run, with the trial's changes alone. It is in no file.
      let id = `trial${index + 1}`
      while (taken.has(id)) id = `${id}x`
      const trial: WhatIf = { id, name: ask.name, changes: [...ask.changes] }
      const read = triedOf(yield { graph, scenario: { ...scenario, whatIfs: [...(scenario.whatIfs ?? []), trial] }, options: simulateOptions(part, trial, false, seed), down })
      if (cutShort(read.came)) {
        missed(read.came, 'tried')
        if (late) break
        continue
      }
      // Each row says the one shape it changed, so that its readers need not lean on the order of the rows.
      tried.push({ whatIf: null, name: ask.name, play: ask.play, by: null, totals: read.came.totals, constraint: read.constraint, before: null, trial: ask.play === null, at: ask.at })
    }
  }
  return { rows: tried, why }
}

/**
 * What was tried on the load of a scenario, for a text that lists it (the export "The bottleneck": ai-factory-toc.md,
 * T8.2): the run with no what-if and every what-if of the scenario, each worked out here with the engine alone,
 * as rows of the dock "Tried". `run` is the record the text is of, made with `whatIf`; `was` the run with no
 * what-if read down with its bottleneck, where the caller has it already. Empty for a lead, and for a record that outgrew the engine's limits.
 */
export function whatWasTried(document: ArchDocument, scenario: Scenario, run: FactoryRun, given: { whatIf: WhatIf | null; was?: ReadDown | null; now?: string }): Tried[] {
  return workedOutWhole(whatWasTriedAsking(document, scenario, run, given)).rows
}

/** `whatWasTried`, handing out each run it needs to whoever works them out (whole, or a slice at a time: ./runInSlices). */
export function* whatWasTriedAsking(document: ArchDocument, scenario: Scenario, run: FactoryRun, given: { whatIf: WhatIf | null; was?: ReadDown | null; now?: string }): Generator<RunWanted, TriedInTime, RunWorked> {
  if (run.part !== 'load' || cutShort(run)) return { rows: [], why: run.part === 'load' && cutShort(run) ? whyCut(run.outgrew, 'this') : null }
  const graph = readFactory(flattenToRoot(document))
  const reader = readRun(run, graph)
  const constraint = constraintOf(run, graph, reader, verdict(run, graph, reader, given.was ?? null))
  const held = given.was ? [{ beside: given.was, whatIf: null }] : []
  return yield* triedOn(graph, scenario, run, constraint, { part: 'load', whatIf: given.whatIf, seed: undefined, now: given.now ?? new Date().toISOString(), more: true, prove: false, held })
}


/** What a run is set beside: the rows of the comparison, what the text says of the other run, and that run read down where it was worked out here. */
interface Beside {
  comparison: RunComparison
  /** Not there where the two were not compared (`RunComparison.why`). */
  compare?: { name: string; totals: RunTotals; note?: string }
  was: ReadDown | null
}

/**
 * The kept run that `compared` names by its id or by its name (of two of a name, the newest).
 *
 * @throws FactoryRequestError where no run was kept so, saying everything that "compare" takes
 */
function keptRunNamed(doc: ArchDocument, scenario: Scenario, compared: string): RunSummary {
  const kept = factoryOf(doc).kept
  const found = kept.find((entry) => entry.id === compared) ?? [...kept].reverse().find((entry) => sameName(entry.name, compared.trim()))
  if (found) return found
  throw new FactoryRequestError(
    `"compare" ${show(compared)} is not "asDrawn", "noWhatIf", the name of a what-if of this scenario or the name of a kept run. ${whatIfNames(scenario)} ` +
      (kept.length > 0 ? `Kept runs: ${showSome(kept.map((entry) => entry.name))}.` : 'No run has been kept in this diagram yet: keep one with "keep": "<a name>".'),
  )
}

/**
 * The run that `compared` names, set beside `run`: the factory as drawn, no what-if, another what-if of the
 * scenario or a kept run, asked in that order. A run worked out for it has the part and the seed of `run`, and is
 * read down at once (./readDown); a kept run has only its totals. Where either run ended too big, whatever it
 * outgrew, the two are not compared: the comparison has no rows and says why, and beside a run of the request
 * that ended too big nothing is worked out at all.
 *
 * @throws FactoryRequestError where there is nothing to compare with, saying what would have been accepted
 */
function* setBeside(
  compared: string,
  of: { doc: ArchDocument; graph: FactoryGraph; scenario: Scenario; run: FactoryRun; part: RunPart; whatIf: WhatIf | null; asDrawn: boolean; seed: number | undefined },
): Generator<RunWanted, Beside, RunWorked> {
  const { doc, graph, scenario, run, part, whatIf, asDrawn, seed } = of
  let comparison: RunComparison
  /** How the text names the other run, and what it says of it. */
  let named: { name: string; note?: string }
  /** The other run: one to work out, or a kept one, which has only its totals. */
  let beside: { options: SimulateOptions } | { kept: RunSummary }
  const other = findWhatIf(scenario, compared)
  const wantedWords = compared.trim()
  if (AS_DRAWN.test(wantedWords)) {
    if (asDrawn) throw new FactoryRequestError('This run is already the factory as drawn ("asDrawn": true), so there is nothing to compare it with: leave one of the two out.')
    beside = { options: simulateOptions(part, null, true, seed) }
    const none = (scenario.changes ?? []).length === 0 && !whatIf
    named = { name: 'the factory as drawn', note: none ? 'the scenario has no changes, so this is the same run' : undefined }
    comparison = { with: 'the factory as drawn', what: 'asDrawn', sameBasis: true, rows: [] }
  } else if (NO_WHAT_IF.test(wantedWords) && !other) {
    if (asDrawn) throw new FactoryRequestError('This run is the factory as drawn ("asDrawn": true), which leaves every what-if out already: there is nothing to compare it with. Leave one of the two out.')
    if (!whatIf) throw new FactoryRequestError(`This run has no what-if, so "compare": "noWhatIf" would compare it with itself. Send "whatIf" too (${whatIfNames(scenario)}), or compare with "asDrawn" or a kept run.`)
    beside = { options: simulateOptions(part, null, false, seed) }
    named = { name: 'no what-if' }
    comparison = { with: 'no what-if', what: 'noWhatIf', sameBasis: true, rows: [] }
  } else if (other) {
    // A what-if's name wins over a kept run's.
    if (asDrawn) throw new FactoryRequestError(`This run is the factory as drawn ("asDrawn": true), and a what-if is tried on the scenario, not on the drawing alone: to compare with ${show(other.name)}, send "whatIf": ${show(other.name)} with "compare": "asDrawn".`)
    if (whatIf && other.id === whatIf.id) throw new FactoryRequestError(`"compare" ${show(compared)} is the what-if this run is made with, so there is nothing to compare: compare with "noWhatIf", "asDrawn" or another what-if. ${whatIfNames(scenario)}`)
    beside = { options: simulateOptions(part, other, false, seed) }
    named = { name: `the what-if ${show(other.name)}` }
    comparison = { with: other.name, what: 'whatIf', sameBasis: true, rows: [] }
  } else {
    const kept = keptRunNamed(doc, scenario, compared)
    beside = { kept }
    const same = kept.basis === run.basis
    named = { name: `the kept run ${show(kept.name)}`, note: same ? undefined : 'the factory or the scenario has changed since it was kept' }
    comparison = { with: kept.name, what: 'kept', sameBasis: same, rows: [] }
  }
  const apart = (why: string): Beside => ({ comparison: { ...comparison, why }, was: null })
  const rowsWith = (totals: RunTotals, was: ReadDown | null): Beside => {
    comparison.rows = compareTotals(run.totals, totals).map((row) => ({ measure: row.measure, name: MEASURES[row.measure].name, unit: MEASURES[row.measure].unit, here: row.a, there: row.b, better: row.better }))
    return { comparison, compare: { ...named, totals }, was }
  }
  // A run that ended too big is no figure to set beside another, whichever of the two it is: beside such a run of
  // the request nothing is worked out, and a kept run says in its file that it ended so.
  const mine = whyApart(run, null)
  if (mine !== null) return apart(mine)
  if ('kept' in beside) return beside.kept.outgrew === undefined ? rowsWith(beside.kept.totals, null) : apart(whyCut(beside.kept.outgrew, 'kept'))
  // Of the other run a load's answer says more: its bottleneck is a row of what was tried, and where a what-if moved a line, how long the line was without it.
  const load = part === 'load'
  const down = { constraint: load && comparison.what !== 'asDrawn', lineAt: load && comparison.what === 'noWhatIf' ? run.totals.bottleneck : null }
  const was = readOf(yield { graph, scenario, options: beside.options, down })
  const cut = whyApart(run, was)
  return cut === null ? rowsWith(was.totals, was) : apart(cut)
}

/** The block of a run's text that says what about the scenario cannot happen on the drawing, each with its fixes by name; empty where nothing is in its way. */
function aboutScenario(findings: ReturnType<typeof scenarioFindings>): string {
  if (findings.length === 0) return ''
  const lines = findings.flatMap((finding) => {
    const fixes = finding.fixes.map((fix) => JSON.stringify(fix.label)).join(' · ')
    return [`  - ${finding.say.replace(/\s+/g, ' ').trim()}`, ...(fixes ? [`    Fixes: ${fixes}`] : [])]
  })
  // What a sentence still says with no quotation marks is said as the run's other sentences are (`textSaid`).
  return textSaid(`\nAbout the scenario:\n${lines.join('\n')}\n`)
}

/**
 * The drawing and the scenario as the answer of a run names them where it says what the scenario cannot do: each
 * shape and the scenario's own name in quotation marks that the name cannot close, on one line and cut (`sayShape`,
 * `quoted`), so that a name never reads on as words of the answer. One with no name of its own is said as before.
 * Advice words its sentences on this copy; the run itself is worked out on the drawing as it was read.
 */
function asSaid(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario): [FactoryGraph, Scenario] {
  // Only a shape that the drawing holds with an empty name is left as it is said today (by its kind): any other is quoted.
  const unnamed = (diagram: string | null, node: string): boolean => (diagram === null ? doc.nodes : doc.diagrams?.[diagram]?.nodes)?.[node]?.label.trim() === ''
  const named = withShapesSaid(graph, (station) => (unnamed(station.diagram, station.nodeId) ? station.label : sayShape(station)))
  return [named, scenario.name.trim() ? { ...scenario, name: quoted(scenario.name) } : scenario]
}

/**
 * Works a scenario out on a document and says what it came to (docs/design/ai-factory-spec.md, 12.3). `part`:
 * the scenario's lead alone, or everything it sends (the default when it has a load). `whatIf`: one of the
 * scenario's what-ifs to run with. `compare`: the same run as drawn, with no what-if or with another what-if,
 * or a kept run; a run with a what-if is compared with no what-if unasked, as on the stage (5.3). `trace`: the piece of work whose trace the text has. Nothing is changed: when the request
 * asks to keep the run, the summary comes back in `kept` and `withKeptRun` puts it into a document.
 *
 * Of a load the answer names the bottleneck (`bottleneck`, and its block in the text: ai-factory-toc.md, T8.1 and
 * T8.2). `plays`: the things to try on it, each with the change `setScenario` takes as "addWhatIf". `at`: what
 * work waits for at that moment (of a lead too): a moment of this run, so one after its end is refused with how
 * long the run is. `prove`: the trials of "Prove it", worked out here and written nowhere; they try the scenario
 * with no what-if, so `prove` beside `whatIf` is refused. With `plays` or `prove` every what-if of the scenario is
 * worked out too, for the list of what was tried. Of a lead nothing is offered to try: `plays` is empty.
 *
 * A tour asked for its lead has no run: the answer says "A tour in N steps: nothing travels".
 *
 * Of a drawing in which nothing says how work runs (src/factory/picture.ts) no load is worked out unasked: with
 * no part asked the lead is taken, and a load asked by name is worked out on the usual numbers. Where that
 * changes what is answered, one sentence heads the text and says so.
 *
 * @throws FactoryRequestError for a request that cannot be read (a part that is not one, an unknown field) and
 * for a scenario, a what-if or a kept run that is not there, each time saying what would have been accepted
 */
export function runScenario(document: ArchDocument, asked?: RunRequest, now?: string): RunReport {
  return workedOutWhole(runAnswering(document, asked, now))
}

/**
 * A run that an answer needs, as the door asks for it to be worked out. With `down` the answer keeps of the run
 * only what is read down of its record (./readDown): the door reads it down and hands that in, so that nothing
 * holds the record once it is read. An answer wants one run whole, its own, and every run beside it read down.
 * With `down.outgrown` the run is wanted whole unless it ended too big at a bound of its size: the asker then has
 * it worked out again in less detail, and the door hands in what `outgrown` reads of this record in its place.
 */
export type RunWanted = Pick<RunAsked, 'graph' | 'scenario' | 'options'> & { down?: AskedOfRecord | { outgrown: (record: FactoryRun) => ReadDown } }

/** What a door hands in for a run that it worked out: the record, or the record read down where that was wanted. */
export function asWanted(wanted: RunWanted, record: FactoryRun): RunWorked {
  if (wanted.down === undefined) return record
  if ('outgrown' in wanted.down) return outgrewItsSize(record) ? wanted.down.outgrown(record) : record
  return readDown(record, wanted.graph, wanted.down)
}

/** One run worked out whole and handed in as it was wanted; its record is in no hand but this one's. */
function workedWhole(wanted: RunWanted): RunWorked {
  return asWanted(wanted, simulate(wanted.graph, wanted.scenario, wanted.options))
}

/** What `asking` comes to with every run it hands out worked out whole, one after another, in its caller's turn. */
export function workedOutWhole<Made>(asking: Generator<RunWanted, Made, RunWorked>): Made {
  let step = asking.next()
  while (!step.done) step = asking.next(workedWhole(step.value))
  return step.value
}

/**
 * `runScenario` in steps, for whoever works the runs out in its own way (a slice at a time: ./runInSlices): it
 * reads and refuses the request as `runScenario` does, hands out each run that the answer needs (the run it is
 * of, then the run it is set beside and the trials of "plays" and "prove"), and makes the answer of the records
 * that are handed back.
 *
 * @throws FactoryRequestError as `runScenario` does
 */
export function* runAnswering(document: ArchDocument, asked: RunRequest = {}, now: string = new Date().toISOString()): Generator<RunWanted, RunReport, RunWorked> {
  // Read here too, so that whoever calls this without `readRunRequest` is refused the same way, in the same words.
  const request = readRunRequest(asked)
  if (request.import !== undefined) throw new FactoryRequestError('This request has "import": a recorded run is read by importRun, which works nothing out, and not by runScenario.')
  // A run as of a phase is a run of the drawing as of it; the word is read and refused by the one reader of a phase's word
  // (./phases.ts), as an operation's is: the drawing's phases, the nearest name, and on a drawing with none how to add one.
  const phase = request.phase === undefined ? undefined : phaseMeant(document, request.phase, (why) => {
    throw new FactoryRequestError(why)
  })
  if (phase && request.keep !== undefined) throw new FactoryRequestError(PHASE_NOT_KEPT)
  const doc = flattenToRoot(docAsOf(document, phase?.id ?? null))
  const scenario = scenarioNamed(doc, request.scenario)
  const graph = readFactory(doc)
  const asDrawn = request.asDrawn === true
  // Where nothing in the drawing says how work runs no load is worked out unasked: the lead is taken (src/factory/picture.ts).
  const unsaid = hasLoad(scenario) ? partWhileMarked(doc, request.part) : null
  const part: RunPart = request.part ?? unsaid?.part ?? (hasLoad(scenario) ? 'load' : 'lead')
  const whatIf = whatIfNamed(scenario, request.whatIf)
  if (asDrawn && whatIf) {
    throw new FactoryRequestError(`"asDrawn" leaves out the scenario's changes and every what-if, so a run as drawn has no what-if: send "asDrawn" or "whatIf": ${show(whatIf.name)}, not both. To see the two side by side, send "whatIf" with "compare": "asDrawn".`)
  }
  if (asDrawn && (request.plays === true || request.prove === true)) {
    throw new FactoryRequestError(`"${request.plays === true ? 'plays' : 'prove'}" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two.`)
  }
  // "Prove it" is of the scenario's own ground: each trial is one change alone, set
  // beside the run with no what-if. Beside a what-if the answer would say trials of that ground in the text of
  // another run ("one more at once here 149" where the run has six at once): the two are asked one at a time.
  if (whatIf && request.prove === true) {
    throw new FactoryRequestError(
      `"prove" tries the scenario with no what-if (each trial is one change alone, set beside the run with no what-if), so it is not answered together with "whatIf": ${show(whatIf.name)}. Ask the two one at a time: the trials with no what-if, and the run with that what-if without the trials.`,
    )
  }
  const told = { id: scenario.id, name: scenario.name, builtIn: BUILT_IN_SCENARIOS.some((builtIn) => builtIn.id === scenario.id) }
  const findings = scenarioFindings(doc, ...asSaid(doc, graph, scenario))
  const problems = findings.map((finding) => finding.say)
  // A drawing that is too large to run says so before anything of the scenario: first in the problems, first in the text.
  const tooLarge = insideLeftOut(graph)
  if (tooLarge) problems.unshift(textSaid(tooLarge.say))
  const options = simulateOptions(part, whatIf, asDrawn, request.seed)
  const run = recordOf(yield { graph, scenario, options })
  // A moment asked for is a moment of this run (ai-factory-toc.md, T8.2): nothing is said of one the record does not hold.
  if (typeof request.at === 'number' && request.at > run.ended && run.totals.started > 0 && run.stopped !== 'tooBig' && !(part === 'lead' && isTour(scenario))) {
    throw new FactoryRequestError(`"at" ${request.at} is after the end of this run, which lasts ${Math.floor(run.ended)} s: send a moment of the run in seconds (0 to ${Math.floor(run.ended)}) or "worst".`)
  }
  const summary = summarizeRun(run, request.keep ?? scenario.name, now)

  let comparison: RunComparison | undefined
  let compare: Beside['compare'] | undefined
  let was: ReadDown | null = null
  // A what-if on the stage is compared with no what-if unasked (5.3): so is a run asked with one, and its text
  // then says what the card says, the verdict with what changed and "was" beside every row.
  const compared = request.compare ?? (whatIf ? 'noWhatIf' : undefined)
  if (compared !== undefined) ({ comparison, compare, was } = yield* setBeside(compared, { doc, graph, scenario, run, part, whatIf, asDrawn, seed: request.seed }))

  const stations: RunReport['stations'] = {}
  for (const [id, row] of Object.entries(run.stations)) stations[id] = { ...row, label: graph.stations.get(id)?.label ?? id }
  // The results of a load say "was" of a run they are given whole; a kept run has only its totals, and a lead has
  // no card: those two are compared as rows.
  const whole = was !== null && part === 'load'
  const tour = part === 'lead' && isTour(scenario)
  // What limits how much it gets done, what was tried and what work waits for (ai-factory-toc.md, T8.2): read from
  // the record by the one reader of each. A tour has no run; a run that outgrew the engine's limits has no record
  // to read, and one that no work entered nothing to say.
  const reader = tour ? null : readRun(run, graph)
  const wants = { plays: request.plays === true, prove: request.prove === true }
  let read: { reader: RunReader; said: ReturnType<typeof verdict>; constraint: Constraint; tried: Tried[] } | null = null
  // Of a load that itself ended too big nothing is tried; of any other, what ended too big or was not reached.
  let untried = cutShort(run) && part === 'load' && (wants.plays || wants.prove) ? whyCut(run.outgrew, 'this') : null
  if (reader && run.stopped !== 'tooBig' && run.totals.started !== 0) {
    const said = verdict(run, graph, reader, whole ? was : null)
    const constraint = constraintOf(run, graph, reader, said)
    // What this request has read already, beside the run itself: the run it is compared with.
    const held: Array<{ beside: ReadDown; whatIf: WhatIf | null }> = []
    if (was && comparison?.what === 'noWhatIf') held.push({ beside: was, whatIf: null })
    const other = was && comparison?.what === 'whatIf' && compared !== undefined ? findWhatIf(scenario, compared) : undefined
    if (was && other) held.push({ beside: was, whatIf: other })
    const { rows: tried, why } = asDrawn ? { rows: [], why: null } : yield* triedOn(graph, scenario, run, constraint, { part, whatIf, seed: request.seed, now, more: wants.plays || wants.prove, prove: wants.prove, held })
    read = { reader, said, constraint, tried }
    untried = why
  }
  let text = describeRun(run, graph, {
    doc,
    scenario,
    whatIf,
    was: whole ? was : null,
    compare: whole ? undefined : compare,
    trace: request.trace,
    ...(read && wants.plays ? { plays: true } : {}),
    ...(read && request.at !== undefined ? { at: request.at } : {}),
    ...(read && read.tried.length > 0 ? { trials: read.tried } : {}),
    // Of a lead nothing is tried: the text then says why the answer has no trials.
    ...(read && wants.prove ? { prove: true } : {}),
  })
  const unchecked = whyUnchecked(run)
  const unreached = [...(comparison?.why === undefined ? [] : [notCompared(comparison.why)]), ...(untried === null ? [] : [notTried(untried)]), ...(unchecked === null ? [] : [notChecked(unchecked)])]
  if (unreached.length > 0) text = withBlock(text, unreached.join('\n'))
  text += aboutScenario(findings)
  if (tooLarge) text = `${textSaid(tooLarge.say)}\n\n${text}`
  const report: RunReport = {
    scenario: told,
    part,
    whatIf: whatIf && !asDrawn ? whatIf.name : null,
    seed: run.seed,
    asDrawn: run.asDrawn,
    stopped: run.stopped,
    ...(run.outgrew === undefined ? {} : { outgrew: run.outgrew }),
    ended: run.ended,
    basis: run.basis,
    headline: stripWords(run, graph).text,
    totals: run.totals,
    stations,
    checks: summary.checks,
    problems,
    cases: reader
      ? reader
          .cases()
          .slice(0, 200)
          .map((one) => one.number)
      : [],
    text,
  }
  if (comparison) report.comparison = comparison
  ASKED.set(report, { graph, scenario, options, beside: comparison?.what === 'noWhatIf' })
  // The same as data. The bottleneck: of a load, once its sentence is said (where none is named the sentence says so, and "at" is null).
  if (read && part === 'load') {
    const { constraint } = read
    // Its sentence is the card's (T8.2). Of a run made with a what-if, set beside the run with no what-if, the
    // card says where the bottleneck is now against that run (`sayAfter`, with the two counts of a line that
    // moved), as the text's block begins; of every other run, `sayConstraint`'s sentence.
    // And of a run made with the what-if of "Send more work until it no longer keeps up", what the push came to.
    // One function says which (`cardSentence` of src/factory/bottleneck, its one home),
    // for the card, for this answer and for what a tab reports.
    const none = whatIf && was && comparison?.what === 'noWhatIf' ? read.tried.find((row) => row.whatIf === null && !row.trial) : undefined
    const longest = run.totals.bottleneck
    const moved = none && was && was.inLine !== null && longest !== null ? { now: inLineAt(run, graph, read.reader, longest, run.ended), was: was.inLine } : undefined
    const say = cardSentence({ run, graph, reader: read.reader, scenario, whatIf: asDrawn ? null : whatIf, constraint, was: none ? { constraint: none.constraint, totals: none.totals } : null, ...(moved === undefined ? {} : { lines: moved }), tried: read.tried })
    if (say !== '') report.bottleneck = { at: constraint.none === null && constraint.at !== null ? (graph.stations.get(constraint.at)?.label ?? constraint.at) : null, kind: constraint.kind, say, moment: constraint.moment }
  }
  if (wants.plays) {
    // The same as the text, as data (T8.2): of one piece of work the text lists nothing to try (it shows what
    // holds that piece of work, not what holds the factory back: T4.3), so the list is empty for a lead.
    report.plays = []
    if (read && part === 'load' && read.constraint.none !== 'lead') {
      const context: PlayContext = { run, graph, reader: read.reader, doc, scenario, whatIf, verdict: read.said, constraint: read.constraint, findings: findingsOf(run, graph, read.reader, { constraint: read.constraint }), tried: read.tried, kept: [], adopted: null }
      report.plays = playsFor(context).map((row) => ({ id: row.play.id, of: row.play.of, name: row.play.name, offer: row.offer, not: row.not, tried: row.tried }))
    }
  }
  if (request.at !== undefined) {
    // What the text says under "Waiting at …", a line a shape that holds work up: the lines of the one writer,
    // without its heading and without the dash each is listed with. The worst moment is the bottleneck's: where
    // none is named there is none to ask of.
    report.waiting = []
    const time = !read ? null : request.at === 'worst' ? (read.constraint.at !== null ? read.constraint.moment : null) : request.at
    if (read && time !== null) {
      // And after them what waits there with its place kept, in its own card's sentences, as the text has it.
      const { written, kept } = waitingLines(run, graph, read.reader, time)
      report.waiting = [...written.filter((line) => line.trim() !== '').slice(1), ...kept].map(unlisted)
    }
  }
  if (wants.prove) report.trials = read ? read.tried : []
  if (untried !== null) report.notTried = { why: untried }
  if (unchecked !== null) report.notChecked = { why: unchecked }
  if (request.keep !== undefined) {
    report.kept = summary
    const name = show(summary.name)
    // The line to copy names the run only where a message says its name whole: a name cut short or written out names no kept run.
    report.text += summary.outgrew === undefined ? `\nKept as ${name}: compare a later run with it ("compare": ${name === JSON.stringify(summary.name) ? name : '"<the name>"'}).\n` : `\nKept as ${name}: it stopped early, so no later run is compared with it.\n`
  }
  const ofPhase = runOfPhaseSaid(document, phase)
  if (ofPhase !== '') report.text += `\n${ofPhase}\n`
  // Of a drawing too large to run nothing was worked out: its own sentence is the first line, and no part is said.
  if (unsaid && !tooLarge) report.text = `${unsaid.says}\n${report.text}`
  return report
}

/**
 * The document with a run's summary among its kept runs: one of the same name is replaced, and past twenty the
 * oldest goes. A new document; the one passed in is untouched.
 */
export function withKeptRun(document: ArchDocument, summary: RunSummary): ArchDocument {
  const doc = flattenToRoot(document)
  const own = factoryOf(doc)
  const name = summary.name.replace(/\s+/g, ' ').trim().toLowerCase()
  const kept = [...own.kept.filter((entry) => entry.id !== summary.id && entry.name.replace(/\s+/g, ' ').trim().toLowerCase() !== name), summary].slice(-KEPT_RUNS_LIMIT)
  return { ...doc, factory: { ...own, kept } }
}

/**
 * A document that an undo brought back, holding the runs that are kept now. Kept runs are records of what was
 * seen, not design (docs/design/ai-factory-core.md, 2.5), and keeping one is not a step to undo: so taking a
 * change back neither takes away a run that was kept since, nor brings back one that was replaced or dropped
 * since. Whoever undoes by putting an earlier state of the document back calls this with that state and the
 * document as it is.
 *
 * A new document when the two differ in what they keep; neither of the two passed in is touched. A document
 * that had no AI factory part gets one only when there is a kept run to hold.
 */
export function withKeptRunsOf(restored: ArchDocument, current: ArchDocument): ArchDocument {
  const kept = factoryOf(current).kept
  if (JSON.stringify(factoryOf(restored).kept) === JSON.stringify(kept)) return restored
  const held = structuredClone(kept) as RunSummary[]
  const factory: FactoryDoc = restored.factory ? { ...factoryOf(restored), kept: held } : { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: held }
  return { ...restored, factory }
}
