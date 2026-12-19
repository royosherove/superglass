import { runFor } from '../../api/document/runs'
import { factoryGraph, openScenario, useRun } from '../../factory'
import { caseMissing, casePage } from '../../factory/case'
import type { CaseAnswer } from '../../factory/case'
import type { FactoryGraph } from '../../factory/engine'
import { coverOf } from '../../model/cover'
import { factoryOf, hasLoad } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import { scenariosListed } from '../../model/scenarioNamed'
import { tidyToday } from '../../model/today'
import type { Today } from '../../model/today'
import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { MARKED_SAYS } from './words'

/** The run the right column is read from, or the one sentence that says why there is none. */
export type Ran = { run: FactoryRun; graph: FactoryGraph } | { refused: string }

/**
 * The run of a scenario for the business case: THE RUN ON THE STAGE where it is this scenario's load (so the
 * page says, to the letter, what Simulate's card says, a what-if on the stage with it); else the scenario is
 * run as the design document runs it: its load where it has one, no what-if, its own run number. Of a drawing
 * that is marked as not meant to run nothing is worked out: `caseOf` says the sentence of the mark.
 */
export function ranFor(doc: ArchDocument, scenario: Scenario): Ran {
  if (notMeantToRun(doc)) return { refused: '' }
  const stage = useRun.getState()
  if (stage.status === 'ready' && stage.run !== null && stage.run.part === 'load' && stage.run.scenario.id === scenario.id) return { run: stage.run, graph: factoryGraph() }
  const { ran, lead, refused } = runFor(doc, scenario)
  const main = ran ?? lead
  return main ? { run: main.run, graph: main.graph } : { refused: refused ?? '' }
}

/** A drawing with today as the form has it: nothing of the file is changed. */
export function withToday(doc: ArchDocument, typed: Today): ArchDocument {
  const { today: _was, ...factory } = factoryOf(doc)
  const today = tidyToday(typed)
  return { ...doc, factory: today === undefined ? factory : { ...factory, today } }
}

/** The page of a drawing and a run, for whoever the design document is prepared for; or why there is none. */
export function caseOf(doc: ArchDocument, ran: Ran, made: string): CaseAnswer {
  // A person is told the way back as the button they have: the mark's own sentence, with its operation, is the doors'.
  const missing = notMeantToRun(doc) ? MARKED_SAYS : caseMissing(doc)
  if (missing !== null) return { missing }
  if ('refused' in ran) return { missing: ran.refused }
  return casePage(doc, ran.run, ran.graph, { made, for: coverOf(doc).for })
}

/** The scenarios a page can be made of, those whose work keeps arriving or is sent in numbers first. */
export function scenariosFor(doc: ArchDocument): Scenario[] {
  const all = scenariosListed(doc, openScenario().id)
  return [...all.filter(hasLoad), ...all.filter((scenario) => !hasLoad(scenario))]
}
