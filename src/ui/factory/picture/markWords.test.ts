import { afterEach, describe, expect, it } from 'vitest'
import { factoryDoc } from '../../../factory/engine/testkit'
import { takeRunOff, useRun } from '../../../factory/runStore'
import { madeToSayNothing } from '../../../model/testing/madeToSayNothing'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/*
 * The load of a drawing in which nothing says how work runs, as the store has it: none is worked out unasked, and
 * a view that asks for one gets it. No command turns that, and the window says nothing of it.
 */

afterEach(() => {
  takeRunOff()
  useUI.setState({ appMode: 'basic', factoryView: 'build', toasts: [] })
})

describe('the load of a drawing in which nothing says how work runs', () => {
  it('is worked out only when a view asks for one, and opening such a drawing says nothing', () => {
    useDoc.getState().setDocument(madeToSayNothing(factoryDoc([{ id: 'a' }, { id: 'b' }], [{ id: 'ab', from: 'a', to: 'b' }])))
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [] })
    expect(useUI.getState().toasts).toEqual([])
    // Unasked the store plays the lead; the ask of a view that plays the load is answered.
    useRun.setState({ part: 'load' })
    useRun.getState().wantPart('keep')
    expect(useRun.getState().part).toBe('lead')
    useRun.getState().wantPart('load')
    expect(useRun.getState().part).toBe('load')
  })
})
