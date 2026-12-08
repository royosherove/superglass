import { readFactory, readRun, simulate } from '../../factory/engine'
import type { FactoryGraph, RunReader } from '../../factory/engine/types'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../model/types'
import { arrivalsAt } from '../../runDebug/arrivals'
import type { Arrival } from '../../runDebug/arrivals'
import type { RunStop } from '../../store/runDebug'
import type { WatchFacts } from './rows'

/** A drawing, run: its graph, the record of a scenario and the record's reader. */
export interface MadeRun {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
}

export function madeRun(doc: ArchDocument, told: Scenario): MadeRun {
  const graph = readFactory(doc)
  const run = simulate(graph, told)
  return { doc, graph, run, reader: readRun(run, graph) }
}

/** The arrivals of work at a shape of a made run, in the order of time: what a breakpoint there stops the run for. */
export function arrivalsThere(made: MadeRun, shape: ID): readonly Arrival[] {
  return arrivalsAt(made.run, made.graph, new Set([shape]))
}

/** The stop a run in time makes of an arrival, as src/factory/breakStop.ts writes it. */
export function stopOf(made: MadeRun, arrival: Arrival): RunStop {
  const { station, shape, scope, item, does } = arrival
  return { run: made.run, time: arrival.time, beat: null, station, shape, scope, case: arrival.case, item, does, why: 'breakpoint' }
}

/** What the watch is handed at a stop of a made run: the reader's picture of the stop's diagram at the stop's moment. */
export function factsAt(made: MadeRun, stop: RunStop, inside?: string): WatchFacts {
  return { stop, reader: made.reader, graph: made.graph, frame: made.reader.frameAt({ at: 'time', time: stop.time, glide: 0 }, { scope: stop.scope }), inside }
}
