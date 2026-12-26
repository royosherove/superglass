// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EVERY_LINE_STANDS, LESS_MOTION_STANDS } from '../api/switchStands'
import { describeView } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { MOTION_HELD_COMMAND } from '../commands/defs/motionHeldWords'
import { runCommand } from '../commands/registry'
import { factoryDoc } from '../factory/engine/testkit'
import { useDoc } from '../store/docStore'
import { useMotionHeld } from '../store/motionHeld'
import { useUI } from '../store/uiStore'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { applyAndTell, currentViewState } from './uiActions'

/*
 * The report of a page says its fourth switch: whether the page lets its travelling dashes and pulsing glows
 * move, read from the store of the switch, and beside it that every line of the page stands, where the system
 * of the person asks for less motion: the standing, and never why. Over the real registry of commands and the real stores, with a clock that the rows hand.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const HOLDS = 'the page holds dashes and glows still'
const MOVES = 'the page lets dashes and glows move'
const THREE = { theme: 'dark', waits: true, spotlight: true }

const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const reported = () => currentViewState().switches
const lastLine = (): string => describeView(currentViewState()).split('\n').at(-1) ?? ''
/** What the browser keeps, as one text. */
const kept = (): string => JSON.stringify(Array.from({ length: localStorage.length }, (_, at) => [localStorage.key(at), localStorage.getItem(localStorage.key(at) ?? '')]))
/** The system asks for less motion, as the rows of the command make it ask. */
const lessMotionAsked = () => vi.stubGlobal('matchMedia', () => ({ matches: true }))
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
  useUI.getState().setTheme('dark')
  useUI.getState().setWaits(true)
  useUI.getState().setRoomLight(true)
  useMotionHeld.setState({ held: false })
  useDoc.getState().setDocument(factoryDoc([{ id: 'hive', label: 'Hive' }, { id: 'extractor', label: 'Extractor' }], [{ id: 'hiveToExtractor', from: 'hive', to: 'extractor' }]))
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  vi.unstubAllGlobals()
  useMotionHeld.setState({ held: false })
  useUI.setState(startUi, true)
  Object.assign(SWITCH_READS, pageReads)
})

describe('the fourth switch in the report of a page', () => {
  it('says four words as the stores of the page hold them, the fourth last in its line', () => {
    expect(reported()).toEqual({ ...THREE, moving: true })
    expect(Object.keys(reported() ?? {})).toEqual(['theme', 'waits', 'spotlight', 'moving'])
    expect(lastLine()).toBe(`Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is on; ${MOVES}`)
    useMotionHeld.setState({ held: true })
    expect(reported()).toEqual({ ...THREE, moving: false })
    expect(lastLine()).toBe(`Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is on; ${HOLDS}`)
  })

  it('says all four on a page in Basic, where its line leaves the signs out', () => {
    useUI.setState({ appMode: 'basic' })
    expect(reported()).toEqual({ ...THREE, moving: true })
    expect(lastLine()).toBe(`Switches of the page: the page is dark; the spotlight while presenting is on; ${MOVES}`)
  })

  it('says the switch after a press of the command of the person', () => {
    expect(runCommand(MOTION_HELD_COMMAND)).toBe(true)
    expect(reported()).toEqual({ ...THREE, moving: false })
    expect(lastLine().endsWith(`; ${HOLDS}`)).toBe(true)
    expect(runCommand(MOTION_HELD_COMMAND)).toBe(true)
    expect(reported()).toEqual({ ...THREE, moving: true })
    expect(lastLine().endsWith(`; ${MOVES}`)).toBe(true)
  })

  it('says the switch after a turn by a program as the answer of that turn said it', async () => {
    expect(await ask({ type: 'view', moving: false })).toBe(SWITCH_SAID.doneHere(HOLDS))
    expect(reported()).toEqual({ ...THREE, moving: false })
    expect(lastLine().endsWith(`; ${HOLDS}`)).toBe(true)
    thousandths += SWITCH_REST_MS
    expect(await ask({ type: 'view', moving: true })).toBe(SWITCH_SAID.doneHere(MOVES))
    expect(reported()).toEqual({ ...THREE, moving: true })
    expect(lastLine().endsWith(`; ${MOVES}`)).toBe(true)
  })

  it('is read without a turn: 100 reports press nothing, read no clock, and a program still turns the switch 8 times', async () => {
    const [stood, browser, clock] = [JSON.stringify(reported()), kept(), clockRead]
    for (let at = 0; at < 100; at++) describeView(currentViewState())
    expect([JSON.stringify(reported()), kept(), clockRead]).toEqual([stood, browser, clock])
    const answers: string[] = []
    for (let turn = 0; turn < MOST_SWITCH_TURNS + 1; turn++) {
      answers.push(await ask({ type: 'view', moving: useMotionHeld.getState().held }))
      for (let at = 0; at < 100; at++) describeView(currentViewState())
      thousandths += SWITCH_REST_MS
    }
    expect(answers.slice(0, MOST_SWITCH_TURNS).map((answer) => answer.startsWith('done;'))).toEqual(Array.from({ length: 8 }, () => true))
    expect(answers[MOST_SWITCH_TURNS]).toContain('8 turns by a program are the most for one page')
  })
})

describe('the report of a page whose system asks for less motion', () => {
  it.each([
    [false, MOVES],
    [true, HOLDS],
  ])('says that every line stands and not why, and the switch as its tick says it (held: %s)', (held, stands) => {
    useMotionHeld.setState({ held })
    lessMotionAsked()
    expect(reported()).toEqual({ ...THREE, moving: !held, still: true })
    expect(JSON.stringify(reported()) + lastLine()).not.toMatch(/system|motion|reduce/i)
    expect(lastLine()).toBe(
      `Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is on; every moving dash and pulsing glow of the page holds still now, and without that ${stands}`,
    )
  })

  it('says why in the answer of a refused turn alone, to the letter', async () => {
    lessMotionAsked()
    const answer = await ask({ type: 'view', moving: false })
    expect(answer).toBe('refused: The page of the person says "Your system reduces motion": every moving dash and pulsing glow holds still there already, and nothing was changed.')
    expect(answer).toBe(SWITCH_SAID.lessMotion)
    expect(answer).toContain(LESS_MOTION_STANDS)
    expect(LESS_MOTION_STANDS).toBe('The page of the person says "Your system reduces motion": every moving dash and pulsing glow holds still there')
    expect(lastLine()).toContain(EVERY_LINE_STANDS)
    expect(lastLine()).not.toContain('reduces motion')
  })

  it('never writes the word false: with no less motion asked the report holds no such key', () => {
    expect(reported()).not.toHaveProperty('still')
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    expect(reported()).not.toHaveProperty('still')
  })

  it('follows the page while a film or a picture is made: the lines move there, and the report says no standing', () => {
    lessMotionAsked()
    useUI.setState({ exporting: true })
    expect(reported()).toEqual({ ...THREE, moving: true })
    useUI.setState({ exporting: false })
    expect(reported()).toEqual({ ...THREE, moving: true, still: true })
  })
})
