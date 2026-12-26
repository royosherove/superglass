// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeView } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { factoryDoc } from '../factory/engine/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { applyAndTell, currentViewState } from './uiActions'

/*
 * How the four switches of the page stand, as the report of the page says them: read from the store of the
 * page, said again after a turn, and read without a turn: reading presses nothing, counts as no turn of a
 * program and starts no clock. Counts, and a clock that a row hands and moves: none waits.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const ui = () => useUI.getState()
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const reported = () => currentViewState().switches
/** What the browser keeps, as one text. */
const kept = (): string => JSON.stringify(Array.from({ length: localStorage.length }, (_, at) => [localStorage.key(at), localStorage.getItem(localStorage.key(at) ?? '')]))
const pageReads = { ...SWITCH_READS }
/** The clock that the page is handed, in thousandths of a second, and how often the page read it. */
let thousandths = 0
let clockRead = 0
const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  SWITCH_READS.now = () => (clockRead++, thousandths)
  // A key that the person presses gives a program its turns back, so that each row counts from nought.
  SWITCH_READS.ofPerson = () => true
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
  SWITCH_READS.ofPerson = () => false
  useUI.setState({ appMode: 'factory', factoryView: 'build', toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null, showUI: true })
  ui().setTheme('dark')
  ui().setWaits(true)
  ui().setRoomLight(true)
  useDoc.getState().setDocument(factoryDoc([{ id: 'loom', label: 'Loom' }, { id: 'dyer', label: 'Dyer' }], [{ id: 'loomToDyer', from: 'loom', to: 'dyer' }]))
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  useUI.setState(startUi, true)
  Object.assign(SWITCH_READS, pageReads)
})

describe('the report of a page', () => {
  it('says the four switches as the store of the page holds them', () => {
    expect(reported()).toEqual({ theme: 'dark', waits: true, spotlight: true, moving: true })
    ui().setTheme('light')
    ui().setWaits(false)
    ui().setRoomLight(false)
    expect(reported()).toEqual({ theme: 'light', waits: false, spotlight: false, moving: true })
    expect(describeView(currentViewState())).toContain('Switches of the page: the page is light; the signs for waiting work are hidden; the spotlight while presenting is off')
  })

  it('says all four on a page in Basic, where its line leaves the signs out', () => {
    useUI.setState({ appMode: 'basic' })
    expect(reported()).toEqual({ theme: 'dark', waits: true, spotlight: true, moving: true })
    expect(describeView(currentViewState())).toContain('Switches of the page: the page is dark; the spotlight while presenting is on')
  })

  it('says a switch as it stands after a turn by an action, in the words of the answer of that turn', async () => {
    for (const [action, stands, now] of [
      [{ type: 'view', theme: 'light' }, 'the page is light', { theme: 'light', waits: true, spotlight: true, moving: true }],
      [{ type: 'view', waits: false }, 'the signs for waiting work are hidden', { theme: 'light', waits: false, spotlight: true, moving: true }],
      [{ type: 'view', spotlight: false }, 'the spotlight while presenting is off', { theme: 'light', waits: false, spotlight: false, moving: true }],
    ] as const) {
      expect(await ask(action)).toBe(SWITCH_SAID.done(stands))
      expect(reported()).toEqual(now)
      expect(describeView(currentViewState()).split('\n').at(-1)).toContain(stands)
    }
  })

  it('is read without a turn: 100 reports press nothing, read no clock, and a program still turns a switch 8 times', async () => {
    const [stood, browser, clock] = [JSON.stringify(reported()), kept(), clockRead]
    for (let at = 0; at < 100; at++) describeView(currentViewState())
    expect([JSON.stringify(reported()), kept(), clockRead]).toEqual([stood, browser, clock])
    // The first turn comes with the clock where the reports left it: a report that had started the rest of a switch would refuse it.
    const answers: string[] = []
    for (let turn = 0; turn < MOST_SWITCH_TURNS + 1; turn++) {
      answers.push(await ask({ type: 'view', theme: ui().theme === 'dark' ? 'light' : 'dark' }))
      for (let at = 0; at < 100; at++) describeView(currentViewState())
      thousandths += SWITCH_REST_MS
    }
    expect(answers.slice(0, MOST_SWITCH_TURNS).map((answer) => answer.startsWith('done;'))).toEqual(Array.from({ length: 8 }, () => true))
    expect(answers[MOST_SWITCH_TURNS]).toContain('8 turns by a program are the most for one page')
  })
})
