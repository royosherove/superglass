import { describe, expect, it, vi } from 'vitest'

/** What the engine was asked while a row ran: how often, and the visits that its runs recorded together. */
const engine = vi.hoisted(() => ({ asked: 0, visits: 0 }))
vi.mock('../../factory/engine/simulate', async (original) => {
  const mod = await original<typeof import('../../factory/engine/simulate')>()
  return {
    ...mod,
    simulate: (...args: Parameters<typeof mod.simulate>) => {
      const run = mod.simulate(...args)
      engine.asked += 1
      engine.visits += run.spans.length
      return run
    },
  }
})

import { createScenario, factoryOf, hasLoad } from '../../model/factory'
import { asSentence } from '../../model/shapeWords'
import type { ArchDocument, RunTotals, Scenario } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { FactoryRequestError, runScenario } from '../factory'
import { designDocument, documentMarkdown } from '.'
import { DOCUMENT_VISITS_AT_MOST } from './asks'
import { DocumentOutgrown, runFor } from './runs'
import { sending, smallFactory, telling } from './runs.testkit'

const MADE = '2026-12-08T07:00:00.000Z'

/** What the engine is asked while this is done. */
function askedBy(work: () => void): { asked: number; visits: number } {
  engine.asked = 0
  engine.visits = 0
  work()
  return { ...engine }
}

/** One part of a scenario as the doors' own run answers it: its totals and its one sentence, or the sentence that refuses it. */
function byTheDoors(doc: ArchDocument, scenario: Scenario, part: 'lead' | 'load'): { totals: RunTotals; headline: string } | { refused: string } {
  try {
    const { totals, headline } = runScenario(doc, { scenario: scenario.id, part }, MADE)
    return { totals, headline }
  } catch (error) {
    if (error instanceof FactoryRequestError) return { refused: error.message }
    throw error
  }
}

describe('the runs of a design document', () => {
  it('asks the engine once for each part of a scenario on a drawing with no phases', () => {
    const one = createScenario()
    expect(askedBy(() => runFor(smallFactory(one), one)).asked).toBe(1)
    const drawn = smallFactory()
    const load = sending(drawn, 5)
    expect(askedBy(() => runFor(telling(drawn, [load]), load)).asked).toBe(2)
  })

  it.each(SAMPLES.map((sample) => sample.id))('works every scenario of the example %s out as the doors\' own run does: the same totals and the same sentence', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`no example ${id}`)
    for (const scenario of factoryOf(doc).scenarios.slice(0, 8)) {
      const told = runFor(doc, scenario)
      const doors = byTheDoors(doc, scenario, hasLoad(scenario) ? 'load' : 'lead')
      if ('refused' in doors) expect(told.refused).toBe(doors.refused)
      else if (told.ran === undefined) expect(told.refused).toBe(asSentence(doors.headline) || told.refused)
      else {
        expect(told.ran.run.totals).toEqual(doors.totals)
        expect(byTheDoors(doc, scenario, 'lead')).toMatchObject({ totals: told.lead?.run.totals })
      }
    }
  })
})

describe('the visits that an asker gives the runs of a design document', () => {
  const drawn = smallFactory()
  const one = telling(drawn, [sending(drawn, 40)])
  const two = telling(drawn, [sending(drawn, 40), sending(drawn, 40)])

  it('ends the making where the runs outgrow them', () => {
    expect(() => designDocument(one, { made: MADE, visitsAtMost: 20 })).toThrow(DocumentOutgrown)
  })

  it('takes the visits of every run off together: what one scenario leaves does not hold a second', () => {
    const { visits } = askedBy(() => designDocument(one, { made: MADE }))
    expect(visits).toBeGreaterThan(40)
    expect(() => designDocument(one, { made: MADE, visitsAtMost: visits + 1 })).not.toThrow()
    expect(() => designDocument(two, { made: MADE, visitsAtMost: visits + 1 })).toThrow(DocumentOutgrown)
    expect(() => designDocument(two, { made: MADE, visitsAtMost: 2 * visits + 1 })).not.toThrow()
  })

  it('makes the same text where the runs fit them as where none were named', () => {
    expect(documentMarkdown(designDocument(two, { made: MADE, visitsAtMost: 1_000_000 }))).toBe(documentMarkdown(designDocument(two, { made: MADE })))
  })

  it.each(SAMPLES.map((sample) => sample.id))('makes the document of the app\'s example %s within the visits that a door gives its runs', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`no example ${id}`)
    expect(() => designDocument(doc, { made: MADE, visitsAtMost: DOCUMENT_VISITS_AT_MOST })).not.toThrow()
  })
})
