// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { loopLogicOf } from '../../model/loopLogic'
import type { EdgeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { enter, offered } from '../palette/tableStates'
import { listed } from '../palette/testkit'
import { registerEveryCommand } from './everyCommand'

/*
 * "logic" and Return with a loop selected, over the real registry: the first row of the list is the kind that a run
 * goes round, and Return lays it. The table of first rows (../palette/firstRows.ts) holds the order in AI factory;
 * this file holds what Return then does, and the list of a plain diagram in the classic UI, which has no state of the
 * table with a loop selected.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

/** The loop of the table's state: on the example's first shape, selected. */
const loop = (): EdgeItem => useDoc.getState().doc.edges[useUI.getState().selection.edgeIds[0]]
const found = (typed: string): string[] => listed(offered(), typed).map((row) => row.command.id)

describe('“logic” and Return with a loop selected', () => {
  it('lays the kind that runs: “Logic: while … is true” leads, “Logic: calls itself” stands right under it, and Return makes the loop a hand-off that a run goes round, in one undo step', () => {
    enter('L1')
    expect(loopLogicOf(loop())).toBeUndefined()
    const [first] = listed(offered(), 'logic')
    // Behind the three: the shape of Azure whose name holds the word.
    expect(found('logic')).toEqual(['loop.while', 'loop.recursive', 'loop.none', 'insert.concept.azure-logic-apps'])
    expect(first.enabled).toBe(true)
    const steps = useDoc.getState().past.length
    void first.command.run()
    expect(loop()).toMatchObject({ logic: 'while', factory: { role: 'flow' } })
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('lists the three by their titles where the typing says a kind: “logic c” leads with “Calls itself”, “logic n” with “Nothing said”, “logic w” with “While … is true”', () => {
    enter('L1')
    expect(found('logic c')[0]).toBe('loop.recursive')
    expect(found('logic n')[0]).toBe('loop.none')
    expect(found('logic w')[0]).toBe('loop.while')
  })

  it('still finds the three by “loop”, the word they had: right under the three shapes with that word in their names', () => {
    enter('L1')
    expect(found('loop').slice(3, 6)).toEqual(['loop.while', 'loop.recursive', 'loop.none'])
  })

  it('lists the three as it did on a plain diagram of the classic UI, where nothing runs: “Calls itself”, “Nothing said”, “While … is true”', () => {
    enter('L1')
    useUI.getState().setAppMode('basic')
    expect(found('logic')).toEqual(['loop.recursive', 'loop.none', 'loop.while', 'insert.concept.azure-logic-apps'])
  })
})
