import { describe, expect, it } from 'vitest'
import { readFactory, simulate, summarize } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import type { RunState } from '../../factory'
import type { FactoryRun } from '../../model/types'
import { besideOnStage, whyNoFigure } from './besideOnStage'
import { scorecard } from './simulate/model/score'

const NOW = '2026-01-01T00:00:00.000Z'
const doc = factoryDoc(
  [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 3 }, { id: 'end' }],
  [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
)
const hours = scenario({ id: 'hours', name: 'Two hours', load: 'stream', clock: { lasts: 7200 } })
const graph = readFactory(doc)
const whole = simulate(graph, hours, { part: 'load' })
/** The same run ended at a small count of pieces of work: it ended too big. */
const cut = simulate(graph, hours, { part: 'load', limits: { items: 300 } })

type Comparing = NonNullable<RunState['comparing']>
const kept = (run: FactoryRun, name: string): Comparing => ({ what: 'kept', name, summary: summarize(run, name, NOW), run: null })
const worked = (run: FactoryRun, name: string): Comparing => ({ what: 'whatIf', whatIf: 'more', name, summary: summarize(run, name, NOW), run })

const KEPT_ITEMS = 'The kept run stopped at its limit of 400,000 pieces of work and calls.'
const BESIDE_ITEMS = 'The run it would be set beside stopped at its limit of 400,000 pieces of work and calls.'
const THIS_ITEMS = 'This run stopped at its limit of 400,000 pieces of work and calls.'

/** The words of a card of `whole` with what `comparing` sets beside it. */
function cardWith(run: FactoryRun, comparing: Comparing) {
  return scorecard({ run, graph, scenario: hours, whatIf: null, problems: [], ...besideOnStage(run, comparing) })
}

describe('what a card sets beside the run on the stage', () => {
  it('is what the other run came to where both are whole: every row says what it was', () => {
    for (const comparing of [kept(whole, 'Before'), worked(whole, 'More at a')]) {
      const beside = besideOnStage(whole, comparing)
      expect(beside.apart).toBeNull()
      expect(beside.compared?.name).toBe(comparing.name)
      expect(cardWith(whole, comparing).rows.some((row) => row.was !== undefined)).toBe(true)
    }
  })

  it.each<[string, FactoryRun, Comparing, string]>([
    ['a kept run that ended too big', whole, kept(cut, 'Early'), KEPT_ITEMS],
    ['a kept run that was worked out again and ended too big', whole, { ...kept(cut, 'Early'), run: cut }, KEPT_ITEMS],
    ['a run worked out beside it that ended too big', whole, worked(cut, 'More at a'), BESIDE_ITEMS],
    ['the run itself ended too big', cut, kept(whole, 'Before'), THIS_ITEMS],
    ['the run itself ended too big, beside one worked out', cut, worked(whole, 'More at a'), THIS_ITEMS],
  ])('is nothing where %s: no row says what it was or which is better, and the card says why in the place of what changed', (_name, run, comparing, why) => {
    expect(besideOnStage(run, comparing)).toEqual({ compared: null, apart: why })
    const card = cardWith(run, comparing)
    expect(card.rows.filter((row) => row.was !== undefined || row.better !== undefined)).toEqual([])
    expect(card.changed).toBe(why)
  })

  it('says of a run known by what is kept of it what it outgrew, and nothing of one that outgrew nothing', () => {
    expect(whyNoFigure('items', 'kept')).toBe(KEPT_ITEMS)
    expect(whyNoFigure(undefined, 'kept')).toBeNull()
  })

  it('is nothing, and nothing is said, where no run is compared or none is on the stage', () => {
    expect(besideOnStage(whole, null)).toEqual({ compared: null, apart: null })
    expect(besideOnStage(null, kept(cut, 'Early'))).toEqual({ compared: null, apart: null })
  })
})
