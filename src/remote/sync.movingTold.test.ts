// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { MOTION_HELD_COMMAND } from '../commands/defs/motionHeldWords'
import { factoryDoc } from '../factory/engine/testkit'
import { useMotionHeld } from '../store/motionHeld'
import { useUI } from '../store/uiStore'
import { press } from './speedAsked'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'

/*
 * The page tells the server how its fourth switch stands: again after every turn of it, by the person or by a
 * program, and after the system of the person began or ended to ask for less motion. Each is read from what the
 * page sends to the address of its view, over the real registry of commands and the made clock of the runner.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
type Told = { request?: number; did?: string[]; view?: { switches?: unknown } }

/** A page that follows a vineyard in AI factory: everything that it told the address of its view, in order. */
async function page() {
  workspace({ vineyard: factoryDoc([{ id: 'picker', label: 'Picker' }, { id: 'sorter', label: 'Sorter' }], [{ id: 'pickerToSorter', from: 'picker', to: 'sorter' }]) })
  const told: Told[] = []
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/ui') && init?.method === 'PUT' && init.body) told.push(JSON.parse(String(init.body)) as Told)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('vineyard')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  told.length = 0
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { told, send }
}

/** A system that a row turns to less motion and back: it tells whoever listens for the change, as a browser does. */
function system() {
  const state = { matches: false, listeners: new Set<() => void>() }
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return state.matches
    },
    addEventListener: (_kind: string, listener: () => void) => state.listeners.add(listener),
    removeEventListener: (_kind: string, listener: () => void) => state.listeners.delete(listener),
  }))
  const turn = (less: boolean): void => {
    state.matches = less
    for (const listener of [...state.listeners]) listener()
  }
  return { turn, listening: () => state.listeners.size }
}

const AS_LAID = { theme: 'dark', waits: true, spotlight: true, moving: true }
const HOLDS = 'the page holds dashes and glows still'
const pageReads = { ...SWITCH_READS }
let thousandths = 0
const switchesTold = (told: Told[]) => told.map((one) => [one.request, one.view?.switches])

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  SWITCH_READS.now = () => thousandths
  // A key that the person presses gives a program its turns back, so that each row counts from nought.
  SWITCH_READS.ofPerson = () => true
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
  SWITCH_READS.ofPerson = () => false
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useUI.getState().setTheme('dark')
  useUI.getState().setWaits(true)
  useUI.getState().setRoomLight(true)
  useMotionHeld.setState({ held: false })
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  Object.assign(SWITCH_READS, pageReads)
  disconnectFromWorkspace()
  useMotionHeld.setState({ held: false })
  useUI.setState({ presenting: false, dialog: null, editing: null, toasts: [], gesture: null, exporting: false })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('how the fourth switch of the page stands, told to the server', () => {
  it('is told again once after the person pressed their command, with no numbered request, and once more after the next press', async () => {
    const p = await page()
    await go(1000)
    expect(p.told).toEqual([])
    expect(press(MOTION_HELD_COMMAND)).toBe(true)
    await go(1000)
    expect(switchesTold(p.told)).toEqual([[undefined, { ...AS_LAID, moving: false }]])
    expect(press(MOTION_HELD_COMMAND)).toBe(true)
    await go(1000)
    expect(switchesTold(p.told)).toEqual([
      [undefined, { ...AS_LAID, moving: false }],
      [undefined, AS_LAID],
    ])
  })

  it('is said as it stands now in the answer of the numbered request that turned it', async () => {
    const p = await page()
    p.send(61, { type: 'view', moving: false })
    await go(100)
    const answer = p.told.find((one) => one.request === 61)
    expect(answer?.did).toEqual([SWITCH_SAID.doneHere(HOLDS)])
    expect(answer?.view?.switches).toEqual({ ...AS_LAID, moving: false })
  })

  it('is said unturned in the answer of a request that had nothing to do', async () => {
    const p = await page()
    p.send(62, { type: 'view', moving: true })
    await go(100)
    const answer = p.told.find((one) => one.request === 62)
    expect(answer?.did).toEqual([SWITCH_SAID.stands('the page lets dashes and glows move')])
    expect(answer?.view?.switches).toEqual(AS_LAID)
  })

  it('tells nothing after a write of the store that lays the same value', async () => {
    const p = await page()
    useMotionHeld.setState({ held: false })
    useMotionHeld.setState({ held: false })
    await go(1000)
    expect(p.told).toHaveLength(0)
  })

  it('tells nothing after the page left the workspace', async () => {
    const p = await page()
    disconnectFromWorkspace()
    await go(100)
    p.told.length = 0
    expect(press(MOTION_HELD_COMMAND)).toBe(true)
    await go(1000)
    expect(p.told).toHaveLength(0)
  })

  it('tells each of 8 turns of a program once, in the answer of its request, and nothing beside them', async () => {
    const p = await page()
    for (let turn = 0; turn < MOST_SWITCH_TURNS; turn++) {
      p.send(70 + turn, { type: 'view', moving: turn % 2 === 1 })
      await go(100)
      thousandths += SWITCH_REST_MS
    }
    await go(1000)
    expect(p.told.filter((one) => one.did?.[0]?.startsWith('done;'))).toHaveLength(MOST_SWITCH_TURNS)
    expect(switchesTold(p.told)).toEqual(Array.from({ length: MOST_SWITCH_TURNS }, (_, turn) => [70 + turn, { ...AS_LAID, moving: turn % 2 === 1 }]))
  })
})

describe('the system of the person begins or ends to ask for less motion', () => {
  it('is told once at each change, with the word that every line stands and without it', async () => {
    const less = system()
    const p = await page()
    less.turn(true)
    await go(1000)
    expect(switchesTold(p.told)).toEqual([[undefined, { ...AS_LAID, still: true }]])
    less.turn(false)
    await go(1000)
    expect(switchesTold(p.told).slice(1)).toEqual([[undefined, AS_LAID]])
  })

  it('is heard by one listener, which is put away when the page leaves the workspace', async () => {
    const less = system()
    const before = less.listening()
    const p = await page()
    expect(less.listening()).toBe(before + 1)
    disconnectFromWorkspace()
    expect(less.listening()).toBe(before)
    await go(100)
    p.told.length = 0
    less.turn(true)
    await go(1000)
    expect(p.told).toHaveLength(0)
  })

  it('opens the page where the system answers how it stands alone, with no method to listen by', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const p = await page()
    expect(press('view.theme')).toBe(true)
    await go(1000)
    expect(switchesTold(p.told)).toEqual([[undefined, { ...AS_LAID, theme: 'light', still: true }]])
  })
})

describe('a film or a picture is made on a page whose lines all stand', () => {
  it('is told once at its start and once at its end, and nothing between or after', async () => {
    const less = system()
    const p = await page()
    less.turn(true)
    await go(1000)
    p.told.length = 0
    useUI.setState({ exporting: true })
    await go(1000)
    expect(switchesTold(p.told)).toEqual([[undefined, AS_LAID]])
    await go(5000)
    expect(p.told).toHaveLength(1)
    useUI.setState({ exporting: false })
    await go(1000)
    expect(switchesTold(p.told)).toEqual([
      [undefined, AS_LAID],
      [undefined, { ...AS_LAID, still: true }],
    ])
    await go(5000)
    expect(p.told).toHaveLength(2)
  })

  it('is told nothing where the lines move anyway: the report would say the same', async () => {
    const p = await page()
    // What the page had not told since it opened goes with its first report: the rows count from there.
    expect(press('view.theme')).toBe(true)
    await go(1000)
    p.told.length = 0
    useUI.setState({ exporting: true })
    await go(1000)
    useUI.setState({ exporting: false })
    await go(1000)
    for (let flip = 0; flip < 200; flip += 1) useUI.setState({ exporting: flip % 2 === 0 })
    await go(1000)
    expect(p.told).toEqual([])
  })

  it('is told nothing of a film that begins and ends within one wait of the page', async () => {
    const less = system()
    const p = await page()
    less.turn(true)
    await go(1000)
    p.told.length = 0
    for (let flip = 0; flip < 200; flip += 1) useUI.setState({ exporting: flip % 2 === 0 })
    await go(1000)
    expect(p.told).toEqual([])
  })
})
