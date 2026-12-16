// @vitest-environment jsdom
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from '../../commands/context'
import { registerAllCommands } from '../../commands/defs'
import { LET_LAYER_DOWN, RAISE_LAYER } from '../../commands/defs/layerRaise'
import { resetApp } from '../../commands/defs/testkit'
import { getCommand, isFunctionKey, liveChord, registerCommands, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { CONTINUE, JUMP, SEE_ALL } from '../../factory/words/leanLines'
import { WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import { NEXT_TITLE, stopCount } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { TO_BREAKPOINT } from '../breakpoints/ids'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { Kbd } from '../kit'
import { HOVER_DELAY } from '../kit/Tooltip'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { Chips, PLAY } from './Chips'
import { startHearer, useSaid } from './hearer'
import { NOTHING_SAID } from './lineSays'

/*
 * The chips of the simple UI's (UI-v2's) place line, in a page without layout: a standing condition with the
 * one press that ends it. The stores and the registry are the app's own; the chat's store is a stand-in that
 * makes no request, and the stop's sentence is handed in (the sayer's own cases hold what it answers).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
/** The chat as the app's commands read it: whether its last turn is at work. No agent is asked anything. */
const chat = vi.hoisted(() => ({ working: false }))
vi.mock('../agent/actions', async (original) => ({ ...(await original<typeof import('../agent/actions')>()), agentIsWorking: () => chat.working }))
const stop = vi.hoisted(() => ({ says: null as string | null, count: null as string | null }))
vi.mock('../breakpoints/onStop', async (original) => ({ ...(await original<typeof import('../breakpoints/onStop')>()), stopSaysNow: () => stop.says, stopCountNow: () => stop.count }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let ran: string[]
const chip = (name: string) => page.host.querySelector<HTMLElement>(`[data-testid="lean-chip-${name}"]`)
const words = (name: string) => chip(name)?.querySelector('.lean-chip__words')?.textContent ?? null
const more = (name: string) => chip(name)?.querySelector('.lean-chip__more')?.textContent ?? null
const counted = (name: string) => chip(name)?.querySelector('.lean-chip__count')?.textContent ?? null
const button = (name: string) => chip(name)?.querySelector<HTMLButtonElement>('button') ?? null
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** What the chip says at a rest of the pointer on its words, or on another part of it: the tip as the page draws it. */
function tipDrawn(name: string, part = '.lean-chip__says'): Element | null {
  vi.useFakeTimers()
  try {
    const pointer = (kind: string) => {
      const event = new MouseEvent(kind, { bubbles: true })
      Object.defineProperty(event, 'pointerType', { value: 'mouse' })
      act(() => void chip(name)!.querySelector(part)!.dispatchEvent(event))
    }
    pointer('pointerover')
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    const drawn = document.querySelector('.k-tooltip')?.cloneNode(true) as Element | undefined
    pointer('pointerout')
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    return drawn ?? null
  } finally {
    vi.useRealTimers()
  }
}
const tip = (name: string): string => tipDrawn(name)?.textContent ?? ''
/** The stop's sayer answers another sentence: the chip reads it again when the run's debugger changes. */
const stopSays = (says: string | null, count: string | null = null) =>
  act(() => {
    stop.says = says
    stop.count = count
    useRunDebug.setState({})
  })
/** A command of the app under its own title, with a run that is only written down. */
const recorded = (id: string, enabled: () => boolean = () => true) => registerCommands([{ id, title: getCommand(id)?.title ?? '', group: 'View', run: () => void ran.push(id), enabled }])

beforeEach(() => {
  ran = []
  chat.working = false
  stop.says = null
  stop.count = null
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  startHearer()
  folderHasCome()
  page = placeInPage()
  act(() => page.root.render(<Chips />))
})

afterEach(() => {
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('the chips of the place line', () => {
  it('says that shapes are not shown, to the letter: a person’s “show only”; the layers an agent set aside are left to the list “Layers hidden here” for as long as it stands, and said by the chip, alone and with the shapes, where it does not; none while a story or a phase holds the set; “See all” is the button over “Show everything”, and its press ends it', () => {
    expect(page.host.textContent).toBe('')
    act(() => useUI.getState().showOnly(['a']))
    expect([words('not-shown'), button('not-shown')?.textContent, button('not-shown')?.getAttribute('data-command'), getCommand('view.showAll')?.title]).toEqual(['3 of 4 shapes not shown', SEE_ALL, 'view.showAll', 'Show everything'])
    act(() => useUI.setState({ asideLayerIds: ['mid'] }))
    expect(words('not-shown')).toBe('3 of 4 shapes not shown')
    // No list while a picture of the stage is made: the chip says the layers then.
    act(() => useUI.setState({ exporting: true }))
    expect(words('not-shown')).toBe('3 of 4 shapes and 1 layer not shown')
    act(() => useUI.setState({ exporting: false }))
    act(() => useUI.getState().showOnly(null))
    expect(chip('not-shown')).toBeNull()
    act(() => useUI.setState({ asideLayerIds: ['mid', 'base'] }))
    expect(chip('not-shown')).toBeNull()
    act(() => useUI.setState({ exporting: true }))
    expect(words('not-shown')).toBe('2 layers not shown')
    act(() => useUI.setState({ exporting: false, asideLayerIds: ['mid'] }))
    expect(chip('not-shown')).toBeNull()
    act(() => useUI.setState({ exporting: true }))
    expect(words('not-shown')).toBe('1 layer not shown')
    act(() => useUI.setState({ exporting: false }))
    act(() => useUI.setState({ asideLayerIds: [], shownNodeIds: ['a'], shownBy: 'story' }))
    expect(chip('not-shown')).toBeNull()
    act(() => useUI.setState({ shownBy: 'phase' }))
    expect(chip('not-shown')).toBeNull()
    act(() => useUI.getState().showOnly(['a', 'b']))
    expect(words('not-shown')).toBe('2 of 4 shapes not shown')
    press(button('not-shown')!)
    expect([useUI.getState().shownNodeIds, chip('not-shown')]).toEqual([null, null])
  })

  it('counts the shapes of a layer whose eye is closed and names the layer; two layers by their names; with “show only” standing too every shape is counted once; a layer an agent set aside beside them is left to the list “Layers hidden here”, and said after it where that list does not stand; and a hidden layer that holds no shape makes no chip', () => {
    const hide = (id: string, hidden = true) => act(() => useDoc.getState().updateLayer(id, { visible: !hidden }))
    hide('top')
    expect(chip('not-shown')).toBeNull()
    hide('mid')
    expect(words('not-shown')).toBe('1 of 4 shapes not shown: the layer Mid is hidden')
    act(() => useUI.getState().showOnly(['a', 'm']))
    expect(words('not-shown')).toBe('3 of 4 shapes not shown: the layer Mid is hidden')
    act(() => useUI.getState().showOnly(null))
    hide('base')
    expect(words('not-shown')).toBe('4 of 4 shapes not shown: the layers Base and Mid are hidden')
    hide('base', false)
    act(() => useUI.setState({ asideLayerIds: ['top', 'mid'] }))
    expect(words('not-shown')).toBe('1 of 4 shapes not shown: the layer Mid is hidden')
    act(() => useUI.setState({ exporting: true }))
    expect(words('not-shown')).toBe('1 of 4 shapes not shown: the layer Mid is hidden, and 1 more layer is not shown')
    act(() => useUI.setState({ exporting: false }))
  })

  it('keeps “See all” one button: over “Show all layers” where an eye alone is closed; over “Show everything” where “show only” stands, and where both do its one press ends “show only” and opens the eyes', () => {
    const eyes = () => useDoc.getState().doc.layers.map((layer) => layer.visible)
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    expect([button('not-shown')?.textContent, button('not-shown')?.getAttribute('data-command'), getCommand('layer.showAll')?.title]).toEqual([SEE_ALL, 'layer.showAll', 'Show all layers'])
    press(button('not-shown')!)
    expect([eyes(), chip('not-shown')]).toEqual([[true, true, true], null])
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    act(() => useUI.getState().showOnly(['a']))
    expect(page.host.querySelectorAll('[data-testid="lean-chip-not-shown"] button').length).toBe(1)
    expect(button('not-shown')?.getAttribute('data-command')).toBe('view.showAll')
    press(button('not-shown')!)
    expect([useUI.getState().shownNodeIds, eyes(), chip('not-shown')]).toEqual([null, [true, true, true], null])
  })

  it('says the stop’s own sentence at a breakpoint, with how the values are found until they were seen once, and “Continue”, which plays on; in Basic the same for the data flow', () => {
    recorded('run.toggle')
    recorded('flow.toggle')
    stopSays(`Paused at Route: task 2. ${WATCH_HINT_AT_STOP}`)
    expect([words('stop'), more('stop'), button('stop')?.textContent, button('stop')?.getAttribute('data-command')]).toEqual(['Paused at Route: task 2.', WATCH_HINT_AT_STOP, CONTINUE, 'run.toggle'])
    stopSays('Paused at Route: task 2.')
    expect([words('stop'), more('stop')]).toEqual(['Paused at Route: task 2.', null])
    press(button('stop')!)
    act(() => useUI.setState({ appMode: 'basic' }))
    stopSays('Paused at Orders: a packet arrived.')
    expect([words('stop'), button('stop')?.textContent, button('stop')?.getAttribute('data-command')]).toEqual(['Paused at Orders: a packet arrived.', CONTINUE, 'flow.toggle'])
    press(button('stop')!)
    expect(ran).toEqual(['run.toggle', 'flow.toggle'])
    stopSays(null)
    expect(chip('stop')).toBeNull()
  })

  describe('the one button of the stop’s chip where “Play” plays nothing by itself', () => {
    /** The computer's answer to whether less motion is asked, with whoever hears it turn while the page is open. */
    const computer = { lessMotion: false, hears: new Set<() => void>() }
    const asksLessMotion = (asked: boolean) =>
      act(() => {
        computer.lessMotion = asked
        for (const heard of computer.hears) heard()
      })
    const goesBy = (motion: 'beats' | 'time') => act(() => useRun.setState({ motion }))
    /** The button's word, its name where that is more than the word, its command, and how many buttons the chip has. */
    const stopButton = () => [button('stop')?.textContent, button('stop')?.getAttribute('aria-label'), button('stop')?.getAttribute('data-command'), chip('stop')?.querySelectorAll('button').length]
    const jump = [JUMP, NEXT_TITLE, TO_BREAKPOINT, 1]
    const playOn = [CONTINUE, null, PLAY.factory, 1]
    /** The title and the key cap in the tip of the chip's button. */
    const buttonTip = () => {
      const drawn = tipDrawn('stop', 'button')
      return [drawn?.firstChild?.textContent, drawn?.querySelector('.k-kbd')?.outerHTML]
    }
    const cap = (chord: string | undefined) => renderToStaticMarkup(<Kbd chord={chord!} />)

    beforeEach(() => {
      computer.lessMotion = false
      vi.stubGlobal('matchMedia', (query: string) => ({
        get matches() {
          return computer.lessMotion && query.includes('prefers-reduced-motion')
        },
        media: query,
        addEventListener: (_: string, heard: () => void) => computer.hears.add(heard),
        removeEventListener: (_: string, heard: () => void) => computer.hears.delete(heard),
      }))
      // Drawn anew, so that the chip hears this computer.
      act(() => page.root.render(null))
      act(() => page.root.render(<Chips />))
      recorded(PLAY.factory)
      recorded(PLAY.basic)
      goesBy('time')
      stopSays(`Paused at Route: task 2. ${stopCount(2, 18)}`, stopCount(2, 18))
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      computer.hears.clear()
    })

    it('offers the jump to the next breakpoint in a run that goes by the clock while the computer asks for less motion: one button of one word, named by the title of the command, and a press runs the jump once and never “Play”', () => {
      recorded(TO_BREAKPOINT)
      asksLessMotion(true)
      expect(stopButton()).toEqual(jump)
      press(button('stop')!)
      expect(ran).toEqual([TO_BREAKPOINT])
      expect([words('stop'), counted('stop')]).toEqual(['Paused at Route: task 2.', stopCount(2, 18)])
    })

    it('keeps “Continue” over “Play” in a run that goes in steps while the computer asks for less motion, and in a run by the clock while it asks for none', () => {
      expect(stopButton()).toEqual(playOn)
      asksLessMotion(true)
      goesBy('beats')
      expect(stopButton()).toEqual(playOn)
      press(button('stop')!)
      expect(ran).toEqual([PLAY.factory])
    })

    it('keeps “Continue” over the data flow’s command on a plain diagram, also while the computer asks for less motion and the run last went by the clock', () => {
      asksLessMotion(true)
      act(() => useUI.setState({ appMode: 'basic' }))
      stopSays('Paused at Orders: a packet arrived.')
      expect(stopButton()).toEqual([CONTINUE, null, PLAY.basic, 1])
      press(button('stop')!)
      expect(ran).toEqual([PLAY.basic])
    })

    it('turns the button when the computer’s setting turns while the chip stands, both ways, with nothing else touched', () => {
      asksLessMotion(true)
      expect(stopButton()).toEqual(jump)
      asksLessMotion(false)
      expect(stopButton()).toEqual(playOn)
      asksLessMotion(true)
      expect(stopButton()).toEqual(jump)
    })

    it('keeps “Continue” while a picture is made, also while the computer asks for less motion', () => {
      asksLessMotion(true)
      act(() => useUI.setState({ exporting: true }))
      expect(stopButton()).toEqual(playOn)
      act(() => useUI.setState({ exporting: false }))
      expect(stopButton()).toEqual(jump)
    })

    it('says in the tip of the jump’s button the title of the command with the key that the list of commands shows for it, which is no function key; the tip of “Continue” names the first key of “Play”', () => {
      registerAllCommands()
      const shown = liveChord(TO_BREAKPOINT)
      expect(buttonTip()).toEqual([getCommand(PLAY.factory)?.title, cap(getCommand(PLAY.factory)?.keys?.[0])])
      asksLessMotion(true)
      expect([shown !== undefined && !isFunctionKey(shown), buttonTip()]).toEqual([true, [NEXT_TITLE, cap(shown)]])
    })
  })

  it('says which stop it is after the sentence of the stop’s chip and before how the values are found, each in a part of its own: the count and the hint, the count alone, the hint alone, the sentence alone; the tip says the whole; a sentence that ends in words like a count stays whole', () => {
    const count = stopCount(2, 18)
    stopSays(`Paused at Route: task 2. ${count} ${WATCH_HINT_AT_STOP}`, count)
    expect([words('stop'), counted('stop'), more('stop')]).toEqual(['Paused at Route: task 2.', count, WATCH_HINT_AT_STOP])
    expect(chip('stop')?.querySelector('.lean-chip__says')?.textContent).toBe(`Paused at Route: task 2. ${count} ${WATCH_HINT_AT_STOP}`)
    expect(tip('stop')).toBe(`Paused at Route: task 2. ${count} ${WATCH_HINT_AT_STOP}`)
    stopSays(`Paused at Route: task 2. ${count}`, count)
    expect([words('stop'), counted('stop'), more('stop')]).toEqual(['Paused at Route: task 2.', count, null])
    expect(tip('stop')).toBe(`Paused at Route: task 2. ${count}`)
    stopSays(`Paused at Route: task 2. ${WATCH_HINT_AT_STOP}`)
    expect([words('stop'), counted('stop'), more('stop')]).toEqual(['Paused at Route: task 2.', null, WATCH_HINT_AT_STOP])
    stopSays('Paused at Route: task 2.')
    expect([words('stop'), counted('stop'), more('stop')]).toEqual(['Paused at Route: task 2.', null, null])
    // A piece of work that is named like a count: the chip is handed the count, and looks for no word.
    stopSays(`Paused at Route: ${count}`)
    expect([words('stop'), counted('stop'), more('stop')]).toEqual([`Paused at Route: ${count}`, null, null])
    stopSays(`Paused at Route: ${count} ${stopCount(1, null)}`, stopCount(1, null))
    expect([words('stop'), counted('stop'), more('stop')]).toEqual([`Paused at Route: ${count}`, stopCount(1, null), null])
  })

  it('says the layers that are raised for as long as one is, in the words of the classic status bar, with the one button “Let layer down”: it runs that command on the active layer and is grey where that layer cannot come down; the chip stays in the flat view', () => {
    const raisedButton = () => [button('raised')?.textContent, button('raised')?.getAttribute('data-command'), button('raised')?.disabled]
    const inHand = (layer: string) => act(() => useUI.getState().setActiveLayer(layer))
    expect(chip('raised')).toBeNull()
    act(() => useUI.getState().setViewMode('3d'))
    inHand('mid')
    act(() => void runCommand(RAISE_LAYER))
    const step = useDoc.getState().layerGaps().mid
    expect(words('raised')).toBe(`Mid raised ${step}`)
    expect(raisedButton()).toEqual([getCommand(LET_LAYER_DOWN)?.title, LET_LAYER_DOWN, false])
    act(() => useDoc.getState().setLayerGap('top', step))
    expect(words('raised')).toBe('2 layers raised')
    // The bottom layer has no room to give back: the button says so by being grey, and the state is still said.
    inHand('base')
    expect(raisedButton()).toEqual([getCommand(LET_LAYER_DOWN)?.title, LET_LAYER_DOWN, true])
    inHand('top')
    act(() => useUI.getState().setViewMode('2d'))
    expect([words('raised'), button('raised')?.disabled]).toEqual(['2 layers raised', true])
    act(() => useUI.getState().setViewMode('3d'))
    press(button('raised')!)
    expect(words('raised')).toBe(`Mid raised ${step}`)
    inHand('mid')
    press(button('raised')!)
    expect(chip('raised')).toBeNull()
    expect(useDoc.getState().past).toEqual([])
  })

  it('says no raised layer while the layers lie together, where no raise shows, and says it again with the same room once they are spread apart', () => {
    const spread = (to: number) => act(() => useDoc.getState().updateSettings({ layerSpacing: to }))
    act(() => useUI.getState().setViewMode('3d'))
    act(() => useDoc.getState().setLayerGap('mid', 240))
    expect(words('raised')).toBe('Mid raised 240')
    spread(0)
    expect(chip('raised')).toBeNull()
    spread(40)
    expect(words('raised')).toBe('Mid raised 240')
  })

  it('draws each standing condition as one chip, in the order the stop, shapes not shown; an agent at work is no chip; and a saying takes no chip away', () => {
    stopSays('Paused at Route: task 2.')
    act(() => useUI.getState().showOnly(['a']))
    act(() => void (chat.working = true))
    act(() => page.root.render(<Chips key="while the agent works" />))
    expect(getCommand('agent.stop')?.enabled?.()).toBe(true)
    const chips = () => [...page.host.querySelectorAll('.lean-chip')].map((one) => one.getAttribute('data-chip'))
    expect(chips()).toEqual(['stop', 'not-shown'])
    act(() => toast('No work arrives at a breakpoint after this moment.'))
    act(() => useUI.getState().toast('The agent could not be stopped.', 'error'))
    expect(chips()).toEqual(['stop', 'not-shown'])
    expect(useSaid.getState().said.rows.map((row) => row.asSaid)).toEqual(['No work arrives at a breakpoint after this moment.', 'The agent could not be stopped.'])
    // No chip is a region or a row of what was said.
    expect(page.host.querySelectorAll('[role="status"], [role="alert"], [aria-live]').length).toBe(0)
  })
})
