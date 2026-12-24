// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { REDO_DELAY, useRun } from '../../../../factory'
import { DAY, factoryDoc } from '../../../../factory/engine/testkit'
import { formatCount, formatMoney, formatShare, formatSpan } from '../../../../factory/words'
import type { ArchDocument, ID, Scenario } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { startStoreSync } from '../../../../store/sync'
import { useUI } from '../../../../store/uiStore'
import { lineWithReviewer } from '../model/fixtures'
import * as session from '../session'
import { initialSimulate, useSimulate } from '../store'
import { Shapes, ShapesSummary } from './Shapes'

/**
 * The table "Shapes" (docs/design/ai-factory-spec.md, 10.4) on the real stores and the real engine, in a DOM
 * without layout: its eleven columns, its rows, sorting, folding, the line "was", the keys, what a row selects
 * and lights, and what it says of a shape that is not drawn. Where a row sits and how it looks are checked in
 * the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// A row hands its shape to the session, which brings it into view wherever it is: the session's own tests hold
// what that does. Here it runs as it is, and is watched.
vi.mock('../session', async (original) => {
  const actual = await original<typeof import('../session')>()
  return { ...actual, selectStation: vi.fn(actual.selectStation) }
})

const initialRun = useRun.getState()
let host: HTMLDivElement
let root: Root
let stopSync: () => void

const all = <T extends Element = HTMLElement>(selector: string) => [...host.querySelectorAll<T>(selector)]
const rows = () => all<HTMLTableRowElement>('tbody tr')
const rowOf = (id: string) => host.querySelector<HTMLTableRowElement>(`tbody tr[data-station="${id}"]`)!
const order = () => rows().filter((row) => row.dataset.station !== undefined).map((row) => row.dataset.station)
const nameCell = (id: string) => rowOf(id).children[0].textContent
const wasOf = (id: string) => host.querySelector<HTMLTableRowElement>(`tbody tr[data-was-of="${id}"]`)
const cells = (row: Element) => [...row.children].map((cell) => cell.textContent)
const sortButton = (column: string) => host.querySelector<HTMLElement>(`.sim-shapes-sort[data-column="${column}"]`)!
const asked = () => vi.mocked(session.selectStation).mock.calls.map(([id]) => id)
const spotlight = () => useRun.getState().spotlight
const selected = () => useUI.getState().selection.nodeIds
const said = () => useUI.getState().toasts.map((toast) => toast.message)

const WEEK: Partial<Omit<Scenario, 'id'>> = { name: 'A working week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 7 } }

function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  expect(useRun.getState().status).toBe('ready')
}

/** Puts a factory on the stage with a week of its own in hand, a run of it worked out, and the table drawn. */
function stage(doc: ArchDocument = lineWithReviewer(), scenario: Partial<Omit<Scenario, 'id'>> = WEEK): ID {
  let id = ''
  act(() => {
    useDoc.getState().setDocument(doc)
    id = useDoc.getState().addScenario({ ...WEEK, ...scenario })
    useUI.getState().setScenario(id)
    useRun.getState().rerun()
  })
  settle()
  act(() => root.render(<Shapes />))
  return id
}

function key(el: HTMLElement, name: string, held: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { ...held, key: name, bubbles: true, cancelable: true })
  act(() => {
    el.dispatchEvent(event)
  })
  return event
}

/** Lets what a row asked of the session come about: a shape of the open diagram is selected at once, another once its diagram is open. */
async function arrived(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve()
    vi.advanceTimersByTime(50)
    for (let i = 0; i < 6; i++) await Promise.resolve()
  })
}

/** A source, a shape with a diagram of one step inside, an end. */
function withInside(): ArchDocument {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, inside: 'tools' },
      { id: 'merged', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toMerged', from: 'agent', to: 'merged' },
    ],
    { tools: { shapes: [{ id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 600 }], connectors: [] } },
  )
}

/** A source and eleven benches in a row: twelve rows, more than a page of the table. */
function twelveInARow(): ArchDocument {
  const benches = Array.from({ length: 11 }, (_, at) => ({ id: `bench${at + 1}`, label: `Bench ${at + 1}`, by: 'code' as const, workers: 1, takes: 60 }))
  const ids = ['parcels', ...benches.map((bench) => bench.id)]
  return factoryDoc(
    [{ id: 'parcels', label: 'Parcels', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 }, ...benches],
    benches.map((bench, at) => ({ id: `to-${bench.id}`, from: ids[at], to: bench.id })),
  )
}

/** The pointer moves over a row, at a place on the screen. */
function pointAt(id: string, x = 40, y = 40): void {
  act(() => {
    rowOf(id).children[1].dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: y }))
  })
}

/** The pointer leaves the rows for something else on the page. */
function pointAway(from: string): void {
  act(() => {
    rowOf(from).dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }))
  })
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useRun.setState(initialRun, true)
  // The order of the table is remembered from one visit to the next: every test starts with none remembered.
  localStorage.clear()
  useSimulate.setState(initialSimulate())
  vi.mocked(session.selectStation).mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the rows (10.4)', () => {
  it('say there is no run before there is one', () => {
    act(() => root.render(<Shapes />))
    expect(host.textContent).toBe('There is no run to read yet.')
    expect(rows()).toEqual([])
  })

  it('are one for every shape that takes part, in the eleven columns, with the numbers of the run, "Waited" first', () => {
    stage()
    const run = useRun.getState().run!
    expect(all('thead th').map((head) => head.textContent)).toEqual(['Shape', 'Arrived', 'Finished', 'Line', 'Longest wait', 'Waited', 'of it closed', 'Busy', 'Cost', 'Caught', 'Ended'])
    expect([...order()].sort()).toEqual(['agent', 'merged', 'model', 'reviewer', 'tickets'])
    // The reviewer falls behind: the most waiting is there, so its row leads, and it is the run's bottleneck.
    expect(order()[0]).toBe('reviewer')
    expect(order()[0]).toBe(run.totals.bottleneck)
    // Every cell of every row is the record's own number, said as the rest of the interface says it.
    for (const id of order()) {
      const totals = run.stations[id!]
      expect(cells(rowOf(id!)).slice(1, 10), id).toEqual([
        formatCount(totals.arrived),
        formatCount(totals.finished),
        formatCount(totals.longestLine),
        formatSpan(totals.longestWait),
        formatSpan(totals.waited),
        formatSpan(totals.waitedClosed),
        totals.busy === null ? '–' : formatShare(totals.busy),
        formatMoney(totals.cost),
        formatCount(totals.caught),
      ])
    }
    expect(nameCell('reviewer')).toBe('Reviewer')
    // A shape with no limit has a dash for "Busy".
    expect(rowOf('merged').children[7].textContent).toBe('–')
    expect(host.querySelector('th[aria-sort]')?.textContent).toBe('Waited')
    expect(host.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('descending')
    // Nothing is compared: no row has a line "was".
    expect(all('tbody tr')).toHaveLength(5)
  })

  it('are sorted by a click on a column, and the other way round by another', () => {
    stage()
    const run = useRun.getState().run!
    const arrived = sortButton('arrived')
    act(() => arrived.click())
    expect(useSimulate.getState().shapes).toEqual({ sortBy: 'arrived', descending: true })
    const counts = () => order().map((id) => run.stations[id!].arrived)
    expect(counts()).toEqual([...counts()].sort((a, b) => b - a))
    expect(arrived.closest('th')?.getAttribute('aria-sort')).toBe('descending')
    act(() => arrived.click())
    expect(counts()).toEqual([...counts()].sort((a, b) => a - b))
    expect(arrived.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
    // Names start at A.
    act(() => sortButton('name').click())
    expect(order()).toEqual(['agent', 'merged', 'model', 'reviewer', 'tickets'])
    // The two new columns sort like the others.
    act(() => sortButton('waitedClosed').click())
    const closed = order().map((id) => run.stations[id!].waitedClosed)
    expect(closed).toEqual([...closed].sort((a, b) => b - a))
    expect(order()[0]).toBe('reviewer')
  })

  it('says for the header how many rows there are and how they are sorted', () => {
    stage()
    act(() => root.render(<ShapesSummary />))
    expect(host.querySelector('[data-testid="sim-shapes-count"]')?.textContent).toBe('5')
    expect(host.querySelector('[data-testid="sim-shapes-sorted"]')?.textContent).toBe('sorted by Waited in all')
    act(() => useSimulate.getState().sortShapes('arrived'))
    expect(host.querySelector('[data-testid="sim-shapes-sorted"]')?.textContent).toBe('sorted by Arrived')
    act(() => useSimulate.getState().sortShapes('arrived'))
    expect(host.querySelector('[data-testid="sim-shapes-sorted"]')?.textContent).toBe('sorted by Arrived, the least first')
  })

  it('reads a column this browser remembered and this build does not have as "Waited"', () => {
    useSimulate.setState({ shapes: { sortBy: 'waitedAway', descending: true } })
    stage()
    expect(host.querySelector('th[aria-sort]')?.textContent).toBe('Waited')
    expect(order()[0]).toBe('reviewer')
  })

  it('stand dimmed with the last numbers while the next run is worked out, and have the new ones when it is whole', () => {
    stage()
    const table = () => host.querySelector<HTMLTableElement>('table.sim-shapes-table')!
    const reviewer = () => cells(rowOf('reviewer')).slice(1, 10)
    const last = reviewer()
    expect(table().classList.contains('is-stale')).toBe(false)
    expect(table().getAttribute('aria-busy')).toBeNull()
    // Six reviewers in place of one: the run is worked out again.
    act(() => useDoc.getState().updateNode('reviewer', { factory: { workers: 6 } }))
    expect(useRun.getState().status).not.toBe('ready')
    expect(table().classList.contains('is-stale')).toBe(true)
    expect(table().getAttribute('aria-busy')).toBe('true')
    expect(rows()).toHaveLength(5)
    expect(reviewer()).toEqual(last)
    settle()
    expect(table().classList.contains('is-stale')).toBe(false)
    expect(table().getAttribute('aria-busy')).toBeNull()
    expect(reviewer()).not.toEqual(last)
    const totals = useRun.getState().run!.stations.reviewer
    expect(reviewer().slice(0, 5)).toEqual([formatCount(totals.arrived), formatCount(totals.finished), formatCount(totals.longestLine), formatSpan(totals.longestWait), formatSpan(totals.waited)])
  })
})

describe('the line "was" under a row (10.4)', () => {
  it('stands under every row while two runs are compared, with the other run\'s numbers and its own split of outcomes', () => {
    stage()
    const run = useRun.getState().run!
    // The same factory with a second reviewer, as a record in hand: what the table is compared with.
    const other = { ...run, id: 'other', stations: Object.fromEntries(Object.entries(run.stations).map(([id, totals]) => [id, { ...totals, arrived: totals.arrived + 1, waited: totals.waited / 2 }])) }
    act(() => useRun.getState().compare({ run: other, name: 'Before my last change' }))
    const comparing = useRun.getState().comparing
    expect(comparing?.name).toBe('Before my last change')
    const was = comparing!.run?.stations ?? comparing!.summary.stations
    for (const id of order()) {
      const line = wasOf(id!)
      expect(line, id).not.toBeNull()
      // It follows its row directly, is led by "was", and has the other run's numbers in the same columns.
      expect(rowOf(id!).nextElementSibling, id).toBe(line)
      expect(cells(line!).slice(0, 10), id).toEqual([
        'was',
        formatCount(was[id!].arrived),
        formatCount(was[id!].finished),
        formatCount(was[id!].longestLine),
        formatSpan(was[id!].longestWait),
        formatSpan(was[id!].waited),
        formatSpan(was[id!].waitedClosed),
        was[id!].busy === null ? '–' : formatShare(was[id!].busy!),
        formatMoney(was[id!].cost),
        formatCount(was[id!].caught),
      ])
      // The row itself is still the run on the stage.
      expect(rowOf(id!).children[1].textContent, id).toBe(formatCount(run.stations[id!].arrived))
      // The other run's own split of outcomes, where any visit ended there.
      const ended = Object.values(was[id!].outcomes).filter((n) => n > 0).length
      expect(line!.querySelectorAll('.sim-shapes-part'), id).toHaveLength(ended)
    }
    // Compared with nothing again, the lines go.
    act(() => useRun.getState().compare(null))
    expect(all('tbody tr[data-was-of]')).toEqual([])
  })

  it('is not a row of its own: the arrows pass it, a click on it selects the row\'s shape, and pointing at it lights that shape', async () => {
    stage()
    const run = useRun.getState().run!
    act(() => useRun.getState().compare({ run: { ...run, id: 'other' }, name: 'Before my last change' }))
    const [first, second] = rows().filter((row) => row.dataset.station !== undefined)
    act(() => first.focus())
    key(first, 'ArrowDown')
    expect(document.activeElement).toBe(second)
    expect(wasOf(second.dataset.station!)!.tabIndex).toBe(-1)
    act(() => {
      wasOf('agent')!.children[1].dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 40 }))
    })
    expect(spotlight()).toEqual({ nodes: ['agent'], edges: [] })
    act(() => wasOf('agent')!.click())
    expect(asked()).toEqual(['agent'])
    await arrived()
    expect(selected()).toEqual(['agent'])
    expect(wasOf('agent')!.classList.contains('is-selected')).toBe(true)
  })

  it('takes no key: one pressed on it is not the table\'s and selects nothing', () => {
    stage()
    const run = useRun.getState().run!
    act(() => useRun.getState().compare({ run: { ...run, id: 'other' }, name: 'Before my last change' }))
    for (const name of ['ArrowDown', 'End', 'Enter', ' ']) expect(key(wasOf('agent')!, name).defaultPrevented).toBe(false)
    expect(asked()).toEqual([])
  })
})

describe('the keys and a click', () => {
  it('walk the rows with the arrows and select nothing on the way', () => {
    stage()
    const [first, second] = rows()
    act(() => first.focus())
    key(first, 'ArrowDown')
    expect(document.activeElement).toBe(second)
    key(second, 'End')
    expect(document.activeElement).toBe(rows().at(-1))
    key(rows().at(-1)!, 'Home')
    expect(document.activeElement).toBe(first)
    // Past the last row there is nothing: the key is still the table's, and the stage never has it.
    const down = key(rows().at(-1)!, 'ArrowDown')
    expect(down.defaultPrevented).toBe(true)
    expect(selected()).toEqual([])
    expect(asked()).toEqual([])
    // One row takes Tab: the one the keyboard is on. It is the table's one stop, and the first of the dock.
    act(() => first.focus())
    expect(rows().filter((row) => row.tabIndex === 0)).toEqual([first])
    expect(all('[tabindex="0"]')).toEqual([first])
    expect(first.hasAttribute('data-sim-dock-first')).toBe(true)
  })

  it('go eight rows with Page down and Page up, stop at the first and the last row, and select nothing', () => {
    stage(twelveInARow())
    const listed = rows()
    expect(listed).toHaveLength(12)
    const [first] = listed
    const last = listed.at(-1)!
    act(() => first.focus())
    // Eight rows on from the first: the ninth.
    const down = key(first, 'PageDown')
    expect(down.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(listed[8])
    // Fewer than eight are left: the last row, and there the key is still the table's.
    key(listed[8], 'PageDown')
    expect(document.activeElement).toBe(last)
    expect(key(last, 'PageDown').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
    // Eight rows back from the twelfth: the fourth.
    key(last, 'PageUp')
    expect(document.activeElement).toBe(listed[3])
    key(listed[3], 'PageUp')
    expect(document.activeElement).toBe(first)
    // Page up on the first row stays on it: Arrow up alone goes to the names of the columns.
    const up = key(first, 'PageUp')
    expect(up.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(selected()).toEqual([])
    expect(asked()).toEqual([])
  })

  it('leave a key alone that is pressed with Shift, Ctrl, Alt or Meta: it is not taken, moves nothing and selects nothing', () => {
    stage()
    const [first] = rows()
    act(() => first.focus())
    for (const held of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      for (const name of ['ArrowDown', 'PageDown', 'Enter']) expect(key(first, name, held).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(first)
    }
    expect(asked()).toEqual([])
  })

  it('reach the names of the columns with Arrow up from the first row, sort with Enter there, and come back with Arrow down', () => {
    stage()
    const [first] = rows()
    act(() => first.focus())
    key(first, 'ArrowUp')
    // The column the table is sorted by takes the keyboard.
    expect(document.activeElement).toBe(sortButton('waited'))
    key(sortButton('waited'), 'ArrowLeft')
    expect(document.activeElement).toBe(sortButton('longestWait'))
    key(sortButton('longestWait'), 'Home')
    expect(document.activeElement).toBe(sortButton('name'))
    key(sortButton('name'), 'ArrowLeft')
    expect(document.activeElement).toBe(sortButton('name'))
    key(sortButton('name'), 'End')
    expect(document.activeElement).toBe(sortButton('ended'))
    key(sortButton('ended'), 'ArrowLeft')
    expect(document.activeElement).toBe(sortButton('caught'))
    // Enter on a name is a click on it.
    act(() => sortButton('caught').click())
    expect(useSimulate.getState().shapes).toEqual({ sortBy: 'caught', descending: true })
    expect(document.activeElement).toBe(sortButton('caught'))
    const back = key(sortButton('caught'), 'ArrowDown')
    expect(back.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(rows().find((row) => row.tabIndex === 0))
    // No name of a column is a stop for Tab.
    expect(all('thead [tabindex="0"]')).toEqual([])
  })

  it('select the shape of the row on Enter and on a click, and light its row', async () => {
    stage()
    const agent = rowOf('agent')
    act(() => agent.focus())
    key(agent, 'Enter')
    expect(asked()).toEqual(['agent'])
    await arrived()
    expect(selected()).toEqual(['agent'])
    expect(rowOf('agent').classList.contains('is-selected')).toBe(true)
    expect(rowOf('agent').getAttribute('aria-selected')).toBe('true')
    act(() => rowOf('model').click())
    expect(asked()).toEqual(['agent', 'model'])
    await arrived()
    expect(selected()).toEqual(['model'])
    expect(rows().filter((row) => row.classList.contains('is-selected')).map((row) => row.dataset.station)).toEqual(['model'])
  })

  it('select the shape of the row on Space as on Enter', async () => {
    stage()
    const model = rowOf('model')
    act(() => model.focus())
    const space = key(model, ' ')
    expect(space.defaultPrevented).toBe(true)
    expect(asked()).toEqual(['model'])
    await arrived()
    expect(selected()).toEqual(['model'])
    expect(rowOf('model').getAttribute('aria-selected')).toBe('true')
  })

  it('light the row of a shape that is selected on the stage, and bring it into view', () => {
    const intoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = intoView
    try {
      stage()
      act(() => useUI.getState().select({ nodeIds: ['merged'] }))
      expect(rowOf('merged').classList.contains('is-selected')).toBe(true)
      expect(intoView).toHaveBeenCalledTimes(1)
      expect(intoView.mock.contexts[0]).toBe(rowOf('merged'))
      expect(intoView).toHaveBeenCalledWith({ block: 'nearest' })
      // While the keyboard walks the rows the table stays where it is.
      act(() => rowOf('agent').focus())
      act(() => useUI.getState().select({ nodeIds: ['tickets'] }))
      expect(rowOf('tickets').classList.contains('is-selected')).toBe(true)
      expect(intoView).toHaveBeenCalledTimes(1)
    } finally {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })
})

describe('the shapes inside a shape (10.4, 4.7)', () => {
  it('are folded under it until its row is unfolded, with the mark or with Arrow right, and fold again with Arrow left', () => {
    stage(withInside())
    // Folded: the inner shape has no row on the screen, and its shape's row says it holds one.
    expect([...order()].sort()).toEqual(['agent', 'merged', 'tickets'])
    const agent = rowOf('agent')
    expect(agent.getAttribute('aria-expanded')).toBe('false')
    expect(rowOf('merged').hasAttribute('aria-expanded')).toBe(false)
    const mark = agent.querySelector<HTMLButtonElement>('.sim-shapes-fold')!
    expect(mark.getAttribute('aria-label')).toBe('Unfold the shape inside Coding agent')
    // The mark is for the pointer: it is no stop for Tab, and a click on it selects nothing.
    expect(mark.tabIndex).toBe(-1)
    act(() => mark.click())
    expect(asked()).toEqual([])
    expect(order().indexOf('agent/tool')).toBe(order().indexOf('agent') + 1)
    expect(rowOf('agent').getAttribute('aria-expanded')).toBe('true')
    expect(rowOf('agent').querySelector('.sim-shapes-fold')?.getAttribute('aria-label')).toBe('Fold the shapes inside Coding agent')
    // The row names its doorway.
    expect(nameCell('agent/tool')).toBe('Tool call, inside Coding agent')
    expect(rowOf('agent/tool').children[0].getAttribute('style')).toContain('--depth: 1')
    // Arrow left on the inner row goes to the row it is listed under; there it folds; Arrow right unfolds, and again goes in.
    act(() => rowOf('agent/tool').focus())
    key(rowOf('agent/tool'), 'ArrowLeft')
    expect(document.activeElement).toBe(rowOf('agent'))
    key(rowOf('agent'), 'ArrowLeft')
    expect([...order()].sort()).toEqual(['agent', 'merged', 'tickets'])
    expect(document.activeElement).toBe(rowOf('agent'))
    const right = key(rowOf('agent'), 'ArrowRight')
    expect(right.defaultPrevented).toBe(true)
    expect(order()).toContain('agent/tool')
    key(rowOf('agent'), 'ArrowRight')
    expect(document.activeElement).toBe(rowOf('agent/tool'))
    // On a row that holds nothing the two keys are still the table's.
    expect(key(rowOf('merged'), 'ArrowRight').defaultPrevented).toBe(true)
    expect(key(rowOf('merged'), 'ArrowLeft').defaultPrevented).toBe(true)
  })

  it('unfold by themselves when the selected shape is inside, and can be folded again', () => {
    const doc = withInside()
    stage(doc)
    expect(order()).not.toContain('agent/tool')
    // The diagram inside Coding agent is opened and its step selected there.
    act(() => {
      expect(useDoc.getState().enterDiagram('agent')).toBe(true)
    })
    settle()
    act(() => useUI.getState().select({ nodeIds: ['tool'] }))
    expect(order()).toContain('agent/tool')
    expect(rowOf('agent/tool').classList.contains('is-selected')).toBe(true)
    key(rowOf('agent'), 'ArrowLeft')
    expect(order()).not.toContain('agent/tool')
  })

  it('point at their doorway on the stage, and hand the inner shape itself to the session', () => {
    stage(withInside())
    act(() => rowOf('agent').querySelector<HTMLButtonElement>('.sim-shapes-fold')!.click())
    pointAt('agent/tool')
    expect(spotlight()).toEqual({ nodes: ['agent'], edges: [] })
    act(() => rowOf('agent/tool').click())
    // The session opens the diagram inside Coding agent and selects Tool call there.
    expect(asked()).toEqual(['agent/tool'])
  })
})

describe('pointing at a row (3.7, "What is lit")', () => {
  it('lights its shape, and lets go when the pointer leaves the rows', () => {
    stage()
    expect(spotlight()).toBeNull()
    pointAt('agent')
    expect(spotlight()).toEqual({ nodes: ['agent'], edges: [] })
    pointAt('reviewer')
    expect(spotlight()).toEqual({ nodes: ['reviewer'], edges: [] })
    pointAway('reviewer')
    expect(spotlight()).toBeNull()
  })

  it('leaves a spotlight alone that another part of the view has set since', () => {
    stage()
    pointAt('agent')
    const other = { nodes: ['model'], edges: [] }
    act(() => useRun.getState().setSpotlight(other))
    pointAway('agent')
    expect(spotlight()).toBe(other)
  })

  it('lights the row that is under a resting pointer after the table is sorted again', () => {
    stage()
    const first = order()[0]!
    // A table without layout: the pointer rests where the first row is, whichever row that is.
    document.elementFromPoint = () => rows()[0].children[1]
    try {
      pointAt(first, 40, 40)
      expect(spotlight()).toEqual({ nodes: [first], edges: [] })
      act(() => useSimulate.getState().sortShapes('name'))
      act(() => useSimulate.getState().sortShapes('name'))
      const now = order()[0]!
      expect(now).not.toBe(first)
      expect(spotlight()).toEqual({ nodes: [now], edges: [] })
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint
    }
  })

  it('lets go when the table goes away', () => {
    stage()
    pointAt('agent')
    act(() => root.render(<p>Another tab</p>))
    expect(spotlight()).toBeNull()
  })
})

describe('a shape that is out of sight (10.4)', () => {
  it('on a hidden layer: the row says so and lights nothing; a click shows the layer and selects the shape', async () => {
    stage()
    const layer = useDoc.getState().doc.layers[0]
    expect(nameCell('agent')).toBe('Coding agent')
    act(() => useDoc.getState().updateLayer(layer.id, { visible: false }))
    expect(nameCell('agent')).toBe('Coding agent, on a hidden layer')
    expect(rowOf('agent').dataset.outOfSight).toBe('hidden')
    pointAt('agent')
    expect(spotlight()).toBeNull()
    act(() => rowOf('agent').click())
    expect(asked()).toEqual(['agent'])
    await arrived()
    // The session shows the layer and selects the shape: the row is as it was, and lights its shape.
    expect(useDoc.getState().doc.layers[0].visible).toBe(true)
    expect(selected()).toEqual(['agent'])
    expect(nameCell('agent')).toBe('Coding agent')
    expect(rowOf('agent').dataset.outOfSight).toBeUndefined()
    pointAt('agent')
    expect(spotlight()).toEqual({ nodes: ['agent'], edges: [] })
  })

  it('taken away by "show only": the row says "not shown" and lights nothing; Enter shows every shape again and selects it', async () => {
    stage()
    act(() => useUI.getState().showOnly(['agent', 'model']))
    expect(nameCell('reviewer')).toBe('Reviewer, not shown')
    expect(nameCell('agent')).toBe('Coding agent')
    pointAt('agent')
    expect(spotlight()).toEqual({ nodes: ['agent'], edges: [] })
    pointAt('reviewer')
    expect(spotlight()).toBeNull()
    const reviewer = rowOf('reviewer')
    act(() => reviewer.focus())
    key(reviewer, 'Enter')
    expect(asked()).toEqual(['reviewer'])
    await arrived()
    expect(useUI.getState().shownNodeIds).toBeNull()
    expect(selected()).toEqual(['reviewer'])
    expect(nameCell('reviewer')).toBe('Reviewer')
  })

  it('says nothing in a toast of its own: the row says where its shape is', () => {
    stage()
    const before = said().length
    act(() => useUI.getState().showOnly(['agent', 'model']))
    pointAt('reviewer')
    expect(said()).toHaveLength(before)
  })
})

describe('work that stops moving (3.8)', () => {
  it('has its row first, whatever the table is sorted by, and the row says so', () => {
    // Twelve pieces of work go two ways each; one lane never works, so the join waits for parts that never come.
    stage(
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', sends: 'all' },
          { id: 'b', label: 'Lane B', by: 'agent', takes: 60 },
          { id: 'c', label: 'Lane C', by: 'agent', takes: 60, hours: 'closed' },
          { id: 'join', label: 'Join', by: 'code', joins: true },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'b' },
          { id: 'e2', from: 'src', to: 'c' },
          { id: 'e3', from: 'b', to: 'join' },
          { id: 'e4', from: 'c', to: 'join' },
          { id: 'e5', from: 'join', to: 'end' },
        ],
      ),
      { load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 12 }], clock: { day: 0, hour: 9, lasts: 0, seed: 7 } },
    )
    const run = useRun.getState().run!
    expect(run.stopped).toBe('stalled')
    const stoppedAt = all('.sim-shapes-stopped').map((mark) => mark.closest('tr')?.dataset.station)
    expect(stoppedAt).toEqual(['join'])
    expect(order()[0]).toBe('join')
    expect(nameCell('join')).toBe('Join, work stops moving here')
    // By name, from A: "End" would lead; the row where work stopped still does.
    act(() => sortButton('name').click())
    expect(order()).toEqual(['join', 'end', 'b', 'c', 'src'])
    act(() => sortButton('arrived').click())
    expect(order()[0]).toBe('join')
  })

  it('leads with nothing in a run that keeps moving', () => {
    stage()
    expect(useRun.getState().run!.stopped).not.toBe('stalled')
    expect(all('.sim-shapes-stopped')).toEqual([])
  })
})
