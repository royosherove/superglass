// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { factoryDoc, scenario as scenarioOf } from '../factory/engine/testkit'
import { useRun } from '../factory/runStore'
import type { ArchDocument } from '../model/types'
import { useUI } from '../store/uiStore'
import { useStory } from '../ui/factory/story/store'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * One piece of work is sent and the route of a story is lit at once or not at all. Each list is handed to the
 * listener of the stream of a page, as the server sends it, over the real registry of commands and the made
 * clock of the runner: a list that holds one of the three verbs is answered as it arrives, and nothing of it
 * is done after a wait. What the stores hold is read, never timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

/** A ferry line: cars queue at the ramp, cross on the deck and leave at the far quay. */
function ferry(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'ramp', label: 'Ramp', role: 'source', by: 'system', makes: 'task', every: 240, varies: 1 },
      { id: 'deck', label: 'Car deck', by: 'person', workers: 1, takes: 300 },
      { id: 'quay', label: 'Far quay', by: 'system' },
    ],
    [
      { id: 'rampToDeck', from: 'ramp', to: 'deck' },
      { id: 'deckToQuay', from: 'deck', to: 'quay' },
    ],
  )
  doc.factory = { scenarios: [scenarioOf({ id: 's_crossing', name: 'One crossing', starts: [{ at: { node: 'ramp' }, when: 0, count: 3, label: 'Cars' }] })], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** A page that follows the ferry line in AI factory, and what it answered to each numbered request. */
async function page() {
  workspace({ ferry: ferry() })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('ferry')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  useRun.getState().unload()
  /** Hands the listener a list as the server sends it. */
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, send }
}

const VERBS = ['sendOne', 'route', 'stepOnly'] as const
const asks = (verb: string): object => ({ type: 'playback', do: verb })
/** What none of the three may change where it is not done: the run on the stage and the switch of the route. */
const stands = (): unknown => [useRun.getState().run === null, useRun.getState().status, useStory.getState().route]

const startRun = useRun.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useStory.setState({ route: false })
})
afterEach(() => {
  disconnectFromWorkspace()
  useUI.setState({ factoryView: 'build', dialog: null, editing: null, toasts: [], gesture: null, exporting: false })
  useRun.setState(startRun, true)
  useStory.setState({ route: false })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that sends one piece of work or lights the route, at the listener of the stream of a page', () => {
  it('sends the piece at once on a page that is free, into a run that it makes', async () => {
    const p = await page()
    p.send(1, asks('sendOne'))
    await go(100)
    expect(p.answered.get(1)).toEqual([SEND_SAID.sentIntoNewRun])
    expect(useRun.getState().run).not.toBeNull()
  })

  it('answers the route at once on a page that is free: in another view the refusal that names Story', async () => {
    const p = await page()
    p.send(1, asks('route'))
    await go(100)
    expect(p.answered.get(1)).toEqual([SEND_SAID.notStory])
  })

  it.each(VERBS)('%s is answered busy while Settings stands, and nothing is done then or after Settings is closed', async (verb) => {
    const p = await page()
    const before = stands()
    useUI.getState().openDialog('settings')
    p.send(1, asks(verb))
    await go(1)
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID])
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([stands(), p.answered.size]).toEqual([before, 1])
  })

  it.each(VERBS)('%s is dropped while a name is typed, and nothing is done when the name is entered', async (verb) => {
    const p = await page()
    const before = stands()
    useUI.setState({ editing: { type: 'node', id: 'deck' } })
    p.send(1, asks(verb))
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('typing')}`])
    useUI.setState({ editing: null })
    await go(40_000)
    expect(stands()).toEqual(before)
  })

  it.each(VERBS)('%s is dropped behind an earlier list that is in work, with the word of that, and the earlier list is done', async (verb) => {
    const p = await page()
    const before = stands()
    p.send(1, { type: 'factory', view: 'observe' })
    p.send(2, asks(verb))
    await go(1)
    expect(p.answered.get(2)).toEqual([BEHIND_EARLIER_SAID])
    await go(40_000)
    expect([useUI.getState().factoryView, useRun.getState().status === 'old', useStory.getState().route]).toEqual(['observe', false, (before as unknown[])[2]])
  })

  it.each(VERBS)('%s is refused while a film of the stage is made, then and later', async (verb) => {
    const p = await page()
    useUI.setState({ factoryView: 'story', exporting: true })
    const before = stands()
    p.send(1, asks(verb))
    await go(100)
    expect(p.answered.get(1)).toEqual([SEND_SAID.filming])
    useUI.setState({ exporting: false })
    await go(40_000)
    expect(stands()).toEqual(before)
  })
})

describe('a list of the playback that holds none of the three', () => {
  it('waits for the hand as before: a pause under a busy hand is done when the hand is free', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'playback', do: 'pause' })
    await go(1000)
    expect(p.answered.has(1)).toBe(false)
    useUI.getState().openDialog(null)
    await go(5000)
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
  })
})
