import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { FactoryGraph, RunReader } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'

/** A record with its drawing and its reader: what every function of this folder is asked with; and the document and the scenario it was made from. */
export interface Fixture {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  doc: ArchDocument
  scenario: Scenario
}

/**
 * For the tests of this folder: a factory in which work plainly waits. Tickets arrive every five minutes for four
 * hours, and one reviewer, who works at all hours, takes half an hour for each: a line grows in front of the
 * reviewer from the first half hour on. Made by the product's engine, as every record a test reads.
 */
export function lineAtReviewer(): Fixture {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
      { id: 'reviewer', label: 'Reviewer', role: 'work', by: 'person', workers: 1, takes: 1800, hours: 'always' },
    ],
    [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
  )
  const graph = readFactory(doc)
  const busy = scenario({ load: 'stream', clock: { lasts: 4 * HOUR } })
  const run = simulate(graph, busy)
  return { run, graph, reader: readRun(run, graph), doc, scenario: busy }
}
