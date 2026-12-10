// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leanCameBySwitch, leanIsLeftBySwitch, openLeanInterface } from './leanOpensIn'
import type { NamedByAddress } from './leanOpensIn'
import { chooseShell, startShell } from './shellChoice'
import { useUI } from './uiStore'

/*
 * Which of the app's two interfaces the simple UI (UI-v2) is in: Basic, a plain diagram, until a person asks
 * for AI factory; from then on what this browser keeps of the simple UI's own. The classic UI's key is the
 * store's, and nothing of the simple UI's is written to it.
 */

const KEY = 'superglass.lean.interface'
/** Where the store keeps the interface the classic UI opens in (./uiStore.ts). */
const CLASSIC_KEY = 'superglass.interface'
const kept = () => ({ simple: localStorage.getItem(KEY), classic: localStorage.getItem(CLASSIC_KEY) })
const inNow = () => useUI.getState().appMode
const NOTHING_NAMED: NamedByAddress = { app: null, view: null }

/** What ends the keeping that a page's start began. */
let stop: (() => void) | null = null
/** A page's start, once the interface in use is read: the classic UI unless `shell` says the simple one. */
function pageStarts(shell: 'lean' | null, asked: NamedByAddress = NOTHING_NAMED): void {
  startShell(shell)
  stop = openLeanInterface(asked)
}

beforeEach(() => {
  localStorage.clear()
  startShell(null)
  useUI.getState().holdPhase(null)
  useUI.setState({ appMode: 'factory', factoryView: 'build', phaseAt: null, presenting: false })
})

afterEach(() => {
  stop?.()
  stop = null
})

describe('the interface a page of the simple UI starts in', () => {
  it('is Basic in a browser that never was in the simple UI, kept for the simple UI alone', () => {
    pageStarts('lean')
    expect([inNow(), kept()]).toEqual(['basic', { simple: 'basic', classic: null }])
  })

  it('is the one the simple UI was last in, whatever the classic UI keeps', () => {
    for (const [last, classic] of [['factory', 'basic'], ['basic', 'factory']] as const) {
      localStorage.setItem(KEY, last)
      useUI.setState({ appMode: classic })
      pageStarts('lean')
      expect(inNow(), `last in ${last}`).toBe(last)
      stop?.()
    }
  })

  it('is the interface the address names, as the start laid it, for this load alone', () => {
    localStorage.setItem(KEY, 'basic')
    pageStarts('lean', { app: 'factory', view: null })
    expect([inNow(), kept().simple]).toEqual(['factory', 'basic'])
  })

  it('is AI factory where the address names a view, for this load alone', () => {
    localStorage.setItem(KEY, 'basic')
    useUI.setState({ appMode: 'basic' })
    pageStarts('lean', { app: null, view: 'observe' })
    expect([inNow(), kept().simple]).toEqual(['factory', 'basic'])
  })

  it('is left to the classic UI where that is in use: nothing is laid and nothing kept (a guard)', () => {
    localStorage.setItem(KEY, 'basic')
    pageStarts(null)
    expect([inNow(), kept()]).toEqual(['factory', { simple: 'basic', classic: null }])
  })
})

describe('what this browser keeps of the simple UI’s interface, from the page’s start on', () => {
  it('is the interface the simple UI goes to; an interface the classic UI goes to is the store’s to keep', () => {
    pageStarts('lean')
    useUI.getState().setAppMode('factory')
    expect(kept()).toEqual({ simple: 'factory', classic: 'factory' })
    startShell(null)
    useUI.getState().setAppMode('basic')
    expect(kept()).toEqual({ simple: 'factory', classic: 'basic' })
  })
})

describe('the interface a person’s switch into the simple UI comes to', () => {
  it('is Basic the first time in this browser, and the classic UI’s key is not written', () => {
    chooseShell('lean')
    leanCameBySwitch()
    expect([inNow(), kept()]).toEqual(['basic', { simple: 'basic', classic: null }])
  })

  it('is the place a person is in the first time where a phase holds the stage: AI factory, in that view, on that phase, which the browser keeps as the simple UI’s last', () => {
    useUI.setState({ factoryView: 'phases', phaseAt: 'after' })
    useUI.getState().holdPhase({ phase: 'after', shapes: [], gone: [] })
    chooseShell('lean')
    leanCameBySwitch()
    const { factoryView, phaseAt, phaseHolds } = useUI.getState()
    expect([inNow(), factoryView, phaseAt, phaseHolds?.phase, kept()]).toEqual(['factory', 'phases', 'after', 'after', { simple: 'factory', classic: null }])
  })

  it('is Basic the first time where no phase holds the stage, though a phase was in hand in the view of phases before', () => {
    useUI.setState({ factoryView: 'observe', phaseAt: 'after' })
    chooseShell('lean')
    leanCameBySwitch()
    expect([inNow(), kept().simple]).toEqual(['basic', 'basic'])
  })

  it('is the place a person is in from then on, which the browser keeps as the simple UI’s last', () => {
    localStorage.setItem(KEY, 'basic')
    chooseShell('lean')
    leanCameBySwitch()
    expect([inNow(), kept().simple]).toEqual(['factory', 'factory'])
  })

  it('is the place a person is in where the simple UI was left by the switch, though its page’s address had named the interface for one load', () => {
    pageStarts('lean', { app: 'factory', view: null })
    expect(kept().simple).toBeNull()
    leanIsLeftBySwitch()
    chooseShell('full')
    chooseShell('lean')
    leanCameBySwitch()
    expect([inNow(), kept().simple]).toEqual(['factory', 'factory'])
  })

  it('is what is shown before a room: a first switch made while someone presents moves nothing', () => {
    useUI.setState({ presenting: true })
    chooseShell('lean')
    leanCameBySwitch()
    expect([inNow(), kept().simple]).toEqual(['factory', 'factory'])
  })
})
