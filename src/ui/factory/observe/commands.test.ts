import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands, registerViewCommands, VIEW_CHORDS } from '../../../commands/defs/factory'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import { matchQuery } from '../../../commands/fuzzy'
import { commandUnavailable, splitDefs } from '../../../commands/meta'
import { canonicalChord, getCommand, isEnabled, registerCommands } from '../../../commands/registry'
import { useRun } from '../../../factory'
import { readFactory } from '../../../factory/engine/graph'
import { readRun } from '../../../factory/engine/reader'
import { simulate } from '../../../factory/engine/simulate'
import { lineWithReviewer } from '../../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../../factory/engine/testkit'
import { LOOK_ORDER, traceOf } from '../../../factory/observe'
import type { TraceRow } from '../../../factory/observe'
import type { FactoryRun } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import * as actions from './actions'
import { BARS_ORDER, observeCommands, WORK_ORDERS } from './commands'
import { HIGHLIGHT_NEXT, LOOK_NARROWS, LOOK_SHOWS_ALL, lookTitle, NOTHING_HIGHLIGHTED, STOP_HIGHLIGHTING } from './lookWords'
import { zoomFit, zoomRow } from './dock/zoom'
import { caseInHand, findings, listedWork, pickedRow, reading, traceOfCase } from './reading'
import type { Reading } from './reading'
import { useObserve } from './store'

/*
 * The Observe view's commands (docs/design/ai-factory-spec.md, 2.6 and 11.8): every id, title and chord of the
 * table of 11.8 in its order, then what the view keeps beyond it, without a chord; that the commands module
 * takes the list; and that each runs its one action. The actions, the zoom and what the view reads of the run
 * are stand-ins here: what they do is their own tests'. The run is one the engine made from a fixture, also
 * where a command only asks whether there is one.
 */

vi.mock('./actions', () => ({
  goToTrace: vi.fn(),
  stepProblem: vi.fn(),
  stepWork: vi.fn(),
  fixOf: vi.fn(() => null),
  fixFinding: vi.fn(),
  nextLook: vi.fn(),
  nextBars: vi.fn(),
  setLook: vi.fn(),
  setBars: vi.fn(),
  setOrder: vi.fn(),
  allWork: vi.fn(),
  showOnDiagram: vi.fn(async () => {}),
  showProperties: vi.fn(),
  toggleFold: vi.fn(),
  toggleCaptions: vi.fn(),
  copyTrace: vi.fn(async () => {}),
  openTrace: vi.fn(),
  pick: vi.fn(),
}))
vi.mock('./dock/zoom', () => ({ zoomRow: vi.fn(), zoomFit: vi.fn() }))
vi.mock('./reading', () => ({
  reading: vi.fn(() => null),
  caseInHand: vi.fn(() => null),
  pickedRow: vi.fn(() => null),
  findings: vi.fn(() => []),
  listedWork: vi.fn(() => []),
  traceOfCase: vi.fn(() => null),
}))

/** The table of 11.8, row by row: the id, the title and the chord of every command of it. */
const TABLE: Array<[string, string, string | null]> = [
  ['observe.trace', 'Go to the list of work', 'Shift+Q'],
  ['observe.problem.next', 'Next problem', 'Shift+Y'],
  ['observe.problem.previous', 'Previous problem', null],
  ['observe.work.previous', 'Previous piece of work', 'Shift+8'],
  ['observe.work.next', 'Next piece of work', 'Shift+9'],
  ['observe.fix', 'Fix it: the first fix offered', 'Shift+Z'],
  ['observe.allWork', 'Show all work again', null],
  ['observe.show', 'Show on the diagram', null],
  ['observe.properties', 'Show the shape’s properties', null],
  ['observe.part.lead', 'Show one piece of work', null],
  ['observe.part.load', 'Show all the work', null],
  ['observe.order.failures', 'List: failures first', null],
  ['observe.order.slowest', 'List: slowest first', null],
  ['observe.order.costliest', 'List: costliest first', null],
  ['observe.fold', 'Fold repeated calls', null],
  ['observe.captions', 'Show captions of what happens', null],
  ['observe.copy', 'Copy the trace as text', null],
]

/** What the view keeps beyond the table (the looks, the bars by cost, the zoom), and the row picked from outside: none has a chord. */
const kept = (): Array<[string, string, string | null]> => [
  ['observe.look.next', HIGHLIGHT_NEXT, null],
  ['observe.look.all', STOP_HIGHLIGHTING, null],
  ['observe.look.memory', lookTitle('memory'), null],
  ['observe.look.people', lookTitle('people'), null],
  ['observe.look.blind', lookTitle('blind'), null],
  ['observe.look.between', lookTitle('between'), null],
  ['observe.bars.next', 'Bars show time or cost', null],
  ['observe.bars.time', 'Bars show time', null],
  ['observe.bars.cost', 'Bars show cost', null],
  ['observe.zoomRow', 'Zoom the bars to the picked row', null],
  ['observe.zoomFit', 'Fit the bars', null],
  ['observe.pick.selected', 'Pick the first row at the selected shape', null],
]

const byId = (id: string): ViewCommandDef => {
  const found = observeCommands().find((command) => command.id === id)
  if (!found) throw new Error(`no command ${id}`)
  return found
}

/** Why a command as the view wrote it cannot run; undefined when it can. */
const reason = (id: string): string | undefined => {
  const why = byId(id).meta?.unavailable
  return typeof why === 'function' ? why() : why
}
const enabled = (id: string): boolean => byId(id).enabled?.() ?? true

/*
 * The run the tests read: "A line with a reviewer", a day of tickets, as the engine works it out. The one reviewer
 * falls behind, so the later tickets never reach Merged.
 */
const spec = lineWithReviewer()
const doc = factoryDoc(spec.shapes, spec.connectors)
const graph = readFactory(doc)
const record: FactoryRun = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
const reader = readRun(record, graph)
const cases = reader.cases()

/** What the view has read of the run, with that many of its pieces of work. */
const readingOf = (count: number): Reading => ({ doc, run: record, graph, reader, work: cases.slice(0, count) }) as unknown as Reading

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(reading).mockReturnValue(null)
  vi.mocked(caseInHand).mockReturnValue(null)
  vi.mocked(pickedRow).mockReturnValue(null)
  vi.mocked(findings).mockReturnValue([])
  vi.mocked(listedWork).mockReturnValue([])
  vi.mocked(traceOfCase).mockReturnValue(null)
  vi.mocked(actions.fixOf).mockReturnValue(null)
  useDoc.getState().newDocument()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', showUI: true, scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useRun.setState({ run: null, part: 'load' })
  useObserve.setState({ scope: 'all', look: 'all', bars: 'time', order: 'failures', fold: true, captions: false, picked: null })
})

afterEach(() => {
  useRun.setState({ run: null })
})

describe('the commands of the Observe view', () => {
  const listed = () => observeCommands().map((command): [string, string, string | null] => [command.id, command.title, command.keys?.[0] ?? null])

  it('begin with the table of 11.8, row by row and in its order', () => {
    expect(listed().slice(0, TABLE.length)).toEqual(TABLE)
  })

  it('then have what the view keeps beyond the table, each with its id and its title and no chord, and the row picked from outside last', () => {
    expect(listed().slice(TABLE.length)).toEqual(kept())
    expect(observeCommands()).toHaveLength(TABLE.length + 7 + LOOK_ORDER.length)
    expect(new Set(observeCommands().map((command) => command.id)).size).toBe(observeCommands().length)
  })

  it('titles a command for every look, in the words of the looks’ one file', () => {
    for (const look of LOOK_ORDER) expect(byId(`observe.look.${look}`).title).toBe(lookTitle(look))
  })

  it('says under each of them what it does to the list under the drawing: a look narrows it, the way back shows all of it again', () => {
    for (const look of LOOK_ORDER) expect(byId(`observe.look.${look}`).meta?.hint).toBe(look === 'all' ? LOOK_SHOWS_ALL : LOOK_NARROWS)
  })

  it('has the five chords of 2.6 that Observe uses, each once: none of Shift+5, Shift+6 and Shift+7', () => {
    const chords = observeCommands().flatMap((command) => (command.keys ?? []).map((key): [string, string] => [canonicalChord(key), command.id]))
    expect(chords).toEqual([
      ['Shift+Q', 'observe.trace'],
      ['Shift+Y', 'observe.problem.next'],
      ['Shift+8', 'observe.work.previous'],
      ['Shift+9', 'observe.work.next'],
      ['Shift+Z', 'observe.fix'],
    ])
    expect(chords.every(([chord]) => VIEW_CHORDS.includes(chord))).toBe(true)
    // No command has a second chord.
    expect(observeCommands().every((command) => (command.keys?.length ?? 0) <= 1)).toBe(true)
  })

  it('repeats while the key is held for the next problem and for previous and next piece of work, and for nothing else', () => {
    const repeating = observeCommands()
      .filter((command) => command.repeat)
      .map((command) => command.id)
    expect(repeating).toEqual(['observe.problem.next', 'observe.work.previous', 'observe.work.next'])
  })

  it('has two meanings of a bar and the three orders of the list', () => {
    expect(BARS_ORDER).toEqual(['time', 'cost'])
    expect(WORK_ORDERS).toEqual(['failures', 'slowest', 'costliest'])
  })
})

describe('each command runs its one action', () => {
  const run = (id: string) => byId(id).run()

  it('the five with a chord', () => {
    run('observe.trace')
    expect(actions.goToTrace).toHaveBeenCalledTimes(1)
    run('observe.problem.next')
    expect(actions.stepProblem).toHaveBeenLastCalledWith(1)
    run('observe.work.previous')
    expect(actions.stepWork).toHaveBeenLastCalledWith(-1)
    run('observe.work.next')
    expect(actions.stepWork).toHaveBeenLastCalledWith(1)
    run('observe.fix')
    expect(actions.fixFinding).toHaveBeenCalledTimes(1)
    // The fix of the finding shown last, else the first there is: the action chooses, the command names none.
    expect(actions.fixFinding).toHaveBeenLastCalledWith()
  })

  it('the rest of the table', () => {
    run('observe.problem.previous')
    expect(actions.stepProblem).toHaveBeenLastCalledWith(-1)
    run('observe.allWork')
    expect(actions.allWork).toHaveBeenCalledTimes(1)
    run('observe.show')
    expect(actions.showOnDiagram).toHaveBeenCalledTimes(1)
    run('observe.properties')
    expect(actions.showProperties).toHaveBeenCalledTimes(1)
    for (const order of WORK_ORDERS) {
      run(`observe.order.${order}`)
      expect(actions.setOrder).toHaveBeenLastCalledWith(order)
    }
    run('observe.fold')
    expect(actions.toggleFold).toHaveBeenCalledTimes(1)
    run('observe.captions')
    expect(actions.toggleCaptions).toHaveBeenCalledTimes(1)
    run('observe.copy')
    expect(actions.copyTrace).toHaveBeenCalledTimes(1)
  })

  it('reading the lead or the load sets the part of the run on the stage', () => {
    const setPart = vi.fn()
    useRun.setState({ setPart })
    run('observe.part.lead')
    expect(setPart).toHaveBeenLastCalledWith('lead')
    run('observe.part.load')
    expect(setPart).toHaveBeenLastCalledWith('load')
    expect(setPart).toHaveBeenCalledTimes(2)
  })

  it('what the view keeps beyond the table: a look, a meaning of the bars, the next of each, the zoom', () => {
    for (const look of LOOK_ORDER) {
      run(`observe.look.${look}`)
      expect(actions.setLook).toHaveBeenLastCalledWith(look)
    }
    expect(actions.setLook).toHaveBeenCalledTimes(LOOK_ORDER.length)
    for (const bars of BARS_ORDER) {
      run(`observe.bars.${bars}`)
      expect(actions.setBars).toHaveBeenLastCalledWith(bars)
    }
    run('observe.look.next')
    expect(actions.nextLook).toHaveBeenCalledTimes(1)
    run('observe.bars.next')
    expect(actions.nextBars).toHaveBeenCalledTimes(1)
    run('observe.zoomRow')
    expect(zoomRow).toHaveBeenCalledTimes(1)
    run('observe.zoomFit')
    expect(zoomFit).toHaveBeenCalledTimes(1)
  })

  it('every command but the three that are not one action ran one action, and nothing ran twice for one command', () => {
    const setPart = vi.fn()
    useRun.setState({ setPart })
    vi.clearAllMocks()
    // The two parts go to the run's store; with nothing selected, picking at the selected shape does nothing.
    const elsewhere = ['observe.part.lead', 'observe.part.load', 'observe.pick.selected']
    for (const command of observeCommands()) void command.run()
    const calls = [...Object.values(actions), zoomRow, zoomFit].reduce((sum, mock) => sum + vi.mocked(mock).mock.calls.length, 0)
    expect(calls).toBe(observeCommands().length - elsewhere.length)
    expect(setPart).toHaveBeenCalledTimes(2)
  })
})

describe('what is ticked', () => {
  const ticked = () =>
    observeCommands()
      .filter((command) => command.checked?.())
      .map((command) => command.id)

  it('the part that is read, the order, the look and the meaning of the bars in use, and the two switches when they are on', () => {
    expect(ticked()).toEqual(['observe.part.load', 'observe.order.failures', 'observe.fold', 'observe.bars.time'])
    const other = LOOK_ORDER[LOOK_ORDER.length - 1]
    useRun.setState({ part: 'lead' })
    useObserve.setState({ look: other, bars: 'cost', order: 'costliest', fold: false, captions: true })
    expect(ticked()).toEqual(['observe.part.lead', 'observe.order.costliest', 'observe.captions', `observe.look.${other}`, 'observe.bars.cost'])
  })

  it('only those commands say whether they are ticked', () => {
    const saying = observeCommands()
      .filter((command) => command.checked)
      .map((command) => command.id)
    expect(saying).toEqual([
      'observe.part.lead',
      'observe.part.load',
      'observe.order.failures',
      'observe.order.slowest',
      'observe.order.costliest',
      'observe.fold',
      'observe.captions',
      // The way back is a thing one does, not a state: it says nothing of a tick.
      ...LOOK_ORDER.filter((look) => look !== 'all').map((look) => `observe.look.${look}`),
      'observe.bars.time',
      'observe.bars.cost',
    ])
  })

  it('a scenario with no load is read by its lead, whatever part the store still names', () => {
    const id = useDoc.getState().addScenario({ name: 'One request', load: 'one' })
    useUI.setState({ scenarioId: id })
    useRun.setState({ part: 'load' })
    expect(byId('observe.part.lead').checked?.()).toBe(true)
    expect(byId('observe.part.load').checked?.()).toBe(false)
  })
})

describe('when a command cannot run, and why', () => {
  const NEED_A_RUN = [
    'observe.problem.next',
    'observe.problem.previous',
    'observe.work.previous',
    'observe.work.next',
    'observe.fix',
    'observe.allWork',
    'observe.show',
    'observe.properties',
    'observe.copy',
    'observe.zoomRow',
    'observe.zoomFit',
    'observe.pick.selected',
  ]

  it('without a run, every command that needs one is disabled with the shared reason; the rest can run', () => {
    // The way back from a highlight needs a highlight, with a run or without: one is on here.
    useObserve.setState({ look: LOOK_ORDER[LOOK_ORDER.length - 1] })
    for (const command of observeCommands()) {
      const needs = NEED_A_RUN.includes(command.id)
      expect(enabled(command.id), command.id).toBe(!needs)
      if (needs) expect(reason(command.id), command.id).toMatch(/^There is no run yet\. Play the scenario first/)
      else expect(reason(command.id), command.id).toBeUndefined()
    }
  })

  it('with a run of one piece of work there is no previous or next one, and nothing to go back to', () => {
    useRun.setState({ run: record })
    vi.mocked(reading).mockReturnValue(readingOf(1))
    vi.mocked(caseInHand).mockReturnValue(0)
    useObserve.setState({ scope: 'one' })
    for (const id of ['observe.work.previous', 'observe.work.next', 'observe.allWork']) {
      expect(enabled(id), id).toBe(false)
      expect(reason(id), id).toBe('This run has one piece of work')
    }
    expect(enabled('observe.problem.next')).toBe(true)
    expect(enabled('observe.problem.previous')).toBe(true)
    expect(enabled('observe.zoomFit')).toBe(true)
    expect(enabled('observe.copy')).toBe(true)
  })

  it('with a run that no work entered, the reason says that, and not that it has one piece of work', () => {
    useRun.setState({ run: record })
    vi.mocked(reading).mockReturnValue(readingOf(0))
    for (const id of ['observe.work.previous', 'observe.work.next', 'observe.allWork']) {
      expect(enabled(id), id).toBe(false)
      expect(reason(id), id).toBe('No work entered the factory in this run')
    }
  })

  it('"Fix it" needs a finding that brings a fix: with none it says that nothing here offers one', () => {
    useRun.setState({ run: record })
    type Found = ReturnType<typeof findings>
    const withFix = { id: 'a' }
    const without = { id: 'b' }
    // Nothing is worth a look.
    expect(enabled('observe.fix')).toBe(false)
    expect(reason('observe.fix')).toBe('Nothing here offers a fix')
    // Something is, and no finding brings a fix.
    vi.mocked(findings).mockReturnValue([without] as unknown as Found)
    expect(enabled('observe.fix')).toBe(false)
    expect(reason('observe.fix')).toBe('Nothing here offers a fix')
    expect(actions.fixOf).toHaveBeenCalledWith(without)
    // The second finding brings one.
    vi.mocked(actions.fixOf).mockImplementation((finding) => (finding === (withFix as unknown) ? ({ label: 'Send failed work back to Coding agent' } as unknown as ReturnType<typeof actions.fixOf>) : null))
    vi.mocked(findings).mockReturnValue([without, withFix] as unknown as Found)
    expect(enabled('observe.fix')).toBe(true)
    expect(reason('observe.fix')).toBeUndefined()
  })

  it('the load can be read only when the scenario in hand has one', () => {
    // The built-in scenario is a working day: a stream.
    expect(enabled('observe.part.load')).toBe(true)
    expect(reason('observe.part.load')).toBeUndefined()
    const id = useDoc.getState().addScenario({ name: 'One request', load: 'one' })
    useUI.setState({ scenarioId: id })
    expect(enabled('observe.part.load')).toBe(false)
    expect(reason('observe.part.load')).toBe('This scenario sends one piece of work: it has no load')
    // The lead can always be read.
    expect(enabled('observe.part.lead')).toBe(true)
    expect(reason('observe.part.lead')).toBeUndefined()
  })

  it('a tour has no load either, and the reason says what is so of it: nothing travels', () => {
    // A scenario of captions only is a tour (2.3): it sends nothing, so "sends one piece of work" would not be so.
    const id = useDoc.getState().addScenario({ name: 'The factory, part by part', load: 'one', steps: [{ id: 's1', title: 'The line', say: 'Work goes from left to right.', hops: [] }] })
    useUI.setState({ scenarioId: id })
    expect(enabled('observe.part.load')).toBe(false)
    expect(reason('observe.part.load')).toBe('This scenario is a tour: nothing travels, so it has no load')
    expect(byId('observe.part.lead').checked?.()).toBe(true)
  })

  it('the palette finds "Show the shape’s properties" typed with the apostrophe of a keyboard', () => {
    const properties = observeCommands().find((command) => command.id === 'observe.properties')
    expect(properties?.title).toBe('Show the shape’s properties')
    // The palette looks for every typed word in the title or at the start of a keyword (src/commands/palette/model.ts).
    const fields = (keywords: string) => [
      { text: properties?.title ?? '', weight: 1 },
      { text: keywords, weight: 0.6, wordStartsOnly: true },
    ]
    const typed = "Show the shape's properties"
    expect(matchQuery(typed, fields(properties?.keywords ?? ''))).not.toBeNull()
    // The palette itself takes the keyboard's apostrophe for the one a title is written with, so the row is
    // found by its title alone too.
    expect(matchQuery(typed, fields('design inspector select run properties row'))).not.toBeNull()
  })

  it('the way back from a highlight needs a highlight: greyed with its sentence while nothing is highlighted', () => {
    expect(enabled('observe.look.all')).toBe(false)
    expect(reason('observe.look.all')).toBe(NOTHING_HIGHLIGHTED)
    useObserve.setState({ look: LOOK_ORDER[LOOK_ORDER.length - 1] })
    expect(enabled('observe.look.all')).toBe(true)
    expect(reason('observe.look.all')).toBeUndefined()
  })

  it('the way back to all work needs a piece of work in hand: its trace open, or one followed from the list', () => {
    useRun.setState({ run: record })
    vi.mocked(reading).mockReturnValue(readingOf(cases.length))
    expect(enabled('observe.work.previous')).toBe(true)
    expect(enabled('observe.work.next')).toBe(true)
    expect(enabled('observe.allWork')).toBe(false)
    expect(reason('observe.allWork')).toBe('No piece of work is followed: the list shows all work')
    vi.mocked(caseInHand).mockReturnValue(7)
    expect(enabled('observe.allWork')).toBe(true)
    vi.mocked(caseInHand).mockReturnValue(null)
    useObserve.setState({ scope: 'one' })
    expect(enabled('observe.allWork')).toBe(true)
    expect(reason('observe.allWork')).toBeUndefined()
  })

  it('showing a row on the diagram, its properties and zooming to it need a picked row', () => {
    useRun.setState({ run: record })
    vi.mocked(reading).mockReturnValue(readingOf(cases.length))
    for (const id of ['observe.show', 'observe.properties', 'observe.zoomRow']) {
      expect(enabled(id), id).toBe(false)
      expect(reason(id), id).toMatch(/^Pick a row of the trace first/)
    }
    // A piece of work picked in the list: no shape stands for it, but its bar can be zoomed to.
    useObserve.setState({ picked: { case: 3, row: 'c3' } })
    vi.mocked(pickedRow).mockReturnValue({ id: 'c3', station: null } as TraceRow)
    expect(enabled('observe.zoomRow')).toBe(true)
    for (const id of ['observe.show', 'observe.properties']) {
      expect(enabled(id), id).toBe(false)
      expect(reason(id), id).toBe('The picked row has no shape of its own. Pick a row of a trace')
    }
    // A visit: all three can run.
    useObserve.setState({ picked: { case: 3, row: 'v3:ci:1' } })
    vi.mocked(pickedRow).mockReturnValue({ id: 'v3:ci:1', station: 'ci' } as TraceRow)
    for (const id of ['observe.show', 'observe.properties', 'observe.zoomRow']) {
      expect(enabled(id), id).toBe(true)
      expect(reason(id), id).toBeUndefined()
    }
  })
})

/* ------------------------------------------- a row picked at the selected shape (12.3) */

describe('"Pick the first row at the selected shape", on a run the engine worked out', () => {
  const traceFor = (caseId: number) => traceOf(record, graph, reader, caseId, { fold: true })
  /** By hand: the rows of a piece of work at a shape, the earliest first. */
  const rowsAt = (caseId: number, station: string): TraceRow[] => [...traceFor(caseId).rows.values()].filter((row) => row.station === station).sort((a, b) => a.start - b.start)
  const cameTo = (station: string) => cases.filter((work) => rowsAt(work.case, station).length > 0)
  const select = (...nodeIds: string[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })

  beforeEach(() => {
    useRun.setState({ run: record })
    vi.mocked(reading).mockReturnValue({ doc, run: record, graph, reader, work: cases } as unknown as Reading)
    vi.mocked(traceOfCase).mockImplementation((caseId) => (cases.some((work) => work.case === caseId) ? traceFor(caseId) : null))
    vi.mocked(listedWork).mockReturnValue(cases as unknown as ReturnType<typeof listedWork>)
  })

  it('the fixture: a day of work, some of which never reached Merged', () => {
    expect(cases.length).toBeGreaterThan(40)
    expect(cameTo('reviewer').length).toBeGreaterThan(10)
    expect(cameTo('merged').length).toBeGreaterThan(0)
    expect(cameTo('merged').length).toBeLessThan(cases.length)
  })

  it('needs a shape selected on the stage, and one that takes part in the run', () => {
    expect(enabled('observe.pick.selected')).toBe(false)
    expect(reason('observe.pick.selected')).toBe('Select a shape on the stage first')
    select('nowhere')
    expect(enabled('observe.pick.selected')).toBe(false)
    expect(reason('observe.pick.selected')).toBe('The selected shape takes no part in this run')
    select('reviewer')
    expect(enabled('observe.pick.selected')).toBe(true)
    expect(reason('observe.pick.selected')).toBeUndefined()
  })

  it('in the list: opens the trace of the first piece of work of the list that came there, and picks its first row at the shape', () => {
    // The list in another order than that of entering: the last that entered first.
    const order = [...cases].reverse()
    vi.mocked(listedWork).mockReturnValue(order as unknown as ReturnType<typeof listedWork>)
    const first = order.find((work) => rowsAt(work.case, 'merged').length > 0)
    if (!first) throw new Error('nothing came to Merged')
    // The pieces of work listed before it never came there.
    expect(order.indexOf(first)).toBeGreaterThan(0)
    select('merged')
    void byId('observe.pick.selected').run()
    expect(actions.openTrace).toHaveBeenCalledTimes(1)
    expect(actions.openTrace).toHaveBeenLastCalledWith(first.case)
    expect(actions.pick).toHaveBeenCalledTimes(1)
    expect(actions.pick).toHaveBeenLastCalledWith({ case: first.case, row: rowsAt(first.case, 'merged')[0].id })
    // Only the traces of work that left something at the shape were read.
    const read = vi.mocked(traceOfCase).mock.calls.map(([caseId]) => caseId)
    expect(new Set(read)).toEqual(new Set([first.case]))
  })

  it('with a trace in hand: picks the first row at the shape in that trace, and opens nothing', () => {
    const mine = cameTo('reviewer')[3]
    vi.mocked(caseInHand).mockReturnValue(mine.case)
    useObserve.setState({ scope: 'one' })
    select('reviewer')
    void byId('observe.pick.selected').run()
    expect(actions.openTrace).not.toHaveBeenCalled()
    expect(actions.pick).toHaveBeenCalledTimes(1)
    expect(actions.pick).toHaveBeenLastCalledWith({ case: mine.case, row: rowsAt(mine.case, 'reviewer')[0].id })
  })

  it('with a piece of work followed while the list is on show: its trace is opened first', () => {
    const mine = cameTo('reviewer')[0]
    vi.mocked(caseInHand).mockReturnValue(mine.case)
    select('reviewer')
    void byId('observe.pick.selected').run()
    expect(actions.openTrace).toHaveBeenLastCalledWith(mine.case)
    expect(actions.pick).toHaveBeenLastCalledWith({ case: mine.case, row: rowsAt(mine.case, 'reviewer')[0].id })
  })

  it('says so, and picks nothing, when the piece of work in hand never came to the shape', () => {
    const never = cases.find((work) => rowsAt(work.case, 'merged').length === 0)
    if (!never) throw new Error('every piece of work came to Merged')
    vi.mocked(caseInHand).mockReturnValue(never.case)
    useObserve.setState({ scope: 'one' })
    select('merged')
    void byId('observe.pick.selected').run()
    expect(actions.pick).not.toHaveBeenCalled()
    expect(actions.openTrace).not.toHaveBeenCalled()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([`${never.name} has no row at Merged.`])
  })

  it('says so when nothing in the list came to the shape', () => {
    vi.mocked(listedWork).mockReturnValue(cases.filter((work) => rowsAt(work.case, 'merged').length === 0) as unknown as ReturnType<typeof listedWork>)
    select('merged')
    void byId('observe.pick.selected').run()
    expect(actions.pick).not.toHaveBeenCalled()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['No piece of work in the list has a row at Merged.'])
  })
})

describe('the commands module takes the list', () => {
  it('registers every command in the group Factory, bound to its chord, and only while Observe is open', () => {
    expect(() => registerViewCommands('observe', observeCommands())).not.toThrow()
    registerCommands(splitDefs(factoryCommands()))
    for (const def of observeCommands()) {
      const command = getCommand(def.id)
      expect(command, def.id).toBeDefined()
      expect(command?.group).toBe('Factory')
      expect(command?.title).toBe(def.title)
      expect(command?.keys ?? []).toEqual(def.keys ?? [])
    }
    const trace = getCommand('observe.trace')
    if (!trace) throw new Error('observe.trace is not registered')
    expect(isEnabled(trace)).toBe(true)
    useUI.setState({ factoryView: 'simulate' })
    expect(isEnabled(trace)).toBe(false)
    expect(commandUnavailable('observe.trace')).toMatch(/^Go to Observe first/)
    useUI.setState({ factoryView: 'observe' })
    // Its own reason comes through once the view is open.
    expect(commandUnavailable('observe.problem.next')).toMatch(/^There is no run yet\. Play the scenario first \(/)
    expect(commandUnavailable('observe.fix')).toMatch(/^There is no run yet\. Play the scenario first \(/)
  })
})
