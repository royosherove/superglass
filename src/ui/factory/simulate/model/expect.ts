import type { FactoryGraph } from '../../../../factory/engine'
import { sayAnswer, sayExpectation } from '../../../../factory/findings'
import type { FactoryRun } from '../../../../model/types'

/**
 * The scenario's expectations with the answers of a run (docs/design/ai-factory-spec.md, 10.4 "What this scenario should reach" and
 * 10.9): what the tab lists and what the results as text say. Nothing is measured here: the answers are the
 * run's own (`run.checks`), and the words are the findings' (`sayExpectation`, `sayAnswer`), so the tab, the
 * text and the finding about an expectation that is not met say one thing. Pure: no React, no store.
 */

export interface Expectation {
  /** True: the run met it. False: it did not. Null: it cannot be said of this run. */
  met: boolean | null
  /** What is expected: "Lead time of the slow ones under 5 days". */
  say: string
  /** What the run answered: "2.9 days"; "cannot be said: nothing finished". */
  answer: string
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Every expectation of the scenario the run was made with, in the scenario's order, each with the run's answer. */
export function expectations(run: FactoryRun, graph: FactoryGraph): Expectation[] {
  return (run.checks ?? []).map((entry) => ({
    met: entry.passed,
    // A row of a list begins with a capital, also where the scenario's own sentence does not.
    say: upperFirst(sayExpectation(entry.check, graph)),
    answer: sayAnswer(entry, run, graph),
  }))
}
