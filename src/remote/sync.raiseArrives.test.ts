// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, droppedSaid } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { raiseStep } from '../commands/defs/layerRaise'
import { useRun } from '../factory/runStore'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SPEED_SAID } from './speedAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { EARLIER_IN_WORK_SAID, WINDOW_STANDS_SAID } from './windowDoors'

/*
 * A layer is raised, let down or put back at once or not at all. Each list is handed to the listener of the
 * stream of a page, as the server sends it, over the real registry of commands and the made clock of the
 * runner: a list that holds a `raiseLayer` is answered as it arrives, and nothing of it is done after a wait.
 * A list that arrives behind an earlier list says so in a word of its own. The room under the layers is counted,
 * never timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const room = (): Record<string, number> => ({ ...useDoc.getState().layerGaps() })

/** A bell tower of three layers, bottom to top: Crypt, Nave and Belfry, with one bell. */
function tower(): ArchDocument {
  const doc = createDocument('Bell tower')
  const layers = [{ ...doc.layers[0], id: 'crypt', name: 'Crypt' }, createLayer('Nave', 1, 'nave'), createLayer('Belfry', 2, 'belfry')]
  return { ...doc, layers, groundLayerId: 'crypt', nodes: { bell: createNode({ id: 'bell', label: 'Bell', layerId: 'belfry' }) } }
}

/** A page that follows the tower in the 3D view: what it answered to each numbered request, and how often the room under its layers changed. */
async function page() {
  workspace({ steeple: tower() })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('steeple')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null, viewMode: '3d' })
  const counted = { changes: 0 }
  let was = JSON.stringify(room())
  const unsubscribe = useDoc.subscribe(() => {
    const now = JSON.stringify(room())
    if (now !== was) counted.changes++
    was = now
  })
  /** Hands the listener a list as the server sends it. */
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, counted, unsubscribe, send, raise: (request: number, layer: string): void => send(request, { type: 'raiseLayer', do: 'raise', layer }) }
}

const BUSY_IN_A_DIALOG = `${DID.busy}. ${handBusySaid('in a dialog')}`
const step = (): number => raiseStep(useDoc.getState().doc.settings.layerSpacing)

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null, asideLayerIds: [] })
  useRun.setState({ speed: 1 })
})
afterEach(() => {
  disconnectFromWorkspace()
  useUI.setState({ dialog: null, editing: null, toasts: [], gesture: null })
  useRun.setState({ speed: 1 })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that raises a layer, at the listener of the stream of a page', () => {
  it('raises the layer at once on a page that is free, twice for two lists, and puts all back', async () => {
    const p = await page()
    p.raise(1, 'nave')
    await go(1000)
    p.raise(2, 'nave')
    await go(1000)
    expect([p.answered.get(1), p.answered.get(2)]).toEqual([[`${DID.done}; Nave raised ${Math.round(step())}`], [`${DID.done}; Nave raised ${Math.round(2 * step())}`]])
    expect(room()).toEqual({ nave: 2 * step() })
    p.send(3, { type: 'raiseLayer', do: 'putAllBack' })
    await go(1000)
    expect(p.answered.get(3)).toEqual([`${DID.done}; 1 raised layer came down`])
    expect(room()).toEqual({})
    p.unsubscribe()
  })

  it('answers a hundred lists busy while Settings stands, and raises nothing then or after Settings is closed', async () => {
    const p = await page()
    useUI.getState().openDialog('settings')
    for (let request = 1; request <= 100; request++) p.send(request, { type: 'raiseLayer', do: request % 3 === 0 ? 'putAllBack' : request % 2 ? 'raise' : 'letDown', ...(request % 3 === 0 ? {} : { layer: 'belfry' }) })
    await go(1)
    expect([...p.answered.values()].filter(([did]) => did === BUSY_IN_A_DIALOG)).toHaveLength(100)
    expect(BUSY_IN_A_DIALOG).toBe(WINDOW_STANDS_SAID)
    expect(p.counted.changes).toBe(0)
    await go(2000)
    useUI.getState().openDialog(null)
    await vi.runAllTimersAsync()
    await go(60_000)
    expect(p.counted.changes).toBe(0)
    expect(room()).toEqual({})
    expect(p.answered.size).toBe(100)
    p.unsubscribe()
  })

  it('drops one that arrives while a layer is dragged by its name: the room is what the drag laid, then and after', async () => {
    const p = await page()
    useUI.getState().setGesture('layerRaise')
    useDoc.getState().setLayerGap('belfry', 75)
    p.raise(1, 'nave')
    p.send(2, { type: 'raiseLayer', do: 'putAllBack' })
    await go(1)
    expect([p.answered.get(1), p.answered.get(2)]).toEqual([[`${DID.busy}. ${handBusySaid('turning the view')}`], [`${DID.busy}. ${handBusySaid('turning the view')}`]])
    useUI.getState().setGesture(null)
    await go(30_000)
    expect(room()).toEqual({ belfry: 75 })
    p.unsubscribe()
  })

  it('drops one that arrives while a name is typed on a shape, and does nothing when the name is entered', async () => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: 'bell' } })
    p.raise(1, 'nave')
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('typing')}`])
    useUI.setState({ editing: null })
    await go(30_000)
    expect([room(), p.counted.changes]).toEqual([{}, 0])
    p.unsubscribe()
  })

  it('drops whole a list that holds a change of the view beside its raise while a window stands: the view is not changed later either', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'factory', view: 'story' }, { type: 'raiseLayer', do: 'raise', layer: 'nave' })
    await go(1)
    expect(p.answered.get(1)).toEqual([BUSY_IN_A_DIALOG, BUSY_IN_A_DIALOG])
    useUI.getState().openDialog(null)
    await go(30_000)
    expect([useUI.getState().factoryView, room(), p.counted.changes]).toEqual(['build', {}, 0])
    p.unsubscribe()
  })

  it('asks the hand again as it obeys: a raise behind a change of the view in its own list is dropped where a window came to stand', async () => {
    const p = await page()
    p.send(1, { type: 'toast', message: 'Ring' }, { type: 'raiseLayer', do: 'raise', layer: 'nave' })
    useUI.getState().openDialog('settings')
    await go(1000)
    expect(p.answered.get(1)?.[1]).toBe(BUSY_IN_A_DIALOG)
    useUI.getState().openDialog(null)
    await go(30_000)
    expect(room()).toEqual({})
    p.unsubscribe()
  })
})

describe('a list that arrives behind an earlier list that is in work', () => {
  it('has a word of its own, which is not the word of a busy hand', () => {
    expect(DID.behind).toBe('dropped: an earlier request was in work')
    expect(DID.behind.startsWith(DID.busy)).toBe(false)
    expect(BEHIND_EARLIER_SAID).toBe(`${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`)
    expect(EARLIER_IN_WORK_SAID).toBe(`${DID.behind}. A window is opened at once or not at all: nothing was changed. Try again.`)
    expect([BEHIND_EARLIER_SAID.length, EARLIER_IN_WORK_SAID.length]).toEqual([116, 114])
  })

  it('is said to whoever asked as the reason and what follows it, never as done', () => {
    expect(droppedSaid({ did: [BEHIND_EARLIER_SAID] })).toBe('An earlier request was in work. This request is done at once or not at all: nothing was changed. Try again.')
    expect(droppedSaid({ did: [EARLIER_IN_WORK_SAID] })).toBe('An earlier request was in work. A window is opened at once or not at all: nothing was changed. Try again.')
    expect(droppedSaid({ did: [`${DID.busy}. ${handBusySaid('dragging')}`] })).toBe(handBusySaid('dragging'))
  })

  it.each<[string, object, string]>([
    ['a raise', { type: 'raiseLayer', do: 'raise', layer: 'nave' }, BEHIND_EARLIER_SAID],
    ['a putAllBack', { type: 'raiseLayer', do: 'putAllBack' }, BEHIND_EARLIER_SAID],
    ['a speed', { type: 'playback', do: 'speed', speed: 4 }, BEHIND_EARLIER_SAID],
    ['an open', { type: 'open', what: 'shortcuts' }, EARLIER_IN_WORK_SAID],
  ])('%s is dropped with the new word, the hand being free, and the earlier list is done', async (_name, action, said) => {
    const p = await page()
    p.send(1, { type: 'factory', view: 'story' })
    p.send(2, action)
    await go(1)
    expect(p.answered.get(2)).toEqual([said])
    expect(said.startsWith(DID.busy)).toBe(false)
    await go(30_000)
    expect([useUI.getState().factoryView, room(), useRun.getState().speed, useUI.getState().dialog]).toEqual(['story', {}, 1, null])
    p.unsubscribe()
  })

  it('does not hold the page: a raise alone, after the earlier list is done, is taken', async () => {
    const p = await page()
    p.send(1, { type: 'factory', view: 'story' })
    p.raise(2, 'belfry')
    await go(30_000)
    p.raise(3, 'belfry')
    await go(1000)
    expect(p.answered.get(3)).toEqual([`${DID.done}; Belfry raised ${Math.round(step())}`])
    p.unsubscribe()
  })
})

describe('a list of the view that holds no such action', () => {
  it('waits for the hand as before', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'focusLayers', hide: ['belfry'] })
    await go(1000)
    expect(p.answered.has(1)).toBe(false)
    useUI.getState().openDialog(null)
    await go(5000)
    expect(useUI.getState().asideLayerIds).toEqual(['belfry'])
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
    p.unsubscribe()
  })

  it('a speed is still set at once on a free page', async () => {
    const p = await page()
    p.send(1, { type: 'playback', do: 'speed', speed: 4 })
    await go(1000)
    expect(p.answered.get(1)).toEqual([SPEED_SAID.now(4)])
    p.unsubscribe()
  })
})
