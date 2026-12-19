// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget } from '../../model/testing/sankeys'
import type { ID, SankeyHand } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { HEIGHT_STEP, MIN_HEIGHT } from '../arrange'
import { endBurst } from '../burst'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, select } from './testkit'

/**
 * The two commands that make a shape taller and shorter, run on bars of a Sankey: the budget of the model's
 * tests in the store, with its bar "Rent" made 70 tall by hand before each row.
 */
vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const TALL = 70

const store = () => useDoc.getState()
const height = (id: ID): number => doc().nodes[id].size.height
const hand = (): Record<ID, SankeyHand> | undefined => doc().sankeys!.sk1.hand

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp(budget())
  endBurst()
  store().apply((draft) => void (draft.nodes.Rent.size.height = TALL), { byHand: true })
})

describe('the keys that make a shape taller and shorter, pressed on a picked bar of a Sankey', () => {
  it('make the bar a step taller or shorter by hand, as its handle does: the record says the height, and a burst of presses is one step of Undo', () => {
    select(['Rent'])
    const before = doc()
    runCommand('arrange.taller')
    runCommand('arrange.taller')
    const twice = TALL + 2 * HEIGHT_STEP
    expect(height('Rent')).toBe(twice)
    expect(hand()).toEqual({ Rent: { height: twice } })
    // The step that made it 70 tall is one, the burst of two presses the other.
    expect(store().past).toHaveLength(2)
    store().undo()
    expect(doc()).toBe(before)
  })

  it('hold at the least height of a shape', () => {
    select(['Rent'])
    for (let press = 0; press * HEIGHT_STEP < TALL; press++) runCommand('arrange.shorter')
    expect(height('Rent')).toBe(MIN_HEIGHT)
    expect(hand()).toEqual({ Rent: { height: MIN_HEIGHT } })
  })

  it('make two bars that are picked together taller by the same step, each by hand', () => {
    select(['Rent', 'Food'])
    runCommand('arrange.taller')
    expect(hand()).toEqual({ Rent: { height: TALL + HEIGHT_STEP }, Food: { height: SANKEY_PICTURE.barHeight + HEIGHT_STEP } })
    expect([height('Rent'), height('Food')]).toEqual([TALL + HEIGHT_STEP, SANKEY_PICTURE.barHeight + HEIGHT_STEP])
  })
})
