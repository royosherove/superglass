// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../../../extend/builtInKinds'
import { accept, forgetExtensions, offer, takeOut } from '../../../extend/client'
import { forgetTaking, lazyTaker, previewOf, registerTaker, takenIds } from '../../../extend/taking'
import { costsExtension } from '../../../extend/view/testing'
import { useRun } from '../../../factory'
import { useUI } from '../../../store/uiStore'
import { useLooks } from '../../extend/look'
import { factoryViewParts } from '../slots'
import { allViews, viewRow } from '../viewList'
import { entryIds } from './entries'
import { preview, take } from './index'
import { isLooking } from './look'
import { COSTS, costs, draw, host, onTheHostsStage, stage, words } from './testing'

/*
 * "Look first" of a described view, on the real registries and the real stores: the view is taken in for the
 * look and opened under its band, and is given back when the look ends without it being added.
 */

onTheHostsStage()

describe('"Look first"', () => {
  it('opens the view under the band "Not added yet"; "Not now" gives it back and opens the view that was open', () => {
    stage()
    act(() => useUI.getState().setFactoryView('simulate'))
    const before = allViews().map((row) => row.view)
    act(() => void preview(costs(undefined, { accepted: false })))
    expect(useUI.getState().factoryView).toBe(COSTS)
    expect(isLooking('x-costs')).toBe(true)
    draw('Card')
    const band = host.querySelector('[data-testid="added-look-band"]')
    expect(words(band?.querySelector('.added-band__words'))).toBe('Not added yet')
    expect([...(band?.querySelectorAll('button') ?? [])].map(words)).toEqual(['Not now', 'Add to my app'])
    act(() => [...band!.querySelectorAll('button')].find((button) => words(button) === 'Not now')?.click())
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(allViews().map((row) => row.view)).toEqual(before)
    expect(isLooking('x-costs')).toBe(false)
    expect(entryIds()).toEqual([])
  })

  it('is over when the person goes to another view themselves: the view was never added, and is given back', () => {
    stage()
    const before = allViews().map((row) => row.view)
    act(() => void preview(costs(undefined, { accepted: false })))
    const parts = factoryViewParts(COSTS)
    // Changed in place while it is looked at (left and entered again, nobody went away): the look goes on.
    act(() => {
      parts.leave?.()
      parts.enter?.()
      vi.advanceTimersByTime(10)
    })
    expect(isLooking('x-costs')).toBe(true)
    // The person opens Story: the shell leaves the view.
    act(() => {
      useUI.getState().setFactoryView('story')
      parts.leave?.()
      vi.advanceTimersByTime(10)
    })
    expect(isLooking('x-costs')).toBe(false)
    expect(allViews().map((row) => row.view)).toEqual(before)
    expect(useUI.getState().factoryView).toBe('story')
    expect(useRun.getState().callouts.filter((callout) => callout.owner === 'x-costs')).toEqual([])
  })

  it('tells the page while it is on and when it is over, however it ends, so that the card that offers the view steps back meanwhile', () => {
    stage()
    const answering = (): readonly string[] => useLooks.getState().answering
    const look = (): (() => void) => {
      let end: ReturnType<typeof preview> | undefined
      act(() => {
        end = preview(costs(undefined, { accepted: false }))
      })
      if (typeof end !== 'function') throw new Error('The look of a view begins at once')
      return end
    }
    expect(answering()).toEqual([])
    // Ended by "Not now" on the band.
    look()
    expect(answering()).toEqual(['x-costs'])
    draw('Card')
    act(() => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="added-look-band"] button')].find((button) => words(button) === 'Not now')?.click())
    expect(answering()).toEqual([])
    // Ended by the person, who goes to another view.
    look()
    expect(answering()).toEqual(['x-costs'])
    const parts = factoryViewParts(COSTS)
    act(() => {
      useUI.getState().setFactoryView('story')
      parts.leave?.()
      vi.advanceTimersByTime(10)
    })
    expect(answering()).toEqual([])
    // Ended by the page, with what the look handed it.
    const end = look()
    expect(answering()).toEqual(['x-costs'])
    act(() => end())
    expect(answering()).toEqual([])
    expect(isLooking('x-costs')).toBe(false)
  })

  it('is what the kind gives for a look, and a view that is added while it is looked at stays where it is, without its band', async () => {
    vi.useRealTimers()
    registerBuiltInKinds()
    const stopTaker = registerTaker('view', take)
    try {
      const offered = await offer(costsExtension(), 'agent')
      expect(offered.ok).toBe(true)
      expect(viewRow(COSTS)).toBeUndefined()
      act(() => void preview(costs(undefined, { accepted: false })))
      expect(useUI.getState().factoryView).toBe(COSTS)
      draw('Card')
      expect(host.querySelector('[data-testid="added-look-band"]')).not.toBeNull()
      expect(useLooks.getState().answering).toEqual(['x-costs'])
      // "Add to my app": the kind's taker is asked for the id that is being looked at.
      await act(async () => {
        await accept('x-costs')
      })
      expect(takenIds()).toEqual(['x-costs'])
      expect(isLooking('x-costs')).toBe(false)
      expect(useLooks.getState().answering).toEqual([])
      expect(useUI.getState().factoryView).toBe(COSTS)
      draw('Card')
      expect(host.querySelector('[data-testid="added-look-band"]')).toBeNull()
      await act(async () => {
        await takeOut('x-costs')
      })
      expect(viewRow(COSTS)).toBeUndefined()
      // Loaded late, as the app loads it (src/extend/start.ts), the folder gives the kind its taker AND its look.
      stopTaker()
      const stopLazy = lazyTaker('view', () => import('./index'))
      expect(await previewOf('view')).toBe(preview)
      stopLazy()
    } finally {
      stopTaker()
      forgetTaking()
      await forgetExtensions()
    }
  })
})
