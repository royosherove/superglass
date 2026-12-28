// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../../../commands/meta'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { factoryGraph, openScenario, useRun } from '../../../../factory'
import { createDocument } from '../../../../model/defaults'
import type { ArchDocument, ID, RunSummary, Scenario } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { startStoreSync } from '../../../../store/sync'
import { useUI } from '../../../../store/uiStore'
import { loadRestsOn } from '../../quietDrawing/actions'
import { RUN_AGAIN, RUN_AGAIN_TITLE } from '../../shellWords'
import { KEEP_WHAT_IF_ROW, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_ROW } from '../../whatIfWords'
import { lineWithReviewer } from '../model/fixtures'
import { numbersNobodySet } from '../model/numbers'
import { FACTORY_PRESETS, offersFor } from '../model/presets'
import * as session from '../session'
import { ARRIVES_WHOLE_RUN } from '../simulateWords'
import { initialSimulate, useSimulate } from '../store'
import { forgetLoadFold } from './loadFold'
import { Panel } from './Panel'
import { madeToSayNothing } from '../../../../model/testing/madeToSayNothing'

/**
 * The Simulate tab in a DOM without layout, on the real stores, with the actions of `session.ts` replaced by
 * spies: what each section shows of the scenario in hand, and that each control calls the right action with the
 * right arguments. What the actions then do is `session.test.ts`; how the tab looks and where its sections sit
 * is checked in the running app.
 */

vi.mock('../session', async (importOriginal) => {
  const real = await importOriginal<typeof import('../session')>()
  return {
    ...real,
    whatIfMenuItems: vi.fn(),
    setLoad: vi.fn(),
    setLength: vi.fn(),
    setSourceRate: vi.fn(),
    dropOwnChange: vi.fn(),
    dropExpectation: vi.fn(),
    editScenario: vi.fn(),
    selectStation: vi.fn(),
    putOnStage: vi.fn(),
    compareWith: vi.fn(),
    tryPreset: vi.fn(),
    nameWhatIf: vi.fn(),
    copyWhatIf: vi.fn(),
    dropWhatIf: vi.fn(),
    dropChange: vi.fn(),
    adoptWhatIf: vi.fn(),
    keepWhatIf: vi.fn(),
  }
})

const actual = await vi.importActual<typeof import('../session')>('../session')
const spy = vi.mocked(session)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing: the kit's lists ask for their highlighted row to be in view.
Element.prototype.scrollIntoView ??= () => {}

let host: HTMLDivElement
let root: Root
let stopSync: () => void
const initialRun = useRun.getState()

const HOUR = 3600
const DAY = 86_400

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const texts = (selector: string) => all(selector).map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
const section = (name: string) => q(`.sim-panel-${name}`)!
const button = (label: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLButtonElement>('button')].find((el) => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === label)!
const combo = (name: string) => all('[role="combobox"]').find((el) => (el.getAttribute('aria-label') ?? el.closest('.k-field')?.querySelector('.k-field__label')?.textContent) === name)!
const options = () => all('[role="listbox"] [role="option"]')
const menuRows = () => all('[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemcheckbox"]')
const menuRow = (label: string) => menuRows().find((row) => row.querySelector('.k-menu__label')?.textContent === label)!
const radios = () => all('[role="radio"]')
const radio = (name: string) => radios().find((el) => el.textContent?.trim() === name)!
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** The fold of "Compared with": the last thing in "What if". */
const fold = () => q('.sim-panel-fold')
const unfold = () => click(fold()!)

/** The five ready-made what-ifs of the specification (10.6), in its order. */
const THE_FIVE = ['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people']

function click(el: HTMLElement): void {
  act(() => el.click())
}

function press(el: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  act(() => {
    el.dispatchEvent(event)
  })
  return event
}

/** A pointer event as jsdom can make one: it has no PointerEvent of its own. */
function pointer(type: string, pointerType: string, init: MouseEventInit = {}): Event {
  const event = new MouseEvent(type, { bubbles: true, ...init })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  return event
}

/** The pointer arrives on an element from outside it: React hears of that through the event a browser sends for it. */
function enter(el: HTMLElement, pointerType = 'mouse'): void {
  act(() => void el.dispatchEvent(pointer('pointerover', pointerType, { relatedTarget: document.body })))
}

/** The pointer moves, and is over that element now. */
function move(el: HTMLElement): void {
  act(() => void el.dispatchEvent(pointer('pointermove', 'mouse')))
}

/** Types into a controlled input the way React expects to hear about it. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Chooses a row of a kit select. */
function choose(name: string, option: string): void {
  click(combo(name))
  click(options().find((row) => row.querySelector('.k-menu__label')?.textContent === option)!)
}

const WEEK: Partial<Omit<Scenario, 'id'>> = { name: 'A week of tickets', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 7 } }

const SECOND_REVIEWER = { id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
const FASTER_AGENT = { id: 'w2', name: 'A faster agent', changes: [{ target: { node: 'agent' }, set: { takes: 300 } }, { target: { edge: 'askModel' }, set: { times: 2 } }] }
const EMPTY = { id: 'w3', name: 'Not yet', changes: [] }

/** Puts the small factory (or `doc`) on the stage with one scenario of its own in hand, and draws the tab. */
function open({ whatIfs, ...scenario }: Partial<Omit<Scenario, 'id'>> = WEEK, doc: ArchDocument = lineWithReviewer()): ID {
  let id = ''
  act(() => {
    useDoc.getState().setDocument(doc)
    id = useDoc.getState().addScenario({ ...WEEK, ...scenario })
    // A new scenario starts with no what-if: they are put in as the view puts them in, by changing it.
    if (whatIfs) useDoc.getState().updateScenario(id, { whatIfs: structuredClone(whatIfs) })
    useUI.getState().setScenario(id)
  })
  act(() => root.render(<Panel />))
  return id
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.clearAllMocks()
  // The list of "+" is the session's one list, as it is: what its rows then do is the session's own doing.
  spy.whatIfMenuItems.mockImplementation(() => actual.whatIfMenuItems())
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useRun.setState(initialRun, true)
  useSimulate.setState(initialSimulate())
  // The fold of "Load" is kept for the session, and every test is a session of its own: none finds what the one before it left.
  forgetLoadFold()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tab', () => {
  it('has three sections and a foot, in the order of the specification: Load, What if, Expect, and one line', () => {
    open({ expects: [{ measure: 'done', is: 'over', value: 0 }] })
    expect(texts('[data-testid="simulate-panel"] > section h3')).toEqual(['Load', 'What if', 'What this scenario should reach'])
    expect(all('[data-testid="simulate-panel"] > section h3 button[aria-expanded]').map((el) => el.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'true'])
    // The foot is the last thing in the tab, and no section: it has no title and never folds.
    const foot = q('[data-testid="simulate-panel"]')!.lastElementChild!
    expect(foot.matches('footer.sim-panel-foot')).toBe(true)
    expect(foot.querySelector('h3, button[aria-expanded]')).toBeNull()
    expect(foot.textContent).toContain('A model, not a forecast.')
    click(q('.sim-panel-expect h3 button[aria-expanded]')!)
    expect(q('.sim-panel-expect h3 button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('has no section "What this scenario should reach" for a scenario that expects nothing, and none of the first version\'s other two', () => {
    open()
    expect(texts('[data-testid="simulate-panel"] > section h3')).toEqual(['Load', 'What if'])
    expect(q('[data-testid="simulate-panel"]')!.textContent).not.toMatch(/In this scenario|This is a model/)
  })

  it('stands still while the run plays: the playhead moving draws nothing again', async () => {
    open({ whatIfs: [SECOND_REVIEWER], expects: [{ measure: 'done', is: 'over', value: 0 }] })
    act(() => useRun.getState().rerun())
    let changed = 0
    const watch = new MutationObserver((records) => {
      changed += records.length
    })
    watch.observe(host, { subtree: true, childList: true, characterData: true, attributes: true })
    act(() => useRun.setState({ time: 3 * HOUR, playing: true, beat: 4 }))
    act(() => useRun.setState({ time: 4 * HOUR }))
    await Promise.resolve()
    watch.disconnect()
    expect(changed).toBe(0)
  })

  it('follows the scenario in hand', () => {
    open()
    expect(combo('Runs for').textContent).toBe('A working week')
    act(() => {
      const other = useDoc.getState().addScenario({ name: 'One ticket', load: 'one' })
      useUI.getState().setScenario(other)
    })
    expect(combo('Work arrives').textContent).toBe('Only what is listed here')
    expect(combo('Runs for').textContent).toBe('Until the work is done')
  })
})

describe('Load', () => {
  /** The fields of what is listed: how many each start sends. */
  const counts = () => all('.sim-panel-start input') as HTMLInputElement[]

  it('says how work arrives and changes it through setLoad', () => {
    open()
    expect(combo('Work arrives').textContent).toBe(ARRIVES_WHOLE_RUN)
    choose('Work arrives', 'Only what is listed here')
    expect(spy.setLoad).toHaveBeenCalledExactlyOnceWith('one')
  })

  it('offers the lengths of a run and sets one through setLength', () => {
    open()
    click(combo('Runs for'))
    expect(options().map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual([
      'A working day',
      'A day and a night',
      'A working week',
      'A whole week',
      'A month',
      'Until the work is done',
    ])
    click(options()[4])
    expect(spy.setLength).toHaveBeenCalledExactlyOnceWith('month')
  })

  it('offers "Until the work is done" only with "Only what is listed here"', () => {
    open()
    click(combo('Runs for'))
    expect(options()[5].getAttribute('aria-disabled')).toBe('true')
    click(options()[5])
    expect(spy.setLength).not.toHaveBeenCalled()
    act(() => root.unmount())
    root = createRoot(host)
    open({ load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    click(combo('Runs for'))
    expect(options()[5].getAttribute('aria-disabled')).toBeNull()
    click(options()[2])
    expect(spy.setLength).toHaveBeenCalledExactlyOnceWith('week')
  })

  it('shows a length of its own in words, and a stream with no length as the working day it runs for', () => {
    open({ clock: { day: 0, hour: 9, lasts: 2 * DAY, seed: 1 } })
    expect(combo('Runs for').textContent).toBe('2 days')
    act(() => useDoc.getState().updateScenario(openScenario().id, { clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }))
    expect(combo('Runs for').textContent).toBe('A working day')
  })

  it('sets the day and the hour a run starts on through editScenario', () => {
    open({ clock: { day: 2, hour: 14, lasts: DAY, seed: 1 } })
    expect(combo('The day the run starts on').textContent).toBe('Wed')
    expect(combo('The hour the run starts at').textContent).toBe('14:00')
    choose('The day the run starts on', 'Fri')
    choose('The hour the run starts at', '07:00')
    expect(spy.editScenario).toHaveBeenCalledTimes(2)
    const draft = structuredClone(openScenario())
    for (const [change] of spy.editScenario.mock.calls) change(draft)
    expect(draft.clock).toEqual({ day: 4, hour: 7, lasts: DAY, seed: 1 })
  })

  it('shows an hour that is not a whole one as the clock reads it', () => {
    open({ clock: { day: 0, hour: 9.5, lasts: DAY, seed: 1 } })
    expect(combo('The hour the run starts at').textContent).toBe('09:30')
  })

  it('shows a clock that names no hour at 09:00, the hour the engine works such a run out from, never at midnight', () => {
    open({ clock: { day: 0, hour: 14, lasts: DAY, seed: 1 } })
    expect(combo('The hour the run starts at').textContent).toBe('14:00')
    // No scenario the app makes lacks the hour; one made by hand may.
    act(() => useDoc.getState().updateScenario(openScenario().id, (draft) => void delete (draft.clock as { hour?: number }).hour))
    expect(openScenario().clock.hour).toBeUndefined()
    expect(combo('The hour the run starts at').textContent).toBe('09:00')
  })

  it('opens the list of a clock that names no hour at 09:00, the hour the field shows: Enter straight away keeps that hour and never writes midnight', () => {
    open({ clock: { day: 0, hour: 14, lasts: DAY, seed: 1 } })
    act(() => useDoc.getState().updateScenario(openScenario().id, (draft) => void delete (draft.clock as { hour?: number }).hour))
    const field = combo('The hour the run starts at')
    const label = (row: Element | null): string | null => row?.querySelector('.k-menu__label')?.textContent ?? null
    /** What the open list says: the row its cursor stands on, and the rows it marks as the chosen one. */
    const list = () => ({ cursor: label(document.getElementById(field.getAttribute('aria-activedescendant') ?? '')), chosen: options().filter((row) => row.getAttribute('aria-selected') === 'true').map(label) })
    /** The hour the field's calls so far write into the scenario's clock; none while they write nothing. */
    const written = (): number | undefined => {
      const draft = structuredClone(openScenario())
      for (const [change] of spy.editScenario.mock.calls) change(draft)
      return draft.clock.hour
    }
    // By the keyboard: Enter opens the list, and Enter at once chooses the row its cursor stands on.
    press(field, 'Enter')
    expect(options()).toHaveLength(24)
    const opened = list()
    press(field, 'Enter')
    expect(options()).toEqual([])
    // That row is 09:00, the hour the run starts at already: nothing is written, least of all hour 0.
    expect({ ...opened, calls: spy.editScenario.mock.calls.length, hour: written(), shows: field.textContent }).toEqual({ cursor: '09:00', chosen: ['09:00'], calls: 0, hour: undefined, shows: '09:00' })
    // One row down from there is 10:00, and Enter writes it.
    press(field, 'Enter')
    press(field, 'ArrowDown')
    expect(list().cursor).toBe('10:00')
    press(field, 'Enter')
    expect(spy.editScenario).toHaveBeenCalledTimes(1)
    expect(written()).toBe(10)
    // Opened with the pointer the list stands at 09:00 as well.
    click(field)
    expect(list()).toEqual({ cursor: '09:00', chosen: ['09:00'] })
    // An hour that is no row of the list (09:30) is still no row's: the field says it, and nothing is marked as chosen.
    press(field, 'Escape')
    act(() => useDoc.getState().updateScenario(openScenario().id, (draft) => void (draft.clock.hour = 9.5)))
    expect(field.textContent).toBe('09:30')
    click(field)
    expect(list().chosen).toEqual([])
  })

  it('lists every source with its rate, selects its shape and changes its rate for the scenario', () => {
    open()
    expect(texts('.sim-panel-source .sim-panel-name')).toEqual(['Tickets'])
    expect(texts('.sim-panel-source .sim-panel-rate')).toEqual(['starts work every 20 min'])
    expect(q('.sim-panel-source .sim-panel-tile')?.getAttribute('aria-label')).toBe('Sends work of the kind: task')
    expect(q('.sim-panel-drawn')).toBeNull()
    click(button('Tickets', section('load')))
    expect(spy.selectStation).toHaveBeenCalledExactlyOnceWith('tickets')
    click(button('How often Tickets sends'))
    expect(menuRows().map((row) => row.querySelector('.k-menu__label')?.textContent)).toEqual(['Twice as often', 'Half as often', '4 times', '10 times', 'Stops', 'As drawn'])
    expect(menuRows().map((row) => row.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false', 'false', 'true'])
    click(menuRow('Twice as often'))
    expect(spy.setSourceRate).toHaveBeenCalledExactlyOnceWith({ node: 'tickets' }, 'twice')
  })

  it('shows the rate the scenario gives a source with what is drawn in brackets, and ticks that row of its menu', () => {
    open({ changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] })
    expect(texts('.sim-panel-source .sim-panel-rate')).toEqual(['starts work every 10 min'])
    expect(texts('.sim-panel-drawn')).toEqual(['(drawn: every 20 min)'])
    click(button('How often Tickets sends'))
    expect(menuRows().map((row) => row.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false'])
  })

  it('says of a source the scenario turns off what the line under the sources says of it: "starts work only when asked"', () => {
    open({ changes: [{ target: { node: 'tickets' }, set: { every: 0 } }] })
    expect(texts('.sim-panel-source .sim-panel-rate')).toEqual(['starts work only when asked'])
    expect(texts('.sim-panel-drawn')).toEqual(['(drawn: every 20 min)'])
    // One word for one thing: the row and the scenario's own change, three lines apart, read the same.
    expect(texts('.sim-panel-own .sim-panel-line')).toEqual(['Tickets: starts work only when asked (drawn: every 20 min)'])
    expect(section('load').textContent).not.toMatch(/\bstops\b/)
    // The row of the menu that does it names the action, and keeps its name.
    click(button('How often Tickets sends'))
    expect(menuRows().map((row) => row.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false', 'true', 'false'])
    expect(menuRow('Stops')).toBeDefined()
  })

  it('says a source that is drawn to send only when asked the same way', () => {
    const doc = lineWithReviewer()
    doc.nodes.tickets.factory = { ...doc.nodes.tickets.factory, every: 0 }
    open(WEEK, doc)
    expect(texts('.sim-panel-source .sim-panel-rate')).toEqual(['starts work only when asked'])
    expect(q('.sim-panel-drawn')).toBeNull()
  })

  it('with a stream lists under the sources what the scenario sends beyond its lead, and nothing called "Bursts"', () => {
    open()
    expect(q('.sim-panel-load ul[aria-label="What is listed"]')).toBeNull()
    // The lead alone is one piece of work among what the sources send.
    act(() => useDoc.getState().updateScenario(openScenario().id, { starts: [{ at: { node: 'tickets' }, when: 0 }] }))
    expect(q('.sim-panel-load ul[aria-label="What is listed"]')).toBeNull()
    act(() =>
      useDoc.getState().updateScenario(openScenario().id, {
        starts: [
          { at: { node: 'tickets' }, when: 0, count: 1250 },
          { at: { node: 'agent' }, when: 26 * HOUR, kind: 'pull-request' },
        ],
      }),
    )
    expect(texts('.sim-panel-source .sim-panel-name')).toEqual(['Tickets'])
    expect(counts().map((field) => field.value)).toEqual(['1,250', '1'])
    expect(texts('.sim-panel-start .sim-panel-line')).toEqual(['at Tickets, at the start', 'at Coding agent, Tue 11:00, as pull request'])
    expect(counts().map((field) => field.getAttribute('aria-label'))).toEqual(['How many arrive at Tickets', 'How many arrive at Coding agent'])
    expect(section('load').textContent).not.toContain('Bursts')
    expect(texts('.sim-panel-load .sim-panel-subhead')).toEqual(['Sources'])
  })

  it('with only what is listed shows that in the place of the sources', () => {
    open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    expect(texts('.sim-panel-load .sim-panel-subhead')).toEqual(['What is listed'])
    expect(all('.sim-panel-source')).toEqual([])
    expect(counts().map((field) => field.value)).toEqual(['40'])
    expect(texts('.sim-panel-start .sim-panel-line')).toEqual(['at Tickets, at the start'])
  })

  it('writes the number of a listed start on Enter and when the field is left, once, through editScenario', () => {
    open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }, { at: { node: 'agent' }, when: DAY }] })
    const written = () => {
      const draft = structuredClone(openScenario())
      for (const [change] of spy.editScenario.mock.calls) change(draft)
      return draft.starts.map((start) => start.count)
    }
    type(counts()[0], '80')
    // What is typed is a draft in its field: nothing is written yet.
    expect(spy.editScenario).not.toHaveBeenCalled()
    expect(press(counts()[0], 'Enter').defaultPrevented).toBe(true)
    expect(spy.editScenario).toHaveBeenCalledTimes(1)
    expect(written()).toEqual([80, undefined])
    // The same number again is no edit.
    type(counts()[0], '40')
    act(() => counts()[0].focus())
    act(() => counts()[0].blur())
    expect(spy.editScenario).toHaveBeenCalledTimes(1)
    // Leaving the field writes it too; thousands may be typed with commas or spaces.
    act(() => counts()[1].focus())
    type(counts()[1], '1,250')
    act(() => counts()[1].blur())
    expect(spy.editScenario).toHaveBeenCalledTimes(2)
    expect(written()).toEqual([80, 1250])
  })

  it('keeps the number of a listed start a whole number from 1 that a file holds, and says so when it had to', () => {
    open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    const written = () => {
      const draft = structuredClone(openScenario())
      for (const [change] of spy.editScenario.mock.calls) change(draft)
      return draft.starts[0].count
    }
    type(counts()[0], '0')
    press(counts()[0], 'Enter')
    expect(written()).toBe(1)
    expect(toasts()).toEqual(['At least 1 arrives.'])
    type(counts()[0], '1,000,000')
    press(counts()[0], 'Enter')
    expect(written()).toBe(FACTORY_LIMITS.work)
    expect(toasts()).toEqual(['At least 1 arrives.', 'At most 100,000 arrive at one moment.'])
    // What is no whole number is not written: the number the scenario has is back in the field, and a sentence says why each time.
    spy.editScenario.mockClear()
    for (const text of ['many', '4.5', '1.5', '-3', '4e2', '0x10', ' ', '']) {
      act(() => useUI.setState({ toasts: [] }))
      type(counts()[0], text)
      press(counts()[0], 'Enter')
      expect(spy.editScenario, `"${text}"`).not.toHaveBeenCalled()
      expect(counts()[0].value, `"${text}"`).toBe('40')
      expect(toasts(), `"${text}"`).toEqual(['How many arrive is a whole number, 1 or more.'])
    }
    // Leaving the field with such a thing in it says the same.
    act(() => useUI.setState({ toasts: [] }))
    act(() => counts()[0].focus())
    type(counts()[0], '2.5')
    act(() => counts()[0].blur())
    expect(counts()[0].value).toBe('40')
    expect(toasts()).toEqual(['How many arrive is a whole number, 1 or more.'])
    expect(spy.editScenario).not.toHaveBeenCalled()
  })

  it('says nothing when the number of a listed start is typed again as it is, or was not touched', () => {
    open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    type(counts()[0], '40')
    press(counts()[0], 'Enter')
    act(() => counts()[0].focus())
    act(() => counts()[0].blur())
    press(counts()[0], 'Enter')
    expect(toasts()).toEqual([])
    expect(spy.editScenario).not.toHaveBeenCalled()
  })

  it('Esc takes back what was typed in a listed start first, and writes nothing', () => {
    open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    act(() => counts()[0].focus())
    type(counts()[0], '99')
    expect(press(counts()[0], 'Escape').defaultPrevented).toBe(true)
    expect(counts()[0].value).toBe('40')
    expect(document.activeElement).toBe(counts()[0])
    act(() => counts()[0].blur())
    expect(spy.editScenario).not.toHaveBeenCalled()
  })

  it('keeps the number being typed through a change of the scenario from elsewhere, and says so when what it is the number of is gone', () => {
    const id = open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }, { at: { node: 'agent' }, when: DAY, count: 3 }] })
    act(() => counts()[1].focus())
    type(counts()[1], '12')
    // Somebody else changes the scenario: the draft stays in its field, with the keyboard.
    act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.clock.hour = 10)))
    act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.starts[0].count = 50)))
    expect(counts().map((field) => field.value)).toEqual(['50', '12'])
    expect(document.activeElement).toBe(counts()[1])
    expect(toasts()).toEqual([])
    // The start is taken away under it: the field goes with it.
    act(() => useDoc.getState().updateScenario(id, (draft) => void draft.starts.pop()))
    expect(counts().map((field) => field.value)).toEqual(['50'])
    expect(toasts()).toEqual(['The listed work you were writing was removed by another change.'])
    expect(spy.editScenario).not.toHaveBeenCalled()
  })

  it('says that the scenario was removed when it goes away under a number that is being typed', () => {
    const id = open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    act(() => counts()[0].focus())
    type(counts()[0], '12')
    act(() => useDoc.getState().removeScenario(id))
    expect(toasts()).toEqual(['The scenario you were writing was removed by another change.'])
    expect(spy.editScenario).not.toHaveBeenCalled()
  })

  it('says nothing when a listed start goes away while nothing was being typed in it', () => {
    const id = open({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    act(() => counts()[0].focus())
    act(() => useDoc.getState().updateScenario(id, { starts: [] }))
    expect(toasts()).toEqual([])
  })

  it('says what arrives when only what is listed arrives and nothing is listed', () => {
    open({ load: 'one' })
    expect(texts('.sim-panel-load .sim-panel-subhead')).toEqual(['What is listed'])
    expect(section('load').textContent).toContain('None listed: one piece of work leaves Tickets at the start.')
    expect(all('.sim-panel-source')).toEqual([])
  })

  it('lists the scenario\'s own changes under the sources, in words, says when one holds for a while, and takes one out through dropOwnChange', () => {
    open({
      changes: [
        { target: { node: 'tickets' }, set: { every: 600 } },
        { target: { node: 'model' }, set: { hours: 'closed' }, from: 2 * DAY + HOUR, until: 2 * DAY + 2 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 3 * DAY + HOUR },
        { target: { node: 'agent' }, set: { workers: 8 }, until: DAY },
        { target: { node: 'reviewer' }, set: { workers: 3 }, from: DAY, until: 3 * DAY },
      ],
    })
    // They stand in Load, after the sources, and under no heading of their own.
    const own = q('.sim-panel-load ul[aria-label="What this scenario changes"]')!
    expect(own.compareDocumentPosition(q('.sim-panel-load ul[aria-label="Sources"]')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(texts('.sim-panel-load .sim-panel-subhead')).toEqual(['Sources'])
    const lines = [...own.querySelectorAll<HTMLElement>('.sim-panel-line')].map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
    // Each is `describeChange`'s sentence, with its time before it when it holds for a while.
    expect(lines).toHaveLength(5)
    expect(lines[0]).toMatch(/^Tickets.*\(drawn: every 20 min\)$/)
    expect(lines[1]).toMatch(/^Wed 10:00 to 11:00Model /)
    expect(lines[2]).toMatch(/^From Thu 10:00Reviewer /)
    expect(lines[3]).toMatch(/^Until Tue 09:00Coding agent: 8 at once \(drawn: 4\)$/)
    expect(lines[4]).toMatch(/^Tue 09:00 to Thu 09:00Reviewer: 3 at once \(drawn: 1\)$/)
    click(all('.sim-panel-own .sim-panel-x')[1])
    expect(spy.dropOwnChange).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('shows nothing of the scenario\'s own changes when it has none', () => {
    open()
    expect(q('.sim-panel-own')).toBeNull()
    expect(section('load').textContent).not.toMatch(/changes nothing/)
  })

  it('says when people work, and goes to Build to change it', () => {
    open()
    expect(section('load').textContent).toContain('People work 09:00 to 17:00, Monday to Friday.')
    click(button('Change in Build', section('load')))
    expect(useUI.getState().factoryView).toBe('build')
  })
})

describe('What if, with none yet', () => {
  it('offers the five ready-made ones of the specification in its order, greys the ones that fit nothing with the reason, and makes one through tryPreset', () => {
    open()
    expect(section('whatifs').textContent).toContain('Change one thing and see what it does.')
    expect(texts('.sim-panel-offer .sim-panel-pick')).toEqual(THE_FIVE)
    // Which of them fit this factory, and why the others do not, is the pure half's to say: the tab shows it as it is.
    const offers = offersFor(factoryGraph(), [], { scenario: openScenario(), whatIf: null })
    const five = THE_FIVE.map((name) => offers.find((offer) => offer.preset.name === name)!)
    expect(all('.sim-panel-offer .sim-panel-pick').map((el) => (el as HTMLButtonElement).disabled)).toEqual(five.map((offer) => offer.unfit !== undefined))
    expect(texts('.sim-panel-offer .sim-panel-why')).toEqual(five.flatMap((offer) => (offer.unfit === undefined ? [] : [offer.unfit])))
    // On this factory the first fits and at least one does not, so both ways are seen here.
    expect(five[0].unfit).toBeUndefined()
    expect(five.some((offer) => offer.unfit !== undefined)).toBe(true)
    expect(radios()).toEqual([])
    click(button('Twice the work', section('whatifs')))
    expect(spy.tryPreset).toHaveBeenCalledExactlyOnceWith(five[0].preset.id, [])
  })

  it('names the chord of "Try a change here", read from the registry, and of no other command', () => {
    open()
    expect(section('whatifs').textContent).toContain('Select a shape and change its numbers on the card, or pick one:')
    // The two commands of the first version are not asked: one does not exist, the other gave its chord away.
    act(() =>
      registerCommands([
        { id: 'simulate.here.edit', title: 'Edit here', group: 'Factory', keys: ['Shift+Z'], run: () => {} },
        { id: 'simulate.whatIf', title: 'What if…', group: 'Factory', keys: ['Shift+Y'], run: () => {} },
      ]),
    )
    expect(section('whatifs').textContent).toContain('Select a shape and change its numbers on the card, or pick one:')
    act(() => registerCommands([{ id: 'simulate.here', title: 'Try a change here', group: 'Factory', keys: ['Shift+Q'], run: () => {} }]))
    expect(section('whatifs').textContent).toContain('Select a shape and press')
    expect(texts('.sim-panel-first kbd, .sim-panel-first .k-kbd').join(' ')).toMatch(/Q/)
    act(() => unregisterCommands(['simulate.here.edit', 'simulate.whatIf', 'simulate.here']))
  })

  it('has nothing to compare with, and says so by leaving "Compared with" out', () => {
    open()
    expect(fold()).toBeNull()
    expect(all('[role="combobox"]').map((el) => el.getAttribute('aria-label'))).not.toContain('Compared with')
  })
})

describe('What if, the list', () => {
  const stage = (id: ID | null) => act(() => actual.putOnStage(id))

  it('lists "No what-if" and then the what-ifs in their order, the radio on the one on the stage', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'A second reviewer', 'A faster agent'])
    expect(radios().map((el) => el.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    stage('w2')
    expect(radios().map((el) => el.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
  })

  it('puts a what-if on the stage with a click, and "No what-if" with a click on its row', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    click(radio('A second reviewer'))
    expect(spy.putOnStage).toHaveBeenLastCalledWith('w1')
    click(radio('No what-if'))
    expect(spy.putOnStage).toHaveBeenLastCalledWith(null)
  })

  it('is one tab stop: arrows move through it, Enter puts the row on the stage, Arrow right reaches its menu', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    expect(radios().map((el) => el.tabIndex)).toEqual([0, -1, -1])
    expect(all('.sim-panel-more').map((el) => el.tabIndex)).toEqual([-1, -1])
    act(() => radio('No what-if').focus())
    expect(press(radio('No what-if'), 'ArrowDown').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(radio('A second reviewer'))
    expect(radios().map((el) => el.tabIndex)).toEqual([-1, 0, -1])
    press(radio('A second reviewer'), 'End')
    expect(document.activeElement).toBe(radio('A faster agent'))
    press(radio('A faster agent'), 'ArrowDown')
    expect(document.activeElement).toBe(radio('A faster agent'))
    press(radio('A faster agent'), 'Home')
    press(radio('No what-if'), 'ArrowDown')
    expect(spy.putOnStage).not.toHaveBeenCalled()
    press(radio('A second reviewer'), 'Enter')
    expect(spy.putOnStage).toHaveBeenLastCalledWith('w1')
    press(radio('A second reviewer'), ' ')
    expect(spy.putOnStage).toHaveBeenCalledTimes(2)
    press(radio('A second reviewer'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Options for A second reviewer'))
    press(button('Options for A second reviewer'), 'ArrowLeft')
    expect(document.activeElement).toBe(radio('A second reviewer'))
    // "No what-if" has no menu: Arrow right stays where it is.
    press(radio('A second reviewer'), 'ArrowUp')
    expect(press(radio('No what-if'), 'ArrowRight').defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(radio('No what-if'))
  })

  it('leaves Delete and F2 to the stage', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    act(() => radio('A second reviewer').focus())
    expect(press(radio('A second reviewer'), 'Delete').defaultPrevented).toBe(false)
    expect(press(radio('A second reviewer'), 'F2').defaultPrevented).toBe(false)
    expect(spy.dropWhatIf).not.toHaveBeenCalled()
    expect(q('input[aria-label="Name of the what-if"]')).toBeNull()
  })

  it('lists what the one on the stage changes, in words, and takes a change out through dropChange', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    expect(all('.sim-panel-changes')).toEqual([])
    stage('w2')
    expect(texts('.sim-panel-changes .sim-panel-line')).toEqual(['Coding agent: takes 5 min (drawn: 10 min)', 'Coding agent to Model: 2 in one visit (drawn: 3)'])
    click(button('Take out: Coding agent to Model: 2 in one visit (drawn: 3)'))
    expect(spy.dropChange).toHaveBeenCalledExactlyOnceWith('w2', 1)
    stage('w1')
    expect(texts('.sim-panel-changes .sim-panel-line')).toEqual(['Reviewer: 2 at once (drawn: 1)'])
  })

  it('says "Nothing in it yet." of one that holds no change', () => {
    open({ whatIfs: [EMPTY] })
    stage('w3')
    expect(texts('.sim-panel-changes .sim-panel-note')).toEqual(['Nothing in it yet.'])
  })

  it('"Add a change" asks the card for the selected shape, and says what to do first when nothing is selected', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    stage('w1')
    click(button('Add a change'))
    expect(texts('.sim-panel-add [role="status"]')).toEqual(['Select a shape first.'])
    expect(useSimulate.getState().asked).toBeNull()
    act(() => useUI.getState().select({ nodeIds: ['reviewer'] }))
    expect(q('.sim-panel-add [role="status"]')).toBeNull()
    click(button('Add a change'))
    expect(useSimulate.getState().asked?.what).toBe('here')
  })

  it('lights the shapes and connectors a what-if changes while the pointer is on its row, and lets go when it leaves', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    const row = radio('A faster agent').closest<HTMLElement>('.sim-panel-row')!
    enter(row)
    expect(useRun.getState().spotlight).toEqual({ nodes: ['agent'], edges: ['askModel'] })
    // Moving inside the row, onto its menu button, keeps them lit.
    move(button('Options for A faster agent'))
    expect(useRun.getState().spotlight).toEqual({ nodes: ['agent'], edges: ['askModel'] })
    move(radio('A second reviewer'))
    expect(useRun.getState().spotlight).toBeNull()
  })

  it('lets go when the pointer moves onto the row\'s own menu, and when the row goes away under it', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    enter(radio('A second reviewer').closest<HTMLElement>('.sim-panel-row')!)
    click(button('Options for A second reviewer'))
    expect(useRun.getState().spotlight).toEqual({ nodes: ['reviewer'], edges: [] })
    move(menuRow('Rename'))
    expect(useRun.getState().spotlight).toBeNull()
    press(menuRow('Rename'), 'Escape')
    enter(radio('A faster agent').closest<HTMLElement>('.sim-panel-row')!)
    expect(useRun.getState().spotlight).toEqual({ nodes: ['agent'], edges: ['askModel'] })
    act(() => useDoc.getState().updateScenario(openScenario().id, { whatIfs: [structuredClone(SECOND_REVIEWER)] }))
    expect(useRun.getState().spotlight).toBeNull()
  })

  it('lights nothing for a finger, which has no hover to end it', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    enter(radio('A second reviewer').closest<HTMLElement>('.sim-panel-row')!, 'touch')
    expect(useRun.getState().spotlight).toBeNull()
  })

  it('lets go of what it lit when the tab goes away, and of nothing a view lit itself', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    enter(radio('A second reviewer').closest<HTMLElement>('.sim-panel-row')!)
    expect(useRun.getState().spotlight).toEqual({ nodes: ['reviewer'], edges: [] })
    act(() => root.unmount())
    expect(useRun.getState().spotlight).toBeNull()
    root = createRoot(host)
    open({ whatIfs: [SECOND_REVIEWER] })
    const theirs = { nodes: ['merged'], edges: [] }
    act(() => useRun.getState().setSpotlight(theirs))
    act(() => root.unmount())
    expect(useRun.getState().spotlight).toEqual(theirs)
    root = createRoot(host)
  })
})

describe('What if, the menus', () => {
  const labels = () => menuRows().map((row) => row.querySelector('.k-menu__label')?.textContent)
  /** The ready-made what-ifs for the whole factory that the tab has beyond the five, in the pure half's order. */
  const beyond = () => FACTORY_PRESETS.map((preset) => preset.name).filter((name) => !THE_FIVE.includes(name))

  it('"+" is the session\'s one list: "An empty what-if", then the five of the specification in its order, then under a rule what the first version has beyond them', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    click(button('Add a what-if'))
    expect(spy.whatIfMenuItems).toHaveBeenCalled()
    expect(labels().slice(0, 6)).toEqual(['An empty what-if', ...THE_FIVE])
    expect(labels().slice(6)).toEqual(beyond())
    expect(beyond().length).toBeGreaterThan(0)
    // A rule, and a heading, between the five and the rest.
    const menu = q('[role="menu"]')!
    const parts = [...menu.querySelectorAll<HTMLElement>('[role="separator"], .k-menu__label, .k-menu__heading')].filter((el) => !el.closest('[role="menuitem"]') || el.classList.contains('k-menu__label'))
    const order = parts.map((el) => (el.getAttribute('role') === 'separator' ? '---' : el.textContent))
    expect(order.indexOf('---')).toBe(6)
    expect(order).toContain('More for the whole factory')
    expect(order.indexOf('More for the whole factory')).toBeGreaterThan(order.indexOf('---'))
    // Whatever the session lists is what the menu shows: the tab keeps no list of its own.
    spy.whatIfMenuItems.mockImplementation(() => [{ id: 'only', label: 'The only row' }])
    press(q('[role="menu"]')!, 'Escape')
    click(button('Add a what-if'))
    expect(labels()).toEqual(['The only row'])
  })

  it('"An empty what-if" of "+" makes one with nothing in it and puts it on the stage', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    click(button('Add a what-if'))
    click(menuRow('An empty what-if'))
    const whatIfs = openScenario().whatIfs ?? []
    expect(whatIfs).toHaveLength(2)
    expect(whatIfs[1].changes).toEqual([])
    expect(useRun.getState().whatIf).toBe(whatIfs[1].id)
    expect(radios().map((el) => el.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    expect(section('whatifs').textContent).toContain('Nothing in it yet.')
  })

  it('"+" greys a ready-made one that fits nothing, with the reason', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    const offers = offersFor(factoryGraph(), [], { scenario: openScenario(), whatIf: null })
    const unfit = offers.filter((offer) => THE_FIVE.includes(offer.preset.name) && offer.unfit !== undefined)
    expect(unfit.length).toBeGreaterThan(0)
    click(button('Add a what-if'))
    for (const offer of unfit) {
      expect(menuRow(offer.preset.name).getAttribute('aria-disabled')).toBe('true')
      expect(menuRow(offer.preset.name).querySelector('.k-menu__desc')?.textContent).toBe(offer.unfit)
    }
    expect(menuRow('Twice the work').getAttribute('aria-disabled')).toBeNull()
  })

  it('a ready-made one of "+" goes on the stage and into the list, with its changes in words', () => {
    open()
    click(button('Add a what-if'))
    click(menuRow('Twice the work'))
    expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'Twice the work'])
    expect(radios().map((el) => el.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    expect(texts('.sim-panel-changes .sim-panel-line')).toHaveLength(1)
    expect(texts('.sim-panel-changes .sim-panel-line')[0]).toMatch(/^Tickets.*\(drawn: every 20 min\)$/)
  })

  it('"+" offers the ready-made ones for what is selected after those for the whole factory', () => {
    open({ whatIfs: [SECOND_REVIEWER] })
    act(() => useUI.getState().select({ nodeIds: ['reviewer'] }))
    // The rows for a shape are the session's, as the card lists them.
    const here = actual.presetMenuItems([{ node: 'reviewer' }]).flatMap((item) => (item.type === undefined || item.type === 'item' ? [item.label] : []))
    expect(here.length).toBeGreaterThan(0)
    click(button('Add a what-if'))
    expect(labels()).toEqual(['An empty what-if', ...THE_FIVE, ...beyond(), ...here])
  })

  it('a row\'s menu has the three of the specification first: it renames in the row, writes into the drawing and deletes; then it duplicates and makes it part of the scenario', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    const menu = () => click(button('Options for A second reviewer'))
    menu()
    expect(labels()).toEqual(['Rename', WRITE_WHAT_IF_ROW, 'Delete', 'Duplicate', KEEP_WHAT_IF_ROW])
    // Under the row, the one sentence about what writing into the drawing does.
    expect(menuRow(WRITE_WHAT_IF_ROW).querySelector('.k-menu__desc')?.textContent).toBe(WRITE_WHAT_IF_DOES)
    click(menuRow('Duplicate'))
    expect(spy.copyWhatIf).toHaveBeenCalledExactlyOnceWith('w1')
    menu()
    click(menuRow(WRITE_WHAT_IF_ROW))
    expect(spy.adoptWhatIf).toHaveBeenCalledExactlyOnceWith('w1')
    menu()
    click(menuRow(KEEP_WHAT_IF_ROW))
    expect(spy.keepWhatIf).toHaveBeenCalledExactlyOnceWith('w1')
    menu()
    click(menuRow('Delete'))
    expect(spy.dropWhatIf).toHaveBeenCalledExactlyOnceWith('w1')
  })

  it('renames in the row: Enter takes the name through nameWhatIf, Escape keeps the old one', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    const field = () => q('input[aria-label="Name of the what-if"]') as HTMLInputElement | null
    click(button('Options for A second reviewer'))
    click(menuRow('Rename'))
    expect(field()?.value).toBe('A second reviewer')
    expect(document.activeElement).toBe(field())
    expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'A faster agent'])
    type(field()!, 'Two reviewers')
    press(field()!, 'Enter')
    expect(spy.nameWhatIf).toHaveBeenCalledExactlyOnceWith('w1', 'Two reviewers')
    expect(field()).toBeNull()
    click(button('Options for A faster agent'))
    click(menuRow('Rename'))
    type(field()!, 'Something else')
    press(field()!, 'Escape')
    expect(spy.nameWhatIf).toHaveBeenCalledTimes(1)
    expect(field()).toBeNull()
    expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'A second reviewer', 'A faster agent'])
  })

  it('does not offer to adopt or keep a what-if with nothing in it', () => {
    open({ whatIfs: [EMPTY] })
    click(button('Options for Not yet'))
    expect(menuRows().map((row) => row.getAttribute('aria-disabled'))).toEqual([null, 'true', null, null, 'true'])
  })

  it('keeps a name that is being typed through a change of the scenario from elsewhere', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    const field = () => q('input[aria-label="Name of the what-if"]') as HTMLInputElement | null
    click(button('Options for A second reviewer'))
    click(menuRow('Rename'))
    type(field()!, 'Two revi')
    act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.clock.hour = 10)))
    act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.whatIfs![1].name = 'An agent in a hurry')))
    // And through a change of the very what-if it names.
    act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.whatIfs![0].changes[0].set = { workers: 3 })))
    expect(field()?.value).toBe('Two revi')
    expect(document.activeElement).toBe(field())
    expect(toasts()).toEqual([])
    press(field()!, 'Enter')
    expect(spy.nameWhatIf).toHaveBeenCalledExactlyOnceWith('w1', 'Two revi')
  })

  describe('when the what-if is given another name while its field is open', () => {
    const field = () => q('input[aria-label="Name of the what-if"]') as HTMLInputElement | null
    let id = ''
    const givenAnother = () => act(() => useDoc.getState().updateScenario(id, (draft) => void (draft.whatIfs![0].name = 'One more reader')))

    beforeEach(() => {
      id = open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
      click(button('Options for A second reviewer'))
      click(menuRow('Rename'))
    })

    it.each([
      ['Enter', () => press(field()!, 'Enter')],
      ['a press elsewhere', () => act(() => field()!.blur())],
    ])('shows that name, whole selected, and on %s with nothing typed writes none', (_, leave) => {
      givenAnother()
      expect([field()!.value, field()!.selectionStart, field()!.selectionEnd]).toEqual(['One more reader', 0, 15])
      leave()
      expect(field()).toBeNull()
      expect(spy.nameWhatIf).not.toHaveBeenCalled()
      expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'One more reader', 'A faster agent'])
    })

    it('writes none on Escape, whatever was typed', () => {
      type(field()!, 'Half a na')
      givenAnother()
      expect(field()!.value).toBe('Half a na')
      press(field()!, 'Escape')
      expect(spy.nameWhatIf).not.toHaveBeenCalled()
    })

    it('takes the first name again where a person typed it', () => {
      givenAnother()
      type(field()!, 'A second reviewer')
      press(field()!, 'Enter')
      expect(spy.nameWhatIf).toHaveBeenCalledExactlyOnceWith('w1', 'A second reviewer')
    })
  })

  it('closes the field and says so when the what-if whose name is being typed is removed by another change', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    const field = () => q('input[aria-label="Name of the what-if"]') as HTMLInputElement | null
    click(button('Options for A second reviewer'))
    click(menuRow('Rename'))
    type(field()!, 'Two revi')
    act(() => useDoc.getState().updateScenario(id, { whatIfs: [structuredClone(FASTER_AGENT)] }))
    expect(field()).toBeNull()
    expect(radios().map((el) => el.textContent)).toEqual(['No what-if', 'A faster agent'])
    expect(toasts()).toEqual(['The what-if you were writing was removed by another change.'])
    // A what-if that takes its place later is not a field.
    act(() => useDoc.getState().updateScenario(id, { whatIfs: [structuredClone(FASTER_AGENT), structuredClone(SECOND_REVIEWER)] }))
    expect(field()).toBeNull()
    expect(toasts()).toHaveLength(1)
  })

  it('says that the scenario was removed when it goes away under a name that is being typed', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER] })
    click(button('Options for A second reviewer'))
    click(menuRow('Rename'))
    type(q('input[aria-label="Name of the what-if"]') as HTMLInputElement, 'Two revi')
    act(() => useDoc.getState().removeScenario(id))
    expect(q('input[aria-label="Name of the what-if"]')).toBeNull()
    expect(toasts()).toEqual(['The scenario you were writing was removed by another change.'])
  })
})

describe('What if, "Compared with"', () => {
  const offered = () => options().map((row) => row.querySelector('.k-menu__label')?.textContent)

  it('is the last thing in "What if", folded until it is asked for, and says what the run is compared with all the same', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    expect(section('whatifs').querySelector('.sim-panel-body')!.lastElementChild).toBe(fold()!.parentElement)
    expect(fold()!.getAttribute('aria-expanded')).toBe('false')
    expect(all('[role="combobox"]').map((el) => el.getAttribute('aria-label'))).not.toContain('Compared with')
    expect(fold()!.textContent).toBe('Compared withNo other run')
    // A what-if on the stage is compared with "No what-if" by the runtime itself.
    act(() => actual.putOnStage('w1'))
    expect(useRun.getState().comparing?.what).toBe('noWhatIf')
    expect(fold()!.textContent).toBe('Compared withNo what-if')
    // Comparing turned off (Shift+M): nothing.
    act(() => useRun.getState().compare(null))
    expect(fold()!.textContent).toBe('Compared withNo other run')
    unfold()
    expect(fold()!.getAttribute('aria-expanded')).toBe('true')
    expect(combo('Compared with').textContent).toBe('No other run')
    unfold()
    expect(fold()!.getAttribute('aria-expanded')).toBe('false')
  })

  it('names a record in hand by the name the runtime gives it', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER] })
    act(() => useRun.setState({ comparing: { what: 'run', name: 'Before my last change', summary: summaryOf('x', 'Before my last change', id), run: null } }))
    expect(fold()!.textContent).toBe('Compared withBefore my last change')
    unfold()
    expect(combo('Compared with').textContent).toBe('Before my last change')
  })

  it('says that a what-if on the stage is compared with "No what-if", and compares with another through compareWith', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    act(() => actual.putOnStage('w1'))
    unfold()
    expect(combo('Compared with').textContent).toBe('No what-if')
    click(combo('Compared with'))
    // Nothing is compared with itself: the what-if on the stage is not offered.
    expect(offered()).toEqual(['No what-if', 'A faster agent', 'No other run'])
    click(options()[1])
    expect(spy.compareWith).toHaveBeenLastCalledWith({ whatIf: 'w2' })
    choose('Compared with', 'No other run')
    expect(spy.compareWith).toHaveBeenLastCalledWith(null)
    act(() => useRun.getState().compare(null))
    expect(combo('Compared with').textContent).toBe('No other run')
    choose('Compared with', 'No what-if')
    expect(spy.compareWith).toHaveBeenLastCalledWith('noWhatIf')
  })

  it('shows the what-if the run is compared with by the name it has now', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    act(() => actual.putOnStage('w1'))
    act(() => useRun.getState().compare({ whatIf: 'w2' }))
    expect(fold()!.textContent).toBe('Compared withA faster agent')
    unfold()
    expect(combo('Compared with').textContent).toBe('A faster agent')
    act(() => useDoc.getState().updateScenario(openScenario().id, (draft) => void (draft.whatIfs![1].name = 'An agent in a hurry')))
    expect(combo('Compared with').textContent).toBe('An agent in a hurry')
    unfold()
    expect(fold()!.textContent).toBe('Compared withAn agent in a hurry')
  })

  it('with "No what-if" on the stage offers every what-if, and not "No what-if" itself', () => {
    open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    unfold()
    click(combo('Compared with'))
    expect(offered()).toEqual(['A second reviewer', 'A faster agent', 'No other run'])
  })

  it('offers "As drawn" only when the scenario has changes of its own, and the kept runs of this scenario', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER] })
    unfold()
    click(combo('Compared with'))
    expect(offered()).toEqual(['A second reviewer', 'No other run'])
    press(combo('Compared with'), 'Escape')
    act(() => {
      useDoc.getState().updateScenario(id, { changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] })
      useDoc.getState().keepRun(summaryOf('k1', 'Before the reviewer', id))
      useDoc.getState().keepRun(summaryOf('k2', 'Of another scenario', 'elsewhere'))
    })
    click(combo('Compared with'))
    expect(offered()).toEqual(['A second reviewer', 'Before the reviewer', 'As drawn', 'No other run'])
    expect(options()[1].querySelector('.k-menu__desc')?.textContent).toBe('Kept 23 Nov 14:02')
    click(options()[2])
    expect(spy.compareWith).toHaveBeenLastCalledWith('asDrawn')
    click(combo('Compared with'))
    click(options()[1])
    expect(spy.compareWith).toHaveBeenLastCalledWith({ kept: 'k1' })
  })

  it('shows what the run is compared with', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER], changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] })
    act(() => useDoc.getState().keepRun(summaryOf('k1', 'Before the reviewer', id)))
    unfold()
    expect(combo('Compared with').textContent).toBe('No other run')
    act(() => useRun.setState({ comparing: { what: 'asDrawn', whatIf: null, name: 'As drawn', summary: summaryOf('x', 'As drawn', id), run: null } }))
    expect(combo('Compared with').textContent).toBe('As drawn')
    act(() => useRun.setState({ comparing: { what: 'kept', whatIf: null, name: 'Before the reviewer', summary: summaryOf('k1', 'Before the reviewer', id), run: null } }))
    expect(combo('Compared with').textContent).toBe('Before the reviewer')
  })

  it('takes the keyboard and opens when it is asked for, once for each asking', () => {
    open({ whatIfs: [SECOND_REVIEWER], changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] })
    expect(options()).toEqual([])
    expect(fold()!.getAttribute('aria-expanded')).toBe('false')
    act(() => useSimulate.getState().ask('compare'))
    expect(fold()!.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(combo('Compared with'))
    expect(options().length).toBeGreaterThan(0)
    press(combo('Compared with'), 'Escape')
    expect(options()).toEqual([])
    // Asked again while it is unfolded already: the list opens again.
    act(() => useSimulate.getState().ask('compare'))
    expect(options().length).toBeGreaterThan(0)
    press(combo('Compared with'), 'Escape')
    // Asking for another place, or showing the tab again, does not open it a second time.
    act(() => useSimulate.getState().ask('here'))
    act(() => root.unmount())
    root = createRoot(host)
    act(() => root.render(<Panel />))
    expect(options()).toEqual([])
  })

  it('unfolds "What if" first when it is asked for while the section is folded, and presses no header for it', () => {
    open({ whatIfs: [SECOND_REVIEWER], changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] })
    const header = () => q('.sim-panel-whatifs h3 button[aria-expanded]')!
    click(header())
    expect(header().getAttribute('aria-expanded')).toBe('false')
    const pressed = vi.fn()
    header().addEventListener('click', pressed)
    act(() => useSimulate.getState().ask('compare'))
    // The section is unfolded from outside (the kit's `open`): nobody pressed its header.
    expect(header().getAttribute('aria-expanded')).toBe('true')
    expect(pressed).not.toHaveBeenCalled()
    // The "+" beside the title was not pressed for it.
    expect(menuRows()).toEqual([])
    // The list has the keyboard and is open with the same drawing: nothing waits for a timer.
    expect(document.activeElement).toBe(combo('Compared with'))
    expect(options().length).toBeGreaterThan(0)
    press(combo('Compared with'), 'Escape')
    // The person's own press still folds it.
    click(header())
    expect(header().getAttribute('aria-expanded')).toBe('false')
    expect(pressed).toHaveBeenCalledTimes(1)
  })
})

describe('What this scenario should reach', () => {
  const rows = () => texts('.sim-panel-expect .sim-panel-answer')
  const marks = () => all('.sim-panel-expect .sim-panel-tick').map((el) => `${el.getAttribute('role')}: ${el.getAttribute('aria-label')}`)
  const run = () => act(() => useRun.getState().rerun())

  it('shows each expectation with the answer of the run: a tick or a cross with a name, and the value', () => {
    open({
      expects: [
        // Met whatever the run comes to, and never met: no figure of a run is pinned here.
        { measure: 'done', is: 'over', value: 0 },
        { measure: 'done', is: 'under', value: 0 },
        { measure: 'leadTimeSlow', is: 'under', value: 5 * DAY },
        { measure: 'costPerDone', is: 'under', value: 2 },
        { measure: 'escaped', is: 'under', value: 6 },
        { measure: 'longestWait', at: { node: 'reviewer' }, is: 'under', value: DAY },
      ],
    })
    run()
    const checks = useRun.getState().run!.checks
    expect(checks.map((check) => check.passed).slice(0, 2)).toEqual([true, false])
    expect(rows()).toHaveLength(6)
    // What is expected, in the measure's name; then the run's own number.
    expect(rows()[0]).toMatch(/^Done over 0: \d/)
    expect(rows()[1]).toMatch(/^Done under 0: \d/)
    expect(rows()[2]).toMatch(/^Lead time of the slow ones under 5 days: .+/)
    expect(rows()[3]).toMatch(/^Cost for each one done under \$2: .+/)
    expect(rows()[4]).toMatch(/^Escaped under 6: \d/)
    expect(rows()[5]).toMatch(/^Longest wait at Reviewer under 1 day: .+/)
    // The mark is never colour alone: it is an image with a name.
    expect(marks()).toEqual(checks.map((check) => `img: ${check.value === null ? 'cannot be said' : check.passed ? 'met' : 'not met'}`))
    expect(marks().slice(0, 2)).toEqual(['img: met', 'img: not met'])
    expect(all('.sim-panel-expect .sim-panel-answer').map((el) => el.dataset.met).slice(0, 2)).toEqual(['met', 'notMet'])
    // Nothing in the section can be typed in or changed: its only controls take an expectation away, one a row.
    expect(all('.sim-panel-expect .k-section__body input, .sim-panel-expect [role="combobox"]')).toEqual([])
    expect(all('.sim-panel-expect .k-section__body button').map((el) => el.getAttribute('aria-label'))).toEqual(rows().map(() => 'Remove this expectation'))
  })

  it('takes an expectation away by the "x" at the end of its row: the one at that place, through the session', () => {
    open({
      expects: [
        { measure: 'done', is: 'over', value: 0 },
        { measure: 'leadTimeSlow', is: 'under', value: 5 * DAY },
        { measure: 'escaped', is: 'under', value: 6 },
      ],
    })
    run()
    const buttons = () => all('.sim-panel-expect .sim-panel-answer .sim-panel-x')
    expect(buttons()).toHaveLength(3)
    // Each stands at the end of its row, after the words and the answer.
    for (const el of buttons()) expect(el.closest('.sim-panel-answer')!.lastElementChild!.contains(el)).toBe(true)
    click(buttons()[1])
    expect(spy.dropExpectation.mock.calls).toEqual([[1]])
    // The same before the first run, where the rows are the scenario's own with no answer yet.
    act(() => useRun.setState(initialRun, true))
    expect(rows()[2]).toBe('Escaped under 6: cannot be said: no run yet')
    click(buttons()[2])
    expect(spy.dropExpectation.mock.calls).toEqual([[1], [2]])
  })

  it('keeps the keyboard in the list when it takes a row away: on the "x" of the row that took its place, or of the last one; the pointer is not followed', () => {
    // The session's own action behind the spy, for this test alone: the rows go as they go in the app.
    spy.dropExpectation.mockImplementation((index) => actual.dropExpectation(index))
    try {
      open({
        expects: [
          { measure: 'done', is: 'over', value: 0 },
          { measure: 'leadTimeSlow', is: 'under', value: 5 * DAY },
          { measure: 'escaped', is: 'under', value: 6 },
        ],
      })
      const buttons = () => all('.sim-panel-expect .sim-panel-answer .sim-panel-x')
      const steps = useDoc.getState().past.length
      /** Enter or Space on the "x" that has the keyboard: the browser's click of a focused button. */
      const key = (el: HTMLElement) => {
        act(() => el.focus())
        click(el)
      }
      key(buttons()[0])
      expect(rows()).toEqual(['Lead time of the slow ones under 5 days: cannot be said: no run yet', 'Escaped under 6: cannot be said: no run yet'])
      expect(document.activeElement).toBe(buttons()[0])
      key(buttons()[1])
      expect(rows()).toEqual(['Lead time of the slow ones under 5 days: cannot be said: no run yet'])
      expect(document.activeElement).toBe(buttons()[0])
      // Each was one undo step; with the last one the section goes.
      expect(useDoc.getState().past.length).toBe(steps + 2)
      key(buttons()[0])
      expect(q('.sim-panel-expect')).toBeNull()
      act(() => useDoc.getState().undo())
      act(() => useDoc.getState().undo())
      expect(rows()).toEqual(['Lead time of the slow ones under 5 days: cannot be said: no run yet', 'Escaped under 6: cannot be said: no run yet'])
      // A press of the pointer on an "x" that does not have the keyboard moves no focus: the kit lets go of it.
      act(() => (document.activeElement as HTMLElement | null)?.blur())
      click(buttons()[0])
      expect(rows()).toEqual(['Escaped under 6: cannot be said: no run yet'])
      expect(document.activeElement).toBe(document.body)
    } finally {
      spy.dropExpectation.mockReset()
    }
  })

  it('says with a dash that it cannot be said when nothing finished', () => {
    // The agent is closed for the whole run: nothing gets past it.
    open({ changes: [{ target: { node: 'agent' }, set: { hours: 'closed' } }], expects: [{ measure: 'leadTime', is: 'under', value: DAY }] })
    run()
    expect(useRun.getState().run!.totals.done).toBe(0)
    expect(useRun.getState().run!.checks[0].value).toBeNull()
    expect(rows()).toEqual(['Lead time under 1 day: cannot be said: nothing finished'])
    expect(marks()).toEqual(['img: cannot be said'])
  })

  it('is dimmed while the run is worked out, and shows what is expected with no answer before the first run', () => {
    open({ expects: [{ measure: 'done', is: 'over', value: 0 }] })
    const list = () => q('.sim-panel-expect .sim-panel-answers')!
    expect(rows()).toEqual(['Done over 0: cannot be said: no run yet'])
    expect(marks()).toEqual(['img: cannot be said'])
    expect(list().classList.contains('is-waiting')).toBe(true)
    run()
    expect(useRun.getState().status).toBe('ready')
    expect(list().classList.contains('is-waiting')).toBe(false)
    expect(list().getAttribute('aria-busy')).toBeNull()
    const answer = rows()[0]
    act(() => useRun.setState({ status: 'working' }))
    expect(list().classList.contains('is-waiting')).toBe(true)
    expect(list().getAttribute('aria-busy')).toBe('true')
    // The last answers stay to be read meanwhile.
    expect(rows()[0]).toBe(answer)
  })

  it('follows the scenario in hand: none for one that expects nothing', () => {
    open({ expects: [{ measure: 'done', is: 'over', value: 0 }] })
    expect(q('.sim-panel-expect')).not.toBeNull()
    act(() => {
      const other = useDoc.getState().addScenario({ name: 'One ticket', load: 'one' })
      useUI.getState().setScenario(other)
    })
    expect(q('.sim-panel-expect')).toBeNull()
  })
})

describe('the foot', () => {
  const foot = () => q('.sim-panel-foot')!

  it('is one line: "A model, not a forecast.", the name of the run and the button that runs it again, to the letter', () => {
    open()
    expect(foot().querySelector('.sim-panel-luck')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('A model, not a forecast. Run 7. Run again with different chances')
  })

  it('says at the name of the run, by a tooltip, that a run with the same number comes out the same and what different chances draw again', () => {
    open()
    vi.useFakeTimers()
    try {
      act(() => void q('.sim-panel-seed')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(600))
      expect(texts('[role="tooltip"]')).toEqual(['A run with the same number always comes out the same. Different chances draw every time and every outcome again.'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('names the luck of the scenario until there is a run, then the luck the run was drawn with', () => {
    open()
    expect(texts('.sim-panel-seed')).toEqual(['Run 7.'])
    act(() => useRun.getState().rerun({ reseed: true }))
    const seed = useRun.getState().run?.seed
    expect(seed).not.toBe(7)
    expect(texts('.sim-panel-seed')).toEqual([`Run ${seed}.`])
  })

  it('says that every shape runs on usual numbers only when it is so', () => {
    // The fixture stores every number on every shape: nothing is said.
    open()
    expect(numbersNobodySet(useDoc.getState().doc, factoryGraph())).toMatchObject({ taking: 5, unset: 0 })
    expect(foot().querySelectorAll('p')).toHaveLength(1)
    // One shape nobody has set a number of is not all of them: still nothing.
    act(() => root.unmount())
    root = createRoot(host)
    const some = lineWithReviewer()
    delete some.nodes.model.factory
    open(WEEK, some)
    expect(numbersNobodySet(useDoc.getState().doc, factoryGraph())).toMatchObject({ taking: 5, unset: 1 })
    expect(foot().querySelectorAll('p')).toHaveLength(1)
    // Nobody has set anything: the sentence of the pure half, as it has it.
    act(() => root.unmount())
    root = createRoot(host)
    const none = lineWithReviewer()
    for (const node of Object.values(none.nodes)) delete node.factory
    open(WEEK, none)
    const numbers = numbersNobodySet(useDoc.getState().doc, factoryGraph())
    expect(numbers.unset).toBe(numbers.taking)
    expect(numbers.say).toMatch(/^All 5 shapes run on /)
    expect(texts('.sim-panel-foot p').slice(1)).toEqual([numbers.say])
  })

  it('says what the load rests on where nothing in the drawing says how work runs: once, first under the title of What if, and the foot says nothing of usual numbers then', () => {
    const none = lineWithReviewer()
    for (const node of Object.values(none.nodes)) delete node.factory
    open(WEEK, none)
    act(() => useRun.getState().setPart('load'))
    act(() => useRun.getState().rerun())
    const run = useRun.getState().run
    expect(run?.part).toBe('load')
    const count = numbersNobodySet(useDoc.getState().doc, factoryGraph()).say
    const underTitle = () => texts('.sim-panel-whatifs p')[0]
    expect(texts('.sim-panel-foot p').slice(1)).toEqual([count])
    // The same shapes and connectors with nothing of a run on them, and
    // no scenario of their own, say nothing of how work runs.
    const saidWork = useDoc.getState().doc
    expect(loadRestsOn(useDoc.getState().doc, useRun.getState().run)).toBeNull()
    act(() => useDoc.getState().setDocument(madeToSayNothing(saidWork)))
    const says = loadRestsOn(useDoc.getState().doc, useRun.getState().run)
    expect(says).toMatch(/rests on the usual numbers/)
    expect(underTitle()).toBe(says)
    expect(texts('.sim-panel-foot p').slice(1)).toEqual([])
    expect(texts('[data-testid="simulate-panel"] p').filter((said) => said === says)).toHaveLength(1)
    act(() => useDoc.getState().setDocument(saidWork))
    expect(underTitle()).not.toBe(says)
    expect(texts('.sim-panel-foot p').slice(1)).toEqual([count])
  })

  it('the button draws the run again: through run.again once the command is there, with its chord', () => {
    open()
    const rerun = vi.fn()
    act(() => useRun.setState({ rerun }))
    click(button(RUN_AGAIN, foot()))
    expect(rerun).toHaveBeenCalledExactlyOnceWith({ reseed: true })
    const again = vi.fn()
    act(() => registerCommands([{ id: 'run.again', title: RUN_AGAIN_TITLE, group: 'Factory', keys: ['Shift+L'], run: again }]))
    const other = [...foot().querySelectorAll('button')].find((el) => el.textContent?.includes(RUN_AGAIN))!
    expect(other.querySelector('kbd, .k-kbd')).not.toBeNull()
    click(other)
    expect(again).toHaveBeenCalledTimes(1)
    expect(rerun).toHaveBeenCalledTimes(1)
    act(() => unregisterCommands(['run.again']))
  })

  it('greys the button with the command\'s own reason when the run cannot be drawn again', () => {
    open()
    const again = vi.fn()
    let can = false
    act(() =>
      registerCommands(
        splitDefs([
          {
            id: 'run.again',
            title: RUN_AGAIN_TITLE,
            group: 'Factory',
            run: again,
            enabled: () => can,
            // A reason of the registry has no full stop: the foot prints it as a sentence.
            meta: { unavailable: 'One piece of work goes the main way: chance plays no part' },
          },
        ]),
      ),
    )
    const other = () => button(RUN_AGAIN, foot()) as HTMLButtonElement
    expect(other().disabled).toBe(true)
    expect(texts('.sim-panel-foot .sim-panel-why')).toEqual(['One piece of work goes the main way: chance plays no part.'])
    expect(other().getAttribute('aria-describedby')).toBe(q('.sim-panel-foot .sim-panel-why')!.id)
    click(other())
    expect(again).not.toHaveBeenCalled()
    // Once it can run, the reason goes.
    can = true
    act(() => useRun.setState({ time: 1 }))
    expect(other().disabled).toBe(false)
    expect(q('.sim-panel-foot .sim-panel-why')).toBeNull()
    act(() => unregisterCommands(['run.again']))
  })
})

describe('with nothing to simulate', () => {
  const folds = () => all('[data-testid="simulate-panel"] > section h3 button[aria-expanded]').map((el) => el.getAttribute('aria-expanded'))
  const lines = () => texts('[data-testid="simulate-panel"] > section .k-section__body > *')
  const controls = () => all('[data-testid="simulate-panel"] .k-section__body button, [data-testid="simulate-panel"] [role="combobox"], [data-testid="simulate-panel"] [role="radio"]')

  it('folds the two sections, each with one line, and says one line at the foot, for a diagram with nothing on it', () => {
    act(() => useDoc.getState().setDocument(createDocument()))
    act(() => root.render(<Panel />))
    expect(texts('[data-testid="simulate-panel"] > section h3')).toEqual(['Load', 'What if'])
    expect(folds()).toEqual(['false', 'false'])
    expect(lines()).toEqual(['No shape sends work yet.', 'Nothing to try a change on yet.'])
    expect(texts('.sim-panel-foot p')).toEqual(['No shape takes part in a run yet.'])
    expect(controls()).toEqual([])
    expect(all('.sim-panel-foot button')).toEqual([])
    // A section still unfolds for the person, on its one line.
    click(q('.sim-panel-whatifs h3 button[aria-expanded]')!)
    expect(folds()).toEqual(['false', 'true'])
  })

  it('says the same of shapes none of which takes part in a run, and is the whole tab again once one does', () => {
    act(() => {
      useDoc.getState().setDocument(createDocument())
      useDoc.getState().addNode({ kind: 'note', label: 'Only a note', layerId: useDoc.getState().doc.layers[0].id })
    })
    act(() => root.render(<Panel />))
    expect(folds()).toEqual(['false', 'false'])
    expect(lines()).toEqual(['Nothing here sends work.', 'Nothing here to try a change on.'])
    expect(texts('.sim-panel-foot p')).toEqual(['No shape takes part in a run.'])
    expect(controls()).toEqual([])
    act(() => useDoc.getState().setDocument(lineWithReviewer()))
    expect(folds()).toEqual(['true', 'true'])
    expect(combo('Runs for')).toBeDefined()
    expect(texts('.sim-panel-offer .sim-panel-pick')).toEqual(THE_FIVE)
    expect(q('.sim-panel-foot')!.textContent).toContain('A model, not a forecast.')
  })
})

describe('What if, the keyboard when what it is on goes away', () => {
  const whatIfs = (id: ID, list: NonNullable<Scenario['whatIfs']>) => useDoc.getState().updateScenario(id, { whatIfs: structuredClone(list) })

  it('goes to the row on the stage when the first what-if is made from the empty state', () => {
    const id = open()
    act(() => button('Twice the work', section('whatifs')).focus())
    act(() => {
      whatIfs(id, [SECOND_REVIEWER, FASTER_AGENT])
      actual.putOnStage('w2')
    })
    expect(document.activeElement).toBe(radio('A faster agent'))
  })

  it('goes to the row that takes the place of one that went away, and to the ready-made ones after the last', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT, EMPTY] })
    // On the button at a row's end, as it is after its menu was used from the keyboard.
    act(() => button('Options for A faster agent').focus())
    act(() => whatIfs(id, [SECOND_REVIEWER, EMPTY]))
    expect(document.activeElement).toBe(radio('Not yet'))
    // The last row of the list: the one before it.
    act(() => whatIfs(id, [SECOND_REVIEWER]))
    expect(document.activeElement).toBe(radio('A second reviewer'))
    act(() => whatIfs(id, []))
    expect(document.activeElement).toBe(button('Twice the work', section('whatifs')))
  })

  it('goes to the change that is left when one is taken out, and to "Add a change" after the last', () => {
    const id = open({ whatIfs: [FASTER_AGENT] })
    act(() => actual.putOnStage('w2'))
    act(() => button('Take out: Coding agent to Model: 2 in one visit (drawn: 3)').focus())
    act(() => whatIfs(id, [{ ...FASTER_AGENT, changes: FASTER_AGENT.changes.slice(0, 1) }]))
    expect(document.activeElement).toBe(button('Take out: Coding agent: takes 5 min (drawn: 10 min)'))
    act(() => whatIfs(id, [{ ...FASTER_AGENT, changes: [] }]))
    expect(document.activeElement).toBe(button('Add a change'))
  })

  it('takes nothing once the keyboard has left the section by itself', () => {
    const id = open({ whatIfs: [SECOND_REVIEWER, FASTER_AGENT] })
    act(() => radio('A second reviewer').focus())
    act(() => radio('A second reviewer').blur())
    act(() => whatIfs(id, [FASTER_AGENT]))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('What if, what the rows say', () => {
  const LONG = 'A second reviewer on every pull request that touches billing'
  const tick = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

  it('says a name in full by a tooltip when the row cuts it off, and only then', async () => {
    const wide = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.textContent === LONG ? 335 : 120
    })
    const room = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(221)
    try {
      open({ whatIfs: [{ ...SECOND_REVIEWER, name: LONG }, FASTER_AGENT] })
      act(() => radio(LONG).focus())
      await tick()
      expect(texts('[role="tooltip"]')).toEqual([LONG])
      // The name is the radio's own: the tooltip does not describe it a second time.
      expect(radio(LONG).getAttribute('aria-label')).toBe(LONG)
      expect(radio(LONG).getAttribute('aria-describedby')).toBeNull()
      act(() => radio('A faster agent').focus())
      await tick()
      expect(all('[role="tooltip"]')).toEqual([])
      expect(radio('A faster agent').getAttribute('aria-label')).toBeNull()
    } finally {
      wide.mockRestore()
      room.mockRestore()
    }
  })

  it('greys "Duplicate" with the reason when the scenario holds as many what-ifs as it may', () => {
    open({ whatIfs: Array.from({ length: 24 }, (_, at) => ({ id: `m${at}`, name: `What-if ${at + 1}`, changes: [] })) })
    expect(radios()).toHaveLength(25)
    click(button('Options for What-if 1'))
    expect(menuRow('Duplicate').getAttribute('aria-disabled')).toBe('true')
    expect(menuRow('Duplicate').querySelector('.k-menu__desc')?.textContent).toBe('A scenario holds 24 what-ifs at most')
    click(menuRow('Duplicate'))
    expect(spy.copyWhatIf).not.toHaveBeenCalled()
  })
})

/* What the person does to "Load" is kept for the session, as it is in the app: within a test, and never from one test to the next. */
describe('"Load" in a short panel', () => {
  /**
   * A panel with a height, in a DOM that has none. "Load" is 364 px open and 36 folded and what follows "What if"
   * (Expect and the foot) 165; with a list of 207 the whole tab is 736 px with "Load" open.
   */
  const layout = { room: 858, list: 207 }
  let measure: Array<() => void> = []
  const resized = () => act(() => measure.forEach((fit) => fit()))
  const loadOpen = () => q('.sim-panel-load h3 button[aria-expanded]')?.getAttribute('aria-expanded') === 'true'
  const heightOfLoad = () => (loadOpen() ? 364 : 36)
  /** The tab is taken away and drawn again, as when another tab of the side panel was shown in between. */
  const drawnAgain = () => {
    act(() => root.unmount())
    root = createRoot(host)
    act(() => root.render(<Panel />))
  }

  beforeEach(() => {
    measure = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        fit: () => void
        constructor(fit: () => void) {
          this.fit = fit
          measure.push(fit)
        }
        observe() {}
        disconnect() {
          measure = measure.filter((one) => one !== this.fit)
        }
      },
    )
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-testid="simulate-panel"]') ? layout.room : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.sim-panel-load') ? heightOfLoad() : this.matches('.sim-panel-whatifs') ? layout.list : this.matches('.sim-panel-foot') ? 165 : 0
    })
    // The foot stands at the bottom of the panel whatever is above it: where it is says nothing of what the tab holds.
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.sim-panel-foot') ? Math.max(heightOfLoad() + layout.list, layout.room - 165) : 0
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('starts folded in a panel that is too short for the whole tab, and open in one that has the room', () => {
    layout.room = 578
    layout.list = 207
    open()
    expect(loadOpen()).toBe(false)
    // Its controls are still there for when it is unfolded.
    expect(combo('Runs for')).toBeDefined()
    act(() => root.unmount())
    root = createRoot(host)
    layout.room = 858
    open()
    expect(loadOpen()).toBe(true)
  })

  it('follows the height of the window both ways, and never what is in the tab', () => {
    layout.room = 858
    layout.list = 207
    open({ whatIfs: [SECOND_REVIEWER] })
    expect(loadOpen()).toBe(true)
    // The list grows past the foot of the panel, as when a what-if is made or a source's rate is changed: nothing folds.
    layout.list = 600
    resized()
    expect(loadOpen()).toBe(true)
    act(() => useDoc.getState().updateScenario(openScenario().id, { changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] }))
    resized()
    expect(loadOpen()).toBe(true)
    // A lower window has no room for the whole tab.
    layout.list = 207
    layout.room = 578
    resized()
    expect(loadOpen()).toBe(false)
    // The list gets short enough for both, as when a what-if goes off the stage: nothing unfolds, and the list stays where it is.
    layout.list = 60
    resized()
    expect(loadOpen()).toBe(false)
    // A taller window has the room again.
    layout.list = 207
    layout.room = 858
    resized()
    expect(loadOpen()).toBe(true)
  })

  it('is not folded from under the keyboard', () => {
    layout.room = 858
    layout.list = 207
    open()
    expect(loadOpen()).toBe(true)
    act(() => combo('Runs for').focus())
    layout.room = 578
    resized()
    expect(loadOpen()).toBe(true)
    expect(document.activeElement).toBe(combo('Runs for'))
    // Once the keyboard is elsewhere, the next change of the window folds it.
    act(() => combo('Runs for').blur())
    layout.room = 570
    resized()
    expect(loadOpen()).toBe(false)
  })

  it('keeps what it had when the tab is drawn again in the same window, whatever the tab holds by then', () => {
    layout.room = 578
    layout.list = 207
    open()
    expect(loadOpen()).toBe(false)
    layout.list = 40
    drawnAgain()
    expect(loadOpen()).toBe(false)
    // Another window: decided again, for what the tab holds now.
    layout.room = 600
    drawnAgain()
    expect(loadOpen()).toBe(true)
  })

  it('folds and unfolds by itself without a press on the header', () => {
    layout.room = 858
    layout.list = 207
    open()
    const header = q('.sim-panel-load h3 button[aria-expanded]')!
    const pressed = vi.fn()
    header.addEventListener('click', pressed)
    layout.room = 578
    resized()
    expect(loadOpen()).toBe(false)
    layout.room = 858
    resized()
    expect(loadOpen()).toBe(true)
    expect(pressed).not.toHaveBeenCalled()
    // What is in the section stays as it is: the same controls, not drawn anew.
    expect(q('.sim-panel-load h3 button[aria-expanded]')).toBe(header)
  })

  it('stands as the person leaves it, in every window and when the tab is drawn again', () => {
    layout.room = 578
    layout.list = 207
    open()
    expect(loadOpen()).toBe(false)
    // The person unfolds it: from here on it is theirs.
    click(q('.sim-panel-load h3 button[aria-expanded]')!)
    expect(loadOpen()).toBe(true)
    layout.room = 300
    resized()
    expect(loadOpen()).toBe(true)
    drawnAgain()
    expect(loadOpen()).toBe(true)
    // And folds it: it stays folded with all the room there is.
    click(q('.sim-panel-load h3 button[aria-expanded]')!)
    layout.room = 2000
    resized()
    expect(loadOpen()).toBe(false)
    drawnAgain()
    expect(loadOpen()).toBe(false)
  })

  it('is forgotten with the session: the next tab decides by the room there is, as the first one did', () => {
    layout.room = 578
    layout.list = 207
    open()
    click(q('.sim-panel-load h3 button[aria-expanded]')!)
    expect(loadOpen()).toBe(true)
    drawnAgain()
    expect(loadOpen()).toBe(true)
    forgetLoadFold()
    drawnAgain()
    expect(loadOpen()).toBe(false)
    layout.room = 858
    resized()
    expect(loadOpen()).toBe(true)
  })
})

/** A kept run, as the document keeps one: what it came to, and nothing of how it went. */
function summaryOf(id: ID, name: string, scenarioId: ID): RunSummary {
  return {
    id,
    name,
    scenarioId,
    scenarioName: 'A week of tickets',
    keptAt: '2026-11-23T14:02:00',
    seed: 1,
    asDrawn: false,
    basis: '',
    totals: {
      started: 0,
      done: 0,
      failed: 0,
      dropped: 0,
      open: 0,
      leadTime: null,
      time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
      escaped: 0,
      cost: 0,
      tokens: 0,
      costPerDone: null,
      peopleTime: 0,
      touches: 0,
      laps: 0,
      bottleneck: null,
    },
    stations: {},
    checks: [],
    version: 2,
    part: 'load',
  }
}
