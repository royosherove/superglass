import { runFor } from '../../api/document/runs'
import { factoryOf, scenariosOf } from '../../model/factory'
import type { Today } from '../../model/today'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { loadSample } from '../../samples'
import type { FactoryGraph } from '../engine'
import { casePage } from './page'
import type { CasePage } from './page'

/** What the tests of the business case share: an example with today given, its run as the doors run it, and its page. */

export const MADE = '2026-11-27T08:00:00.000Z'

/** The numbers of the brief's picture: 9 days, 3 a day, $410, 6 h, as the delivery lead gave them. */
export const NORTHWIND: Today = { leadTime: 9 * 86_400, perDay: 3, costPerDone: 410, peopleTime: 6 * 3600, from: 'the delivery lead of Northwind, 26 November' }

/** An example with today given; `null`: with none. */
export function example(id: string, today: Today | null = NORTHWIND): ArchDocument {
  const doc = structuredClone(loadSample(id)) as ArchDocument
  const factory = factoryOf(doc)
  doc.factory = today === null ? factory : { ...factory, today }
  return doc
}

/** The run of a scenario's load (its one piece of work where it has no load), as the design document runs it. */
export function ranOf(doc: ArchDocument, scenarioName?: string): { run: FactoryRun; graph: FactoryGraph } {
  const scenarios = scenariosOf(doc)
  const scenario = scenarioName === undefined ? scenarios[0] : scenarios.find((one) => one.name === scenarioName)
  if (!scenario) throw new Error(`no scenario ${scenarioName}`)
  const { ran, lead, refused } = runFor(doc, scenario)
  const main = ran ?? lead
  if (!main) throw new Error(refused ?? 'no run')
  return { run: main.run, graph: main.graph }
}

/** The page of a drawing; it throws where there is none. */
export function pageOf(doc: ArchDocument, scenarioName?: string, forWhom?: string): CasePage {
  const { run, graph } = ranOf(doc, scenarioName)
  const answer = casePage(doc, run, graph, { made: MADE, for: forWhom })
  if ('missing' in answer) throw new Error(answer.missing)
  return answer.page
}
