import { describe, expect, it } from 'vitest'
import { readFactory } from '../../factory/engine'
import { createDocument } from '../../model/defaults'
import { createScenario } from '../../model/factory'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import { phasesOf } from '../../model/phases'
import { phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, Scenario, ScenarioStep } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { SAVE_TITLE } from '../../ui/deliver/words'
import { documentAsks, documentRefused, DOCUMENT_WORK_AT_MOST } from './asks'
import { sending, smallFactory, telling } from './runs.testkit'

const steps = (count: number): ScenarioStep[] => Array.from({ length: count }, (_, index) => ({ id: `t${index}`, hops: [], say: `Step ${index + 1}` }))

/** The drawing with one more scenario. */
function withScenario(doc: ArchDocument, scenario: Scenario): ArchDocument {
  return telling(doc, [...(doc.factory?.scenarios ?? []), scenario])
}

describe('what one design document asks of the engine, reckoned from the drawing', () => {
  it('reckons the one piece of work of a scenario with no load, once for each time the maker works it out', () => {
    expect(documentAsks(smallFactory(createScenario()))).toBe(1)
  })

  it('adds what a load sends: the counts of its starts', () => {
    const doc = smallFactory()
    const load = createScenario({ starts: [{ at: { node: Object.keys(doc.nodes)[0] }, when: 0, count: 40 }, { at: { node: Object.keys(doc.nodes)[0] }, when: 60 }] })
    expect(documentAsks(withScenario(doc, load))).toBe(1 + 41)
  })

  it('reckons a stream by its sources: one piece of work more for each "every" of a source over the run\'s length', () => {
    const doc = smallFactory()
    const every = [...readFactory(doc).stations.values()].find((station) => station.role === 'source')?.every ?? 0
    expect(every).toBeGreaterThan(0)
    const hour = createScenario({ load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 1 } })
    expect(documentAsks(withScenario(doc, hour))).toBe(1 + Math.ceil(3600 / every))
  })

  it('takes a stream whose clock names no length as one working day of eight hours', () => {
    const doc = smallFactory()
    const every = [...readFactory(doc).stations.values()].find((station) => station.role === 'source')?.every ?? 0
    expect(documentAsks(withScenario(doc, createScenario({ load: 'stream' })))).toBe(1 + Math.ceil((8 * 3600) / every))
  })

  it('reckons each scenario once for every phase of a drawing with phases', () => {
    const doc = phasesFixture()
    const phases = phasesOf(doc).length
    expect(phases).toBe(3)
    expect(documentAsks(telling(doc, [sending(doc, 10)]))).toBe(phases * (1 + 10))
  })

  it('adds the steps of a told story: each step for the steps before it, in pieces of work', () => {
    const doc = smallFactory()
    expect(documentAsks(withScenario(doc, createScenario({ steps: steps(26) })))).toBe(1 + (26 * 26) / 13)
    expect(documentAsks(telling(phasesFixture(), [createScenario({ steps: steps(26) })]))).toBe(3 + ((26 * 26) / 13) * (3 + 1))
  })

  it('reckons the scenarios that the document tells, eight at the most', () => {
    const doc = smallFactory()
    expect(documentAsks(telling(doc, Array.from({ length: 9 }, () => sending(doc, 10))))).toBe(8 * (1 + 10))
  })

  it('reckons nothing for a drawing that the document runs nothing of: one marked as not meant to run, one where no shape takes part', () => {
    const drawn = smallFactory()
    const marked = withScenario(drawn, sending(drawn, 5000))
    expect(documentAsks(marked)).toBe(1 + 5000)
    if (marked.factory) markNotMeantToRun(marked.factory, true)
    expect(documentAsks(marked)).toBe(0)
    expect(documentAsks(telling(createDocument('Nothing drawn'), [createScenario({ starts: [{ at: { node: 'gone' }, when: 0, count: 5000 }] })]))).toBe(0)
  })
})

describe('the bound of one design document by the doors', () => {
  /** A drawing that reckons to exactly the bound: one scenario's load, and nothing else. */
  const atTheBound = (): ArchDocument => {
    const doc = smallFactory()
    return withScenario(doc, sending(doc, DOCUMENT_WORK_AT_MOST - 1))
  }

  it('refuses nothing at the bound, and one piece of work more in one sentence that says both counts and where the document is still made', () => {
    const doc = atTheBound()
    expect(documentAsks(doc)).toBe(DOCUMENT_WORK_AT_MOST)
    expect(documentRefused(doc)).toBeNull()
    const more = telling(doc, (doc.factory?.scenarios ?? []).map((scenario) => ({ ...scenario, steps: steps(1) })))
    expect(documentAsks(more)).toBe(DOCUMENT_WORK_AT_MOST + 1)
    expect(documentRefused(more)).toBe(
      'The design document of this drawing would take 20,001 pieces of work, counting what every scenario sends and the steps of its story each time the document runs it; one request works out 20,000 at the most. In the app, File > "Save the design document" makes it in the browser.',
    )
  })

  it('names the save by the title that the app\'s own command has', () => {
    const doc = atTheBound()
    const more = withScenario(doc, createScenario())
    expect(documentRefused(more)).toContain(`In the app, File > "${SAVE_TITLE}" makes it in the browser.`)
  })

  it.each(SAMPLES.map((sample) => sample.id))('makes the document of the app\'s example %s: it is reckoned under the bound', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`no example ${id}`)
    expect(documentRefused(doc)).toBeNull()
  })
})
