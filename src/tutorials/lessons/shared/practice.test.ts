import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../../model/factory'
import type { RunSummary } from '../../../model/types'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { asPractice, asPracticeWithOwnScenarios } from './practice'

/* An example made a practice drawing: the one rule every lesson's `drawing` reads. */

const scenarioIds = (doc = ticketToPullRequest()): string[] => factoryOf(doc).scenarios.map((scenario) => scenario.id)

describe('an example as a practice drawing', () => {
  it('is named “Practice:” and the example’s own name', () => {
    expect(asPractice(ticketToPullRequest()).name).toBe(`Practice: ${ticketToPullRequest().name}`)
  })

  it('has an id of its own, new each time', () => {
    const ids = [ticketToPullRequest(), asPractice(ticketToPullRequest()), asPractice(ticketToPullRequest())].map((doc) => doc.id)
    expect(new Set(ids).size).toBe(3)
  })

  it('keeps the example’s scenarios under their own ids where a lesson does not ask otherwise', () => {
    expect(scenarioIds(asPractice(ticketToPullRequest()))).toEqual(scenarioIds())
  })
})

describe('a practice drawing whose scenarios have ids of their own', () => {
  it('gives every scenario an id no other drawing of the example has', () => {
    const ids = [scenarioIds(), scenarioIds(asPracticeWithOwnScenarios(ticketToPullRequest())), scenarioIds(asPracticeWithOwnScenarios(ticketToPullRequest()))].flat()
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('leaves each scenario what it was but for its id', () => {
    const own = factoryOf(asPracticeWithOwnScenarios(ticketToPullRequest())).scenarios.map(({ id: _id, ...rest }) => rest)
    expect(own).toEqual(factoryOf(ticketToPullRequest()).scenarios.map(({ id: _id, ...rest }) => rest))
  })

  it('takes a run that was kept of a scenario along to that scenario’s new id', () => {
    const example = ticketToPullRequest()
    const [, second] = scenarioIds(example)
    example.factory = { ...factoryOf(example), kept: [{ id: 'k_one', scenarioId: second } as RunSummary] }
    const doc = asPracticeWithOwnScenarios(example)
    expect(factoryOf(doc).kept[0].scenarioId).toBe(scenarioIds(doc)[1])
  })
})
