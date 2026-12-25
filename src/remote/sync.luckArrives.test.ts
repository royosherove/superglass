// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { REDO_DELAY, useRun } from '../factory'
import { resetLucks } from '../factory/lucks/live'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { NO_TALLY } from '../ui/factory/lucks/commands'
import { BEHIND_EARLIER_SAID, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { LUCK_SAID } from './luckAsked'
import { countIn, later, madeClock, OWN_RUN, personPresses, shiftDrawing, WORST_RUN } from './luckTestkit'
import { SEND_SAID } from './sendAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * One of the forty runs is shown at once or not at all. Each list is handed to the listener of the stream of a
 * page, as the server sends it, over the real registry of commands and the made clock of the runner: a list
 * that holds the verb `luck` is answered as it arrives, nothing of it is done after a wait, and the page writes
 * nothing to its workspace for it. What the stores hold is read, never timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const WORST = { type: 'playback', do: 'luck', luck: 'worst' }
const seed = (): number | undefined => useRun.getState().run?.seed
/** The id of a shape of the drawing on the stage. */
const aShape = (): string => Object.keys(useDoc.getState().doc.nodes)[0]

/** A page that follows the drawing of a shift in Simulate with its own run on the stage and the count in: what it answered to each numbered request, and how often it wrote the drawing to its workspace. */
async function page() {
  workspace({ shift: shiftDrawing() })
  const answered = new Map<number, string[]>()
  const wrote = { times: 0 }
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    if (init?.method === 'PUT' && /\/diagrams\/[^/]+$/.test(String(input))) wrote.times++
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('shift')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  await go(REDO_DELAY + 50)
  countIn()
  wrote.times = 0
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, send, wrote }
}

const startRun = useRun.getState()
let pageClock = (): void => {}

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  // Each row begins a rest after the luck of the row before it, with the lucks of a program given back.
  pageClock = madeClock()
  personPresses()
  later()
  resetLucks()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
})
afterEach(() => {
  disconnectFromWorkspace()
  resetLucks()
  useUI.setState({ factoryView: 'build', presenting: false, dialog: null, editing: null, toasts: [], gesture: null, exporting: false })
  useRun.setState(startRun, true)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  pageClock()
})

describe('a list that shows one of the forty runs, at the listener of the stream of a page', () => {
  it('shows the run at once on a page that is free, and the page writes nothing to its workspace', async () => {
    const p = await page()
    expect(seed()).toBe(OWN_RUN)
    p.send(1, WORST)
    await go(100)
    expect(p.answered.get(1)).toEqual([LUCK_SAID.shown('worst')])
    expect(seed()).toBe(WORST_RUN)
    await go(40_000)
    expect(p.wrote.times).toBe(0)
    // The count is a true one: a change of the drawing by the person is written.
    useDoc.getState().updateNode(aShape(), { label: 'Another name' })
    await go(40_000)
    expect(p.wrote.times).toBeGreaterThan(0)
  })

  it('answers the reason of the command at once where no count is in', async () => {
    const p = await page()
    resetLucks()
    useUI.setState({ factoryView: 'build' })
    p.send(1, WORST)
    await go(100)
    expect(p.answered.get(1)).toEqual([refusedBecause(NO_TALLY)])
    expect(seed()).toBe(OWN_RUN)
  })

  it('is answered busy while Settings stands, and nothing is done then or after Settings is closed', async () => {
    const p = await page()
    useUI.getState().openDialog('settings')
    p.send(1, WORST)
    await go(1)
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID])
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([seed(), p.answered.size]).toEqual([OWN_RUN, 1])
  })

  it('is dropped while a name is typed, and nothing is done when the name is entered', async () => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: aShape() } })
    p.send(1, WORST)
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('typing')}`])
    useUI.setState({ editing: null })
    await go(40_000)
    expect(seed()).toBe(OWN_RUN)
  })

  it('is dropped behind an earlier list that is in work, with the word of that', async () => {
    const p = await page()
    p.send(1, { type: 'factory', view: 'observe' })
    p.send(2, WORST)
    await go(1)
    expect(p.answered.get(2)).toEqual([BEHIND_EARLIER_SAID])
    await go(40_000)
    expect(seed()).toBe(OWN_RUN)
  })

  it('is held while the person presents, then and later', async () => {
    const p = await page()
    useUI.setState({ presenting: true })
    p.send(1, WORST)
    await go(100)
    expect(p.answered.get(1)).toEqual([SHOWN_SAID.presenting])
    useUI.setState({ presenting: false })
    await go(40_000)
    expect(seed()).toBe(OWN_RUN)
  })

  it('is refused while a film of the stage is made, then and later', async () => {
    const p = await page()
    useUI.setState({ exporting: true })
    p.send(1, WORST)
    await go(100)
    expect(p.answered.get(1)).toEqual([SEND_SAID.filming])
    useUI.setState({ exporting: false })
    await go(40_000)
    expect(seed()).toBe(OWN_RUN)
  })
})
