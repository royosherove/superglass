// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handsSpaceOn } from '../../../../commands/registry'
import { outcomeWords, useRun } from '../../../../factory'
import { batchWithInbox, splitAndJoin } from '../../../../factory/engine/testcases'
import type { CaseSpec } from '../../../../factory/engine/testcases'
import { factoryDoc } from '../../../../factory/engine/testkit'
import { cells, JOINED, LOOKS, workRowId } from '../../../../factory/observe'
import type { TraceRow } from '../../../../factory/observe'
import { bridge } from '../../../../scene/bridge'
import type { CameraApi } from '../../../../scene/bridge'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { HIDE_DOCK } from '../../shellWords'
import { focusRows, openTrace, pick, setBars, setLook, setOrder, toggleRow } from '../actions'
import { highlighting, STOP_HIGHLIGHTING } from '../lookWords'
import { ObserveDock } from '../ObserveDock'
import { caseInHand, listing, reading, rowIsOpen, startReading, traceInHand, traceOfCase } from '../reading'
import { observeStart } from '../start'
import { useObserve } from '../store'
import { afterThePointer } from '../testkit'

/**
 * The Trace dock whole, on a run the product's engine makes of the fixture "A batch with a call into an inbox"
 * (src/factory/engine/testcases.ts), with the view's real store, reading and actions, in a DOM without layout:
 * the keys of the walk (docs/design/ai-factory-spec.md, 16, check 1 f), every
 * key of the table of 11.3 and what the pointer does, what the list says against the engine's list, the rows at
 * a shape selected on the stage (check 22), and the toolbar. Only the canvas of the bars and the ruler are left
 * out. How it looks is checked in the running app.
 */

vi.setConfig({ testTimeout: 60_000 })

vi.mock('./Bars', () => ({ Bars: () => null }))
vi.mock('./Ruler', () => ({ Ruler: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView ??= () => {}

let host: HTMLDivElement
let root: Root
let stop: (() => void) | null = null
let fit: ReturnType<typeof vi.fn>

const rowsEl = () => host.querySelector<HTMLElement>('[data-observe-rows]')!
const rowEl = (id: string) => host.querySelector<HTMLElement>(`[data-row="${id}"]`)!
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const picked = () => useObserve.getState().picked

/**
 * Presses a key on whatever has the keyboard, and lets what it started come to its end. Answers whether the key
 * was cancelled and whether it reached the window, where the stage's hotkeys listen.
 */
async function press(key: string, init: KeyboardEventInit = {}): Promise<{ cancelled: boolean; reachedStage: boolean }> {
  let reachedStage = false
  const listen = () => {
    reachedStage = true
  }
  window.addEventListener('keydown', listen)
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  await act(async () => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
    await Promise.resolve()
  })
  window.removeEventListener('keydown', listen)
  return { cancelled: event.defaultPrevented, reachedStage }
}

/** A click, a double-click or a right-click on something in the page. */
function mouse(el: Element, type: 'click' | 'dblclick' | 'contextmenu', init: MouseEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
  })
}

/** The keyboard on the rows as a whole, as it is when the view opens. */
async function keyboardOnRows(): Promise<void> {
  await act(async () => {
    focusRows()
    await Promise.resolve()
  })
}

/** A fixture on the stage ("A batch with a call into an inbox" unless another is given), a stream of four hours worked out, Observe open and its dock drawn. */
function stage(spec: CaseSpec = batchWithInbox()): void {
  useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
  useDoc.getState().addScenario({ name: 'A morning of mail', load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * 3600, seed: 1 } })
  useRun.getState().rerun()
  stop = startReading()
  act(() => root.render(<ObserveDock />))
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  fit = vi.fn()
  bridge.camera = { fit } as unknown as CameraApi
  useUI.setState({
    appMode: 'factory',
    factoryView: 'observe',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    shownNodeIds: null,
    diagramTransition: null,
  })
  useObserve.setState(observeStart(), true)
})

afterEach(() => {
  stop?.()
  stop = null
  act(() => root.unmount())
  host.remove()
  bridge.camera = null
  useRun.getState().follow(null)
})

describe('the list of all work', () => {
  it('lists every piece of work the engine lists, each by the engine’s name, end, time, cost and tokens', () => {
    stage()
    const read = reading()!
    const list = listing()!
    expect(list.scope).toBe('all')
    expect(list.cases.length).toBe(read.reader.cases().length)
    expect(list.cases.length).toBeGreaterThan(3)
    expect(rowsEl().getAttribute('aria-rowcount')).toBe(String(list.cases.length))
    expect(text(host.querySelector('[data-observe-count]'))).toBe(`${list.cases.length} pieces of work`)
    const shown = [...host.querySelectorAll<HTMLElement>('[data-row]')]
    expect(shown.length).toBeGreaterThan(3)
    for (const el of shown) {
      const one = list.cases[Number(el.dataset.index)]
      expect(el.dataset.row).toBe(workRowId(one.case))
      expect(text(el.querySelector('.observe-dock__title'))).toBe(one.name)
      const where = read.graph.stations.get(one.at)?.label
      expect(text(el.querySelector('.observe-dock__ended')).endsWith(`, ${where}`)).toBe(true)
      expect(text(el.querySelector('.observe-dock__ended')).startsWith(one.fate === 'open' ? 'still open' : one.fate === 'dropped' ? 'dropped' : '')).toBe(true)
      const numbers = [...el.querySelectorAll('.observe-dock__number')].map((cell) => cell.textContent)
      expect(numbers.slice(0, 2)).toEqual([cells.took((one.ended ?? read.run.ended) - one.born), cells.cost(one.cost)])
    }
  })
})

describe('the keys of the walk, straight after the view opens', () => {
  it('nothing is picked or followed before the first key; Down three times and Enter open the third row’s trace; Down and Enter pick and show its first visit', async () => {
    stage()
    const time = useRun.getState().time
    await act(async () => {
      focusRows()
      await Promise.resolve()
    })
    // The keyboard is on the rows as a whole: nothing is picked, nothing is followed, the playhead is where it was.
    expect(document.activeElement).toBe(rowsEl())
    expect(picked()).toBeNull()
    expect(useRun.getState().followCase).toBeNull()
    expect(useRun.getState().time).toBe(time)

    const third = listing()!.cases[2]
    await press('ArrowDown')
    expect(picked()).toEqual({ case: listing()!.cases[0].case, row: workRowId(listing()!.cases[0].case) })
    await press('ArrowDown')
    await press('ArrowDown')
    expect(picked()).toEqual({ case: third.case, row: workRowId(third.case) })
    expect(document.activeElement).toBe(rowEl(workRowId(third.case)))
    // The list is still the list: only Enter opens a trace.
    expect(listing()!.scope).toBe('all')

    await press('Enter')
    expect(listing()!.scope).toBe('one')
    expect(caseInHand()).toBe(third.case)
    // The keyboard stays in the rows, on the piece of work's own row. Opening a trace frames nothing.
    expect(document.activeElement).toBe(rowEl(workRowId(third.case)))
    expect(fit).not.toHaveBeenCalled()

    await press('ArrowDown')
    const visit = listing()!.rows[1]
    expect(picked()).toEqual({ case: third.case, row: visit.id })
    expect(document.activeElement).toBe(rowEl(visit.id))
    await press('Enter')
    // Enter shows it on the diagram: that row's shape is framed.
    const station = reading()!.graph.stations.get(visit.station as string)!
    expect(fit).toHaveBeenCalledWith([station.nodeId])
    // No text is being edited and nothing on the stage is selected by any of it.
    expect(useUI.getState().editing).toBeFalsy()
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('Enter straight away opens the first listed row’s trace', async () => {
    stage()
    await act(async () => {
      focusRows()
      await Promise.resolve()
    })
    const first = listing()!.cases[0]
    await press('Enter')
    expect(listing()!.scope).toBe('one')
    expect(caseInHand()).toBe(first.case)
    expect(document.activeElement).toBe(rowEl(workRowId(first.case)))
  })
})

/** A piece of work that asked the inbox: the call's row, and the visit that made it. */
function asked(): { caseId: number; call: TraceRow; visit: TraceRow; all: TraceRow[] } {
  for (const one of reading()!.cases) {
    const trace = traceOfCase(one.case)
    const all = trace ? [...trace.rows.values()].filter((row) => row.station === 'inbox') : []
    const call = all[0]
    const visit = call && call.parent !== null ? trace!.rows.get(call.parent) : undefined
    if (call && visit && visit.depth > 0) return { caseId: one.case, call, visit, all }
  }
  throw new Error('no piece of work of this run asked the inbox')
}

describe('the rows at a shape selected on the stage', () => {
  it('are counted in the whole trace: a call under a closed visit counts, is marked on that visit, and next opens the way to it', () => {
    stage()
    const { caseId, call, visit, all } = asked()
    act(() => openTrace(caseId))
    if (rowIsOpen(visit)) act(() => toggleRow(visit.id))
    expect(rowIsOpen(traceInHand()!.rows.get(visit.id)!)).toBe(false)
    expect(listing()!.rows.some((row) => row.station === 'inbox')).toBe(false)

    act(() => useUI.getState().select({ nodeIds: ['inbox'], edgeIds: [] }))
    expect(text(host.querySelector('[data-observe-at]'))).toBe(`${all.length === 1 ? '1 row' : `${all.length} rows`} at Inbox`)
    // The marker stands on the nearest listed row the call is under.
    expect(rowEl(visit.id).querySelector('[data-mark="shape"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-mark="shape"]')).toHaveLength(1)

    act(() => host.querySelector<HTMLElement>('[aria-label="Next at Inbox"]')!.click())
    expect(picked()).toEqual({ case: caseId, row: call.id })
    expect(rowIsOpen(traceInHand()!.rows.get(visit.id)!)).toBe(true)
    expect(listing()!.rows.some((row) => row.id === call.id)).toBe(true)
    // Now the call is listed, and carries the marker itself.
    expect(rowEl(call.id).querySelector('[data-mark="shape"]')).not.toBeNull()
    expect(rowEl(visit.id).querySelector('[data-mark="shape"]')).toBeNull()
    expect(text(host.querySelector('[data-observe-at]'))).toBe(`${all.length === 1 ? '1 row' : `${all.length} rows`} at Inbox`)
  })

  it('says on a button of its toolbar what is highlighted, in the looks’ own words, and shows none while nothing is', () => {
    stage()
    const button = () => host.querySelector<HTMLElement>('.observe-dock__look')
    expect(button()).toBeNull()
    act(() => setLook('people'))
    expect(text(button())).toContain(highlighting(LOOKS.people.name))
    act(() => setLook('all'))
    expect(button()).toBeNull()
  })

  it('names the way back in that button’s tooltip, in the title of its command', () => {
    stage()
    act(() => setLook('people'))
    vi.useFakeTimers()
    try {
      // The pointer comes to rest on the button: React hears that as `pointerover`.
      act(() => void host.querySelector('.observe-dock__look')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(600))
      expect([...document.querySelectorAll('[role="tooltip"]')].map(text)).toEqual([STOP_HIGHLIGHTING])
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers the same way back, in the same words, where what is highlighted keeps nothing of the run', () => {
    stage()
    // Nothing in this factory keeps a record, so "What leaves a record" has nothing to list.
    act(() => setLook('blind'))
    expect(host.querySelector('[data-row]')).toBeNull()
    expect(text(host.querySelector('.k-empty__title'))).toBe(LOOKS.blind.empty.title)
    expect([...host.querySelectorAll('.k-empty__action button')].map(text)).toEqual([STOP_HIGHLIGHTING])
  })

  it('count only what opening rows can bring into the list: not a row the look leaves out, nor one that cost nothing while the bars show cost', () => {
    stage()
    const { caseId, visit, all } = asked()
    const words = `${all.length === 1 ? '1 row' : `${all.length} rows`} at Inbox`
    const at = () => text(host.querySelector('[data-observe-at]'))
    act(() => openTrace(caseId))
    if (rowIsOpen(visit)) act(() => toggleRow(visit.id))
    act(() => useUI.getState().select({ nodeIds: ['inbox'], edgeIds: [] }))
    expect(at()).toBe(words)

    // "Memory and context" keeps no row at the inbox: under the closed visit there is nothing to open the way to.
    act(() => setLook('memory'))
    expect(at()).toBe('No rows at Inbox')
    expect(host.querySelectorAll('[data-mark="shape"]')).toHaveLength(0)
    expect(host.querySelector<HTMLButtonElement>('[aria-label="Next at Inbox"]')!.disabled).toBe(true)
    // "People" keeps the ask and the wait for the answer: they count again, on the closed visit.
    act(() => setLook('people'))
    expect(at()).toBe(words)
    expect(rowEl(visit.id).querySelector('[data-mark="shape"]')).not.toBeNull()

    // By cost a row that cost nothing is counted at the end of the list and not listed: asking the inbox cost nothing.
    act(() => setLook('all'))
    act(() => setBars('cost'))
    expect(all.every((row) => row.costAll === 0)).toBe(true)
    expect(at()).toBe('No rows at Inbox')
    act(() => setBars('time'))
    expect(at()).toBe(words)
  })

  it('in the list are the pieces of work that ended at the shape, or are at it', () => {
    stage()
    const read = reading()!
    const at = (id: string) => read.cases.filter((one) => one.at === id)
    const sent = at('sent')
    expect(sent.length).toBeGreaterThan(0)
    act(() => useUI.getState().select({ nodeIds: ['sent'], edgeIds: [] }))
    expect(text(host.querySelector('[data-observe-at]'))).toBe(`${sent.length} ${sent.some((one) => one.fate === 'open') ? 'at' : 'ended at'} Sent`)
    // Next picks one of them, and the list stays the list.
    act(() => host.querySelector<HTMLElement>('[aria-label="Next at Sent"]')!.click())
    expect(sent.some((one) => one.case === picked()?.case)).toBe(true)
    expect(listing()!.scope).toBe('all')
  })
})

describe('how a row of a trace ended', () => {
  it('is its outcome in words; a visit whose work became part of other work there says "joined the others"', () => {
    // "A split and a join": a pull request read in three lanes at once, whose parts are joined again.
    stage(splitAndJoin())
    let found: { caseId: number; row: TraceRow } | null = null
    for (const one of reading()!.cases) {
      const trace = traceOfCase(one.case)
      const row = trace ? [...trace.rows.values()].find((candidate) => candidate.joined === true) : undefined
      if (row) {
        found = { caseId: one.case, row }
        break
      }
    }
    expect(found).not.toBeNull()
    const { caseId, row: joined } = found!
    expect(joined.outcome).toBeUndefined()
    act(() => pick({ case: caseId, row: joined.id }, { reveal: true }))
    expect(listing()!.scope).toBe('one')
    expect(text(rowEl(joined.id).querySelector('.observe-dock__ended'))).toBe(JOINED)
    // Every other row in the page says its own outcome, in the words module's words.
    const others = [...host.querySelectorAll<HTMLElement>('[data-row]')].map((el) => ({ el, row: traceInHand()!.rows.get(el.dataset.row!)! })).filter(({ row }) => row.joined !== true && row.outcome !== undefined)
    expect(others.length).toBeGreaterThan(1)
    for (const { el, row } of others) expect(text(el.querySelector('.observe-dock__ended'))).toBe(outcomeWords(row.outcome!))
  })
})

/**
 * The table of keys of 11.3 and its paragraph on the pointer, each key and click on the engine's record with the
 * view's own actions: what is picked, opened and listed afterwards, where the playhead and the keyboard are, and
 * whether the key went on to the stage.
 */
describe('the keys of the table of 11.3, on a row of a trace', () => {
  /** The trace of a piece of work that asked the inbox, with the keyboard on the piece of work's own row. */
  async function traceWithKeyboard(): Promise<ReturnType<typeof asked>> {
    stage()
    const found = asked()
    await keyboardOnRows()
    act(() => openTrace(found.caseId))
    expect(document.activeElement).toBe(rowEl(workRowId(found.caseId)))
    return found
  }
  const visitNow = (id: string): TraceRow => traceInHand()!.rows.get(id)!

  it('Down and Up pick the row below and the row above, and the playhead goes to where that row begins', async () => {
    const { caseId } = await traceWithKeyboard()
    const rows = listing()!.rows
    expect(rows.length).toBeGreaterThan(2)
    expect(await press('ArrowDown')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: caseId, row: rows[1].id })
    expect(useRun.getState().time).toBeCloseTo(rows[1].start, 6)
    expect(document.activeElement).toBe(rowEl(rows[1].id))
    await press('ArrowDown')
    expect(picked()).toEqual({ case: caseId, row: rows[2].id })
    expect(useRun.getState().time).toBeCloseTo(rows[2].start, 6)
    expect(await press('ArrowUp')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: caseId, row: rows[1].id })
    expect(useRun.getState().time).toBeCloseTo(rows[1].start, 6)
    expect(document.activeElement).toBe(rowEl(rows[1].id))
    // Nothing on the stage is selected or moved by any of it.
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(fit).not.toHaveBeenCalled()
  })

  it('Home and End pick the first and the last row', async () => {
    const { caseId } = await traceWithKeyboard()
    const rows = listing()!.rows
    const last = rows[rows.length - 1]
    expect(await press('End')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: caseId, row: last.id })
    expect(document.activeElement).toBe(rowEl(last.id))
    expect(await press('Home')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: caseId, row: rows[0].id })
    expect(document.activeElement).toBe(rowEl(rows[0].id))
  })

  it('Right opens the row and then goes to the first row under it; Left closes it, then goes to the row it is under, and on the top row is back to all work', async () => {
    const { caseId, visit } = await traceWithKeyboard()
    expect(visit.parent).toBe(workRowId(caseId))
    act(() => pick({ case: caseId, row: visit.id }))
    expect(document.activeElement).toBe(rowEl(visit.id))
    if (rowIsOpen(visitNow(visit.id))) await press('ArrowLeft')
    expect(rowIsOpen(visitNow(visit.id))).toBe(false)
    expect(rowEl(visit.id).getAttribute('aria-expanded')).toBe('false')
    const closed = listing()!.rows.length

    // Right opens it: its rows are listed, and it is still the picked one.
    expect(await press('ArrowRight')).toEqual({ cancelled: true, reachedStage: false })
    expect(rowIsOpen(visitNow(visit.id))).toBe(true)
    expect(rowEl(visit.id).getAttribute('aria-expanded')).toBe('true')
    expect(listing()!.rows.length).toBeGreaterThan(closed)
    expect(picked()).toEqual({ case: caseId, row: visit.id })
    // Right again goes to the first row under it.
    await press('ArrowRight')
    const rows = listing()!.rows
    const under = rows[rows.findIndex((row) => row.id === visit.id) + 1]
    expect(under.parent).toBe(visit.id)
    expect(picked()).toEqual({ case: caseId, row: under.id })
    expect(document.activeElement).toBe(rowEl(under.id))

    // Left on a row that is closed, or has nothing under it, goes to the row it is under.
    if (under.children.length > 0 && rowIsOpen(visitNow(under.id))) await press('ArrowLeft')
    expect(await press('ArrowLeft')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: caseId, row: visit.id })
    // Left on an open row closes it and stays on it.
    await press('ArrowLeft')
    expect(rowIsOpen(visitNow(visit.id))).toBe(false)
    expect(listing()!.rows.length).toBe(closed)
    expect(picked()).toEqual({ case: caseId, row: visit.id })
    // Closed, Left goes to the row it is under: the piece of work's own, the top row of the trace.
    await press('ArrowLeft')
    expect(picked()).toEqual({ case: caseId, row: workRowId(caseId) })
    expect(listing()!.scope).toBe('one')
    // On the top row of a trace Left is back to all work, with that piece of work picked and the keyboard on it.
    await press('ArrowLeft')
    expect(listing()!.scope).toBe('all')
    expect(picked()).toEqual({ case: caseId, row: workRowId(caseId) })
    expect(document.activeElement).toBe(rowEl(workRowId(caseId)))
    expect(useRun.getState().followCase).toBeNull()
  })

  it('Esc gives the keyboard back to the stage; what is picked stays picked, and the key does not go on to clear a selection', async () => {
    await traceWithKeyboard()
    await press('ArrowDown')
    const was = picked()
    expect(was).not.toBeNull()
    expect(await press('Escape')).toEqual({ cancelled: true, reachedStage: false })
    expect(document.activeElement).toBe(document.body)
    expect(picked()).toEqual(was)
    expect(listing()!.scope).toBe('one')
    // The keyboard is not taken back when the list is drawn again.
    act(() => setOrder('slowest'))
    expect(document.activeElement).toBe(document.body)
  })

  it('as the view opens after a press of the pointer, neither the list nor the row picked before keeps the keyboard, and what is picked stays picked', async () => {
    await traceWithKeyboard()
    await press('ArrowDown')
    const was = picked()
    expect(was).not.toBeNull()
    await press('Escape')
    await afterThePointer(keyboardOnRows)
    expect(document.activeElement).toBe(document.body)
    expect(picked()).toEqual(was)
  })

  it.each(['p', '9', "'", 'Delete', 'z'])('%s is not in the table: it goes on to the stage, and nothing is picked, opened or moved here', async (key) => {
    const { caseId } = await traceWithKeyboard()
    const before = { picked: picked(), open: useObserve.getState().open, rows: listing()!.rows.length, time: useRun.getState().time }
    expect(await press(key)).toEqual({ cancelled: false, reachedStage: true })
    expect({ picked: picked(), open: useObserve.getState().open, rows: listing()!.rows.length, time: useRun.getState().time }).toEqual(before)
    expect(listing()!.scope).toBe('one')
    expect(document.activeElement).toBe(rowEl(workRowId(caseId)))
  })

  it('Space is the page’s too: the rows hand it on, and it plays; the bars are not zoomed and nothing is picked', async () => {
    await traceWithKeyboard()
    const was = picked()
    expect(await press(' ')).toEqual({ cancelled: false, reachedStage: true })
    expect(handsSpaceOn(document.activeElement!)).toBe(true)
    expect(useObserve.getState().zoom).toBe(1)
    expect(useObserve.getState().offset).toBe(0)
    expect(picked()).toEqual(was)
  })

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }])('an arrow with %o is not the rows’', async (modifier) => {
    await traceWithKeyboard()
    const was = picked()
    expect(await press('ArrowDown', modifier)).toEqual({ cancelled: false, reachedStage: true })
    expect(picked()).toEqual(was)
  })
})

describe('the keys of the table of 11.3, in the list of all work', () => {
  it('Down and Up pick the piece of work below and above with the playhead where it entered; Home and End the first and the last; Left has nothing to close', async () => {
    stage()
    await keyboardOnRows()
    const cases = listing()!.cases
    const own = (at: number) => ({ case: cases[at].case, row: workRowId(cases[at].case) })
    const entered = (at: number) => traceOfCase(cases[at].case)!.rows.get(workRowId(cases[at].case))!.start
    await press('ArrowDown')
    expect(await press('ArrowDown')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual(own(1))
    expect(useRun.getState().time).toBeCloseTo(entered(1), 6)
    expect(entered(1)).toBeCloseTo(cases[1].born, 6)
    expect(await press('ArrowUp')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual(own(0))
    await press('End')
    expect(picked()).toEqual(own(cases.length - 1))
    expect(document.activeElement).toBe(rowEl(own(cases.length - 1).row))
    await press('Home')
    expect(picked()).toEqual(own(0))
    // Left is the rows' key here as well, and in the list there is nothing for it to close.
    expect(await press('ArrowLeft')).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual(own(0))
    expect(listing()!.scope).toBe('all')
    // The list is still the list, and no trace was opened by any of it.
    expect(fit).not.toHaveBeenCalled()
  })

  it('Right on a piece of work opens its trace and follows it, the keyboard on its own row', async () => {
    stage()
    await keyboardOnRows()
    await press('ArrowDown')
    await press('ArrowDown')
    const second = listing()!.cases[1]
    expect(await press('ArrowRight')).toEqual({ cancelled: true, reachedStage: false })
    expect(listing()!.scope).toBe('one')
    expect(caseInHand()).toBe(second.case)
    expect(useRun.getState().followCase).toBe(second.case)
    expect(document.activeElement).toBe(rowEl(workRowId(second.case)))
  })
})

describe('the keys of the table of 11.3, on the rows as a whole with nothing picked', () => {
  it.each(['ArrowUp', 'ArrowDown'] as const)('%s picks the row the keyboard starts at: in the list the first', async (key) => {
    stage()
    await keyboardOnRows()
    const first = listing()!.cases[0]
    expect(await press(key)).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: first.case, row: workRowId(first.case) })
    expect(document.activeElement).toBe(rowEl(workRowId(first.case)))
  })

  it.each([
    ['Home', 'first'],
    ['End', 'last'],
  ] as const)('%s picks the %s row', async (key, which) => {
    stage()
    await keyboardOnRows()
    const cases = listing()!.cases
    const want = which === 'first' ? cases[0] : cases[cases.length - 1]
    expect(await press(key)).toEqual({ cancelled: true, reachedStage: false })
    expect(picked()).toEqual({ case: want.case, row: workRowId(want.case) })
    expect(document.activeElement).toBe(rowEl(workRowId(want.case)))
  })

  it('Right in the list opens the first listed row’s trace', async () => {
    stage()
    await keyboardOnRows()
    const first = listing()!.cases[0]
    expect(await press('ArrowRight')).toEqual({ cancelled: true, reachedStage: false })
    expect(listing()!.scope).toBe('one')
    expect(caseInHand()).toBe(first.case)
    expect(document.activeElement).toBe(rowEl(workRowId(first.case)))
  })

  it('in a trace, Down picks the row the playhead is in and Enter shows that row on the diagram', async () => {
    stage()
    const { caseId, visit } = asked()
    act(() => openTrace(caseId))
    // The playhead goes into the visit; then nothing is picked, and the keyboard comes to the rows as a whole.
    act(() => useRun.getState().seek((visit.start + visit.end) / 2))
    act(() => pick(null))
    await keyboardOnRows()
    expect(document.activeElement).toBe(rowsEl())
    expect(picked()).toBeNull()
    const time = useRun.getState().time
    const at = listing()!.rows.filter((row) => row.start <= time && row.end >= time && row.depth > 0)
    expect(at.length).toBeGreaterThan(0)

    expect(await press('ArrowDown')).toEqual({ cancelled: true, reachedStage: false })
    const now = picked()!
    expect(now.case).toBe(caseId)
    // The row the playhead is in: the visit, or a row under it that holds this moment.
    const row = traceInHand()!.rows.get(now.row)!
    expect(row.id === visit.id || row.parent === visit.id).toBe(true)
    expect(document.activeElement).toBe(rowEl(now.row))

    // Again from the rows as a whole with nothing picked: Enter acts on that same row, picked first.
    await press('Escape')
    act(() => pick(null))
    act(() => useRun.getState().seek(time))
    await keyboardOnRows()
    expect(document.activeElement).toBe(rowsEl())
    expect(picked()).toBeNull()
    await press('Enter')
    expect(picked()).toEqual(now)
    const station = reading()!.graph.stations.get(row.station as string)!
    expect(fit).toHaveBeenCalledWith([station.nodeId])
    expect(listing()!.scope).toBe('one')
  })

  it('in a trace with the playhead past the end of the piece of work, Enter picks its own row and frames everything it visited', async () => {
    stage()
    const { caseId } = asked()
    act(() => openTrace(caseId))
    act(() => pick(null))
    act(() => useRun.getState().seek(reading()!.run.ended))
    await keyboardOnRows()
    expect(document.activeElement).toBe(rowsEl())
    expect(picked()).toBeNull()
    await press('Enter')
    expect(picked()).toEqual({ case: caseId, row: workRowId(caseId) })
    // The piece of work's own row has no shape: what is shown is every shape of the diagram on the stage it visited.
    const stations = reading()!.graph.stations
    const visited = new Set([...traceInHand()!.rows.values()].flatMap((row) => (row.station === null ? [] : [stations.get(row.station)!.nodeId])))
    expect(visited.size).toBeGreaterThan(2)
    expect(fit).toHaveBeenCalledTimes(1)
    expect(new Set(fit.mock.calls[0][0] as string[])).toEqual(visited)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('Esc gives the keyboard back to the stage and picks nothing', async () => {
    stage()
    await keyboardOnRows()
    expect(await press('Escape')).toEqual({ cancelled: true, reachedStage: false })
    expect(document.activeElement).toBe(document.body)
    expect(picked()).toBeNull()
    expect(useRun.getState().followCase).toBeNull()
  })

  it.each(['p', '9', "'", 'z'])('%s goes on to the stage and picks nothing', async (key) => {
    stage()
    await keyboardOnRows()
    expect(await press(key)).toEqual({ cancelled: false, reachedStage: true })
    expect(picked()).toBeNull()
    expect(listing()!.scope).toBe('all')
    expect(document.activeElement).toBe(rowsEl())
  })
})

describe('the pointer (11.3), with the view’s own actions', () => {
  it('a click picks the row and sends the playhead to where it begins; a click on its triangle opens or closes it and picks nothing', () => {
    stage()
    const { caseId, visit } = asked()
    act(() => openTrace(caseId))
    const other = listing()!.rows.find((row) => row.depth === 1 && row.id !== visit.id)!
    mouse(rowEl(other.id).querySelector('.observe-dock__title')!, 'click')
    expect(picked()).toEqual({ case: caseId, row: other.id })
    expect(useRun.getState().time).toBeCloseTo(other.start, 6)
    expect(rowEl(other.id).getAttribute('aria-selected')).toBe('true')

    const was = rowIsOpen(traceInHand()!.rows.get(visit.id)!)
    mouse(rowEl(visit.id).querySelector('[data-twist]')!, 'click')
    expect(rowIsOpen(traceInHand()!.rows.get(visit.id)!)).toBe(!was)
    expect(rowEl(visit.id).getAttribute('aria-expanded')).toBe(String(!was))
    expect(picked()).toEqual({ case: caseId, row: other.id })
    mouse(rowEl(visit.id).querySelector('[data-twist]')!, 'click')
    expect(rowIsOpen(traceInHand()!.rows.get(visit.id)!)).toBe(was)
    expect(picked()).toEqual({ case: caseId, row: other.id })
    // A click frames nothing and selects nothing on the stage.
    expect(fit).not.toHaveBeenCalled()
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('in the list a click picks the piece of work and the list stays; a double-click opens its trace and follows it', () => {
    stage()
    const third = listing()!.cases[2]
    mouse(rowEl(workRowId(third.case)), 'click')
    expect(picked()).toEqual({ case: third.case, row: workRowId(third.case) })
    expect(listing()!.scope).toBe('all')
    mouse(rowEl(workRowId(third.case)), 'dblclick')
    expect(listing()!.scope).toBe('one')
    expect(caseInHand()).toBe(third.case)
    expect(useRun.getState().followCase).toBe(third.case)
    // Opening a trace frames nothing.
    expect(fit).not.toHaveBeenCalled()
  })

  it('picking a row while the run plays pauses it', () => {
    stage()
    const { caseId, visit } = asked()
    act(() => openTrace(caseId))
    act(() => useRun.getState().seek(0))
    act(() => useRun.getState().play())
    expect(useRun.getState().playing).toBe(true)
    mouse(rowEl(visit.id), 'click')
    expect(useRun.getState().playing).toBe(false)
    expect(picked()).toEqual({ case: caseId, row: visit.id })
  })

  it('a right-click picks the row and offers to show it on the diagram, its shape’s properties and to zoom to it', async () => {
    stage()
    const { caseId, visit } = asked()
    act(() => openTrace(caseId))
    mouse(rowEl(visit.id), 'contextmenu', { clientX: 40, clientY: 40 })
    expect(picked()).toEqual({ case: caseId, row: visit.id })
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(items.map((el) => el.textContent)).toEqual(['Show on the diagram', "Show the shape's properties", 'Zoom to this'])
    // Showing it on the diagram may first have to go to the diagram the shape is in: it ends a moment later.
    await act(async () => {
      items[0].click()
      await Promise.resolve()
    })
    const station = reading()!.graph.stations.get(visit.station as string)!
    expect(fit).toHaveBeenCalledWith([station.nodeId])
  })
})

describe('an edit while a row is picked', () => {
  it('has every row and its bar step back to 60% while the run is old; the same row is picked in the new run', () => {
    stage()
    const { caseId, visit } = asked()
    act(() => openTrace(caseId))
    act(() => pick({ case: caseId, row: visit.id }))
    const number = reading()!.cases.find((one) => one.case === caseId)!.number
    expect(rowEl(visit.id).getAttribute('aria-selected')).toBe('true')
    expect(host.querySelectorAll('[data-row].is-faint')).toHaveLength(0)

    // The step takes twice as long: the run on the stage is old until it is worked out again.
    const first = useRun.getState().run
    act(() => useDoc.getState().updateNode('step', { factory: { takes: 240 } }))
    expect(useRun.getState().status).toBe('old')
    const shown = [...host.querySelectorAll<HTMLElement>('[data-row]')]
    expect(shown.length).toBeGreaterThan(1)
    expect(shown.every((el) => el.classList.contains('is-faint'))).toBe(true)
    expect(rowsEl().getAttribute('aria-busy')).toBe('true')
    // The row that was picked is still the picked one, and the list is still that piece of work's trace.
    expect(rowEl(visit.id).getAttribute('aria-selected')).toBe('true')

    act(() => useRun.getState().rerun())
    expect(useRun.getState().status).toBe('ready')
    expect(useRun.getState().run).not.toBe(first)
    expect(host.querySelectorAll('[data-row].is-faint')).toHaveLength(0)
    expect(rowsEl().getAttribute('aria-busy')).toBeNull()
    // Found again by its place: the same piece of work by its number, the same shape and lap.
    const again = reading()!.cases.find((one) => one.number === number)!
    expect(picked()?.case).toBe(again.case)
    const row = traceInHand()!.rows.get(picked()!.row)!
    expect(row.station).toBe(visit.station)
    expect(row.lap).toBe(visit.lap)
    expect(rowEl(row.id).getAttribute('aria-selected')).toBe('true')
    expect(listing()!.scope).toBe('one')
  })
})

describe('the toolbar and the header', () => {
  const labels = () => [...host.querySelectorAll<HTMLElement>('[data-observe-toolbar] button')].map((el) => el.getAttribute('aria-label') ?? text(el))

  it('the toolbar ends with the order of the list, fold and the close button; the order lists the engine’s cases anew', () => {
    stage()
    expect(labels()).toEqual(['All work', 'The order of the list', 'Fold repeated calls', HIDE_DOCK])
    const order = host.querySelector<HTMLElement>('[data-observe-toolbar] .observe-dock__order')!
    expect(text(order)).toBe('Failures first')
    const end = reading()!.run.ended
    const took = (one: { born: number; ended: number | null }) => (one.ended ?? end) - one.born

    act(() => setOrder('slowest'))
    expect(text(order)).toBe('Slowest first')
    const slowest = listing()!.cases
    expect(slowest.every((one, at) => at === 0 || took(slowest[at - 1]) >= took(one))).toBe(true)
    expect(rowEl(workRowId(slowest[0].case)).dataset.index).toBe('0')

    act(() => setOrder('costliest'))
    expect(text(order)).toBe('Costliest first')
    const costliest = listing()!.cases
    expect(costliest.every((one, at) => at === 0 || costliest[at - 1].cost >= one.cost)).toBe(true)
    expect(rowEl(workRowId(costliest[0].case)).dataset.index).toBe('0')

    // The close button hides the dock: the shell's own, with its chord.
    useUI.getState().setDock({ open: true })
    act(() => host.querySelector<HTMLElement>('[data-observe-toolbar] [data-command="factory.dock"]')!.click())
    expect(useUI.getState().dock.observe.open).toBe(false)
  })

  it('with a trace open says where you are, with previous and next, and the header says "Name"', () => {
    stage()
    const third = listing()!.cases[2]
    act(() => openTrace(third.case))
    expect(labels()).toEqual(['All work', third.name, 'Previous piece of work', 'Next piece of work', 'The order of the list', 'Fold repeated calls', HIDE_DOCK])
    expect(text(host.querySelector('.observe-dock__head--name'))).toBe('Name')
    expect(host.querySelector('[data-observe-count]')).toBeNull()
  })

  describe('in a dock of 1,100 px or more, where "Bars show" is there', () => {
    const realRects = HTMLElement.prototype.getClientRects
    const realBox = HTMLElement.prototype.getBoundingClientRect

    beforeEach(() => {
      // A DOM without layout gives nothing a box: here everything in the page has one, and the dock is 1,252 px wide.
      HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
        return (this.isConnected ? [{}] : []) as unknown as DOMRectList
      }
      HTMLElement.prototype.getBoundingClientRect = function box(this: HTMLElement) {
        return this.hasAttribute('data-observe-dock') ? new DOMRect(0, 0, 1252, 240) : realBox.call(this)
      }
    })

    afterEach(() => {
      HTMLElement.prototype.getClientRects = realRects
      HTMLElement.prototype.getBoundingClientRect = realBox
    })

    const settings = () => {
      const { bars, order, fold, look, zoom } = useObserve.getState()
      return { bars, order, fold, look, zoom, scope: listing()!.scope, dock: useUI.getState().dock.observe.open }
    }
    const named = (el: Element | null) => el?.getAttribute('aria-label') ?? text(el)

    it('the arrows walk the toolbar from end to end and change nothing; "Bars show" stands outside it, a Tab stop of its own before the rows', async () => {
      stage()
      useUI.getState().setDock({ open: true })
      const third = listing()!.cases[2]
      act(() => openTrace(third.case))
      const bar = host.querySelector<HTMLElement>('[role="toolbar"]')!
      const before = settings()
      expect(before.bars).toBe('time')

      // From its first control to the right, twice round; then back to the left.
      act(() => bar.querySelector<HTMLElement>('button')!.focus())
      const seen = [named(document.activeElement)]
      for (const key of [...Array.from({ length: 14 }, () => 'ArrowRight'), ...Array.from({ length: 9 }, () => 'ArrowLeft'), 'End', 'Home']) {
        await press(key)
        expect(bar.contains(document.activeElement)).toBe(true)
        seen.push(named(document.activeElement))
        expect(settings()).toEqual(before)
      }
      // Every control of the toolbar was passed, the order of the list and the close button among them.
      expect(seen.slice(0, 8)).toEqual(['All work', third.name, 'Previous piece of work', 'Next piece of work', 'The order of the list', 'Fold repeated calls', HIDE_DOCK, 'All work'])

      // "Bars show" is there, outside the toolbar: after it in the page, before the rows.
      const radios = host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Bars show"]')!
      expect(radios).not.toBeNull()
      expect(bar.contains(radios)).toBe(false)
      expect(radios.closest('[role="toolbar"]')).toBeNull()
      expect(bar.compareDocumentPosition(radios) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(radios.compareDocumentPosition(rowsEl()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // One Tab stop: the option that is chosen. Its own arrows choose, as those of a pair of radio buttons do.
      const [time, cost] = [...radios.querySelectorAll<HTMLElement>('[role="radio"]')]
      expect([time.tabIndex, cost.tabIndex]).toEqual([0, -1])
      act(() => time.focus())
      await press('ArrowRight')
      expect(document.activeElement).toBe(cost)
      expect(useObserve.getState().bars).toBe('cost')
      expect([time.tabIndex, cost.tabIndex]).toEqual([-1, 0])
      await press('ArrowLeft')
      expect(document.activeElement).toBe(time)
      expect(useObserve.getState().bars).toBe('time')
      // A click chooses too.
      act(() => cost.click())
      expect(useObserve.getState().bars).toBe('cost')
      act(() => time.click())
      expect(settings()).toEqual(before)
    })

    it('"Bars show" is not there in a dock under 1,100 px', () => {
      HTMLElement.prototype.getBoundingClientRect = function box(this: HTMLElement) {
        return this.hasAttribute('data-observe-dock') ? new DOMRect(0, 0, 932, 200) : realBox.call(this)
      }
      stage()
      expect(host.querySelector('[role="radiogroup"][aria-label="Bars show"]')).toBeNull()
      expect(host.querySelector('[role="toolbar"]')).not.toBeNull()
    })
  })

  it('the header says how many pieces of work are listed, or what a finding narrowed the list to, with a cross that shows all work again', () => {
    stage()
    const all = listing()!.cases
    expect(text(host.querySelector('[data-observe-count]'))).toBe(`${all.length} pieces of work`)
    const say = `2 of ${all.length}: ended at Sent`
    act(() => useObserve.setState((state) => ({ narrowed: { cases: all.slice(0, 2).map((one) => one.case), say, callout: null }, revision: state.revision + 1 })))
    expect(text(host.querySelector('[data-observe-narrowed]'))).toBe(say)
    expect(host.querySelector('[data-observe-count]')).toBeNull()
    expect(rowsEl().getAttribute('aria-rowcount')).toBe('2')

    act(() => host.querySelector<HTMLElement>('[aria-label="Show the whole list again"]')!.click())
    expect(useObserve.getState().narrowed).toBeNull()
    expect(text(host.querySelector('[data-observe-count]'))).toBe(`${all.length} pieces of work`)
    expect(rowsEl().getAttribute('aria-rowcount')).toBe(String(all.length))
  })
})

describe('a factory with no run of it yet', () => {
  it('says “There is no run yet.” under its title, over the button “Play the scenario”', () => {
    const { shapes, connectors, inner } = batchWithInbox()
    useDoc.getState().setDocument(factoryDoc(shapes, connectors, inner))
    useRun.setState({ run: null, status: 'none' })
    act(() => root.render(<ObserveDock />))
    expect(text(host.querySelector('.k-empty__title'))).toBe('Nothing to trace yet.')
    expect(text(host.querySelector('.k-empty__hint'))).toBe('There is no run yet.')
    expect(text(host.querySelector('.k-empty__action .k-btn__label'))).toBe('Play the scenario')
  })
})
