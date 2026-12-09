// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useRun } from '../../factory'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { enteredView, startViewLifecycle, syncViewLifecycle, viewLoadEnded } from './lifecycle'
import { registerFactoryView } from './slots'
import { ViewTabs } from './ViewTabs'
import { FACTORY_VIEW_INFO, viewHasTab, viewMotion, viewsSentence, viewsWithTab } from './views'
import { waitForCard } from './viewsTestkit'

/*
 * The fifth view, Bottleneck, as the shell has it (ai-factory-toc.md, T3.1): it is in
 * the first paint, as the four are. The strip shows five tabs before any view's folder has loaded, the welcome
 * card names five views from its first frame (its sentence on the card itself is held in ./Welcome.test.tsx),
 * and a page that opens in Bottleneck has its tab selected at once.
 *
 * What T9.8, item 4 built for the time the view had no card stays, for a view that says `needsCard`: such a
 * view has a tab from the moment it has registered a card, and until then whoever asks for it gets Build. No
 * view of the table says it any more, so the second half of this file makes the fifth view wait itself
 * (./viewsTestkit.ts). What the registry makes of it is held in src/commands/defs/factory.fifth.test.ts.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SomeCard = () => null
const FOUR = ['build', 'story', 'simulate', 'observe']

let host: HTMLDivElement
let root: Root
let undo: Array<() => void> = []
let stop: () => void = () => {}

const tabs = () => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) => tab.textContent)
/** The view registers what the foundation's folder registers: what it plays, and no card. */
const withoutCard = () => undo.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true }))

beforeEach(() => {
  undo = []
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stop()
  stop = () => {}
  for (const take of undo.splice(0)) take()
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

describe('the table of views', () => {
  it('has Bottleneck last, with its name, its tooltip and its command, moving in time', () => {
    expect(FACTORY_VIEWS).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
    expect(FACTORY_VIEW_INFO.bottleneck).toMatchObject({
      view: 'bottleneck',
      name: 'Bottleneck',
      about: 'Bottleneck: find what holds the factory back, and work the theory of constraints on it, five things in order',
      command: 'factory.view.bottleneck',
    })
    expect(viewMotion('bottleneck')).toBe('time')
    // The five are always there: none of them waits for a card.
    for (const view of FACTORY_VIEWS) expect(FACTORY_VIEW_INFO[view].needsCard, view).toBeUndefined()
  })

  it('counts every view as on the strip from the start: with nothing registered, with no card, and when a card is taken back', () => {
    expect(viewsWithTab()).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
    for (const view of FACTORY_VIEWS) expect(viewHasTab(view), view).toBe(true)
    withoutCard()
    expect(viewsWithTab()).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
    const takeBack = registerFactoryView('bottleneck', { Card: SomeCard })
    expect(viewsWithTab()).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
    takeBack()
    expect(viewHasTab('bottleneck')).toBe(true)
    expect(viewsWithTab()).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
  })

  it('counts a view that waits for its card as on the strip from the moment it has registered one, and no longer when it is taken back', () => {
    undo.push(waitForCard('bottleneck'))
    expect(viewsWithTab()).toEqual([...FOUR, 'movie', 'phases'])
    withoutCard()
    expect(viewHasTab('bottleneck')).toBe(false)
    expect(viewsWithTab()).toEqual([...FOUR, 'movie', 'phases'])
    const takeBack = registerFactoryView('bottleneck', { Card: SomeCard })
    expect(viewHasTab('bottleneck')).toBe(true)
    expect(viewsWithTab()).toEqual([...FOUR, 'bottleneck', 'movie', 'phases'])
    takeBack()
    expect(viewsWithTab()).toEqual([...FOUR, 'movie', 'phases'])
    // A view that is always there needs nothing registered.
    for (const view of FOUR) expect(viewHasTab(view as 'build'), view).toBe(true)
  })

  it('says the welcome card’s sentence for the views that are on the strip', () => {
    expect(viewsSentence(['build', 'story', 'simulate', 'observe'])).toBe('Four views of this diagram: Build, Story, Simulate, Observe. Shift+1 to Shift+4 move between them.')
    expect(viewsSentence(FACTORY_VIEWS)).toBe(
      'Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views.',
    )
  })
})

describe('the strip', () => {
  const selected = () => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].filter((tab) => tab.getAttribute('aria-selected') === 'true').map((tab) => tab.textContent)

  it('draws five tabs in its first paint, before any view has registered anything', () => {
    act(() => root.render(<ViewTabs />))
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
    expect(selected()).toEqual(['Build'])
    // What the fifth view registers, and takes back, changes nothing on the strip.
    let takeBack = () => {}
    act(() => {
      takeBack = registerFactoryView('bottleneck', { Card: SomeCard })
    })
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
    act(() => takeBack())
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
  })

  it('has the fifth tab selected in the first paint of a page that opens in Bottleneck', () => {
    useUI.setState({ factoryView: 'bottleneck' })
    act(() => root.render(<ViewTabs />))
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
    expect(selected()).toEqual(['Bottleneck'])
  })

  it('for a view that waits for its card: four tabs until it has one, then five, and four again when the card is taken back', () => {
    undo.push(waitForCard('bottleneck'))
    withoutCard()
    act(() => root.render(<ViewTabs />))
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Movie', 'Phases'])
    let takeBack = () => {}
    act(() => {
      takeBack = registerFactoryView('bottleneck', { Card: SomeCard })
    })
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases'])
    act(() => takeBack())
    expect(tabs()).toEqual(['Build', 'Story', 'Simulate', 'Observe', 'Movie', 'Phases'])
  })
})

describe('asking for the fifth view', () => {
  beforeEach(async () => {
    stop = startViewLifecycle()
    // The first look comes after the modules of the app have loaded.
    await Promise.resolve()
  })

  it('opens it with nothing registered yet, as any view whose folder is on its way: the address, the store, what this browser kept', async () => {
    // Set past the setter, as the address does when the page loads (src/app/boot.ts).
    useUI.setState({ factoryView: 'bottleneck' })
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(useRun.getState().motion).toBe('time')
    // Its folder arrives: it is entered once, and stays the open view.
    const calls: string[] = []
    undo.push(registerFactoryView('bottleneck', { part: 'load', Card: SomeCard, enter: () => calls.push('enter'), leave: () => calls.push('leave') }))
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(calls).toEqual(['enter'])
    viewLoadEnded('bottleneck')
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(calls).toEqual(['enter'])
    // From another view, by the store: the same.
    useUI.getState().setFactoryView('story')
    useUI.getState().setFactoryView('bottleneck')
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
  })

  it('stays open when it registers with no card, when its card is taken back and when its folder failed to load, as one of the four does', async () => {
    useUI.getState().setFactoryView('bottleneck')
    withoutCard()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    const takeBack = registerFactoryView('bottleneck', { part: 'load', Card: SomeCard })
    await Promise.resolve()
    takeBack()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('bottleneck')
    // Its folder has ended loading: nothing more is to come, and the view stays, with its tab.
    viewLoadEnded('bottleneck')
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(localStorage.getItem('superglass.factoryView')).toBe('bottleneck')
  })
})

describe('asking for a view that waits for its card (T9.8, item 4; the test makes the fifth view wait)', () => {
  beforeEach(async () => {
    undo.push(waitForCard('bottleneck'))
    stop = startViewLifecycle()
    // The first look comes after the modules of the app have loaded.
    await Promise.resolve()
  })

  it('opens Build while the view has registered no card, whoever asks: the store, the address, the agent', () => {
    withoutCard()
    useUI.getState().setFactoryView('story')
    useUI.getState().setFactoryView('bottleneck')
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    // Set past the setter, as the address does when the page loads (src/app/boot.ts).
    useUI.setState({ factoryView: 'bottleneck' })
    expect(useUI.getState().factoryView).toBe('build')
    // And looked at with no listener: the look itself puts Build there.
    stop()
    stop = () => {}
    useUI.setState({ factoryView: 'bottleneck' })
    syncViewLifecycle()
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('waits while the view’s folder is still loading, and opens Build when it registers with no card', async () => {
    useUI.setState({ factoryView: 'bottleneck' })
    // Nothing registered yet: it has not said, like any view whose module is on its way.
    expect(useUI.getState().factoryView).toBe('bottleneck')
    withoutCard()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    expect(useRun.getState().motion).toBe('beats')
  })

  it('opens it once it has a card: in time, entered like any view', async () => {
    const calls: string[] = []
    undo.push(registerFactoryView('bottleneck', { part: 'load', Card: SomeCard, enter: () => calls.push('enter'), leave: () => calls.push('leave') }))
    await Promise.resolve()
    useUI.getState().setFactoryView('bottleneck')
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(calls).toEqual(['enter'])
    expect(useRun.getState().motion).toBe('time')
    useUI.getState().setFactoryView('build')
    expect(calls).toEqual(['enter', 'leave'])
  })

  it('goes back to Build when the card of the open view is taken back, whatever it registers then', async () => {
    const calls: string[] = []
    const takeBack = registerFactoryView('bottleneck', { part: 'load', Card: SomeCard, leave: () => calls.push('leave') })
    await Promise.resolve()
    useUI.getState().setFactoryView('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    // Taken back whole: nothing is registered any more, and the view was open with a card.
    takeBack()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    expect(calls).toEqual(['leave'])
    expect(useRun.getState().motion).toBe('beats')
  })

  it('opens Build once the view’s folder has ended loading with nothing registered: it failed to load', () => {
    useUI.getState().setFactoryView('bottleneck')
    // Still loading: it has not said, and what this browser keeps is what was asked for.
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(localStorage.getItem('superglass.factoryView')).toBe('bottleneck')
    viewLoadEnded('bottleneck')
    expect(useUI.getState().factoryView).toBe('build')
    expect(enteredView()).toBe('build')
    expect(useRun.getState().motion).toBe('beats')
    // The next start of this browser opens Build too.
    expect(localStorage.getItem('superglass.factoryView')).toBe('build')
    // And from then on whoever asks gets Build: the store, the address.
    useUI.getState().setFactoryView('story')
    useUI.getState().setFactoryView('bottleneck')
    expect(useUI.getState().factoryView).toBe('build')
    useUI.setState({ factoryView: 'bottleneck' })
    expect(useUI.getState().factoryView).toBe('build')
    // Told twice, nothing more happens.
    viewLoadEnded('bottleneck')
    expect(enteredView()).toBe('build')
  })

  it('leaves the view open when its folder has ended loading and it has its card, and never moves one of the four', async () => {
    const calls: string[] = []
    undo.push(registerFactoryView('bottleneck', { part: 'load', Card: SomeCard, enter: () => calls.push('enter'), leave: () => calls.push('leave') }))
    await Promise.resolve()
    useUI.getState().setFactoryView('bottleneck')
    viewLoadEnded('bottleneck')
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    expect(calls).toEqual(['enter'])
    // One of the four whose folder failed stays open with nothing in its places, as it always did.
    useUI.getState().setFactoryView('observe')
    viewLoadEnded('observe')
    expect(useUI.getState().factoryView).toBe('observe')
    expect(enteredView()).toBe('observe')
    // In Basic no view is open and none is moved; back in AI factory, a view that has lost its card gives way to Build.
    useUI.setState({ appMode: 'basic', factoryView: 'bottleneck' })
    // What the view registered is taken back; it still waits for its card.
    undo.pop()?.()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('bottleneck')
    useUI.setState({ appMode: 'factory' })
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('is told before the lifecycle starts as well, and has forgotten it when it is started again', async () => {
    stop()
    viewLoadEnded('bottleneck')
    useUI.setState({ factoryView: 'bottleneck' })
    // Nobody looks yet.
    expect(useUI.getState().factoryView).toBe('bottleneck')
    stop = startViewLifecycle()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('build')
    // Stopped and started again, the view has not said yet: its folder is on its way, like any view's.
    stop()
    useUI.setState({ factoryView: 'bottleneck' })
    stop = startViewLifecycle()
    await Promise.resolve()
    expect(useUI.getState().factoryView).toBe('bottleneck')
  })
})
