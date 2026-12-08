import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory } from '../engine'
import { luckChoices, luckFor } from './choose'
import { summaryOf } from './one'
import { namerOf, sayStanding } from './say'
import { tallyOf } from './tally'
import { LUCKS } from './types'

/**
 * The lucks to choose from on the examples as they ship: the rows of the chooser
 * on three loads, runs 1 to 40, with the scenario's own luck on the stage. The counts themselves are pinned in
 * `shipped.test.ts`; this file pins what a row says of the luck it names. **Whoever moves an example or a rule
 * of the engine on purpose may re-pin `ROWS` from this file's own printed rows**, and says so
 * where the change is described.
 */

const ROWS: Array<{ sample: string; scenario: string; standing: string; rows: string[] }> = [
  {
    sample: 'agent-platform-2027',
    scenario: 'Month-end close',
    standing: 'Run 1: better than 30 of the 40 runs, by how long the run takes (3.3 days).',
    rows: ['The worst: run 19, all 40 done in 7.1 days', 'The typical one: run 40, all 40 done in 4.1 days', 'The best: run 18, all 40 done in 3.1 days', 'The next: run 2', "The scenario's own: run 1"],
  },
  {
    sample: 'agent-platform-2027',
    scenario: 'Every email, then in batches',
    standing: 'Run 1: better than 26 of the 40 runs, by the slow lead time (1.3 h).',
    rows: ['The worst: run 20, falls behind at Inbox, 1 of 36 done', 'The typical one: run 24, keeps up, 11 of 24 done', 'The best: run 32, keeps up, 3 of 31 done', 'The next: run 2', "The scenario's own: run 1"],
  },
  {
    sample: 'line-to-finish',
    scenario: 'A working day',
    standing: 'Run 1: better than 17 of the 40 runs, by the slow lead time (4.2 h).',
    // The worst is the one luck on which most of the work fails: the 16 that fall behind have their row.
    rows: ['The worst: run 37, most of the work fails, 7 of 16 done', 'The typical one: run 21, keeps up, 11 of 17 done', 'The best: run 2, keeps up, 5 of 13 done', 'One of the 16: run 4, falls behind at Reviewer, 12 of 22 done', 'The next: run 2', "The scenario's own: run 1"],
  },
]

describe('the lucks to choose from on the shipped examples', () => {
  it.each(ROWS)('$sample, "$scenario"', (pin) => {
    const doc = loadSample(pin.sample, CLASSIC_THEME) as ArchDocument
    const scenario = scenariosOf(doc).find((one) => one.name === pin.scenario)
    if (!scenario) throw new Error(`${pin.sample} has no scenario "${pin.scenario}"`)
    const graph = readFactory(doc)
    const own = scenario.clock.seed
    const tally = tallyOf(Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, scenario, { seed: own + index })), scenario)
    const rows = luckChoices(tally, own, own, namerOf(graph))
    const now = { sample: pin.sample, scenario: pin.scenario, standing: sayStanding(tally, own), rows: rows.map((row) => row.say) }
    // Said when it differs: the line to paste into the table, by whoever moved the example or the rule on purpose.
    expect(now, `choose.shipped.test.ts, the engine gives now:\n  ${JSON.stringify(now)},\n`).toEqual(pin)
    // The first three rows are the lucks the three words name, and each word's luck is the one its command shows.
    expect(rows.slice(0, 3).map((row) => row.seed)).toEqual([luckFor(tally, 'worst', own), luckFor(tally, 'typical', own), luckFor(tally, 'best', own)])
    expect(rows.filter((row) => row.onStage).map((row) => row.id)).toEqual(['own'])
    // One named number in every row, never a share and never "better".
    for (const row of rows) expect(row.say, row.id).not.toMatch(/%|\d\/\d|better|worse/)
  }, 120_000)
})
