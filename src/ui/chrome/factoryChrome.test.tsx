// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { useRun } from '../../factory'
import type { FactoryRun } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { HOVER_DELAY } from '../kit/Tooltip'
import { StatusBar } from '../StatusBar'
import { TopActions } from './TopActions'

/**
 * What the chrome does for the AI factory interface (docs/design/ai-factory-core.md, 1.2 and 1.5), in a DOM
 * without layout: the Play button of the top bar plays the scenario there and the data flow in Basic, and the
 * status bar says how far the run on the stage has played. Where things sit, and that nothing is cut off at
 * 1280 px, is checked against the running app.
 */

let host: HTMLDivElement
let root: Root
const ran: string[] = []

/** A run as far as the status bar reads one: it starts on a Monday at nine. */
/** A record of a story: its scenario has a step of its own, so the bar counts steps (src/factory/words/stops.ts). */
const RUN = { scenario: { clock: { day: 0, hour: 9, lasts: 0 }, steps: [{ id: 's1', hops: [], say: 'It begins.' }] } } as unknown as FactoryRun

function mount(what: 'status' | 'actions'): void {
  act(() => root.render(what === 'status' ? <StatusBar /> : <TopActions />))
}

function use(appMode: AppMode): void {
  act(() => useUI.setState({ appMode }))
}

function playback(patch: Partial<ReturnType<typeof useRun.getState>>): void {
  act(() => useRun.setState(patch))
}

const facts = () => [...document.querySelectorAll('.chrome-status__fact')].map((el) => el.textContent)
const playhead = () => document.querySelector('.chrome-status__playhead')?.textContent ?? null
const playButton = () => document.querySelector<HTMLButtonElement>('.chrome-flow')!

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ran.length = 0
  registerCommands([
    { id: 'run.toggle', title: 'Play or pause the scenario', group: 'Factory', keys: ['P'], run: () => void ran.push('run.toggle') },
    { id: 'flow.toggle', title: 'Play data flow', group: 'Flow', keys: ['P'], run: () => void ran.push('flow.toggle') },
  ])
  useUI.setState({ appMode: 'factory', showUI: true })
  useRun.setState({ run: null, status: 'none', playing: false, motion: 'beats', time: 0, beat: -1, beats: 0 })
  useSim.setState({ playing: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useRun.setState({ run: null, status: 'none', playing: false, motion: 'beats', time: 0, beat: -1, beats: 0 })
  useSim.setState({ playing: false })
  useUI.setState({ appMode: 'factory' })
})

describe('the status bar: how far the run on the stage has played', () => {
  it('says nothing of it in AI factory until there is a run', () => {
    mount('status')
    expect(playhead()).toBeNull()
    expect(facts().some((fact) => /step|min in/i.test(fact ?? ''))).toBe(false)
  })

  it('says the day, the hour and how far in, while the run goes by time', () => {
    mount('status')
    playback({ run: RUN, status: 'ready', motion: 'time', time: 42 * 60 })
    expect(playhead()).toBe('Mon 09:42, 42 min in')
    playback({ time: 0 })
    expect(playhead()).toBe('Mon 09:00, at the start')
    // Into the next day of the scenario.
    playback({ time: 26 * 3600 + 5 * 60 })
    expect(playhead()).toBe('Tue 11:05, 1.1 days in')
  })

  it('says which step, while the run goes by steps', () => {
    mount('status')
    playback({ run: RUN, status: 'ready', motion: 'beats', beat: 3, beats: 14, time: 120 })
    expect(playhead()).toBe('Step 4 of 14')
    playback({ beat: 13 })
    expect(playhead()).toBe('Step 14 of 14')
    // Before the first step: the shell's words for the start (its `playheadWords`, which the playback bar prints).
    playback({ beat: -1 })
    expect(playhead()).toBe('The start, 14 steps')
  })

  it('says the same playing and paused, and while the run is worked out again', () => {
    mount('status')
    playback({ run: RUN, status: 'ready', motion: 'beats', beat: 3, beats: 14, playing: true })
    expect(playhead()).toBe('Step 4 of 14')
    playback({ playing: false })
    expect(playhead()).toBe('Step 4 of 14')
    playback({ status: 'old' })
    expect(playhead()).toBe('Step 4 of 14')
    playback({ status: 'working' })
    expect(playhead()).toBe('Step 4 of 14')
  })

  it('puts it first among the facts, ahead of the layer and the counts', () => {
    mount('status')
    const before = facts()
    playback({ run: RUN, status: 'ready', motion: 'beats', beat: 0, beats: 3 })
    expect(facts()).toEqual(['Step 1 of 3', ...before])
  })

  it('goes when the run does', () => {
    mount('status')
    playback({ run: RUN, status: 'ready', motion: 'time', time: 60 })
    expect(playhead()).not.toBeNull()
    playback({ run: null, status: 'none' })
    expect(playhead()).toBeNull()
  })

  it('says nothing of it in Basic, though the run is kept, and says it again back in AI factory', () => {
    mount('status')
    const before = facts()
    playback({ run: RUN, status: 'ready', motion: 'time', time: 42 * 60 })
    use('basic')
    expect(playhead()).toBeNull()
    // The bar of Basic is what it was before there was a run.
    expect(facts()).toEqual(before)
    use('factory')
    expect(playhead()).toBe('Mon 09:42, 42 min in')
  })
})

describe('the Play button of the top bar', () => {
  it('plays the scenario in AI factory: its name says so, and a press runs run.toggle', () => {
    mount('actions')
    expect(playButton().getAttribute('aria-label')).toBe('Play the story')
    expect(playButton().disabled).toBe(false)
    act(() => playButton().click())
    expect(ran).toEqual(['run.toggle'])
  })

  it('names what it plays as the playback bar does: the story by steps, the run in time', () => {
    mount('actions')
    // Build and Story: the playhead goes by steps.
    expect(playButton().getAttribute('aria-label')).toBe('Play the story')
    playback({ playing: true })
    expect(playButton().getAttribute('aria-label')).toBe('Pause the story')
    // Simulate and Observe: it goes in time.
    playback({ motion: 'time' })
    expect(playButton().getAttribute('aria-label')).toBe('Pause the run')
    playback({ playing: false })
    expect(playButton().getAttribute('aria-label')).toBe('Play the run')
    // Basic has no story and no run to name, whatever the run store holds.
    use('basic')
    expect(playButton().getAttribute('aria-label')).toBe('Play data flow')
  })

  it('plays the data flow in Basic, as it always did: a press runs flow.toggle', () => {
    use('basic')
    mount('actions')
    expect(playButton().getAttribute('aria-label')).toBe('Play data flow')
    act(() => playButton().click())
    expect(ran).toEqual(['flow.toggle'])
  })

  it('follows the interface while it is on screen', () => {
    mount('actions')
    use('basic')
    expect(playButton().getAttribute('aria-label')).toBe('Play data flow')
    act(() => playButton().click())
    use('factory')
    expect(playButton().getAttribute('aria-label')).toBe('Play the story')
    act(() => playButton().click())
    expect(ran).toEqual(['flow.toggle', 'run.toggle'])
  })

  it('turns into Pause, lit, while what it plays is playing', () => {
    mount('actions')
    playback({ playing: true })
    expect(playButton().getAttribute('aria-label')).toBe('Pause the story')
    expect(playButton().classList.contains('is-playing')).toBe(true)
    playback({ playing: false })
    expect(playButton().getAttribute('aria-label')).toBe('Play the story')
    expect(playButton().classList.contains('is-playing')).toBe(false)

    use('basic')
    act(() => useSim.setState({ playing: true }))
    expect(playButton().getAttribute('aria-label')).toBe('Pause data flow')
    expect(playButton().classList.contains('is-playing')).toBe(true)
  })

  it('is lit only by what it plays in the interface in use', () => {
    mount('actions')
    // Data flow left playing in the store does not light the button of AI factory…
    act(() => useSim.setState({ playing: true }))
    expect(playButton().getAttribute('aria-label')).toBe('Play the story')
    expect(playButton().classList.contains('is-playing')).toBe(false)
    // …and a run that plays does not light the button of Basic.
    act(() => useSim.setState({ playing: false }))
    playback({ playing: true })
    use('basic')
    expect(playButton().getAttribute('aria-label')).toBe('Play data flow')
    expect(playButton().classList.contains('is-playing')).toBe(false)
  })

  it('keeps one word on screen at a time, Play or Pause, in either interface', () => {
    mount('actions')
    const shown = () => [...playButton().querySelectorAll('.chrome-swap > [data-current]')].map((el) => el.textContent?.trim())
    expect(shown()).toEqual(['Play'])
    playback({ playing: true })
    expect(shown()).toEqual(['Pause'])
    playback({ playing: false })
    use('basic')
    expect(shown()).toEqual(['Play'])
  })
})

describe('the Export button of the top bar', () => {
  afterEach(() => void vi.useRealTimers())

  it('says its one name at a rest of the pointer, with its key', () => {
    vi.useFakeTimers()
    registerCommands([{ id: 'file.export', title: 'Export', group: 'File', keys: ['Mod+E'], run: () => {} }])
    mount('actions')
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="Export"]')!
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void button.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    const tip = document.querySelector('.k-tooltip')
    expect([tip?.firstElementChild?.textContent, button.querySelector('.chrome-top__word')?.textContent]).toEqual(['Export', 'Export'])
    expect([...(tip?.querySelectorAll('.k-kbd__key') ?? [])].map((cap) => cap.textContent).at(-1)).toBe('E')
  })
})
