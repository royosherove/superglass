import { readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph, RunReader } from '../factory/engine'
import type { CaseSpec, ScenarioSpec } from '../factory/engine/testcases'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { SayContext } from '../factory/observe/say'
import type { Trace } from '../factory/observe/trace'
import { scenariosOf } from '../model/factory'
import type { ArchDocument, FactoryRun } from '../model/types'
import { loadSample } from '../samples'
import { steppingOf } from './stops'
import type { Stop } from './stops'

/**
 * What the tests of stepping are written with: a run worked out on the engine, with everything it is read by,
 * and the stops of one of its pieces of work.
 */

export interface Worked {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
}

function workedOn(doc: ArchDocument, told: Parameters<typeof simulate>[1], part?: FactoryRun['part']): Worked {
  const graph = readFactory(doc)
  const run = simulate(graph, told, part === undefined ? undefined : { part })
  return { doc, graph, run, reader: readRun(run, graph) }
}

/** One of the engine's small factories (`testcases.ts`), worked out for a scenario. */
export function workedCase(spec: CaseSpec, told: ScenarioSpec = {}): Worked {
  return workedOn(factoryDoc(spec.shapes, spec.connectors, spec.inner), scenario(told))
}

function example(sample: string): ArchDocument {
  const doc = loadSample(sample)
  if (!doc) throw new Error(`the example "${sample}" ships with the app`)
  return doc
}

/** A scenario of an example that ships, worked out for its own piece of work (`'lead'`) or for all the work (`'load'`), as the app does. */
export function workedExample(sample: string, scenarioName: string, part: FactoryRun['part']): Worked {
  const doc = example(sample)
  const told = scenariosOf(doc).find((one) => one.name === scenarioName)
  if (!told) throw new Error(`the example "${sample}" ships with the scenario "${scenarioName}"`)
  return workedOn(doc, told, part)
}

/** Every scenario of an example that ships, each worked out with all its work. */
export function workedScenariosOf(sample: string): Worked[] {
  const doc = example(sample)
  return scenariosOf(doc).map((told) => workedOn(doc, told, 'load'))
}

/** The diagram inside a shape of the two factories below: a door that takes no time, a cut of 30 s and a pack of 10 s. */
const HALL: NonNullable<CaseSpec['inner']>[string] = {
  shapes: [
    { id: 'door', label: 'Door', role: 'source', by: 'system', every: 5, makes: 'task' },
    { id: 'cut', label: 'Cut', by: 'code', workers: 1, takes: 30 },
    { id: 'pack', label: 'Pack', by: 'code', workers: 1, takes: 10 },
  ],
  connectors: [
    { id: 'h1', from: 'door', to: 'cut' },
    { id: 'h2', from: 'cut', to: 'pack' },
  ],
}

/** One pull request that goes to "Build", which holds a diagram, and as a copy to "Lint" (100 s) at one moment; the two are joined again and merged. */
export function splitIntoADiagram(): Worked {
  return workedCase(
    {
      shapes: [
        { id: 'pr', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
        { id: 'build', label: 'Build', by: 'code', workers: 1, inside: 'hall' },
        { id: 'lint', label: 'Lint', by: 'agent', takes: 100 },
        { id: 'join', label: 'Join', by: 'code', joins: true },
        { id: 'merge', label: 'Merge', by: 'system', takes: 5 },
      ],
      connectors: [
        { id: 'r1', from: 'pr', to: 'build' },
        { id: 'r2', from: 'pr', to: 'lint' },
        { id: 'r3', from: 'build', to: 'join' },
        { id: 'r4', from: 'lint', to: 'join' },
        { id: 'r5', from: 'join', to: 'merge' },
      ],
      inner: { hall: HALL },
    },
    { starts: [{ at: { node: 'pr' }, when: 0, count: 1 }] },
  )
}

/** One task through a desk (20 s) to "Plant", the factory's last shape, which holds a diagram: the work ends inside it, at 60 s. */
export function endsInside(): Worked {
  return workedCase(
    {
      shapes: [
        { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'desk', label: 'Desk', by: 'code', workers: 1, takes: 20 },
        { id: 'plant', label: 'Plant', by: 'code', workers: 1, inside: 'hall' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'desk' },
        { id: 'b', from: 'desk', to: 'plant' },
      ],
      inner: { hall: HALL },
    },
    { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] },
  )
}

/** The trace a piece of work is stepped by. */
export function traceFor({ run, graph, reader }: Worked, caseId = 0): Trace {
  return steppingOf(run, graph, reader, caseId).trace
}

/** The stops of a piece of work in time. */
export function stopsIn({ run, graph, reader }: Worked, caseId = 0): readonly Stop[] {
  return steppingOf(run, graph, reader, caseId).stops
}

/** What Observe's sentences are said with: a piece of work is called what the list of all work calls it. */
export function sayContext({ doc, run, graph, reader }: Worked): Omit<SayContext, 'trace'> {
  return { doc, run, graph, workName: (caseId) => reader.cases().find((one) => one.case === caseId)?.name ?? '' }
}
