// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { factoryDoc } from '../factory/engine/testkit'
import { useUI } from '../store/uiStore'
import { press } from './speedAsked'
import { SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'

/*
 * The page tells the server how its four switches stand: again after the person pressed their own command for
 * one, and in the answer of the numbered request that turned one. Each is read from what the page sends to the
 * address of its view, over the real registry of commands and the made clock of the runner: none is timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
type Told = { request?: number; did?: string[]; view?: { switches?: unknown } }

/** A page that follows a ropewalk in AI factory: everything that it told the address of its view, in order. */
async function page() {
  workspace({ ropewalk: factoryDoc([{ id: 'spinner', label: 'Spinner' }, { id: 'tarrer', label: 'Tarrer' }], [{ id: 'spinnerToTarrer', from: 'spinner', to: 'tarrer' }]) })
  const told: Told[] = []
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/ui') && init?.method === 'PUT' && init.body) told.push(JSON.parse(String(init.body)) as Told)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('ropewalk')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  told.length = 0
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { told, send }
}

const AS_LAID = { theme: 'dark', waits: true, spotlight: true, moving: true }
const pageNow = SWITCH_READS.now
let thousandths = 0

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  SWITCH_READS.now = () => thousandths
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useUI.getState().setTheme('dark')
  useUI.getState().setWaits(true)
  useUI.getState().setRoomLight(true)
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  SWITCH_READS.now = pageNow
  disconnectFromWorkspace()
  useUI.setState({ presenting: false, dialog: null, editing: null, toasts: [], gesture: null, exporting: false })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('how the switches of the page stand, told to the server', () => {
  it.each([
    ['view.theme', { ...AS_LAID, theme: 'light' }],
    ['factory.waits', { ...AS_LAID, waits: false }],
    ['factory.present.spotlight', { ...AS_LAID, spotlight: false }],
  ])('is told again after the person pressed their command %s, with no numbered request', async (command, now) => {
    const p = await page()
    await go(1000)
    expect(p.told).toEqual([])
    expect(press(command)).toBe(true)
    await go(1000)
    expect(p.told.map((one) => [one.request, one.view?.switches])).toEqual([[undefined, now]])
  })

  it('is said as it stands now in the answer of the numbered request that turned a switch', async () => {
    const p = await page()
    p.send(41, { type: 'view', theme: 'light' })
    await go(100)
    const answer = p.told.find((one) => one.request === 41)
    expect(answer?.did).toEqual([SWITCH_SAID.done('the page is light')])
    expect(answer?.view?.switches).toEqual({ ...AS_LAID, theme: 'light' })
  })

  it('is said unturned in the answer of a request that had nothing to do', async () => {
    const p = await page()
    p.send(42, { type: 'view', waits: true })
    await go(100)
    const answer = p.told.find((one) => one.request === 42)
    expect(answer?.did).toEqual([SWITCH_SAID.stands('the signs for waiting work are drawn')])
    expect(answer?.view?.switches).toEqual(AS_LAID)
  })
})
