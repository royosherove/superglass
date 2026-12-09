// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../../../extend/builtInKinds'
import { add, forgetExtensions, offer, setOn, takeOut } from '../../../extend/client'
import { forgetTaking, registerTaker } from '../../../extend/taking'
import { costsExtension } from '../../../extend/view/testing'
import { browserKey } from '../../../store/browserMemory'
import { viewRow } from '../viewList'
import { take } from './index'
import { rememberedChoices, useAdded } from './store'
import { COSTS, onTheHostsStage } from './testing'

/*
 * What a person chose in the views that were added (how a table is sorted, what is unfolded): kept in this
 * browser by the view's id, gone with the view, and read back with every value checked.
 */

onTheHostsStage()

describe('what a person chose in an added view', () => {
  it('goes with the view when it is taken out, and stays when it is switched off or changed', async () => {
    vi.useRealTimers()
    registerBuiltInKinds()
    const stopTaker = registerTaker('view', take)
    const sorted = { sorts: { 'dock.0': { by: 'waited', descending: true } }, open: {} }
    try {
      expect((await add(costsExtension())).ok).toBe(true)
      act(() => useAdded.getState().sortTable('x-costs', 'dock.0', sorted.sorts['dock.0']))
      await act(async () => {
        await setOn('x-costs', false)
      })
      expect(viewRow(COSTS)).toBeUndefined()
      expect(useAdded.getState().views['x-costs']).toEqual(sorted)
      await act(async () => {
        await setOn('x-costs', true)
        await offer({ ...costsExtension(), about: 'What each shape costs, said another way.' }, 'agent')
      })
      expect(viewRow(COSTS)?.about).toBe('What each shape costs, said another way.')
      expect(useAdded.getState().views['x-costs']).toEqual(sorted)
      await act(async () => {
        await takeOut('x-costs')
      })
      expect(viewRow(COSTS)).toBeUndefined()
      expect(useAdded.getState().views).toEqual({})
      expect(rememberedChoices()).toEqual({})
    } finally {
      stopTaker()
      forgetTaking()
      await forgetExtensions()
    }
  })

  it('is read back from the browser with every value checked: what is not a choice of this build is left out', () => {
    localStorage.setItem(
      browserKey('added'),
      JSON.stringify({
        views: {
          'x-costs': { sorts: { 'dock.0': { by: 'cost', descending: true }, 'dock.9x': { by: 'cost', descending: true }, 'panel.1': { by: 7, descending: 'yes' } }, open: { 'dock.0': ['agent', 5, '', 'agent'], evil: ['x'] } },
          costs: { sorts: { 'dock.0': { by: 'cost', descending: true } } },
          'x-empty': { sorts: {}, open: {} },
          __proto__: { sorts: { 'dock.0': { by: 'cost', descending: true } } },
        },
      }),
    )
    expect(rememberedChoices()).toEqual({ 'x-costs': { sorts: { 'dock.0': { by: 'cost', descending: true } }, open: { 'dock.0': ['agent'] } } })
    localStorage.setItem(browserKey('added'), 'not json')
    expect(rememberedChoices()).toEqual({})
  })
})
