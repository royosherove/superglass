import { CLASSIC_THEME } from '../../art/registry'
import { readFactory, readRun, simulate } from '../../factory/engine'
import type { FactoryGraph, RunReader } from '../../factory/engine'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import { hasLoad, scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { loadSample } from '../../samples'
import { checkViewContent } from './check'
import type { ViewContent } from './types'

/**
 * For the tests of a described view (this folder's and the host's): the shipped examples as they are read from
 * disk, a run the product's engine makes of an example or of a small factory, and a content that must pass the
 * check. No figure of a run is written down anywhere: a test holds what is shown to the record it was made from.
 */

/** Every file of a folder of examples as the text it is: a hostile file must reach the check as a file would, not as a program's object. */
const TEXTS = import.meta.glob('./examples/**/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** The files of `examples/<folder>/`, by file name, parsed as a file is parsed. `''`: the shipped examples themselves. */
export function exampleFiles(folder: '' | 'hostile' | 'asked'): Record<string, unknown> {
  const prefix = folder === '' ? './examples/' : `./examples/${folder}/`
  const out: Record<string, unknown> = {}
  for (const [path, text] of Object.entries(TEXTS)) {
    const name = path.slice(prefix.length)
    if (path.startsWith(prefix) && !name.includes('/')) out[name] = JSON.parse(text)
  }
  return out
}

/** The shipped example "Costs", as a file. */
export function costsExtension(): { id: string; name: string; about: string; content: unknown } {
  return exampleFiles('')['costs.superglass-ext.json'] as { id: string; name: string; about: string; content: unknown }
}

/** A content that passes the check, or the test fails with the faults. */
export function checked(content: unknown): ViewContent {
  const problems: string[] = []
  const read = checkViewContent(content, problems)
  if (read === null) throw new Error(`The check refused it: ${problems.join(' ')}`)
  return read
}

/** The faults the check says of a content: empty when it passes. */
export function faultsOf(content: unknown): string[] {
  const problems: string[] = []
  checkViewContent(content, problems)
  return problems
}

export interface Ran {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
  run: FactoryRun
  reader: RunReader
}

/** A run of a document's scenario, as the engine makes it: the load where the scenario has one. */
export function ranOn(doc: ArchDocument, one?: Scenario): Ran {
  const graph = readFactory(doc)
  const chosen = one ?? scenariosOf(doc)[0]
  const run = simulate(graph, chosen, { part: hasLoad(chosen) ? 'load' : 'lead' })
  return { doc, graph, scenario: chosen, run, reader: readRun(run, graph) }
}

/** A run of an example as it ships, on its first scenario. */
export function ranOnExample(id: string): Ran {
  const doc = loadSample(id, CLASSIC_THEME)
  if (!doc) throw new Error(`The example "${id}" did not load`)
  return ranOn(doc)
}

/**
 * A small factory with a diagram inside a shape: tickets, a coding agent (inside it a plan and a tool call), a
 * reviewer who falls behind, an end; and a zone, which takes no part. A stream of a day.
 */
export function ranWithInside(): Ran {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, inside: 'tools', cost: 0.4, tokens: 2000 },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 2700, varies: 0.5, costPerHour: 60, outcomes: { approved: 0.8, changed: 0.2 } },
      { id: 'merged', label: 'Merged', by: 'system' },
      { id: 'zone', label: 'Sandbox', kind: 'zone' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toReviewer', from: 'agent', to: 'reviewer' },
      { id: 'toMerged', from: 'reviewer', to: 'merged' },
    ],
    {
      tools: {
        shapes: [
          { id: 'plan', label: 'Plan', by: 'agent', workers: 1, takes: 300, varies: 0.5, cost: 0.2, tokens: 1000 },
          { id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 1200, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } },
        ],
        connectors: [{ id: 'toTool', from: 'plan', to: 'tool' }],
      },
    },
  )
  return ranOn(doc, scenario({ name: 'A day of tickets', load: 'stream', clock: { lasts: DAY } }))
}

/** A drawing in which nothing takes part in a run: one zone. */
export function nothingTakesPart(): ArchDocument {
  return factoryDoc([{ id: 'zone', label: 'Sandbox', kind: 'zone' }], [])
}
