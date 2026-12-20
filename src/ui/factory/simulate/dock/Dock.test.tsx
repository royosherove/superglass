// @vitest-environment jsdom
import { act, Profiler, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand, registerCommands, unregisterCommands } from '../../../../commands/registry'
import type { Command } from '../../../../commands/registry'
import { REDO_DELAY, useRun } from '../../../../factory'
import { DAY, factoryDoc } from '../../../../factory/engine/testkit'
import type { ID, Scenario, ScenarioChange } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { startStoreSync } from '../../../../store/sync'
import { useUI } from '../../../../store/uiStore'
import { focusDock } from '../../shell'
import { PANEL_UNDER_DRAWING } from '../../../../factory/words/shellNames'
import { HIDE_DOCK } from '../../shellWords'
import { LineChart } from '../charts/LineChart'
import { lineWithReviewer } from '../model/fixtures'
import type { Chart, TimeAxis } from '../model/series'
import { initialSimulate, useSimulate } from '../store'
import type { ResultsTab } from '../store'
import { Dock } from './Dock'

/**
 * The dock of the Simulate view (docs/design/ai-factory-spec.md, 10.2 and 10.4) on the real stores and the real
 * engine, in a DOM without layout: what the header shows for the table "Shapes" and for the tab "Over time",
 * which stays behind it, and what the keys do. A chart is drawn here on the 240 by 96 px it takes before it is
 * measured; where things sit and how they look are checked in the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// The keyboard comes into the dock through the shell, which looks for the dock on the page of the whole app:
// here the dock stands alone, so the shell's part is watched, and held by the shell's own tests.
vi.mock('../../shell', async (original) => {
  const actual = await original<typeof import('../../shell')>()
  return { ...actual, focusDock: vi.fn(() => true) }
})

const HOUR = 3600
const initialRun = useRun.getState()
let host: HTMLDivElement
let root: Root
let stopSync: () => void

const q = <T extends Element = HTMLElement>(selector: string, within: ParentNode = document) => within.querySelector<T>(selector)
const all = <T extends Element = HTMLElement>(selector: string, within: ParentNode = document) => [...within.querySelectorAll<T>(selector)]
const words = (el: Element | null | undefined) => el?.textContent ?? ''
const chartOf = (id: Chart['id']) => q(`.sim-dock-chart[data-chart="${id}"]`)!
/** How far to the right a line that is placed by a transform stands, in px. */
const shift = (el: HTMLElement | null | undefined) => Number(/^translateX\((-?[\d.]+)px\)$/.exec(el?.style.transform ?? '')?.[1] ?? Number.NaN)

function key(el: HTMLElement, name: string, more: KeyboardEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more }))
  })
}

/** A move or a click of the pointer at `x` px from the left of the window. */
function pointer(el: Element, type: 'pointermove' | 'pointerleave' | 'click', x = 0): void {
  act(() => {
    el.dispatchEvent(new MouseEvent(type === 'pointerleave' ? 'pointerout' : type, { bubbles: true, cancelable: true, clientX: x }))
  })
}

/** Gives an element a place on a screen that has no layout. */
function place(el: Element, left: number, width: number): void {
  el.getBoundingClientRect = () => ({ left, right: left + width, width, top: 0, bottom: 96, height: 96, x: left, y: 0, toJSON: () => ({}) })
}

const WEEK: Partial<Omit<Scenario, 'id'>> = { name: 'A working week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 7 } }
const SECOND_REVIEWER: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }

/** Goes on until the run on the stage is whole (a long one is worked out a slice at a time). */
function settle(until: () => boolean = () => useRun.getState().status === 'ready'): void {
  for (let i = 0; i < 400 && !until(); i++) act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  expect(until()).toBe(true)
}

/** Puts the small factory on the stage with a week of its own in hand and a run of it worked out. */
function stage(scenario: Partial<Omit<Scenario, 'id'>> = WEEK): ID {
  let id = ''
  act(() => {
    useDoc.getState().setDocument(lineWithReviewer())
    id = useDoc.getState().addScenario({ ...WEEK, ...scenario })
    useUI.getState().setScenario(id)
    useRun.getState().rerun()
  })
  settle()
  return id
}

function show(): void {
  act(() => root.render(<Dock />))
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

/** The stops for Tab on the page, in its order: what the shell's `focusDock` and F6 take the first of. */
const stops = () => all('a[href], button, input, select, textarea, [tabindex]').filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled)

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useRun.setState(initialRun, true)
  localStorage.clear()
  // Most of this file is about the charts: it opens their tab, which is the second one now.
  useSimulate.setState({ ...initialSimulate(), tab: 'overTime' })
  vi.mocked(focusDock).mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the header (10.2, 10.4)', () => {
  it('says Shapes with how many rows it has and how they are sorted, the table first and the charts behind the second tab', () => {
    useSimulate.setState({ tab: 'shapes' })
    stage()
    show()
    expect(words(q('.sim-dock-title'))).toBe('Shapes')
    expect(words(q('[data-testid="sim-shapes-count"]'))).toBe('5')
    expect(words(q('[data-testid="sim-shapes-sorted"]'))).toBe('sorted by Waited in all')
    expect(all('tbody tr[data-station]')).toHaveLength(5)
    expect(q('.sim-dock-body')?.dataset.tab).toBe('shapes')
    expect(all('.sim-dock-tools [role="radio"]').map(words)).toEqual(['Shapes', 'Over time'])
    expect(q('.sim-dock-tools [role="radiogroup"]')?.getAttribute('aria-label')).toBe(`What the ${PANEL_UNDER_DRAWING} shows`)
    expect(q('.sim-dock-tools [role="radio"][aria-checked="true"]')?.textContent).toBe('Shapes')
    // Nothing is compared: the header names no other run.
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name')).toHaveLength(0)
    // Sorted another way, the header says so.
    act(() => useSimulate.getState().sortShapes('cost'))
    expect(words(q('[data-testid="sim-shapes-sorted"]'))).toBe('sorted by Cost')
  })

  it('reads a tab this build does not know as the table', () => {
    useSimulate.setState({ tab: 'breakdown' as ResultsTab })
    stage()
    show()
    expect(words(q('.sim-dock-title'))).toBe('Shapes')
    expect(q('.sim-dock-body')?.dataset.tab).toBe('shapes')
    expect(q('.sim-dock-tools [role="radio"][aria-checked="true"]')?.textContent).toBe('Shapes')
  })

  it('shows the tab that is chosen, and keeps it in the store of the view', () => {
    useSimulate.setState({ tab: 'shapes' })
    stage()
    show()
    expect(q('.sim-dock-chart')).toBeNull()
    act(() => all('.sim-dock-tools [role="radio"]')[1].click())
    expect(useSimulate.getState().tab).toBe('overTime')
    expect(q('.sim-dock-body')?.dataset.tab).toBe('overTime')
    expect(words(q('.sim-dock-title'))).toBe('Over time')
    expect(q('[data-testid="sim-shapes-count"]')).toBeNull()
    expect(all('.sim-dock-chart')).toHaveLength(4)
    // A solid stroke and the run on the stage; nothing dashed while nothing is compared.
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name').map(words)).toEqual(['No what-if'])
    expect(all('[data-testid="sim-dock-key"] .sim-dock-stroke--twin')).toHaveLength(0)
    act(() => useSimulate.getState().setTab('shapes'))
    expect(q('.sim-dock-tools [role="radio"][aria-checked="true"]')?.textContent).toBe('Shapes')
    expect(q('.sim-dock-chart')).toBeNull()
  })

  it('is called "Shapes" or "Over time" and says "Results" nowhere: not in its words, nor in a name or a tooltip of its own', () => {
    stage({ changes: [SECOND_REVIEWER] })
    show()
    act(() => useRun.getState().compare('asDrawn'))
    for (const tab of ['shapes', 'overTime'] as const) {
      act(() => useSimulate.getState().setTab(tab))
      const dock = q('[data-testid="sim-dock"]')!
      expect(words(q('.sim-dock-title', dock))).toBe(tab === 'shapes' ? 'Shapes' : 'Over time')
      expect(words(dock), tab).not.toMatch(/results/i)
      for (const el of all('*', dock)) {
        for (const name of ['aria-label', 'aria-description', 'aria-roledescription', 'title']) expect(el.getAttribute(name) ?? '', `${tab}, ${name}`).not.toMatch(/results/i)
      }
    }
  })

  it('shows on its tabs the chord the command for the other tab has in the registry, and none when it has none', () => {
    const next = 'simulate.results.next'
    const was = getCommand(next)
    // Whatever the registry calls the command: the dock types neither its title nor its chord.
    const command = (keys?: string[]): Command => ({ id: next, title: 'Show the other tab', group: 'Factory', keys, run: () => {} }) as Command
    try {
      unregisterCommands([next])
      registerCommands([command()])
      stage()
      show()
      // No chord in the registry: no tab names a key.
      expect(all('.sim-dock-tools [role="radio"]').map((tab) => tab.getAttribute('aria-keyshortcuts'))).toEqual([null, null])
      // The command gets a chord: the tabs show it, without being asked to look again.
      act(() => {
        unregisterCommands([next])
        registerCommands([command(['Shift+F9'])])
      })
      expect(all('.sim-dock-tools [role="radio"]').map((tab) => tab.getAttribute('aria-keyshortcuts'))).toEqual(['Shift+F9', 'Shift+F9'])
      // With no such command at all, none either.
      act(() => unregisterCommands([next]))
      expect(all('.sim-dock-tools [role="radio"]').map((tab) => tab.getAttribute('aria-keyshortcuts'))).toEqual([null, null])
    } finally {
      unregisterCommands([next])
      if (was) registerCommands([was])
    }
  })

  it('names the run it is compared with: beside a dashed stroke over the charts, after "was" over the table', () => {
    stage({ changes: [SECOND_REVIEWER] })
    show()
    act(() => useRun.getState().compare('asDrawn'))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name').map(words)).toEqual(['No what-if', 'compared with As drawn'])
    expect(all('[data-testid="sim-dock-key"] .sim-dock-stroke--twin')).toHaveLength(1)
    act(() => useSimulate.getState().setTab('shapes'))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name').map(words)).toEqual(['was: As drawn'])
    expect(all('tbody tr[data-was-of]')).toHaveLength(all('tbody tr[data-station]').length)
    act(() => useRun.getState().compare(null))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name')).toHaveLength(0)
    expect(all('tbody tr[data-was-of]')).toHaveLength(0)
    act(() => useSimulate.getState().setTab('overTime'))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name').map(words)).toEqual(['No what-if'])
  })

  it('names no other run over the table beside a run that ended too big: no row says what it was there', () => {
    stage({ changes: [SECOND_REVIEWER] })
    show()
    act(() => useRun.getState().compare('asDrawn'))
    act(() => useSimulate.getState().setTab('shapes'))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name').map(words)).toEqual(['was: As drawn'])
    act(() => useRun.setState({ run: { ...useRun.getState().run!, stopped: 'tooBig', outgrew: 'alive' } }))
    expect(all('[data-testid="sim-dock-key"] .sim-dock-key__name')).toHaveLength(0)
    expect(all('tbody tr[data-was-of]')).toHaveLength(0)
  })

  it('has the table\'s row, or the first chart, as its first stop for Tab: the tabs and the button that closes it come after', () => {
    useSimulate.setState({ tab: 'shapes' })
    stage()
    show()
    const row = q('tbody tr[data-sim-dock-first]')!
    expect(stops()[0]).toBe(row)
    expect(stops().slice(1).map((el) => el.getAttribute('role') ?? el.getAttribute('aria-label'))).toEqual(['radio', HIDE_DOCK])
    act(() => useSimulate.getState().setTab('overTime'))
    expect(stops()[0]).toBe(chartOf('waiting'))
    expect(stops().at(-1)?.getAttribute('aria-label')).toBe(HIDE_DOCK)
  })

  it('takes the keyboard through the shell, and puts it nowhere itself', () => {
    stage()
    show()
    expect(focusDock).not.toHaveBeenCalled()
    act(() => useSimulate.getState().ask('results'))
    expect(focusDock).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(document.body)
    // Asked again, it is passed on again.
    act(() => useSimulate.getState().ask('results'))
    expect(focusDock).toHaveBeenCalledTimes(2)
    // Another place asked: not the dock's to pass on.
    act(() => useSimulate.getState().ask('here'))
    expect(focusDock).toHaveBeenCalledTimes(2)
    // Closed and opened again, an asking that was passed on before is not passed on again.
    act(() => root.render(<p>Closed</p>))
    show()
    expect(focusDock).toHaveBeenCalledTimes(2)
  })

  it('closes with its button', () => {
    act(() => useUI.getState().setDock({ open: true }))
    stage()
    show()
    expect(useUI.getState().dock.simulate.open).toBe(true)
    act(() => q<HTMLButtonElement>(`.sim-dock-tools button[aria-label="${HIDE_DOCK}"]`)!.click())
    expect(useUI.getState().dock.simulate.open).toBe(false)
  })
})

describe('over time, on a run of the engine (3.6, 3.8, 3.9, 3.10)', () => {
  it('says so in one line when there is no run, and draws no axes', () => {
    act(() => useDoc.getState().setDocument(lineWithReviewer()))
    show()
    expect(useRun.getState().run).toBeNull()
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('There is no run yet. Press Space to play this scenario.')
    // Said by the kit's empty state.
    expect(words(q('[data-testid="sim-dock-nothing"] .k-empty__title'))).toBe('There is no run yet. Press Space to play this scenario.')
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(all('.sim-dock-body svg')).toHaveLength(0)
    expect(q('[data-testid="sim-dock-foot"]')).toBeNull()
  })

  it('says so in one line on a diagram with nothing on it', () => {
    act(() => {
      useDoc.getState().setDocument(factoryDoc([], []))
      useRun.getState().rerun()
    })
    settle()
    show()
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Nothing to simulate yet. Draw a factory, or open an example.')
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(all('.sim-dock-body svg')).toHaveLength(0)
  })

  it('says what the diagram is now when a note is put on an empty one, though no new run comes for it', () => {
    act(() => {
      useDoc.getState().setDocument(factoryDoc([], []))
      useRun.getState().rerun()
    })
    settle()
    show()
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Nothing to simulate yet. Draw a factory, or open an example.')
    const run = useRun.getState().run
    act(() => void useDoc.getState().addNode({ kind: 'note', layerId: useDoc.getState().doc.groundLayerId, x: 0, z: 0, label: 'A note' }))
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Nothing here takes part in a run.')
    expect(useRun.getState().run).toBe(run)
    act(() => useDoc.getState().undo())
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Nothing to simulate yet. Draw a factory, or open an example.')
  })

  it('says so in one line when nothing takes part in a run', () => {
    act(() => {
      useDoc.getState().setDocument(factoryDoc([{ id: 'note', label: 'A note', role: 'none' }], []))
      useRun.getState().rerun()
    })
    settle()
    show()
    // The store has a run of it, with nothing in it: the dock draws no empty axes for that.
    expect(useRun.getState().run?.totals.started).toBe(0)
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Nothing here takes part in a run.')
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(all('.sim-dock-body svg')).toHaveLength(0)
  })

  it('draws the four charts on one time axis, each line named at its end with its last value', () => {
    stage()
    show()
    expect(all('.sim-dock-chart').map((chart) => chart.dataset.chart)).toEqual(['waiting', 'arrived', 'leadTime', 'spent'])
    expect(all('.sim-dock-chart__title').map((title) => title.firstChild?.textContent)).toEqual(['Waiting in line', 'Arrived and done', 'Lead time of what finished', 'Spent'])
    const run = useRun.getState().run!
    // The reviewer falls behind: its line ends higher than it starts, and its name carries how many wait at the end.
    const reviewer = q<SVGPathElement>('.sim-dock-chart__line[data-line="reviewer"]', chartOf('waiting'))!
    const heights = [...reviewer.getAttribute('d')!.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((match) => Number(match[1]))
    expect(heights).toHaveLength(120)
    expect(heights[119]).toBeLessThan(heights[0])
    expect(heights[119]).toBeLessThan(heights[60])
    const name = all('.sim-dock-chart__name--placed', chartOf('waiting')).find((el) => words(q('.sim-dock-chart__name-text', el)) === 'Reviewer')!
    expect(Number(words(q('.sim-dock-chart__name-value', name)))).toBeGreaterThan(20)
    // What arrived and what was done end at the run's own totals.
    const ends = Object.fromEntries(all('.sim-dock-chart__name--placed', chartOf('arrived')).map((el) => [words(q('.sim-dock-chart__name-text', el)), words(q('.sim-dock-chart__name-value', el))]))
    expect(ends.Arrived).toBe(String(run.totals.started))
    expect(ends.Done).toBe(String(run.totals.done))
    // Every chart has the same days under it, and the nights shaded: the reviewer keeps office hours.
    for (const chart of all('.sim-dock-chart')) {
      expect(all('.sim-dock-chart__tick-name', chart).map(words)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
      expect(all('.sim-dock-chart__night', chart)).toHaveLength(5)
    }
    // No legend box: a name stands at a height of its own beside the plot.
    expect(all('.sim-dock-chart__name--placed').every((el) => el.style.top !== '')).toBe(true)
    expect(words(q('[data-testid="sim-dock-foot"]'))).toBe('Mon to Fri: the days. Shaded: outside office hours. The upright line: the playhead. Click a chart to go to that moment.')
  })

  it('has hours under the charts of a day', () => {
    stage({ name: 'A working day', clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 7 } })
    show()
    const names = all('.sim-dock-chart__tick-name', chartOf('waiting')).map(words)
    expect(names.length).toBeGreaterThan(1)
    expect(names.every((name) => /^\d\d:00$/.test(name))).toBe(true)
    // The run's own first and last moment, not the first and the last name under the charts.
    expect(words(q('[data-testid="sim-dock-foot"]'))).toMatch(/^09:00 to 17:00: the hours\. /)
  })

  it('says which hours with their days when the run goes past one day', () => {
    stage({ name: 'A day and a night', clock: { day: 0, hour: 9, lasts: 24 * HOUR, seed: 7 } })
    show()
    expect(words(q('[data-testid="sim-dock-foot"]'))).toMatch(/^Mon 09:00 to Tue 09:00: the hours\. /)
  })

  it('says the days of the week under a run of more than one week, where their names come round again', () => {
    stage({ name: 'Two weeks', clock: { day: 0, hour: 9, lasts: 14 * DAY, seed: 7 } })
    show()
    expect(all('.sim-dock-chart__tick', chartOf('waiting')).length).toBeGreaterThan(7)
    expect(words(q('[data-testid="sim-dock-foot"]'))).toMatch(/^The days of the week\. /)
  })

  it('moves the playhead of every chart with the clock, and renders nothing for it', () => {
    stage()
    let commits = 0
    act(() =>
      root.render(
        <Profiler id="dock" onRender={() => commits++}>
          <Dock />
        </Profiler>,
      ),
    )
    const before = commits
    const html = host.innerHTML
    const heads = all('.sim-dock-chart__playhead')
    expect(heads).toHaveLength(4)
    expect(heads.map(shift)).toEqual([0, 0, 0, 0])
    act(() => useRun.setState({ time: 5 * DAY * 0.25, playing: true }))
    act(() => useRun.setState({ time: 5 * DAY * 0.5 }))
    // Half way through the week is half way across a plot of 240 px.
    expect(heads.map(shift)).toEqual([120, 120, 120, 120])
    expect(heads.every((head) => head.classList.contains('sim-dock-chart__playhead--gliding'))).toBe(true)
    act(() => useRun.setState({ playing: false }))
    expect(heads.some((head) => head.classList.contains('sim-dock-chart__playhead--gliding'))).toBe(false)
    expect(commits).toBe(before)
    // Nothing but the four lines moved.
    for (const head of heads) head.style.transform = 'translateX(0.00px)'
    expect(host.innerHTML).toBe(html)
  })

  it('gives every line its dashed twin, in the same colour, while two runs are compared', () => {
    stage({ changes: [SECOND_REVIEWER] })
    show()
    expect(all('.sim-dock-chart__line--twin')).toHaveLength(0)
    expect(all('.sim-dock-chart__name-was')).toHaveLength(0)
    act(() => useRun.getState().compare('asDrawn'))
    settle(() => useRun.getState().comparing?.run != null)
    for (const chart of all('.sim-dock-chart')) {
      const lines = all<SVGPathElement>('.sim-dock-chart__line:not(.sim-dock-chart__line--twin)', chart)
      const twins = all<SVGPathElement>('.sim-dock-chart__line--twin', chart)
      expect(lines.length).toBeGreaterThan(0)
      expect(twins.map((twin) => [twin.dataset.line, twin.getAttribute('stroke')])).toEqual(lines.map((line) => [line.dataset.line, line.getAttribute('stroke')]))
      expect(all('.sim-dock-chart__name--placed .sim-dock-chart__name-was', chart)).toHaveLength(lines.length)
    }
    // With two reviewers fewer wait than with the one that is drawn: the twin of the reviewer's line ends higher.
    const end = (path: SVGPathElement) => Number(/ ([\d.]+)$/.exec(path.getAttribute('d')!)![1])
    const waiting = chartOf('waiting')
    expect(end(q<SVGPathElement>('.sim-dock-chart__line--twin[data-line="reviewer"]', waiting)!)).toBeLessThan(end(q<SVGPathElement>('.sim-dock-chart__line[data-line="reviewer"]:not(.sim-dock-chart__line--twin)', waiting)!))
    act(() => useRun.getState().compare(null))
    expect(all('.sim-dock-chart__line--twin')).toHaveLength(0)
  })

  it('keeps the last lines while the next run is being worked out', () => {
    stage()
    show()
    const line = () => q<SVGPathElement>('.sim-dock-chart__line[data-line="reviewer"]', chartOf('waiting'))?.getAttribute('d')
    const was = line()
    expect(was).toBeTruthy()
    act(() => useDoc.getState().updateNode('reviewer', { factory: { workers: 6 } }))
    expect(useRun.getState().status).not.toBe('ready')
    expect(all('.sim-dock-chart')).toHaveLength(4)
    expect(line()).toBe(was)
    settle()
    expect(line()).not.toBe(was)
  })

  it('drops the last lines with their document when another one comes onto the stage', () => {
    stage()
    show()
    expect(all('.sim-dock-chart')).toHaveLength(4)
    const first = useRun.getState().run!
    // Another factory comes onto the stage: the run goes with its document.
    act(() => useDoc.getState().setDocument({ ...lineWithReviewer(), id: 'another', name: 'Another factory' }))
    expect(useRun.getState().run).toBeNull()
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('There is no run yet. Press Space to play this scenario.')
    // While its first run is worked out the charts of the document that is gone do not come back.
    act(() => useRun.setState({ run: first, status: 'working' }))
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Working it out…')
    act(() => useRun.getState().rerun())
    settle()
    expect(all('.sim-dock-chart')).toHaveLength(4)
    // The same when the dock never sees the moment with no run: the lines are of a document that is gone.
    act(() => {
      useDoc.getState().setDocument({ ...lineWithReviewer(), id: 'a third', name: 'A third factory' })
      useRun.setState({ run: first, status: 'working' })
    })
    expect(all('.sim-dock-chart')).toHaveLength(0)
    expect(words(q('[data-testid="sim-dock-nothing"]'))).toBe('Working it out…')
  })

  it('names a line as its shape is named now: a rename brings no new run', () => {
    stage()
    show()
    const names = () => all('.sim-dock-chart__name--placed .sim-dock-chart__name-text', chartOf('waiting')).map(words)
    expect(names()).toContain('Reviewer')
    const run = useRun.getState().run
    const line = q<SVGPathElement>('.sim-dock-chart__line[data-line="reviewer"]', chartOf('waiting'))!.getAttribute('d')
    act(() => useDoc.getState().updateNode('reviewer', { label: 'Review team' }))
    expect(useRun.getState().run).toBe(run)
    expect(names()).toContain('Review team')
    expect(names()).not.toContain('Reviewer')
    // The same line under another name.
    expect(q<SVGPathElement>('.sim-dock-chart__line[data-line="reviewer"]', chartOf('waiting'))!.getAttribute('d')).toBe(line)
    act(() => useDoc.getState().undo())
    expect(names()).toContain('Reviewer')
    expect(names()).not.toContain('Review team')
  })

  it('says what the run notes when the rule stands on the slice of a mark', () => {
    stage({ changes: [{ ...SECOND_REVIEWER, from: 2 * DAY, say: 'A second reviewer from Wednesday' }] })
    show()
    const mark = q('.sim-dock-chart__mark', chartOf('waiting'))!
    expect(mark.getAttribute('aria-label')).toMatch(/^Wed 09:00: /)
    const sentence = mark.getAttribute('aria-label')!.replace(/^Wed 09:00: /, '')
    expect(words(q('[data-testid="sim-dock-foot"]'))).toContain('A mark under a chart: something the run notes; point at it.')
    // Two days into five are slice 48 of 120: the keys go there from the playhead.
    act(() => useRun.getState().seek(((47 + 0.5) / 120) * 5 * DAY))
    act(() => chartOf('waiting').focus())
    key(chartOf('waiting'), 'ArrowRight')
    // The rule stands in the middle of its slice; the mark is said with its own moment.
    expect(words(q('[data-testid="sim-dock-foot"]'))).toBe(`Wed 09:30. Wed 09:00: ${sentence.replace(/\.$/, '')}. Enter moves the playhead there.`)
    expect(words(q('[role="status"]', chartOf('waiting')))).toMatch(/^Wed 09:30: /)
    expect(words(q('[role="status"]', chartOf('waiting')))).toContain(`. Wed 09:00: ${sentence}`)
    key(chartOf('waiting'), 'ArrowRight')
    expect(words(q('[data-testid="sim-dock-foot"]'))).toBe('Wed 10:30. Enter moves the playhead there.')
  })

  it('brings the chart that takes the keyboard into view, where the fourth is reached by scrolling', () => {
    stage()
    show()
    const row = q('[data-testid="sim-dock-charts"]')!
    // Three charts of 310 px in a row of 932 px: the fourth starts where the row ends.
    place(row, 52, 932)
    all('.sim-dock-chart').forEach((chart, i) => place(chart, 52 + i * 310.67, 310.67))
    act(() => chartOf('leadTime').focus())
    expect(row.scrollLeft).toBe(0)
    act(() => chartOf('spent').focus())
    expect(row.scrollLeft).toBeCloseTo(4 * 310.67 - 932, 5)
    // Scrolled so, the first chart is out at the left: the keyboard going back brings it in again.
    all('.sim-dock-chart').forEach((chart, i) => place(chart, 52 + i * 310.67 - row.scrollLeft, 310.67))
    act(() => chartOf('waiting').focus())
    expect(row.scrollLeft).toBeCloseTo(0, 0)
  })

  it('shows one rule across all four charts, and says its moment under them', () => {
    stage()
    show()
    expect(all('.sim-dock-chart__rule')).toHaveLength(0)
    act(() => chartOf('arrived').focus())
    key(chartOf('arrived'), 'ArrowRight')
    const rules = all('.sim-dock-chart__rule')
    expect(rules).toHaveLength(4)
    // From the playhead at the start: the second of 120 slices, in every chart.
    expect(rules.map(shift)).toEqual([3, 3, 3, 3])
    expect(words(q('[data-testid="sim-dock-foot"]'))).toBe('Mon 10:30. Enter moves the playhead there.')
    // The values at that moment stand at the rule, one for each line of each chart.
    for (const chart of all('.sim-dock-chart')) expect(all('.sim-dock-chart__tag', chart)).toHaveLength(all('.sim-dock-chart__line', chart).length)
    key(chartOf('arrived'), 'Enter')
    expect(useRun.getState().time).toBe(5400)
    act(() => chartOf('arrived').blur())
    expect(all('.sim-dock-chart__rule')).toHaveLength(0)
    expect(words(q('[data-testid="sim-dock-foot"]'))).toMatch(/^Mon to Fri: the days\./)
  })

  it('selects the shape of a line when its name is clicked', async () => {
    stage()
    show()
    const name = all<HTMLButtonElement>('button.sim-dock-chart__name--placed', chartOf('waiting')).find((el) => words(q('.sim-dock-chart__name-text', el)) === 'Reviewer')!
    expect(name.tabIndex).toBe(-1)
    act(() => name.click())
    // The session brings the shape into view: at once when it is in the open diagram.
    await act(async () => {
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })
    expect(useUI.getState().selection.nodeIds).toEqual(['reviewer'])
    // What arrived is no shape: its name is no button.
    expect(all('button', chartOf('arrived'))).toHaveLength(0)
  })
})

describe('one chart, from a chart and an axis written out (10.1)', () => {
  const chart: Chart = {
    id: 'waiting',
    title: 'Waiting in line',
    unit: 'count',
    more: 'and 9 more',
    lines: [
      { id: 'reviewer', name: 'Reviewer', values: [0, 40, 96, 146], twin: [0, 60, 132, 211], last: '146', at: 'reviewer' },
      { id: 'agent', name: 'Coding agent', values: [1, 2, 0, 5], last: '5', at: 'agent' },
      { id: 'failed', name: 'Failed', values: [0, 0, 1, 1], last: '1', tone: 'bad' },
    ],
    levels: [{ value: 200, say: 'No more than 200 may wait' }],
  }
  const axis: TimeAxis = {
    length: 4 * DAY,
    ticks: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((label, day) => ({ at: day * DAY, label })),
    nights: [
      [8 * HOUR, DAY],
      [DAY + 8 * HOUR, 2 * DAY],
    ],
    marks: [{ at: 1.5 * DAY, say: 'Reviewers: 1 person, now 2' }],
  }
  const colors = { reviewer: '#41e0ff', agent: '#ffb627' }
  const sayMoment = (time: number) => `hour ${Math.round(time / HOUR)}`
  let seeks: number[] = []
  let named: string[] = []

  function Held({ shown = chart }: { shown?: Chart }) {
    const [rule, setRule] = useState<number | null>(null)
    return (
      <LineChart chart={shown} axis={axis} colors={colors} rule={rule} onRule={(slice) => setRule(slice)} onSeek={(time) => seeks.push(time)} onName={(line) => named.push(line.id)} sayMoment={sayMoment} first />
    )
  }

  function draw(shown?: Chart): HTMLElement {
    seeks = []
    named = []
    act(() => root.render(<Held shown={shown} />))
    return q('.sim-dock-chart')!
  }

  it('has its title, what is left out, and a line for each line in the colour it is given', () => {
    const el = draw()
    expect(el.getAttribute('aria-label')).toBe('Waiting in line, and 9 more')
    expect(words(q('.sim-dock-chart__title', el))).toBe('Waiting in lineand 9 more')
    const lines = all<SVGPathElement>('.sim-dock-chart__line:not(.sim-dock-chart__line--twin)', el)
    expect(lines.map((line) => [line.dataset.line, line.getAttribute('stroke')])).toEqual([
      ['reviewer', '#41e0ff'],
      ['agent', '#ffb627'],
      // A line nobody gave a colour is drawn in the colour of the text.
      ['failed', 'currentColor'],
    ])
    // One axis from zero to 250, the round number above 211, on 240 by 96 px: four values in the middles of four slices.
    expect(lines[0].getAttribute('d')).toBe('M30.0 95.0L90.0 80.8L150.0 60.8L210.0 43.0')
  })

  it('draws the compared run dashed in the same colour, and writes its last value after "was"', () => {
    const el = draw()
    const twins = all<SVGPathElement>('.sim-dock-chart__line--twin', el)
    expect(twins.map((twin) => [twin.dataset.line, twin.getAttribute('stroke')])).toEqual([['reviewer', '#41e0ff']])
    expect(twins[0].getAttribute('d')).toBe('M30.0 95.0L90.0 73.6L150.0 48.0L210.0 19.9')
    expect(all('.sim-dock-chart__name--placed', el).map(words)).toEqual(['Reviewer146was 211', 'Coding agent5', 'Failed1'])
  })

  it('writes the compared run\'s own word after "was", not the last value of its line', () => {
    // The twin's line ends at 211 in its last slice; its run says 3.3 days, as the card does.
    const el = draw({ ...chart, lines: [{ ...chart.lines[0], twinLast: '3.3 days' }, { ...chart.lines[1], twin: [0, 1, 2, 9], twinLast: 'none' }, chart.lines[2]] })
    expect(all('.sim-dock-chart__name--placed', el).map((name) => words(q('.sim-dock-chart__name-was', name)))).toEqual(['was 3.3 days', 'was none', ''])
    // The names that give the column its width say the same.
    expect(all('.sim-dock-chart__names-sizer .sim-dock-chart__name-was', el).map(words)).toEqual(['was 3.3 days', 'was none'])
    // At the rule the values are those of the moment, the twin's own.
    act(() => el.focus())
    key(el, 'ArrowRight')
    expect(all('.sim-dock-chart__tag', el).map(words)).toEqual(['40, was 60', '2, was 1', '0'])
  })

  it('says of a lead-time line that the number at its end is the whole run\'s, and calls the line by its name alone at the rule', () => {
    // A lead-time line ends on what finished last; the number named at its end is the run's own, as the card has it.
    const leadTime: Chart = {
      id: 'leadTime',
      title: 'Lead time of what finished',
      unit: 'time',
      lines: [
        { id: 'typical', name: 'Typical', values: [0, HOUR, 2 * HOUR, 3 * HOUR], last: 'the run typical' },
        { id: 'slow', name: 'Slow', values: [0, 2 * HOUR, 4 * HOUR, 6 * HOUR], last: 'the run slow' },
      ],
    }
    const el = draw(leadTime)
    const names = all('.sim-dock-chart__name--placed', el)
    expect(names.map((name) => words(q('.sim-dock-chart__name-text', name)))).toEqual(['Typical, whole run', 'Slow, whole run'])
    expect(names.map((name) => words(q('.sim-dock-chart__name-value', name)))).toEqual(['the run typical', 'the run slow'])
    // The number goes under the name, so that the name is no wider than one with its value beside it.
    expect(names.map((name) => all('.sim-dock-chart__name-row', name).map(words))).toEqual([
      ['Typical, whole run', 'the run typical'],
      ['Slow, whole run', 'the run slow'],
    ])
    // The names that give the column its width have the same words.
    expect(all('.sim-dock-chart__names-sizer .sim-dock-chart__name-text', el).map(words)).toEqual(['Typical, whole run', 'Slow, whole run'])
    // At the rule the value is the moment's, and the line is called by its name alone.
    act(() => el.focus())
    key(el, 'ArrowRight')
    expect(words(q('.sim-dock-chart__said', el))).toMatch(/: Typical \S.*; Slow \S/)
    expect(words(q('.sim-dock-chart__said', el))).not.toContain('whole run')
    // A chart whose lines are named with the value they end at says the name and nothing more.
    expect(all('.sim-dock-chart__name-of', draw())).toHaveLength(0)
  })

  it('names zero, the half and the top of its one axis', () => {
    const el = draw()
    expect(all('.sim-dock-chart__value:not(.sim-dock-chart__value--sizer)', el).map(words)).toEqual(['0', '125', '250'])
    expect(all('.sim-dock-chart__grid', el)).toHaveLength(3)
    expect(all('.sim-dock-chart__grid--foot', el)).toHaveLength(1)
  })

  it('stands each name at the end of its line, apart from the next, with no legend box', () => {
    // Nothing compared: a name is one line of 13 px, level with the end of its line.
    const el = draw({ ...chart, lines: chart.lines.map((line) => ({ ...line, twin: undefined })) })
    const tops = all('.sim-dock-chart__name--placed', el).map((name) => Number.parseFloat(name.style.top))
    // The axis runs to the level at 200: Reviewer ends at 146 of it. The two that end near zero are pushed apart by the height of a name.
    expect(tops[0]).toBeCloseTo(6 + (1 - 146 / 200) * 89 - 6.5, 1)
    expect(tops[2] - tops[1]).toBeCloseTo(13, 5)
    expect(tops[2]).toBeCloseTo(96 - 13, 5)
    expect(all('.sim-dock-chart__name-row--under', el)).toHaveLength(0)
  })

  it('gives a name two lines while two runs are compared, the value and "was" under the name', () => {
    const el = draw()
    const names = all('.sim-dock-chart__name--placed', el)
    expect(names.map((name) => all('.sim-dock-chart__name-row', name).map(words))).toEqual([
      ['Reviewer', '146was 211'],
      ['Coding agent', '5'],
      ['Failed', '1'],
    ])
    // Three names of 26 px in 96 px: each as near the end of its line as the others allow.
    expect(names.map((name) => Number.parseFloat(name.style.top))).toEqual([18, 44, 70])
  })

  it('draws a level as a thin line with its words', () => {
    const el = draw()
    const level = q<SVGLineElement>('.sim-dock-chart__level', el)!
    expect(level.getAttribute('y1')).toBe(String(6 + (1 - 200 / 250) * 89))
    expect(words(q('.sim-dock-chart__level-name', el))).toBe('No more than 200 may wait')
  })

  it('has the days, the nights and a mark for what the run notes under and behind the lines', () => {
    const el = draw()
    expect(all('.sim-dock-chart__tick', el)).toHaveLength(5)
    // A day is 60 px: every name fits but the last, which would start at the very end.
    expect(all('.sim-dock-chart__tick-name', el).map(words)).toEqual(['Mon', 'Tue', 'Wed', 'Thu'])
    expect(all<SVGRectElement>('.sim-dock-chart__night', el).map((night) => [night.getAttribute('x'), night.getAttribute('width')])).toEqual([
      ['20', '40'],
      ['80', '40'],
    ])
    // A mark is named for a screen reader; what it says to the eye is in the read-out at the rule.
    expect(all('.sim-dock-chart__mark', el).map((mark) => mark.getAttribute('aria-label'))).toEqual(['hour 36: Reviewers: 1 person, now 2'])
    expect(all('.sim-dock-chart__time title', el)).toHaveLength(0)
  })

  it('makes the name of a shape a button for the pointer, and no other name', () => {
    const el = draw()
    const buttons = all<HTMLButtonElement>('button.sim-dock-chart__name', el)
    expect(buttons.map((button) => words(q('.sim-dock-chart__name-text', button)))).toEqual(['Reviewer', 'Coding agent'])
    expect(buttons.every((button) => button.tabIndex === -1)).toBe(true)
    act(() => buttons[1].click())
    expect(named).toEqual(['agent'])
    // What a click does is said by the kit's tooltip, not by the browser's own.
    expect(buttons.some((button) => button.hasAttribute('title'))).toBe(false)
  })

  it('puts the rule where the pointer is, on the plot and on the time axis, and a click moves the playhead onto it', () => {
    const el = draw()
    const plot = q('.sim-dock-chart__plot', el)!
    const strip = q('.sim-dock-chart__time', el)!
    // Four slices of 60 px, from 100 px on.
    place(plot, 100, 240)
    place(strip, 100, 240)
    expect(q('.sim-dock-chart__rule', el)).toBeNull()
    pointer(plot, 'pointermove', 160)
    expect(shift(q('.sim-dock-chart__rule', el))).toBe(90)
    expect(all('.sim-dock-chart__tag', el).map(words)).toEqual(['40, was 60', '2', '0'])
    // A click comes in whole px and may fall a slice beside the pointer: the playhead goes to the rule all the same.
    pointer(plot, 'click', 159)
    expect(seeks).toEqual([1.5 * DAY])
    pointer(plot, 'pointermove', 339)
    pointer(plot, 'click', 339)
    expect(seeks).toEqual([1.5 * DAY, 3.5 * DAY])
    // The pointer gone, the rule goes; a click that no move came before is placed by itself.
    pointer(plot, 'pointerleave')
    expect(q('.sim-dock-chart__rule', el)).toBeNull()
    pointer(plot, 'click', 230)
    expect(seeks).toEqual([1.5 * DAY, 3.5 * DAY, 2.5 * DAY])
    // Under the plot, at the mark of a day and a half: the rule stands on its slice.
    pointer(strip, 'pointermove', 190)
    expect(shift(q('.sim-dock-chart__rule', el))).toBe(90)
    pointer(strip, 'click', 190)
    expect(seeks).toEqual([1.5 * DAY, 3.5 * DAY, 2.5 * DAY, 1.5 * DAY])
  })

  it('says so when it has no line to draw', () => {
    const el = draw({ id: 'waiting', title: 'Waiting in line', unit: 'count', lines: [] })
    expect(words(q('.sim-dock-chart__none', el))).toBe('Nothing waited in line in this run.')
    expect(all('svg', el)).toHaveLength(0)
  })

  it('moves the rule a slice with the arrows, reads the values out, and Enter moves the playhead', () => {
    const el = draw()
    expect(el.tabIndex).toBe(0)
    expect(el.hasAttribute('data-sim-dock-first')).toBe(true)
    const said = () => words(q('[role="status"]', el))
    act(() => el.focus())
    expect(q('.sim-dock-chart__rule', el)).toBeNull()
    expect(said()).toBe('')
    // Enter with no rule moves nothing.
    key(el, 'Enter')
    expect(seeks).toEqual([])
    // The playhead is at the start: the rule starts from its slice.
    key(el, 'ArrowRight')
    expect(shift(q('.sim-dock-chart__rule', el))).toBe(90)
    // The values, the lines that are left out, and what the run notes in that slice.
    expect(said()).toBe('hour 36: Reviewer 40, was 60; Coding agent 2; Failed 0; and 9 more. Reviewers: 1 person, now 2')
    expect(all('.sim-dock-chart__tag', el).map(words)).toEqual(['40, was 60', '2', '0'])
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    // Not past the last slice.
    expect(shift(q('.sim-dock-chart__rule', el))).toBe(210)
    expect(said()).toBe('hour 84: Reviewer 146, was 211; Coding agent 5; Failed 1; and 9 more')
    // Near the right end the values stand to the left of the rule.
    expect(all('.sim-dock-chart__tag--left', el)).toHaveLength(3)
    key(el, 'ArrowLeft')
    expect(said()).toBe('hour 60: Reviewer 96, was 132; Coding agent 0; Failed 1; and 9 more')
    key(el, 'Enter')
    expect(seeks).toEqual([2.5 * DAY])
    // A chord is not the chart's: the rule stays where it is.
    key(el, 'ArrowLeft', { shiftKey: true })
    key(el, 'ArrowLeft', { metaKey: true })
    expect(said()).toBe('hour 60: Reviewer 96, was 132; Coding agent 0; Failed 1; and 9 more')
    // The keyboard leaving takes the rule with it.
    act(() => el.blur())
    expect(q('.sim-dock-chart__rule', el)).toBeNull()
    expect(said()).toBe('')
  })

  it('starts the rule from where the playhead is', () => {
    act(() => useRun.setState({ time: 2.2 * DAY }))
    const el = draw()
    act(() => el.focus())
    key(el, 'ArrowLeft')
    // The playhead is in the third slice: one to the left is the second.
    expect(shift(q('.sim-dock-chart__rule', el))).toBe(90)
    expect(shift(q('.sim-dock-chart__playhead', el))).toBe(132)
  })

  it('keeps the arrows it uses from the stage', () => {
    const el = draw()
    act(() => el.focus())
    const seen: string[] = []
    const listen = (e: KeyboardEvent) => seen.push(e.key)
    window.addEventListener('keydown', listen)
    key(el, 'ArrowRight')
    key(el, 'Enter')
    key(el, 'a')
    window.removeEventListener('keydown', listen)
    expect(seen).toEqual(['a'])
  })
})
