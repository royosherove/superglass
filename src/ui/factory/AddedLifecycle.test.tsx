// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, pickScenario, useRun } from '../../factory'
import { useDoc } from '../../store/docStore'
import { useUI, withView } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { add, drawStrip, FIVE, onTheShell, row, selected, settle, SomeCard, startLifecycle, undo, words } from './addedViewsTesting'
import { enteredView, holdAddedViews } from './lifecycle'
import { registerFactoryView } from './slots'
import type { FactoryViewParts } from './slots'
import { registerViewRow, replaceViewRow } from './viewList'

/*
 * A view that is added while the app runs, as the shell's lifecycle has it: it is entered and left like one of
 * the five, the shell stands when it is taken out or changed while open, a kept view waits for its row while
 * somebody holds, and its playhead moves as its row says. What the strip, the commands and the menu show of
 * such a view is AddedTabs.test.tsx.
 */

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

onTheShell()

describe('the lifecycle of an added view', () => {
  const calls: string[] = []
  const parts = (name: string, more: FactoryViewParts = {}): FactoryViewParts => ({
    Card: SomeCard,
    enter: () => void calls.push(`enter ${name}`),
    leave: () => void calls.push(`leave ${name}`),
    ...more,
  })

  beforeEach(async () => {
    calls.length = 0
    startLifecycle()
    // The first look comes after the modules of the app have loaded.
    await settle()
  })

  it('opens it and leaves it like one of the five: one enter, one leave, in that order', async () => {
    add(row('x-look', 'Look'), parts('look'))
    await settle()
    expect(calls).toEqual([])
    useUI.getState().setFactoryView('x-look')
    expect(enteredView()).toBe('x-look')
    expect(calls).toEqual(['enter look'])
    useUI.getState().setFactoryView('story')
    expect(enteredView()).toBe('story')
    expect(calls).toEqual(['enter look', 'leave look'])
  })

  it('opens Build when the row is taken back while its view is open: one leave, nothing thrown, and the kept choice says Build', async () => {
    const take = add(row('x-look', 'Look'), parts('look'))
    useUI.getState().setFactoryView('x-look')
    await settle()
    expect(localStorage.getItem('superglass.factoryView')).toBe('x-look')
    take()
    await settle()
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    expect(calls).toEqual(['enter look', 'leave look'])
    expect(localStorage.getItem('superglass.factoryView')).toBe('build')
  })

  describe('what a view left on the stage where its leave forgot it: its plates, the spotlight and the caption', () => {
    const litter = (): void => {
      useRun.getState().setCallouts('x-look', [{ id: 'one', at: { node: 'a' }, text: 'A plate of the view' }])
      useRun.getState().setSpotlight({ nodes: ['a'], edges: [] })
      useRun.getState().setCaption({ text: 'A caption of the view' })
    }
    const onStage = () => [useRun.getState().callouts.length, useRun.getState().spotlight, useRun.getState().caption]
    let take: () => void = () => {}

    beforeEach(async () => {
      take = add(row('x-look', 'Look'), parts('look', { enter: litter, leave: undefined }))
      await settle()
      useUI.getState().setFactoryView('x-look')
      expect(onStage()).toEqual([1, { nodes: ['a'], edges: [] }, { text: 'A caption of the view' }])
    })

    it('is cleared when the view is left for another', () => {
      useUI.getState().setFactoryView('story')
      expect(onStage()).toEqual([0, null, null])
    })

    it('is laid again when the view is opened again', () => {
      useUI.getState().setFactoryView('story')
      useUI.getState().setFactoryView('x-look')
      expect(onStage()[0]).toBe(1)
    })

    it('is cleared when the view is taken out while it is open', async () => {
      take()
      await settle()
      expect(useUI.getState().factoryView).toBe('build')
      expect(onStage()).toEqual([0, null, null])
    })
  })

  it('leaves Story open when a view is taken back while Story is the open one', async () => {
    const take = add(row('x-look', 'Look'), parts('look'))
    useUI.getState().setFactoryView('story')
    await settle()
    take()
    await settle()
    expect(useUI.getState().factoryView).toBe('story')
    expect(enteredView()).toBe('story')
    expect(calls).toEqual([])
  })

  it('keeps a view open that is changed while it is open: one leave of the old parts, one enter of the new, the motion the person’s, the tab where it stood', async () => {
    drawStrip()
    act(() => {
      add(row('x-look', 'Look', { motion: 'time' }), parts('look'))
      add(row('x-after', 'After'))
    })
    act(() => useUI.getState().setFactoryView('x-look'))
    await act(settle)
    expect(useRun.getState().motion).toBe('time')
    // The person steps from beat to beat.
    useRun.getState().setMotion('beats')
    calls.length = 0
    // What a host does when an agent changes the view: new parts over the old, the row replaced in place.
    await act(async () => {
      undo.push(registerFactoryView('x-look', parts('look again')))
      undo.push(replaceViewRow(row('x-look', 'Look again', { motion: 'time' })))
      await settle()
    })
    expect(calls).toEqual(['leave look', 'enter look again'])
    expect(useUI.getState().factoryView).toBe('x-look')
    expect(enteredView()).toBe('x-look')
    expect(useRun.getState().motion).toBe('beats')
    expect(words()).toEqual([...FIVE, 'Look again', 'After'])
    expect(selected()).toEqual(['Look again'])
  })

  it('sets the motion of the open view when a row that names another motion takes its row’s place, and not otherwise', async () => {
    add(row('x-look', 'Look', { motion: 'time' }), parts('look'))
    useUI.getState().setFactoryView('x-look')
    await settle()
    expect(useRun.getState().motion).toBe('time')
    // Another motion than the view was given: its playhead moves as the new row says.
    undo.push(replaceViewRow(row('x-look', 'Look again', { motion: 'beats' })))
    await settle()
    expect(useRun.getState().motion).toBe('beats')
    // The person moves in time; a row that names the motion the view was given leaves that alone.
    useRun.getState().setMotion('time')
    undo.push(replaceViewRow(row('x-look', 'Look thrice', { motion: 'beats' })))
    await settle()
    expect(useRun.getState().motion).toBe('time')
    // The row alone was replaced: the view was not left and entered again.
    expect(calls).toEqual(['enter look'])
  })

  it('starts an added view’s dock as its parts say, once, and leaves it the person’s from then on', async () => {
    add(row('x-docked', 'Docked'), parts('docked', { Dock: SomeCard, dock: { open: true, height: 200 } }))
    await settle()
    // Before the store was ever told to open the view: its dock is there, as the view said.
    expect((useUI.getState().dock as Record<string, unknown>)['x-docked']).toEqual({ open: true, height: 200 })
    useUI.getState().setFactoryView('x-docked')
    expect(useUI.getState().dock['x-docked']).toEqual({ open: true, height: 200 })
    // The person closes it; the view's parts are registered anew with the same start: closed it stays.
    useUI.getState().setDock({ open: false })
    undo.push(registerFactoryView('x-docked', parts('docked again', { Dock: SomeCard, dock: { open: true, height: 200 } })))
    await settle()
    expect(useUI.getState().dock['x-docked']).toEqual({ open: false, height: 200 })
    // The five's docks are what they were, and the browser keeps nothing of an added view's.
    expect(useUI.getState().dock).toMatchObject(useUI.getInitialState().dock)
    expect(Object.keys(JSON.parse(localStorage.getItem('superglass.dock.2') ?? '{}') as object)).toEqual([])
  })

  describe('a view with no row, when nobody holds, gives way to Build at once', () => {
    it('when the setter is told to open it, and the kept choice says Build', () => {
      useUI.getState().setFactoryView('x-nobody')
      expect(useUI.getState().factoryView).toBe('build')
      expect(enteredView()).toBe('build')
      expect(localStorage.getItem('superglass.factoryView')).toBe('build')
    })

    it('when it is laid round the setter, as an address lays it', () => {
      useUI.setState(withView('x-address'))
      expect(useUI.getState().factoryView).toBe('build')
      expect(enteredView()).toBe('build')
    })
  })

  it('does not throw for a text that is no view at all, and nothing changes', () => {
    useUI.getState().setFactoryView('story')
    expect(() => useUI.getState().setFactoryView('look' as AnyView)).not.toThrow()
    expect(useUI.getState().factoryView).toBe('story')
    expect(enteredView()).toBe('story')
  })
})

describe('a kept added view while rows may still come', () => {
  const calls: string[] = []
  let release: () => void = () => {}
  let seen: string[] = []
  let unsubscribe: () => void = () => {}

  /** As the app starts: the kept view is in the store, somebody holds, then the lifecycle looks for the first time. */
  async function startHeld(): Promise<void> {
    useUI.setState(withView('x-kept'))
    localStorage.setItem('superglass.factoryView', 'x-kept')
    seen = []
    unsubscribe = useUI.subscribe((state) => seen.push(state.factoryView))
    holdAddedViews(new Promise<void>((resolve) => (release = resolve)))
    startLifecycle()
    await settle()
  }

  beforeEach(() => {
    calls.length = 0
  })
  afterEach(async () => {
    unsubscribe()
    release()
    await settle()
  })

  it('stays the open view, and when its row comes it is entered and Build never was', async () => {
    await startHeld()
    expect(useUI.getState().factoryView).toBe('x-kept')
    expect(enteredView()).toBe('x-kept')
    undo.push(registerFactoryView('x-kept', { Card: SomeCard, enter: () => void calls.push('enter'), leave: () => void calls.push('leave') }))
    undo.push(registerViewRow(row('x-kept', 'Kept', { motion: 'time' })))
    await settle()
    release()
    await settle()
    expect(useUI.getState().factoryView).toBe('x-kept')
    expect(enteredView()).toBe('x-kept')
    expect(calls).toEqual(['enter'])
    expect(seen).not.toContain('build')
    // The row arrived for the view that was already the open one: the motion is the row's.
    expect(useRun.getState().motion).toBe('time')
    expect(localStorage.getItem('superglass.factoryView')).toBe('x-kept')
  })

  it('gives way to Build when the promise settles with no row, and the kept choice says Build', async () => {
    await startHeld()
    expect(useUI.getState().factoryView).toBe('x-kept')
    release()
    await settle()
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    expect(localStorage.getItem('superglass.factoryView')).toBe('build')
  })

  it('gives way to Build when the promise fails, too', async () => {
    useUI.setState(withView('x-kept'))
    holdAddedViews(Promise.reject(new Error('the shelf could not be read')))
    startLifecycle()
    await settle()
    expect(useUI.getState().factoryView).toBe('build')
  })
})

describe('the motion of an added view, with the real stores in the order the app starts them', () => {
  beforeEach(async () => {
    // The runtime's own listener on the store is there since its module was evaluated; the lifecycle's comes after.
    startLifecycle()
    await settle()
  })

  it('is the row’s when the view opens from Build, after the scenario in hand changes, and after its parts are registered anew', async () => {
    add(row('x-time', 'In time', { motion: 'time' }), { Card: SomeCard })
    await settle()
    expect(useRun.getState().motion).toBe('beats')
    useUI.getState().setFactoryView('x-time')
    // The runtime sets "beats" for an id it does not know on every change of view; the lifecycle sets the row's, last.
    expect(useRun.getState().motion).toBe('time')
    // Another scenario is taken in hand.
    const before = openScenario().id
    const other = useDoc.getState().addScenario({ name: 'Another day' })
    pickScenario(other, { remember: false })
    await settle()
    expect(openScenario().id).toBe(other)
    expect(openScenario().id).not.toBe(before)
    expect(useRun.getState().motion).toBe('time')
    undo.push(registerFactoryView('x-time', { Card: SomeCard, part: 'load' }))
    await settle()
    expect(useRun.getState().motion).toBe('time')
    expect(useUI.getState().factoryView).toBe('x-time')
    // And back in one of the five, the five's motion.
    useUI.getState().setFactoryView('story')
    expect(useRun.getState().motion).toBe('beats')
    useUI.getState().setFactoryView('observe')
    expect(useRun.getState().motion).toBe('time')
  })
})
