// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installHotkeys, registerCommands, unregisterCommands } from '../../../../commands/registry'
import { useRun } from '../../../../factory'
import type { CaseSummary } from '../../../../factory/engine/types'
import { cells } from '../../../../factory/observe'
import type { SayContext, Trace, TraceRow, WorkRow } from '../../../../factory/observe'
import type { Listing, Reading } from '../reading'
import { useObserve } from '../store'
import { QUIET_MS, REST_MS, Rows, ROWS_HINT } from './Rows'
import { dockColumns } from './window'
import { PLAY_KEY } from '../../../../factory/words/playKey'

/**
 * The rows of the Trace dock on a listing written by hand, in a DOM without layout: what each key and each
 * click asks of the view's actions, which keys go on to the stage, and where the keyboard is. How it looks and
 * scrolls is checked in the running app. What the same keys and clicks do on a record the engine makes, with
 * the view's own actions, is asked in walk.test.tsx.
 */

const actions = vi.hoisted(() => ({
  pick: vi.fn(),
  movePick: vi.fn(),
  openPicked: vi.fn(),
  closePicked: vi.fn(),
  toggleRow: vi.fn(),
  openTrace: vi.fn(),
  showOnDiagram: vi.fn(() => Promise.resolve()),
  showProperties: vi.fn(),
}))
const zoom = vi.hoisted(() => ({ zoomRow: vi.fn(), onBarsWheel: vi.fn(() => false) }))
/** Which rows of the trace are open, by id: the test says. */
const open = vi.hoisted(() => ({ ids: new Set<string>() }))
/** The trace in hand, when a test needs one (where the playhead is), and what a piece of work is said as in the list. */
const hand = vi.hoisted(() => ({ trace: null as Trace | null, sayWork: null as ((work: CaseSummary) => string) | null }))

vi.mock('../actions', () => actions)
vi.mock('./zoom', () => zoom)
/** The bars draw nothing here, or throw when a test says so: what they are handed is kept for the test to read. */
const bars = vi.hoisted(() => ({ broken: false, props: null as { first: number; count: number; faint?: readonly number[] } | null }))
vi.mock('./Bars', () => ({
  Bars: (props: { first: number; count: number; faint?: readonly number[] }) => {
    if (bars.broken) throw new Error('the bars are broken')
    bars.props = props
    return null
  },
}))
vi.mock('../reading', () => ({
  rowIsOpen: (row: TraceRow) => open.ids.has(row.id),
  pickedRow: () => null,
  traceInHand: () => hand.trace,
  caseInHand: () => null,
}))
vi.mock('../../../../factory/observe', async (original) => {
  const real = await original<typeof import('../../../../factory/observe')>()
  return { ...real, sayWork: (work: CaseSummary, ctx: SayContext) => (hand.sayWork ? hand.sayWork(work) : real.sayWork(work, ctx)) }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom lays nothing out and so scrolls nothing: the kit's menu asks for its highlighted row to be in view.
Element.prototype.scrollIntoView ??= () => {}

function traceRow(id: string, over: Partial<TraceRow> = {}): TraceRow {
  return {
    id,
    type: 'visit',
    parent: 'c1',
    children: [],
    depth: 1,
    case: 1,
    item: 1,
    station: `n-${id}`,
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'task',
    title: id,
    name: id,
    start: 0,
    end: 60,
    segments: [],
    waited: 0,
    held: 0,
    worked: 60,
    outcome: 'done',
    cost: 0,
    tokens: 0,
    costAll: 0,
    tokensAll: 0,
    recorded: false,
    spans: [],
    ...over,
  }
}

function workRow(caseId: number, over: Partial<WorkRow> = {}): WorkRow {
  return {
    case: caseId,
    number: caseId,
    name: `Pull request ${caseId}`,
    kind: 'pull-request',
    fate: 'done',
    outcome: 'done',
    endedAt: null,
    born: 0,
    ended: 600,
    took: 600,
    waited: 0,
    cost: 1.5,
    tokens: 12000,
    laps: 1,
    touches: 4,
    calls: 0,
    has: { failure: false, wait: false, person: false, call: false, memory: false },
    segments: [],
    ...over,
  }
}

/** A piece of work as the engine lists it (`reader.cases()`). */
function summary(caseId: number, over: Partial<CaseSummary> = {}): CaseSummary {
  return {
    case: caseId,
    number: caseId,
    name: `Pull request ${caseId}`,
    lead: caseId === 1,
    kind: 'task',
    endedAs: 'pull-request',
    source: 'n-tickets',
    born: 0,
    ended: 600,
    fate: 'done',
    at: 'n-merged',
    outcome: 'done',
    time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
    cost: 1.5,
    tokens: 12000,
    touches: 4,
    laps: 1,
    flawed: false,
    ...over,
  }
}

/** A trace of one piece of work: the piece of work, three visits, the second open with two calls under it. */
const TRACE: TraceRow[] = [
  traceRow('c1', { type: 'work', parent: null, depth: 0, station: null, title: 'Pull request 1', children: ['chat', 'agent', 'ci'], costAll: 0.75, tokensAll: 60000, end: 2400 }),
  traceRow('chat', { title: 'Chat message', outcome: 'entered', end: 0 }),
  traceRow('agent', { title: 'Coding agent', children: ['read', 'model'], costAll: 0.21, tokensAll: 16000, end: 180 }),
  traceRow('read', { title: 'Long-term memory', parent: 'agent', depth: 2, call: true, kind: 'context', end: 0.25 }),
  traceRow('model', { title: 'Bedrock', parent: 'agent', depth: 2, call: true, kind: 'model-call', type: 'fold', count: 8, outcome: undefined, outcomes: { done: 7, failed: 1 }, costAll: 0.03 }),
  traceRow('ci', { title: 'CI pipeline', outcome: 'failed', lap: 2, part: [2, 3], end: 540 }),
]

const READ = {
  doc: { nodes: {}, layers: [], openDiagramId: null, factory: undefined },
  run: {},
  graph: { stations: new Map(), links: new Map(), kinds: new Map(), zones: new Map(), entries: [], problems: [], basis: 'test' },
  reader: {},
  work: [],
  say: {},
} as unknown as Reading

const oneTrace = (over: Partial<Listing> = {}): Listing => ({ scope: 'one', cases: [], work: [], rows: TRACE, left: 0, empty: null, ...over })
/** The list of all work: what it says is `cases`, the engine's; `work` is the strip of each, in the same order. */
const allWork = (count: number, over: (at: number) => Partial<CaseSummary> = (at) => (at === 0 ? { fate: 'failed', outcome: 'failed', at: 'n-ci' } : {})): Listing => ({
  scope: 'all',
  cases: Array.from({ length: count }, (_, at) => summary(at + 1, over(at))),
  work: Array.from({ length: count }, (_, at) => workRow(at + 1)),
  rows: [],
  left: 0,
  empty: null,
})

let host: HTMLDivElement
let root: Root

function show(list: Listing, props: { marked?: ReadonlySet<string>; old?: boolean; read?: Reading } = {}): void {
  act(() =>
    root.render(<Rows list={list} read={props.read ?? READ} columns={dockColumns(1252, list.scope)} marked={props.marked ?? new Set()} old={props.old ?? false} />),
  )
}

const rowsEl = () => host.querySelector<HTMLElement>('[data-observe-rows]')!
const rowEl = (id: string) => host.querySelector<HTMLElement>(`[data-row="${id}"]`)!
const rowIds = () => [...host.querySelectorAll<HTMLElement>('[data-row]')].map((el) => el.dataset.row)
const tips = () => [...document.querySelectorAll('[role="tooltip"]')].map((el) => el.textContent)
/** Lets that much time go by, under `vi.useFakeTimers()`. */
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

/** Space pressed on whatever has the keyboard, through the page's hotkeys with one command on the key: how often it ran. */
function spacePlays(init: KeyboardEventInit = {}): { cancelled: boolean; played: number } {
  let played = 0
  registerCommands([{ id: 'test.play', title: 'Play', group: 'Factory', keys: [PLAY_KEY], run: () => void played++ }])
  const uninstall = installHotkeys(window)
  const cancelled = [press(' ', { code: 'Space', ...init }), press(' ', { code: 'Space', repeat: true, ...init })].every((key) => key.cancelled)
  uninstall()
  unregisterCommands(['test.play'])
  return { cancelled, played }
}

/** Presses a key on whatever has the focus. Answers whether it was cancelled and whether it reached the window (the stage's hotkeys). */
function press(key: string, init: KeyboardEventInit = {}): { cancelled: boolean; reachedStage: boolean } {
  let reachedStage = false
  const listen = () => {
    reachedStage = true
  }
  window.addEventListener('keydown', listen)
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
  window.removeEventListener('keydown', listen)
  return { cancelled: event.defaultPrevented, reachedStage }
}

function focus(el: HTMLElement): void {
  act(() => el.focus())
}

function mouse(el: Element, type: 'click' | 'dblclick' | 'contextmenu', init: MouseEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  open.ids = new Set(['agent'])
  hand.trace = null
  hand.sayWork = null
  bars.broken = false
  bars.props = null
  useObserve.setState({ picked: null, bars: 'time' })
  for (const spy of [...Object.values(actions), ...Object.values(zoom)]) spy.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('what the rows are', () => {
  it('lists a trace as a tree of rows with a level, a name and, where a row has rows under it, whether it is open', () => {
    show(oneTrace())
    expect(rowIds()).toEqual(['c1', 'chat', 'agent', 'read', 'model', 'ci'])
    expect(rowsEl().getAttribute('role')).toBe('treegrid')
    expect(rowsEl().getAttribute('aria-rowcount')).toBe('6')
    expect(rowsEl().dataset.statusHint).toBe(ROWS_HINT)
    expect(rowEl('c1').getAttribute('aria-level')).toBe('1')
    expect(rowEl('agent').getAttribute('aria-level')).toBe('2')
    expect(rowEl('read').getAttribute('aria-level')).toBe('3')
    expect(rowEl('agent').getAttribute('aria-expanded')).toBe('true')
    // The piece of work's own row never closes, and a row with nothing under it has no triangle.
    expect(rowEl('c1').hasAttribute('aria-expanded')).toBe(false)
    expect(rowEl('chat').hasAttribute('aria-expanded')).toBe(false)
    expect(rowEl('chat').querySelector('[data-twist]')).toBeNull()
    expect(rowEl('agent').querySelector('[data-twist]')).not.toBeNull()
    for (const id of rowIds()) {
      expect(rowEl(id!).getAttribute('role')).toBe('row')
      expect(rowEl(id!).hasAttribute('data-k-control')).toBe(true)
      expect(rowEl(id!).getAttribute('aria-label')).toBeTruthy()
    }
  })

  it('says how a row ended, a fold by the count of each, and its lap, its part and how many calls a fold stands for', () => {
    show(oneTrace())
    expect(rowEl('chat').querySelector('.observe-dock__ended')!.textContent).toBe('entered')
    expect(rowEl('ci').querySelector('.observe-dock__ended')!.textContent).toBe('failed')
    expect(rowEl('model').querySelector('.observe-dock__ended')!.textContent).toBe('7 done, 1 failed')
    expect([...rowEl('ci').querySelectorAll('.observe-dock__chip')].map((el) => el.textContent)).toEqual(['lap 2', 'part 2 of 3'])
    expect([...rowEl('model').querySelectorAll('.observe-dock__chip')].map((el) => el.textContent)).toEqual(['×8'])
    // Took, Cost and Tokens are what `cells` prints of the row's time from beginning to end and of its sums with all under it.
    expect([...rowEl('agent').querySelectorAll('.observe-dock__number')].map((el) => el.textContent)).toEqual([cells.took(180), cells.cost(0.21), cells.tokens(16000)])
    expect([...rowEl('chat').querySelectorAll('.observe-dock__number')].map((el) => el.textContent)).toEqual([cells.took(0), cells.cost(0), cells.tokens(0)])
    expect(cells.cost(0.21)).not.toBe(cells.cost(0))
  })

  it('gives a row the small wave where its shape leaves a record by the lens’s rule, and not for a trace the visit sent to a shape that is no record', () => {
    // One record in the drawing ("Traces"), and a shape that is none: the visit there sent a trace all the same.
    const stations = new Map([
      ['n-log', { id: 'n-log', label: 'Traces', concept: 'traces', role: 'work', parent: null }],
      ['n-sent', { id: 'n-sent', label: 'Collector', concept: 'service', role: 'work', parent: null }],
    ])
    const read = { ...READ, graph: { ...READ.graph, stations } } as unknown as Reading
    const rows = [TRACE[0], traceRow('log', { title: 'Traces' }), traceRow('sent', { title: 'Collector', recorded: true })]
    show(oneTrace({ rows }), { read })
    expect(rowEl('log').querySelector('.observe-dock__wave')).not.toBeNull()
    expect(rowEl('sent').querySelector('.observe-dock__wave')).toBeNull()
    expect(rowEl('c1').querySelector('.observe-dock__wave')).toBeNull()
  })

  it('leaves the Tokens column out of a dock under 1100 px', () => {
    act(() => root.render(<Rows list={oneTrace()} read={READ} columns={dockColumns(932, 'one')} marked={new Set()} old={false} />))
    expect(rowEl('agent').querySelectorAll('.observe-dock__number')).toHaveLength(2)
  })

  it('marks the picked row with a dot, the rows at the selected shape with a marker, and gives one row to Tab', () => {
    useObserve.setState({ picked: { case: 1, row: 'ci' } })
    show(oneTrace(), { marked: new Set(['read', 'ci']) })
    expect(rowEl('ci').querySelector('[data-mark="picked"]')).not.toBeNull()
    expect(rowEl('ci').getAttribute('aria-selected')).toBe('true')
    expect(rowEl('chat').querySelector('[data-mark="picked"]')).toBeNull()
    expect(rowIds().filter((id) => rowEl(id!).querySelector('[data-mark="shape"]'))).toEqual(['read', 'ci'])
    expect(rowIds().filter((id) => rowEl(id!).tabIndex === 0)).toEqual(['ci'])
  })

  it('gives the rows as a whole to Tab when nothing is picked, and the picked row alone when one is', () => {
    show(oneTrace())
    expect(rowsEl().tabIndex).toBe(0)
    expect(rowIds().filter((id) => rowEl(id!).tabIndex === 0)).toEqual([])
    act(() => useObserve.setState({ picked: { case: 1, row: 'agent' } }))
    expect(rowsEl().tabIndex).toBe(-1)
    expect(rowIds().filter((id) => rowEl(id!).tabIndex === 0)).toEqual(['agent'])
  })

  it('has every row step back while the run is old', () => {
    show(oneTrace(), { old: true })
    expect(rowIds().every((id) => rowEl(id!).classList.contains('is-faint'))).toBe(true)
    expect(rowsEl().getAttribute('aria-busy')).toBe('true')
  })

  it('ends with one line for the rows that cost nothing when the bars show cost', () => {
    useObserve.setState({ bars: 'cost' })
    show(oneTrace({ left: 11 }))
    expect(host.querySelector('[data-observe-more]')!.textContent).toBe('11 more with no cost')
    expect(rowsEl().getAttribute('aria-rowcount')).toBe('7')
  })

  it('has only the rows of a long list that are in the page, and always the one with the keyboard', () => {
    useObserve.setState({ picked: { case: 4000, row: 'c4000' } })
    show(allWork(5000))
    const ids = rowIds()
    expect(ids.length).toBeLessThan(30)
    expect(ids[0]).toBe('c1')
    expect(ids).toContain('c4000')
    expect(rowEl('c4000').tabIndex).toBe(0)
    expect(rowsEl().getAttribute('aria-rowcount')).toBe('5000')
    // A piece of work says how it ended and has no triangle: it opens into its trace.
    expect(rowEl('c1').querySelector('.observe-dock__ended')!.textContent).toBe('failed')
    expect(rowEl('c1').hasAttribute('aria-expanded')).toBe(false)
  })
})

describe('what the list of all work says is the engine\u2019s list', () => {
  /** A drawing with the two shapes the pieces of work ended at, and a record that ends after an hour. */
  const READS = {
    ...READ,
    run: { ended: 3600, spans: [], items: [] },
    graph: {
      ...READ.graph,
      stations: new Map([
        ['n-ci', { id: 'n-ci', nodeId: 'ci', label: 'CI pipeline', parent: null }],
        ['n-merged', { id: 'n-merged', nodeId: 'merged', label: 'Merged', parent: null }],
        ['n-reviewer', { id: 'n-reviewer', nodeId: 'reviewer', label: 'Reviewer', parent: null }],
      ]),
      kinds: new Map([
        ['task', { id: 'task', name: 'task', color: '#111111', glyph: 'square' }],
        ['pull-request', { id: 'pull-request', name: 'pull request', color: '#abcdef', glyph: 'git-pull-request' }],
      ]),
    },
  } as unknown as Reading
  const cellsOf = (id: string) => [...rowEl(id).querySelectorAll('.observe-dock__number')].map((el) => el.textContent)
  const endedOf = (id: string) => rowEl(id).querySelector('.observe-dock__ended')!.textContent

  it('names each piece of work as the engine does, with the glyph of the kind it ended as in that kind\u2019s colour', () => {
    const list = allWork(2, (at) => (at === 1 ? { name: 'Acme, March close' } : {}))
    // The strips are another list, and say nothing: a name there is not the row's.
    show({ ...list, work: list.work.map((work) => ({ ...work, name: 'not said' })) }, { read: READS })
    expect(rowEl('c1').querySelector('.observe-dock__title')!.textContent).toBe('Pull request 1')
    expect(rowEl('c2').querySelector('.observe-dock__title')!.textContent).toBe('Acme, March close')
    const glyph = rowEl('c1').querySelector<SVGElement>('svg.observe-dock__glyph')!
    expect(glyph.style.getPropertyValue('--kind')).toBe('#abcdef')
  })

  it('says how it ended and where: the fate, by its last outcome where that says it more exactly, then the shape', () => {
    const ways: Array<Partial<CaseSummary>> = [
      { fate: 'failed', outcome: 'failed', at: 'n-ci' },
      { fate: 'failed', outcome: 'timedOut', at: 'n-ci' },
      { fate: 'failed', outcome: 'done', at: 'n-ci' },
      { fate: 'open', outcome: 'done', ended: null, at: 'n-reviewer' },
      { fate: 'done', outcome: 'approved', at: 'n-merged' },
      { fate: 'done', outcome: 'done', at: 'n-merged' },
      { fate: 'dropped', outcome: 'dropped', at: 'n-ci' },
    ]
    show(allWork(ways.length, (at) => ways[at]), { read: READS })
    expect(rowIds().map((id) => endedOf(id!))).toEqual([
      'failed, CI pipeline',
      'timed out, CI pipeline',
      'failed, CI pipeline',
      'still open, Reviewer',
      'approved, Merged',
      'done, Merged',
      'dropped, CI pipeline',
    ])
    // A shape that is no longer in the drawing has no name to say: how it ended is said alone.
    show(allWork(1, () => ({ fate: 'done', outcome: 'done', at: 'gone' })), { read: READS })
    expect(endedOf('c1')).toBe('done')
  })

  it('says what it took from entering to its end, to the end of the record while it is open, and its cost and tokens', () => {
    const list = allWork(2, (at) => (at === 0 ? { born: 600, ended: 1500, cost: 0.72, tokens: 44000 } : { born: 1200, ended: null, fate: 'open', cost: 0, tokens: 0 }))
    act(() => root.render(<Rows list={list} read={READS} columns={dockColumns(1252, 'all')} marked={new Set()} old={false} />))
    expect(cellsOf('c1')).toEqual([cells.took(900), cells.cost(0.72), cells.tokens(44000)])
    // Still open: until the end of the record, an hour in.
    expect(cellsOf('c2')).toEqual([cells.took(2400), cells.cost(0), cells.tokens(0)])
  })

  it('has a piece of work that has not entered yet at the playhead step back to 40%, its bar with it', () => {
    act(() => useRun.setState({ time: 100 }))
    show(allWork(3, (at) => ({ born: at * 100 })), { read: READS })
    expect(rowIds().filter((id) => rowEl(id!).classList.contains('is-fainter'))).toEqual(['c3'])
    expect(bars.props!.faint!.slice(0, 3)).toEqual([0, 0, 40])
    act(() => useRun.setState({ time: 0 }))
  })

  it('hands the bars how far each row in view has stepped back while the run is old', () => {
    show(oneTrace(), { old: true })
    expect(bars.props!.faint).toEqual(Array.from({ length: bars.props!.count }, () => 60))
  })
})

describe('what a row is called', () => {
  it('in the list of all work, the piece of work by its name and then its sentence', () => {
    hand.sayWork = () => 'Entered Mon 10:25 as an event at Webhook. Failed at CI pipeline after 42 min.'
    show(allWork(3))
    expect(rowEl('c1').getAttribute('aria-label')).toBe('Pull request 1. Entered Mon 10:25 as an event at Webhook. Failed at CI pipeline after 42 min.')
    expect(rowEl('c3').getAttribute('aria-label')).toBe('Pull request 3. Entered Mon 10:25 as an event at Webhook. Failed at CI pipeline after 42 min.')
  })

  it('does not say the name twice when the sentence begins with it', () => {
    hand.sayWork = (work) => `${work.name}: failed after 42 min.`
    show(allWork(2))
    expect(rowEl('c2').getAttribute('aria-label')).toBe('Pull request 2: failed after 42 min.')
  })

  it('in a trace, the row by its sentence alone', () => {
    show(oneTrace())
    // Without a run to say it with, the sentence is the row's title.
    expect(rowEl('ci').getAttribute('aria-label')).toBe('CI pipeline')
    expect(rowEl('c1').getAttribute('aria-label')).toBe('Pull request 1')
  })
})

describe('the rows in the page', () => {
  /** Without layout the list is told how far it is scrolled. */
  function scrollTo(top: number): void {
    act(() => {
      rowsEl().scrollTop = top
      rowsEl().dispatchEvent(new Event('scroll'))
    })
  }
  const order = () => [...host.querySelectorAll<HTMLElement>('[data-row]')].map((el) => Number(el.dataset.index))

  it('stay in the order of the list when it is scrolled away from the row with the keyboard, which is never moved', () => {
    useObserve.setState({ picked: { case: 1, row: 'c1' } })
    show(allWork(200))
    focus(rowEl('c1'))
    const kept = rowEl('c1')
    for (const top of [24 * 8, 24 * 9, 24 * 40, 24 * 120]) {
      scrollTo(top)
      const rows = order()
      expect(rows[0]).toBe(0)
      expect(rows).toEqual([...rows].sort((a, b) => a - b))
      expect(rows).toContain(top / 24)
      // The same element, in the same place among its neighbours: nothing took the keyboard from it.
      expect(rowEl('c1')).toBe(kept)
      expect(kept.previousElementSibling?.hasAttribute('data-row')).toBe(false)
      expect(document.activeElement).toBe(kept)
    }
  })

  it('have the row with the keyboard after the others when the list is scrolled above it', () => {
    useObserve.setState({ picked: { case: 150, row: 'c150' } })
    show(allWork(200))
    focus(rowEl('c150'))
    scrollTo(24 * 20)
    const rows = order()
    expect(rows).toEqual([...rows].sort((a, b) => a - b))
    expect(rows[rows.length - 1]).toBe(149)
    expect(document.activeElement).toBe(rowEl('c150'))
  })
})

describe('the keys, with the keyboard on a row of a trace', () => {
  beforeEach(() => {
    useObserve.setState({ picked: { case: 1, row: 'agent' } })
    show(oneTrace())
    focus(rowEl('agent'))
  })

  it.each([
    ['ArrowDown', 'movePick', [1]],
    ['ArrowUp', 'movePick', [-1]],
    ['Home', 'movePick', ['first']],
    ['End', 'movePick', ['last']],
    ['ArrowRight', 'openPicked', []],
    ['ArrowLeft', 'closePicked', []],
    ['Enter', 'showOnDiagram', []],
  ] as const)('%s is %s and does not go on to the stage', (key, action, args) => {
    const { cancelled, reachedStage } = press(key)
    expect(actions[action]).toHaveBeenCalledTimes(1)
    expect(actions[action]).toHaveBeenCalledWith(...args)
    expect(cancelled).toBe(true)
    expect(reachedStage).toBe(false)
    // The row with the keyboard was the picked one: nothing is picked again.
    expect(actions.pick).not.toHaveBeenCalled()
  })

  it('Space does not zoom and is no key of the list: the list hands it on to the page, where it plays once for a held key, and the list is not scrolled', () => {
    // Left alone here, so that the page\u2019s hotkeys hear it.
    expect(press(' ')).toEqual({ cancelled: false, reachedStage: true })
    expect(zoom.zoomRow).not.toHaveBeenCalled()
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
    // The hotkeys run the command of the key and cancel it, the repeat of a held key too: the browser scrolls nothing.
    expect(spacePlays()).toEqual({ cancelled: true, played: 1 })
  })

  it.each(['p', '9', '&', "'", 'Delete', 'z'])('%s goes on to the stage and does nothing here', (key) => {
    const { cancelled, reachedStage } = press(key)
    expect(cancelled).toBe(false)
    expect(reachedStage).toBe(true)
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
    expect(zoom.zoomRow).not.toHaveBeenCalled()
  })

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }])('an arrow with %o is not the rows’', (modifier) => {
    const { cancelled, reachedStage } = press('ArrowDown', modifier)
    expect(actions.movePick).not.toHaveBeenCalled()
    expect(cancelled).toBe(false)
    expect(reachedStage).toBe(true)
  })

  it('Esc gives the keyboard back, also from a row that is open, and picks nothing', () => {
    expect(rowEl('agent').getAttribute('aria-expanded')).toBe('true')
    const { cancelled, reachedStage } = press('Escape')
    expect(document.activeElement).toBe(document.body)
    expect(cancelled).toBe(true)
    // It does not go on to clear the selection on the stage.
    expect(reachedStage).toBe(false)
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
    expect(useObserve.getState().picked).toEqual({ case: 1, row: 'agent' })
    // The keyboard is not taken back when the list is drawn again.
    act(() => useObserve.setState({ picked: { case: 1, row: 'ci' } }))
    expect(document.activeElement).toBe(document.body)
  })

  it('a key pressed on a row that is not the picked one picks it first', () => {
    focus(rowEl('chat'))
    actions.pick.mockClear()
    press('ArrowRight')
    expect(actions.pick).toHaveBeenCalledWith({ case: 1, row: 'chat' })
    expect(actions.openPicked).toHaveBeenCalledTimes(1)
    expect(actions.pick.mock.invocationCallOrder[0]).toBeLessThan(actions.openPicked.mock.invocationCallOrder[0])
  })

  it('does not take the keyboard back once it has left by itself', async () => {
    act(() => rowEl('agent').blur())
    // The list learns that the keyboard has left when the event that took it away is over.
    await Promise.resolve()
    act(() => useObserve.setState({ picked: { case: 1, row: 'ci' } }))
    expect(document.activeElement).toBe(document.body)
  })

  it('keeps the keyboard on the picked row when the pick moves', () => {
    expect(document.activeElement).toBe(rowEl('agent'))
    act(() => useObserve.setState({ picked: { case: 1, row: 'ci' } }))
    expect(document.activeElement).toBe(rowEl('ci'))
    expect(rowEl('ci').tabIndex).toBe(0)
    expect(rowEl('agent').tabIndex).toBe(-1)
  })

  it('keeps the keyboard when the list changes under it and the row it was on is gone', () => {
    // The trace gives way to the list of all work (Left on the top row): the piece of work is picked there.
    act(() => useObserve.setState({ picked: { case: 1, row: 'c1' } }))
    show(allWork(3))
    expect(rowIds()).toEqual(['c1', 'c2', 'c3'])
    expect(document.activeElement).toBe(rowEl('c1'))
  })
})

describe('the keys, in the list of all work', () => {
  beforeEach(() => {
    useObserve.setState({ picked: { case: 2, row: 'c2' } })
    show(allWork(3))
    focus(rowEl('c2'))
  })

  it('Enter opens the trace of the piece of work', () => {
    const { cancelled, reachedStage } = press('Enter')
    expect(actions.openTrace).toHaveBeenCalledWith(2)
    expect(actions.showOnDiagram).not.toHaveBeenCalled()
    expect(cancelled).toBe(true)
    expect(reachedStage).toBe(false)
  })

  it('Right asks the view to open what is picked, which in the list is the trace', () => {
    press('ArrowRight')
    expect(actions.openPicked).toHaveBeenCalledTimes(1)
  })

  it('Down and Up move the pick', () => {
    press('ArrowDown')
    press('ArrowUp')
    expect(actions.movePick.mock.calls).toEqual([[1], [-1]])
  })
})

describe('where the keyboard goes', () => {
  it('goes from the list itself to the picked row', () => {
    useObserve.setState({ picked: { case: 1, row: 'ci' } })
    show(oneTrace())
    focus(rowsEl())
    expect(document.activeElement).toBe(rowEl('ci'))
    expect(actions.pick).not.toHaveBeenCalled()
  })

  it('stays on the rows as a whole when nothing is picked, and picks nothing', () => {
    show(allWork(5))
    focus(rowsEl())
    expect(document.activeElement).toBe(rowsEl())
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
    expect(useObserve.getState().picked).toBeNull()
    // The list drawn again leaves it there.
    show(allWork(6))
    expect(document.activeElement).toBe(rowsEl())
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
  })

  it('goes on to the row that is picked while the keyboard is on the rows as a whole', () => {
    show(allWork(5))
    focus(rowsEl())
    act(() => useObserve.setState({ picked: { case: 3, row: 'c3' } }))
    expect(document.activeElement).toBe(rowEl('c3'))
  })

  it('comes back to the rows as a whole when the picked row goes and nothing is picked any more', () => {
    useObserve.setState({ picked: { case: 1, row: 'ci' } })
    show(oneTrace())
    focus(rowEl('ci'))
    // Another piece of work is followed: its trace is listed and nothing of it is picked.
    act(() => useObserve.setState({ picked: null }))
    show({ ...oneTrace(), rows: TRACE.map((row) => ({ ...row, id: `${row.id}-2`, parent: row.parent === null ? null : `${row.parent}-2`, children: row.children.map((id) => `${id}-2`), case: 2 })) })
    expect(document.activeElement).toBe(rowsEl())
  })

  it('waits for a pick made in the same tick to be drawn, and then is on that row', () => {
    show(oneTrace())
    // "Go to the trace" picks and gives the rows the keyboard before the pick has been drawn.
    act(() => {
      useObserve.setState({ picked: { case: 1, row: 'ci' } })
      rowsEl().focus()
    })
    expect(actions.pick).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(rowEl('ci'))
  })

  it('picks the row Tab lands on when it is not the picked one', () => {
    show(oneTrace())
    focus(rowEl('c1'))
    expect(actions.pick).toHaveBeenCalledWith({ case: 1, row: 'c1' })
  })
})

describe('the keys, with the keyboard on the rows as a whole and nothing picked', () => {
  /** The view's `movePick` picks the row the keyboard starts at when nothing is picked: here it does that much. */
  const picksTheFirst = (list: Listing) =>
    actions.movePick.mockImplementation(() => {
      const first = list.scope === 'all' ? { case: list.cases[0].case, row: `c${list.cases[0].case}` } : { case: list.rows[0].case, row: list.rows[0].id }
      useObserve.setState({ picked: first })
    })

  afterEach(() => {
    actions.movePick.mockReset()
  })

  it.each([
    ['ArrowDown', [1]],
    ['ArrowUp', [-1]],
    ['Home', ['first']],
    ['End', ['last']],
  ] as const)('%s picks as on a row, and is not the stage\u2019s', (key, args) => {
    show(allWork(5))
    focus(rowsEl())
    const { cancelled, reachedStage } = press(key)
    expect(actions.movePick.mock.calls).toEqual([args])
    expect(actions.pick).not.toHaveBeenCalled()
    expect(cancelled).toBe(true)
    expect(reachedStage).toBe(false)
  })

  it('Enter in the list picks the first listed row and opens its trace', () => {
    const list = allWork(5)
    picksTheFirst(list)
    show(list)
    focus(rowsEl())
    const { cancelled, reachedStage } = press('Enter')
    expect(actions.movePick.mock.calls).toEqual([[1]])
    expect(actions.openTrace.mock.calls).toEqual([[1]])
    expect(actions.showOnDiagram).not.toHaveBeenCalled()
    expect(cancelled).toBe(true)
    expect(reachedStage).toBe(false)
  })

  it('Right in the list picks the first listed row and opens what is picked', () => {
    const list = allWork(5)
    picksTheFirst(list)
    show(list)
    focus(rowsEl())
    press('ArrowRight')
    expect(actions.movePick.mock.calls).toEqual([[1]])
    expect(actions.openPicked).toHaveBeenCalledTimes(1)
    expect(actions.movePick.mock.invocationCallOrder[0]).toBeLessThan(actions.openPicked.mock.invocationCallOrder[0])
  })

  it('Enter in a trace picks the row the keyboard starts at and shows it on the diagram', () => {
    const list = oneTrace()
    picksTheFirst(list)
    show(list)
    focus(rowsEl())
    press('Enter')
    expect(actions.movePick.mock.calls).toEqual([[1]])
    expect(actions.showOnDiagram).toHaveBeenCalledTimes(1)
    expect(actions.openTrace).not.toHaveBeenCalled()
  })

  it('Esc gives the keyboard back to the stage and picks nothing', () => {
    show(allWork(5))
    focus(rowsEl())
    const { cancelled, reachedStage } = press('Escape')
    expect(document.activeElement).toBe(document.body)
    expect(cancelled).toBe(true)
    expect(reachedStage).toBe(false)
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
    // The keyboard is not taken back when the list is drawn again.
    show(allWork(6))
    expect(document.activeElement).toBe(document.body)
  })

  it.each(['p', '9', '&', "'", 'z'])('%s goes on to the stage and does nothing here', (key) => {
    show(allWork(5))
    focus(rowsEl())
    const { cancelled, reachedStage } = press(key)
    expect(cancelled).toBe(false)
    expect(reachedStage).toBe(true)
    for (const spy of Object.values(actions)) expect(spy).not.toHaveBeenCalled()
  })

  it('Down three times and Enter is the third row\u2019s trace: the keys of the walk, on a list that picks as the view does', () => {
    const list = allWork(5)
    // As the view's `movePick`: the first press picks the first listed row, each one after it the next.
    actions.movePick.mockImplementation(() => {
      const now = useObserve.getState().picked
      const next = now === null ? 1 : now.case + 1
      useObserve.setState({ picked: { case: next, row: `c${next}` } })
    })
    show(list)
    focus(rowsEl())
    expect(useObserve.getState().picked).toBeNull()
    press('ArrowDown')
    expect(document.activeElement).toBe(rowEl('c1'))
    press('ArrowDown')
    press('ArrowDown')
    expect(document.activeElement).toBe(rowEl('c3'))
    press('Enter')
    expect(actions.openTrace.mock.calls).toEqual([[3]])
    // The trace opens with its own row picked: the keyboard stays in the rows, on that row.
    act(() => useObserve.setState({ picked: { case: 1, row: 'c1' } }))
    show(oneTrace())
    expect(document.activeElement).toBe(rowEl('c1'))
  })
})

describe('the pointer', () => {
  it('a click picks the row', () => {
    show(oneTrace())
    mouse(rowEl('ci').querySelector('.observe-dock__title')!, 'click')
    expect(actions.pick).toHaveBeenCalledWith({ case: 1, row: 'ci' })
  })

  it('a click on the triangle opens or closes the row and picks nothing', () => {
    show(oneTrace())
    mouse(rowEl('agent').querySelector('[data-twist]')!, 'click')
    expect(actions.toggleRow).toHaveBeenCalledWith('agent')
    expect(actions.pick).not.toHaveBeenCalled()
  })

  it('in the list a click picks the piece of work and a double-click opens its trace', () => {
    show(allWork(3))
    mouse(rowEl('c3'), 'click')
    expect(actions.pick).toHaveBeenCalledWith({ case: 3, row: 'c3' })
    mouse(rowEl('c3'), 'dblclick')
    expect(actions.openTrace).toHaveBeenCalledWith(3)
  })

  it('a double-click on a bar zooms to its row, and on its name does not', () => {
    show(oneTrace())
    // Without layout the list begins at 0 and the bars at the sum of the columns before them.
    const { left } = dockColumns(1252, 'one')
    mouse(rowEl('ci'), 'dblclick', { clientX: left - 10 })
    expect(zoom.zoomRow).not.toHaveBeenCalled()
    mouse(rowEl('ci'), 'dblclick', { clientX: left + 40 })
    expect(actions.pick).toHaveBeenCalledWith({ case: 1, row: 'ci' })
    expect(zoom.zoomRow).toHaveBeenCalledTimes(1)
    expect(actions.openTrace).not.toHaveBeenCalled()
  })

  it('a right-click picks the row and offers to show it on the diagram, its shape’s properties and to zoom to it', () => {
    show(oneTrace())
    mouse(rowEl('ci'), 'contextmenu', { clientX: 40, clientY: 40 })
    expect(actions.pick).toHaveBeenCalledWith({ case: 1, row: 'ci' })
    const items = [...document.querySelectorAll('[role="menuitem"]')]
    expect(items.map((el) => el.textContent)).toEqual(['Show on the diagram', "Show the shape's properties", 'Zoom to this'])
    act(() => (items[0] as HTMLElement).click())
    expect(actions.showOnDiagram).toHaveBeenCalledTimes(1)
  })
})

describe('the tooltip of a row', () => {
  /** A drawing in which Long-term memory is inside Coding agent, which is closed on the stage. */
  const INSIDE = {
    ...READ,
    graph: {
      ...READ.graph,
      stations: new Map([
        ['n-agent', { id: 'n-agent', nodeId: 'agent', parent: null, label: 'Coding agent' }],
        ['n-read', { id: 'n-read', nodeId: 'read', parent: 'n-agent', label: 'Long-term memory' }],
      ]),
    },
  } as unknown as Reading

  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('shows when the keyboard has rested on the row for half a second, and not at once', () => {
    useObserve.setState({ picked: { case: 1, row: 'chat' } })
    show(oneTrace())
    focus(rowEl('chat'))
    expect(tips()).toEqual([])
    wait(REST_MS - 50)
    expect(tips()).toEqual([])
    wait(60)
    expect(tips()).toEqual([rowEl('chat').getAttribute('aria-label')])
  })

  it('does not show for a row the keyboard has gone on from, and goes when a key is pressed', () => {
    useObserve.setState({ picked: { case: 1, row: 'chat' } })
    show(oneTrace())
    focus(rowEl('chat'))
    wait(REST_MS - 100)
    // The pick moves and the keyboard with it, as an arrow key does.
    act(() => useObserve.setState({ picked: { case: 1, row: 'ci' } }))
    expect(document.activeElement).toBe(rowEl('ci'))
    wait(REST_MS - 100)
    expect(tips()).toEqual([])
    wait(110)
    expect(tips()).toEqual([rowEl('ci').getAttribute('aria-label')])
    press('ArrowUp')
    expect(tips()).toEqual([])
  })

  it('does not show once the keyboard has gone back to the stage', () => {
    useObserve.setState({ picked: { case: 1, row: 'chat' } })
    show(oneTrace())
    focus(rowEl('chat'))
    press('Escape')
    wait(REST_MS + 50)
    expect(tips()).toEqual([])
  })

  it('shows for a row that is open as for any other', () => {
    useObserve.setState({ picked: { case: 1, row: 'agent' } })
    show(oneTrace())
    expect(rowEl('agent').getAttribute('aria-expanded')).toBe('true')
    focus(rowEl('agent'))
    wait(REST_MS + 10)
    expect(tips()).toEqual([rowEl('agent').getAttribute('aria-label')])
  })

  it('says why a row has stepped back: its shape is inside one that is closed on the stage', () => {
    useObserve.setState({ picked: { case: 1, row: 'read' } })
    show(oneTrace(), { read: INSIDE })
    expect(rowEl('read').classList.contains('is-faint')).toBe(true)
    expect(rowEl('agent').classList.contains('is-faint')).toBe(false)
    expect(rowEl('read').getAttribute('aria-label')).toBe('Long-term memory Inside Coding agent.')
    focus(rowEl('read'))
    wait(REST_MS + 10)
    expect(tips()).toEqual(['Long-term memory Inside Coding agent.'])
  })
})

describe('while the run plays', () => {
  /** One piece of work and its eight visits, a hundred seconds each; two rows of the list can be seen at a time. */
  const VISITS = Array.from({ length: 8 }, (_, at) => traceRow(`v${at}`, { title: `Visit ${at}`, start: at * 100, end: (at + 1) * 100 }))
  const LONG: TraceRow[] = [
    traceRow('c1', { type: 'work', parent: null, depth: 0, station: null, title: 'Pull request 1', children: VISITS.map((row) => row.id), end: 800 }),
    ...VISITS,
  ]
  const VIEW = 48
  /** Where the list was told to go, and how. */
  let went: ScrollToOptions[]

  const wheel = () => act(() => void rowsEl().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true })))
  const playheadRow = () => host.querySelector<HTMLElement>('.is-playhead')?.dataset.row

  beforeEach(() => {
    vi.useFakeTimers()
    hand.trace = { root: 'c1', rows: new Map(LONG.map((row) => [row.id, row])) }
    // The playhead is in the seventh visit, the eighth row of the list.
    act(() => useRun.setState({ time: 650, playing: true }))
    show(oneTrace({ rows: LONG }))
    const el = rowsEl()
    went = []
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: VIEW })
    el.scrollTo = ((to: ScrollToOptions) => {
      went.push(to)
      el.scrollTop = to.top ?? 0
    }) as typeof el.scrollTo
  })

  afterEach(() => {
    act(() => useRun.setState({ time: 0, playing: false }))
  })

  it('a list that has just come onto the screen starts at its top', () => {
    expect(went).toEqual([])
  })

  it('goes with the playhead from row to row, gliding', () => {
    act(() => useRun.setState({ time: 750 }))
    expect(playheadRow()).toBe('v7')
    // The ninth row at the bottom edge of a view of two rows.
    expect(went).toEqual([{ top: 9 * 24 - VIEW, behavior: 'smooth' }])
  })

  it('comes back to the playhead’s row three seconds after the person scrolls, though the playhead has not left that row', () => {
    wheel()
    wait(QUIET_MS - 100)
    expect(went).toEqual([])
    wait(150)
    expect(went).toEqual([{ top: 8 * 24 - VIEW, behavior: 'smooth' }])
  })

  it('counts the three seconds from the last time the person scrolled', () => {
    wheel()
    wait(2000)
    wheel()
    wait(2000)
    expect(went).toEqual([])
    wait(1050)
    expect(went).toHaveLength(1)
  })

  it('does not go after a playhead that moved within the three seconds until they are over', () => {
    wheel()
    act(() => useRun.setState({ time: 750 }))
    expect(playheadRow()).toBe('v7')
    expect(went).toEqual([])
    wait(QUIET_MS + 50)
    expect(went).toEqual([{ top: 9 * 24 - VIEW, behavior: 'smooth' }])
  })

  it('stays where the person put it when the run is paused by then', () => {
    wheel()
    act(() => useRun.setState({ playing: false }))
    wait(QUIET_MS + 50)
    expect(went).toEqual([])
  })

  it('does nothing once the list has gone from the screen', () => {
    wheel()
    act(() => root.render(null))
    wait(QUIET_MS + 50)
    expect(went).toEqual([])
  })
})

describe('when the bars cannot be drawn', () => {
  it('lists the rows all the same, with their column empty, and the keys go on working', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    bars.broken = true
    useObserve.setState({ picked: { case: 1, row: 'agent' } })
    show(oneTrace())
    expect(rowIds()).toEqual(['c1', 'chat', 'agent', 'read', 'model', 'ci'])
    expect(host.querySelector('.observe-dock__bars')!.childElementCount).toBe(0)
    expect(said.mock.calls.some((call) => String(call[0]).includes('[Trace bars] crashed'))).toBe(true)
    focus(rowEl('agent'))
    press('ArrowDown')
    expect(actions.movePick).toHaveBeenCalledWith(1)
    // Another list tries the bars again.
    bars.broken = false
    show(allWork(3))
    expect(rowIds()).toEqual(['c1', 'c2', 'c3'])
    said.mockRestore()
  })
})
