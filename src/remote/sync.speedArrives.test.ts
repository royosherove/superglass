// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { useRun } from '../factory/runStore'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useShownLarge } from '../ui/explain/shownLarge'
import { handBusySaid } from './hand'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { SPEED_SAID } from './speedAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * A speed is set, and a piece of work let go, at once or not at all. Each list is handed to the listener of the
 * stream of a page, as the server sends it, over the real registry of commands and the made clock of the
 * runner: a list that holds either verb is answered as it arrives, and nothing of it is done after a wait.
 * What the store of the run holds is counted, never timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const speed = (): number => useRun.getState().speed

function dairy(): ArchDocument {
  const doc = createDocument('Dairy')
  return { ...doc, nodes: { churn: createNode({ id: 'churn', label: 'Churn', layerId: doc.layers[0].id }) } }
}

/** A page that follows the dairy: what it answered to each numbered request, and how often the speed or what is followed changed on it. */
async function page() {
  workspace({ checkout: dairy() })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('checkout')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  const counted = { changes: 0 }
  const unsubscribe = useRun.subscribe((now, was) => {
    if (now.speed !== was.speed || now.followCase !== was.followCase) counted.changes++
  })
  /** Hands the listener a list as the server sends it. */
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, counted, unsubscribe, send, speed: (request: number, asked: number | string): void => send(request, { type: 'playback', do: 'speed', speed: asked }) }
}

const BUSY_IN_A_DIALOG = `${DID.busy}. ${handBusySaid('in a dialog')}`

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', presenting: false, exporting: false, dialog: null, toasts: [], editing: null })
  useRun.setState({ speed: 1, followCase: null })
})
afterEach(() => {
  disconnectFromWorkspace()
  useShownLarge.setState({ shown: null })
  useUI.setState({ dialog: null, editing: null, toasts: [] })
  useRun.setState({ speed: 1 })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that sets the speed or lets go of a piece of work, at the listener of the stream of a page', () => {
  it('sets the speed at once on a page that is free, and answers what the store holds', async () => {
    const p = await page()
    p.speed(1, 4)
    p.send(2, { type: 'playback', do: 'allWork' })
    await go(1000)
    expect(p.answered.get(1)).toEqual([SPEED_SAID.now(4)])
    expect(speed()).toBe(4)
    expect(p.counted.changes).toBe(1)
    p.unsubscribe()
  })

  it('answers a hundred lists busy while Settings stands, and changes nothing then or after Settings is closed', async () => {
    const p = await page()
    useUI.getState().openDialog('settings')
    for (let request = 1; request <= 100; request++) p.speed(request, request % 3 === 0 ? 'faster' : request % 2 ? 16 : 0.25)
    await go(1)
    expect([...p.answered.values()].filter(([did]) => did === BUSY_IN_A_DIALOG)).toHaveLength(100)
    expect(p.counted.changes).toBe(0)
    await go(2000)
    useUI.getState().openDialog(null)
    await vi.runAllTimersAsync()
    await go(60_000)
    expect(p.counted.changes).toBe(0)
    expect(speed()).toBe(1)
    expect(p.answered.size).toBe(100)
    p.unsubscribe()
  })

  it('drops one that arrives while a name is typed on a shape, and does nothing when the name is entered', async () => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: 'churn' } })
    p.speed(1, 8)
    p.send(2, { type: 'playback', do: 'allWork' })
    await go(1)
    expect([p.answered.get(1), p.answered.get(2)]).toEqual([[`${DID.busy}. ${handBusySaid('typing')}`], [`${DID.busy}. ${handBusySaid('typing')}`]])
    await go(1200)
    useUI.setState({ editing: null })
    await go(30_000)
    expect([speed(), p.counted.changes]).toEqual([1, 0])
    p.unsubscribe()
  })

  it('drops one that arrives while a shape is dragged, and does nothing when the shape is let go', async () => {
    const p = await page()
    useDoc.getState().begin()
    p.speed(1, 'slower')
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('dragging')}`])
    useDoc.getState().commit()
    await go(30_000)
    expect([speed(), p.counted.changes]).toEqual([1, 0])
    p.unsubscribe()
  })

  it('drops one that arrives over a picture of an explanation shown large, which the hand does not know', async () => {
    const p = await page()
    useShownLarge.setState({ shown: { pictures: [], at: 0 } })
    p.speed(1, 2)
    await go(1)
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID])
    useShownLarge.setState({ shown: null })
    await go(30_000)
    expect([speed(), p.counted.changes]).toEqual([1, 0])
    p.unsubscribe()
  })

  it('drops one that arrives behind a list that is in work, with a sentence that names no window, and the earlier list is done', async () => {
    const p = await page()
    useUI.getState().setFactoryView('build')
    p.send(1, { type: 'factory', view: 'story' })
    p.speed(2, 4)
    await go(1)
    expect(p.answered.get(2)).toEqual([BEHIND_EARLIER_SAID])
    expect(BEHIND_EARLIER_SAID.startsWith(`${DID.behind}. `)).toBe(true)
    expect(BEHIND_EARLIER_SAID).not.toMatch(/window/i)
    await go(30_000)
    expect([useUI.getState().factoryView, speed(), p.counted.changes]).toEqual(['story', 1, 0])
    // The page is not held by it: a speed alone, after the earlier list is done, is set.
    p.speed(3, 4)
    await go(1000)
    expect(p.answered.get(3)).toEqual([SPEED_SAID.now(4)])
    p.unsubscribe()
  })

  it('drops whole a list that holds a change of the view beside its speed while a window stands: the view is not changed later either', async () => {
    const p = await page()
    useUI.getState().setFactoryView('build')
    useUI.getState().openDialog('export')
    p.send(1, { type: 'factory', view: 'story' }, { type: 'playback', do: 'speed', speed: 2 })
    await go(1)
    expect(p.answered.get(1)).toEqual([BUSY_IN_A_DIALOG, BUSY_IN_A_DIALOG])
    useUI.getState().openDialog(null)
    await go(30_000)
    expect([useUI.getState().factoryView, speed(), p.counted.changes]).toEqual(['build', 1, 0])
    p.unsubscribe()
  })

  it('lets a list of the view without either verb wait for the hand as before', async () => {
    const p = await page()
    useUI.getState().setFactoryView('build')
    useUI.getState().openDialog('export')
    p.send(1, { type: 'factory', view: 'story' })
    await go(1000)
    expect(p.answered.has(1)).toBe(false)
    useUI.getState().openDialog(null)
    await go(5000)
    expect(useUI.getState().factoryView).toBe('story')
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
    p.unsubscribe()
  })
})
