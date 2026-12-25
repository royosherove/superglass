// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The data flow reads routes through the real router; straight ones stand in so that the rows hold the flow alone.
vi.mock('../geometry/routing', async (original) => {
  const { straightRoutes } = await import('../sim/testkit')
  return { ...(await original<typeof import('../geometry/routing')>()), getRoutes: straightRoutes }
})
vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import type { ArchDocument } from '../model/types'
import { flowEngine, useSim } from '../sim/simStore'
import { docOf } from '../sim/testkit'
import { useUI } from '../store/uiStore'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * A burst is sent at once or not at all. Each list is handed to the listener of the stream of a page, as the
 * server sends it, over the real registry of commands and the made clock of the runner: a list that holds a
 * burst is answered as it arrives, and no packet of it leaves after a wait. The packets that the engine of the
 * flow sent are counted, never timed.
 */

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const sent = (): number => flowEngine.stats.emitted

/** A sawmill: the log pond and the bark stripper each send to the plank stack. */
function sawmill(): ArchDocument {
  return docOf(
    [
      { id: 'pond', x: 0, label: 'Log pond', sim: { rate: 1 } },
      { id: 'stripper', x: 0, z: 240, label: 'Bark stripper', sim: { rate: 6 } },
      { id: 'stack', x: 240, label: 'Plank stack' },
    ],
    [
      { id: 'pondToStack', source: 'pond', target: 'stack' },
      { id: 'stripperToStack', source: 'stripper', target: 'stack' },
    ],
  )
}

/** A page that follows the sawmill in Basic, and what it answered to each numbered request. */
async function page() {
  workspace({ sawmill: sawmill() })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('sawmill')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  /** Hands the listener a list as the server sends it. */
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, send }
}

const BURST = { type: 'flow', do: 'burst' }
const TWO = `${DID.done}; 2 packets went on their way`

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'basic', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useSim.getState().stop()
})
afterEach(() => {
  disconnectFromWorkspace()
  useSim.getState().stop()
  useUI.setState({ appMode: 'factory', dialog: null, editing: null, toasts: [], gesture: null })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that sends a burst, at the listener of the stream of a page', () => {
  it('sends at once on a page that is free, and again for a second list', async () => {
    const p = await page()
    p.send(1, BURST)
    await go(1000)
    p.send(2, BURST)
    await go(1000)
    expect([p.answered.get(1), p.answered.get(2), sent()]).toEqual([[TWO], [TWO], 4])
  })

  it('answers busy while Settings stands, and no packet leaves then or after Settings is closed', async () => {
    const p = await page()
    useUI.getState().openDialog('settings')
    for (let request = 1; request <= 20; request++) p.send(request, BURST)
    await go(1)
    expect([...p.answered.values()].filter(([did]) => did === WINDOW_STANDS_SAID)).toHaveLength(20)
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([sent(), p.answered.size]).toEqual([0, 20])
  })

  it('is dropped while a name is typed, and nothing leaves when the name is entered', async () => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: 'stack' } })
    p.send(1, BURST)
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('typing')}`])
    useUI.setState({ editing: null })
    await go(40_000)
    expect(sent()).toBe(0)
  })

  it('is dropped behind an earlier list that is in work, with the word of that, and the earlier list is done', async () => {
    const p = await page()
    p.send(1, { type: 'flow', do: 'play' })
    p.send(2, BURST)
    await go(1)
    expect(p.answered.get(2)).toEqual([BEHIND_EARLIER_SAID])
    await go(1000)
    expect([p.answered.get(1), useSim.getState().playing]).toEqual([[DID.done], true])
  })

  it('drops whole a list that plays the flow beside its burst while a window stands: the flow does not play later either', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'flow', do: 'play' }, BURST)
    await go(1)
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID, WINDOW_STANDS_SAID])
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([useSim.getState().playing, sent()]).toEqual([false, 0])
  })

  it('is refused while a film of the stage is made, then and later', async () => {
    const p = await page()
    useUI.setState({ exporting: true })
    p.send(1, BURST)
    await go(1000)
    expect(p.answered.get(1)).toEqual([SEND_SAID.filming])
    useUI.setState({ exporting: false })
    await go(40_000)
    expect(sent()).toBe(0)
  })
})

describe('a list of the flow that holds no burst', () => {
  it('waits for the hand as before: play alone under a busy hand is done when the hand is free', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'flow', do: 'play' })
    await go(1000)
    expect([p.answered.has(1), useSim.getState().playing]).toEqual([false, false])
    useUI.getState().openDialog(null)
    await go(5000)
    expect(useSim.getState().playing).toBe(true)
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
  })
})
