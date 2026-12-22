import { readFactory, simulate } from '../factory/engine'
import type { FactoryGraph, SimulateOptions } from '../factory/engine'
import { compareTotals } from '../factory/engine/measures'
import { describeChange } from '../factory/simulate'
import { workingDays } from '../factory/words/perDay'
import { flattenToRoot } from '../model/diagrams'
import { BUILT_IN_SCENARIOS, hasLoad, scenariosOf } from '../model/factory'
import { saysNoWork } from '../model/saysNoWork'
import { docAsOf, newsOf, phasesOf } from '../model/phases'
import type { PhaseNews } from '../model/phases'
import type { ArchDocument, ID, MeasureId, Phase, RunTotals, Scenario, Seconds } from '../model/types'
import { FactoryRequestError, scenarioNamed } from './factory'
import { scenarioFindings } from './factoryText'

/**
 * THE ROADMAP, phase by phase (the owner's feature 9): for each phase of a drawing, in order, what it brings
 * (the model's `newsOf`) and what ONE run of the drawing as of that phase comes to (the engine on `docAsOf`),
 * beside the phase before it. Pure: the window, the exports and the doors read it, and `roadmapText.ts` says it.
 *
 * Nothing is kept in the document, and there is never a made-up number: a phase whose run did no work has none
 * and says why; a run that did work keeps its numbers whatever the scenario's problems are.
 *
 * In two steps, so that the window can work a run out in slices and need no second reading: `planRoadmap` reads
 * everything but the runs, and `roadmapOf` lays what each run came to into rows.
 */

/** Which scenario the numbers are of, and under which luck: the same for every phase. */
export interface RoadmapAsk {
  /** A scenario's id or name. Not said: the first scenario that has a load, else the built-in working day. */
  scenario?: string
  /** Instead of the scenario's own seed. */
  seed?: number
}

/** What a run of one phase came to, as the engine's record says it: what `roadmapOf` is handed. */
export interface PhaseRun {
  totals: RunTotals
  /** How long the run went on, in scenario seconds. */
  ended: Seconds
}

/** The numbers of a phase: what its run came to, and no word of ours. */
export interface PhaseRan {
  totals: RunTotals
  /** How many WORKING days the run lasted (`workingDays`: the one rule of "done a day"): what its rate is said over. */
  days: number
}

/** One phase, read but not run. */
export interface PhaseAsk {
  phase: Phase
  news: PhaseNews
  /** The phase's own changes in the what-if's words: "Review: 6 at once (drawn: 1)". */
  changed: string[]
  /** The drawing as of the phase. */
  graph: FactoryGraph
  /** The scenario as of the phase: what names a shape that is not there is taken out, as a deletion takes it out. */
  scenario: Scenario
  options: SimulateOptions
  /**
   * What about the scenario AS IT IS WRITTEN cannot happen as of this phase, as advice says it: also a step
   * along a connector that is not there, which the scenario as of the phase (the one that is run) has lost.
   */
  problems: string[]
  /** The first problem the run's own report lists: of the scenario as it is RUN, as of the phase. Null where it lists none. */
  reason: string | null
  /** The same key: the same run. A phase whose key did not change need not be run again. */
  key: string
}

export interface RoadmapPlan {
  /** The drawing's name. */
  name: string
  /** The scenario the numbers are of; null when the one asked is not there. */
  scenario: { id: ID; name: string } | null
  /** Why the scenario asked was refused, in the door's own sentence. */
  refused: string | null
  /** True while nothing in the drawing says how work runs: lists, and no numbers at all. */
  picture: boolean
  phases: PhaseAsk[]
}

/** One measure beside the row before: both numbers, and whether this row's is the better. */
export type RoadmapCompared = ReturnType<typeof compareTotals>[number]

export interface RoadmapRow {
  phase: Phase
  /** True for the phase the drawing starts with: what it "brings" is what the drawing holds then. */
  first: boolean
  news: PhaseNews
  changed: string[]
  /** The numbers; null when this phase has none (`why` says which way). */
  ran: PhaseRan | null
  /**
   * Why there are no numbers: the scenario was refused, nothing in the drawing says how work runs, nothing
   * started, or work started and none was done. Null beside numbers.
   */
  why: 'refused' | 'picture' | 'nothingStarts' | 'nothingDone' | null
  /**
   * Why a row with no numbers has none, as the run's own report says it first (the door's refusal where the
   * scenario was refused). Null beside numbers, and where the report lists nothing.
   */
  reason: string | null
  /** What of the scenario AS WRITTEN cannot happen as of this phase: said with a row that has numbers, never as the reason of one that has none. */
  problems: string[]
  /** The shape work waited at for longest, by name; null when nothing waited or nothing ran. */
  waitsMost: string | null
  /** The numbers of the nearest row before that has numbers; null for the first such row. */
  was: PhaseRan | null
  /** This row beside `was`, by measure; empty where one of the two has no numbers. */
  compared: Partial<Record<MeasureId, RoadmapCompared>>
}

export interface Roadmap {
  name: string
  scenario: { id: ID; name: string } | null
  refused: string | null
  picture: boolean
  rows: RoadmapRow[]
}

/** The scenario the numbers are of when none is asked: the first that has a load, else the built-in working day. */
function usualScenario(doc: ArchDocument): Scenario {
  return scenariosOf(doc).find(hasLoad) ?? BUILT_IN_SCENARIOS[0]
}

function chosenScenario(doc: ArchDocument, asked: string | undefined): Scenario | { refused: string } {
  if (asked === undefined) return usualScenario(doc)
  try {
    return scenarioNamed(doc, asked)
  } catch (error) {
    if (error instanceof FactoryRequestError) return { refused: error.message }
    throw error
  }
}

/** The document with this phase's own changes left out: what its changes are said against ("drawn: 1"). */
function beforeItsChanges(doc: ArchDocument, phase: Phase): ArchDocument {
  if (!phase.changes?.length) return doc
  return { ...doc, phases: phasesOf(doc).map((one) => (one.id === phase.id ? { ...one, changes: [] } : one)) }
}

function askOf(doc: ArchDocument, phase: Phase, chosen: Scenario | null, seed: number | undefined): PhaseAsk {
  const asOf = flattenToRoot(docAsOf(doc, phase.id))
  const graph = readFactory(asOf)
  const scenario = chosen === null ? BUILT_IN_SCENARIOS[0] : (scenariosOf(asOf).find((one) => one.id === chosen.id) ?? chosen)
  const news = newsOf(doc, phase.id)
  const drawn = news.changes.length > 0 ? readFactory(flattenToRoot(docAsOf(beforeItsChanges(doc, phase), phase.id))) : graph
  const options: SimulateOptions = { part: hasLoad(scenario) ? 'load' : 'lead', asDrawn: false, ...(seed === undefined ? {} : { seed }) }
  return {
    phase,
    news,
    changed: news.changes.map(({ change }) => describeChange(change, drawn)),
    graph,
    scenario,
    options,
    problems: chosen === null ? [] : scenarioFindings(asOf, graph, chosen).map((finding) => finding.say),
    reason: chosen === null ? null : (scenarioFindings(asOf, graph, scenario)[0]?.say ?? null),
    key: JSON.stringify([graph.basis, scenario, options]),
  }
}

/** Everything of the roadmap but the runs: the scenario, and each phase's news, drawing and ask. */
export function planRoadmap(doc: ArchDocument, asked: RoadmapAsk = {}): RoadmapPlan {
  const chosen = chosenScenario(doc, asked.scenario)
  const scenario = 'refused' in chosen ? null : chosen
  return {
    name: doc.name,
    scenario: scenario && { id: scenario.id, name: scenario.name },
    refused: 'refused' in chosen ? chosen.refused : null,
    picture: saysNoWork(doc),
    phases: phasesOf(doc).map((phase) => askOf(doc, phase, scenario, asked.seed)),
  }
}

/** True when the plan asks a run of its phases: not where nothing in the drawing says how work runs, and not when the scenario was refused. */
export function runsAsked(plan: RoadmapPlan): boolean {
  return !plan.picture && plan.refused === null
}

function whyNone(plan: RoadmapPlan, ran: PhaseRun | null): RoadmapRow['why'] {
  if (plan.refused !== null) return 'refused'
  if (plan.picture) return 'picture'
  if (!ran || ran.totals.started <= 0) return 'nothingStarts'
  return ran.totals.done > 0 ? null : 'nothingDone'
}

/** A run's numbers, with the working days it lasted: by the office hours of the drawing as of the phase. */
function numbersOf(ask: PhaseAsk, run: PhaseRun): PhaseRan {
  return { totals: run.totals, days: workingDays({ scenario: ask.scenario, ended: run.ended }, ask.graph.office) }
}

/**
 * The rows, from the plan and what each phase's run came to (`ran`, in the plan's order; null where none was
 * run). A row is held beside the nearest row before it that has numbers.
 */
export function roadmapOf(plan: RoadmapPlan, ran: ReadonlyArray<PhaseRun | null>): Roadmap {
  let was: PhaseRan | null = null
  const rows = plan.phases.map((ask, index): RoadmapRow => {
    const run = ran[index] ?? null
    const numbers = run !== null && whyNone(plan, run) === null ? numbersOf(ask, run) : null
    const bottleneck = numbers?.totals.bottleneck ?? null
    const row: RoadmapRow = {
      phase: ask.phase,
      first: index === 0,
      news: ask.news,
      changed: ask.changed,
      ran: numbers,
      why: whyNone(plan, run),
      reason: numbers ? null : (plan.refused ?? ask.reason),
      problems: ask.problems,
      waitsMost: bottleneck === null ? null : (ask.graph.stations.get(bottleneck)?.label ?? bottleneck),
      was: numbers ? was : null,
      compared: numbers && was ? Object.fromEntries(compareTotals(numbers.totals, was.totals).map((one) => [one.measure, one])) : {},
    }
    if (numbers) was = numbers
    return row
  })
  return { name: plan.name, scenario: plan.scenario, refused: plan.refused, picture: plan.picture, rows }
}

/**
 * The roadmap of a drawing: a row for each phase in order, each with the totals of one run of the drawing as of
 * that phase (the same scenario and the same seed for every phase; the load where the scenario has one). A
 * drawing with no phases has no rows.
 */
export function readRoadmap(doc: ArchDocument, asked: RoadmapAsk = {}): Roadmap {
  const plan = planRoadmap(doc, asked)
  const runs = runsAsked(plan)
  return roadmapOf(
    plan,
    plan.phases.map((ask) => {
      if (!runs) return null
      const run = simulate(ask.graph, ask.scenario, ask.options)
      return { totals: run.totals, ended: run.ended }
    }),
  )
}
