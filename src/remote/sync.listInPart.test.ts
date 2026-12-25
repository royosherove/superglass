// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { raiseStep } from '../commands/defs/layerRaise'
import { factoryDoc } from '../factory/engine/testkit'
import { createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { handBusySaid } from './hand'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * A list that never waits is judged whole as it arrives, and each of its actions is judged again as it is
 * done: so a list that was taken can be done in part, and a list for another diagram is done there, after
 * the page went there. The page of the API says both (./neverWaitsPage.test.ts holds its words). Counts of
 * changes over the made clock of the runner, and no time measured.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const room = (): Record<string, number> => ({ ...useDoc.getState().layerGaps() })
const step = (): number => raiseStep(useDoc.getState().doc.settings.layerSpacing)

/** A windmill of three layers, bottom to top: Millstones, Gears and Cap. Its grain bin holds a hopper of two layers: Chute and Funnel. */
function windmill(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'bin', label: 'Grain bin' }, { id: 'sack', label: 'Flour sack' }],
    [{ id: 'binToSack', from: 'bin', to: 'sack' }],
    { hopper: { shapes: [{ id: 'sieve', label: 'Sieve' }], connectors: [] } },
  )
  doc.layers[0] = { ...doc.layers[0], id: 'stones', name: 'Millstones' }
  doc.groundLayerId = 'stones'
  for (const shape of Object.values(doc.nodes)) shape.layerId = 'stones'
  doc.nodes.bin.explodesTo = 'hopper'
  doc.layers.push(createLayer('Gears', 1, 'gears'), createLayer('Cap', 2, 'cap'))
  const hopper = doc.diagrams?.hopper
  if (hopper) {
    hopper.layers[0] = { ...hopper.layers[0], name: 'Chute' }
    hopper.layers.push(createLayer('Funnel', 1, 'funnel'))
  }
  return doc
}

/** A page that follows the windmill in the 3D view: what it answered to each numbered request, and how often the room under its layers changed. */
async function page() {
  workspace({ mill: windmill() })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('mill')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null, viewMode: '3d' })
  const counted = { changes: 0 }
  let was = JSON.stringify(room())
  const unsubscribe = useDoc.subscribe(() => {
    const now = JSON.stringify(room())
    if (now !== was) counted.changes++
    was = now
  })
  /** Hands the listener a list as the server sends it, for the main diagram or for the one that is named. */
  const send = (request: number, diagram: string | null, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram, request, actions })
  return { answered, counted, unsubscribe, send }
}

const raise = (layer: string): object => ({ type: 'raiseLayer', do: 'raise', layer })
const TYPING = `${DID.busy}. ${handBusySaid('typing')}`

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null, asideLayerIds: [] })
})
afterEach(() => {
  disconnectFromWorkspace()
  useUI.setState({ dialog: null, editing: null, toasts: [], gesture: null })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list of actions that never wait, taken on a free page', () => {
  it('is done in part where the hand turns busy after its first action: one done, four dropped, nothing later', async () => {
    const p = await page()
    // The person begins to type the moment the first raise is laid.
    const typed = useDoc.subscribe(() => useUI.setState({ editing: { type: 'node', id: 'sack' } }))
    p.send(1, null, raise('gears'), raise('gears'), raise('cap'), raise('gears'), raise('cap'))
    await go(1000)
    typed()
    expect(p.answered.get(1)).toEqual([`${DID.done}; Gears raised ${Math.round(step())}`, TYPING, TYPING, TYPING, TYPING])
    expect([room(), p.counted.changes]).toEqual([{ gears: step() }, 1])
    useUI.setState({ editing: null })
    await go(40_000)
    expect([room(), p.counted.changes]).toEqual([{ gears: step() }, 1])
    p.unsubscribe()
  })

  it('is done whole where the hand stays free', async () => {
    const p = await page()
    p.send(1, null, raise('gears'), raise('gears'), raise('cap'))
    await go(1000)
    expect(p.answered.get(1)?.map((did) => did.startsWith(DID.done))).toEqual([true, true, true])
    expect(p.counted.changes).toBe(3)
    p.unsubscribe()
  })
})

describe('a list that never waits and whose event names another diagram', () => {
  it('goes to that diagram first and is done there', async () => {
    const p = await page()
    p.send(1, 'hopper', raise('funnel'))
    await go(1)
    expect([p.answered.get(1), useDoc.getState().doc.openDiagramId ?? null]).toEqual([undefined, null])
    await go(5000)
    expect(useDoc.getState().doc.openDiagramId).toBe('hopper')
    expect(p.answered.get(1)).toEqual([`${DID.done}; Funnel raised ${Math.round(step())}`])
    expect(p.counted.changes).toBe(1)
    p.unsubscribe()
  })

  it('is dropped there where a window came to stand on the way, then and later', async () => {
    const p = await page()
    p.send(1, 'hopper', raise('funnel'))
    await go(200)
    useUI.getState().openDialog('settings')
    await go(5000)
    expect(useDoc.getState().doc.openDiagramId).toBe('hopper')
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID])
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([room(), p.counted.changes]).toEqual([{}, 0])
    p.unsubscribe()
  })
})
