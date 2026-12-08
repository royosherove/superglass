import { readFactory, readRun, simulate } from '../../factory/engine'
import type { FactoryGraph, RunReader, SimulateOptions } from '../../factory/engine'
import { partWhileMarked } from '../../factory/picture'
import { scorecard, verdict, verdictText } from '../../factory/simulate'
import type { Scorecard } from '../../factory/simulate'
import { constraintOf } from '../../factory/waits'
import type { Constraint } from '../../factory/waits'
import { flattenToRoot } from '../../model/diagrams'
import { hasLoad } from '../../model/factory'
import { docAsOf } from '../../model/phases'
import { asSentence } from '../../model/shapeWords'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../model/types'
import { FactoryRequestError } from '../factory'
import type { RunPart } from '../factory'
import { stripWords } from '../factoryText'
import { planRoadmap, roadmapOf } from '../roadmap'
import { noNumbersSaid } from '../roadmapText'

/** A run with what reads it: the record, the drawing as it was read, the record's reader. */
export interface Ran {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
}

/** A run as the door answered it: with the one sentence the door says of it. */
type Answered = Ran & { headline: string }

/** The phase a run is as of, on a drawing with phases. */
export interface AsOfPhase {
  /** The phase's name. */
  name: string
  /** The drawing as of the phase, its main diagram on top: what the run's words are read with. */
  doc: ArchDocument
  /** What of the scenario cannot happen as of the phase, as the roadmap says it. */
  problems: string[]
}

/** A scenario as the document tells it: its run where it has one, else the engine's own sentence of why not. */
export interface ScenarioRun {
  scenario: Scenario
  /** The run the figures are of: the load where the scenario has one, else its one piece of work. */
  ran?: Ran & { card: Scorecard; constraint: Constraint | null }
  /** The run of its one piece of work, which its story follows. */
  lead?: Ran
  /** Why there is no run, in the engine's words. */
  refused?: string
  /** On a drawing with phases: the phase this run is as of. */
  asOf?: AsOfPhase
}

/** A scenario's name as a heading and a list say it: with the phase its run is as of, where it has one. */
export function runTitle({ scenario, asOf }: ScenarioRun): string {
  return asOf ? `${scenario.name}, as of ${asOf.name}` : scenario.name
}

/** What a document's runs have left of the visits that they may record together, in the engine's count. */
export interface Room {
  left: number
}

/** Thrown where a document's runs outgrow the room that the asker gave them: the document is then not made. */
export class DocumentOutgrown extends Error {
  constructor() {
    super('The runs of the design document outgrew the room that they were given.')
    this.name = 'DocumentOutgrown'
  }
}

/**
 * One run of the engine, with what reads it. With `room` the engine is asked with what is left of it as its own
 * limit of visits and of pieces of work, and the run's visits are taken off: a run that ends at that limit ends
 * the making.
 * @throws DocumentOutgrown
 */
function ranOn(graph: FactoryGraph, scenario: Scenario, options: SimulateOptions, room: Room | undefined): Ran {
  const run = simulate(graph, scenario, room ? { ...options, limits: { items: room.left, spans: room.left } } : options)
  if (room) {
    if (run.stopped === 'tooBig' && Math.max(run.items.length, run.spans.length) >= room.left) throw new DocumentOutgrown()
    room.left -= run.spans.length
  }
  return { run, graph, reader: readRun(run, graph) }
}

/**
 * One part of a scenario, worked out once, as the doors' own run asks the engine for it (`runScenario` of
 * ../factory: the scenario's own changes, no what-if, its own seed), with that run's one sentence. A load is
 * refused of a drawing that is marked as not meant to run, in the sentence that every door says.
 */
function ranBy(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario, part: RunPart, room: Room | undefined): Answered {
  const marked = partWhileMarked(doc, part)
  if (marked && 'refused' in marked) throw new FactoryRequestError(marked.refused)
  const ran = ranOn(graph, scenario, { part, asDrawn: false }, room)
  return { ...ran, headline: stripWords(ran.run, graph).text }
}

/** The bottleneck of a load, as the results' export hands it in; none of one piece of work or of a run nothing entered. */
function constraintIn({ run, graph, reader }: Ran, scenario: Scenario): Constraint | null {
  return hasLoad(scenario) && run.part === 'load' && run.totals.started > 0 ? constraintOf(run, graph, reader, verdict(run, graph, reader)) : null
}

/** The card of a run, read with the drawing the run was of. */
function cardOf({ run, graph, reader }: Ran, doc: ArchDocument): Scorecard {
  return scorecard({ run, graph, scenario: run.scenario, whatIf: null, compared: null, problems: graph.problems, reader, doc })
}

/**
 * Runs one scenario for the document: the load where it has one, else the lead; no what-if; the scenario's own
 * seed; each part once. It never throws because a run was refused: the refusal is the answer. A run that ends
 * with nothing done has no figure to quote: the door's own sentence of it is the answer too.
 * @throws DocumentOutgrown
 */
export function runFor(doc: ArchDocument, scenario: Scenario, room?: Room): ScenarioRun {
  try {
    const graph = readFactory(flattenToRoot(docAsOf(doc, null)))
    const lead = ranBy(doc, graph, scenario, 'lead', room)
    const main = hasLoad(scenario) ? ranBy(doc, graph, scenario, 'load', room) : lead
    const card = cardOf(main, doc)
    if (main.run.totals.done === 0) return { scenario, refused: asSentence(main.headline) || (card.verdict.kind === 'workingOut' ? card.verdict.say : verdictText(card.verdict)) }
    return { scenario, ran: { ...main, card, constraint: constraintIn(main, scenario) }, lead }
  } catch (error) {
    if (error instanceof FactoryRequestError) return { scenario, refused: error.message }
    throw error
  }
}

/**
 * One scenario of a drawing with phases, run AS THE ROADMAP RUNS IT: the roadmap's own plan (`planRoadmap`: the
 * drawing and the scenario as of each phase, the load where it has one, its own seed) and its own rows
 * (`roadmapOf`, which say where a phase has no numbers and why). So a figure here is the roadmap's figure of
 * that phase. `only`: the one phase wanted; absent: a run a phase, in the phases' order.
 * @throws DocumentOutgrown
 */
export function runsAsOf(doc: ArchDocument, scenario: Scenario, only: ID | undefined, room?: Room): ScenarioRun[] {
  const plan = planRoadmap(doc, { scenario: scenario.id })
  const ran = plan.phases.map((ask) => (only === undefined || ask.phase.id === only ? ranOn(ask.graph, ask.scenario, ask.options, room) : null))
  const rows = roadmapOf(
    plan,
    ran.map((one) => one && { totals: one.run.totals, ended: one.run.ended }),
  ).rows
  return plan.phases.flatMap((ask, index): ScenarioRun[] => {
    const main = ran[index]
    if (!main) return []
    const asOf: AsOfPhase = { name: ask.phase.name, doc: flattenToRoot(docAsOf(doc, ask.phase.id)), problems: ask.problems }
    if (rows[index].ran === null) return [{ scenario: ask.scenario, asOf, refused: noNumbersSaid(rows[index]) }]
    const lead = ask.options.part === 'lead' ? main : ranOn(ask.graph, ask.scenario, { ...ask.options, part: 'lead' }, room)
    return [{ scenario: ask.scenario, asOf, ran: { ...main, card: cardOf(main, asOf.doc), constraint: constraintIn(main, ask.scenario) }, lead }]
  })
}
