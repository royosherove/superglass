// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The rule that lays a loop by hand, as it is: a row makes one asking of it throw.
vi.mock('../../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../../geometry/homeLoopLayout')>()
  return { ...real, homeLoopByHand: vi.fn(real.homeLoopByHand) }
})
/** The stand-in camera of the rows of the drag (homeLoopMakesRoom.test.ts): a pointer at client (x, y) is over the layer-plane point (x, z = y). */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))
vi.mock('../../../samples', async () => (await import('../../../persistence/testing/app')).fakeSamplesModule())

import { homeLoopByHand } from '../../../geometry/homeLoopLayout'
import { createDocument, createNode } from '../../../model/defaults'
import { homeLoopsOf } from '../../../model/homeLoop'
import type { ArchDocument } from '../../../model/types'
import { AUTOSAVE_DELAY_MS } from '../../../persistence/autosave'
import { initPersistence, shutdownPersistence } from '../../../persistence/index'
import { autosaved, showPage, visit } from '../../../persistence/testing/app'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../../remote/sync'
import { workspace } from '../../../remote/testkit'
import { keptNow, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { REST_MS } from '../roomGlide'
import { useVisuals } from '../visuals'
import { createHomeLoopGesture } from './homeLoop'

const MOD: Mods = { shift: false, alt: false, mod: true }
const at = (x: number, y: number): PointerSample => ({ clientX: x, clientY: y, mods: MOD })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })
/** The east dot of Client and the middle of Route. */
const DOT = [94, 0] as const
const ON_ROUTE = [560, 0] as const
const store = () => useDoc.getState()

/** Client with Route 560 to its east, and Store over the middle of the way out of a loop between them. */
function drawing(): ArchDocument {
  const doc = createDocument('Checkout')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  for (const input of [
    { id: 'a', x: 0, z: 0, label: 'Client' },
    { id: 'b', x: 560, z: 0, label: 'Route' },
    { id: 'c', x: 280, z: -120, label: 'Store' },
  ]) doc.nodes[input.id] = createNode({ ...input, layerId: 'base' })
  return doc
}
function stageOf2D(): void {
  useUI.setState({ tool: 'select', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null, activeLayerId: 'base', focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, editing: null, gesture: null, toasts: [], dialog: null })
  useVisuals.setState({ homeLoopDraft: null })
}

/** The frames that the glide asked for, run by hand until it has landed. */
const frames = new Map<number, FrameRequestCallback>()
let clock = 0
let asked = 0
function land(): void {
  for (let count = 0; frames.size > 0 && count < 100; count++) {
    clock += 16
    const due = [...frames.values()]
    frames.clear()
    for (const run of due) run(clock)
  }
}

const ERRORS = ['the command that lays the loop', 'a listener of the document, as the loop is laid', 'a listener of the ghost, as the release ends it', 'the rule, once the shapes are on their way'] as const
type Thrower = (typeof ERRORS)[number]

/**
 * A drag out of Client onto Route with the key held, rested there, that meets an error: three of them at the
 * release with the shapes aside, the fourth as the rest ends. As the controller does of a step that throws, the
 * drag is cancelled.
 */
function dragThatBreaks(thrower: Thrower): void {
  const [byCommand, byDocument, byGhost, byRule] = ERRORS.map((name) => name === thrower)
  const before = store().doc
  const asIs = vi.mocked(homeLoopByHand).getMockImplementation()!
  let [releasing, thrown] = [false, false]
  const breakOnce = (now: boolean): void => {
    if (thrown || !now) return
    thrown = true
    throw new Error('it broke')
  }
  vi.mocked(homeLoopByHand).mockImplementation((...asking) => {
    breakOnce(byRule ? frames.size > 0 : byCommand && releasing)
    return asIs(...asking)
  })
  const stops = [
    useDoc.subscribe(({ doc }) => breakOnce(byDocument && homeLoopsOf(doc).length > 0)),
    useVisuals.subscribe((now, was) => breakOnce(byGhost && releasing && was.homeLoopDraft !== null && now.homeLoopDraft === null)),
  ]
  window.dispatchEvent(new PointerEvent('pointerdown', { buttons: 1, button: 0, pointerId: 1, isPrimary: true }))
  const gesture = createHomeLoopGesture(press(...DOT), { nodeId: 'a', side: 'e' })
  let error: unknown = null
  try {
    gesture.move(at(...ON_ROUTE))
    vi.advanceTimersByTime(REST_MS)
    land()
    if (!byRule) expect(store().doc.nodes.c.position).not.toEqual(before.nodes.c.position)
    releasing = true
    gesture.release(at(...ON_ROUTE))
  } catch (caught) {
    error = caught
    gesture.cancel()
  } finally {
    vi.mocked(homeLoopByHand).mockImplementation(asIs)
    for (const stop of stops) stop()
  }
  useUI.getState().setGesture(null)
  window.dispatchEvent(new PointerEvent('pointerup', { buttons: 0, button: 0, pointerId: 1, isPrimary: true }))
  expect(error).toEqual(new Error('it broke'))
  expect(thrown).toBe(true)
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  visit()
  frames.clear()
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => (frames.set(++asked, run), asked))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void frames.delete(id))
})

afterEach(() => {
  store().cancel()
  shutdownPersistence()
  disconnectFromWorkspace()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  showPage()
})

describe('after a drag of a loop that ended in an error, with shapes aside or on their way', () => {
  it.each(ERRORS)('%s: the next edit is kept in the browser, with every shape where it was, and Undo takes it back', (thrower) => {
    initPersistence()
    store().setDocument(drawing())
    stageOf2D()
    store().updateNode('b', { label: 'Routes' })
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    const before = store().doc

    dragThatBreaks(thrower)
    expect([store().inGesture(), store().doc === before, keptNow().doc === before]).toEqual([false, true, true])
    store().updateNode('a', { label: 'Client one' })
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    const kept = autosaved()
    expect(kept?.nodes.a.label).toBe('Client one')
    expect(kept?.nodes.c.position).toEqual(before.nodes.c.position)
    expect(homeLoopsOf(kept!)).toEqual([])

    store().undo()
    expect(store().doc).toBe(before)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    expect(autosaved()?.nodes.a.label).toBe('Client')
  })

  it.each(ERRORS)('%s: the next edit is sent to the file of the workspace, with every shape where it was', async (thrower) => {
    const server = workspace({ checkout: drawing() })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    stageOf2D()
    await vi.advanceTimersByTimeAsync(10_000)
    const before = store().doc
    expect(server.written).toEqual([])

    dragThatBreaks(thrower)
    expect([store().inGesture(), store().doc === before, keptNow().doc === before]).toEqual([false, true, true])
    store().updateNode('a', { label: 'Client one' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.written).toEqual(['checkout'])
    const sent = server.holds('checkout')
    expect(sent?.nodes.a.label).toBe('Client one')
    expect(sent?.nodes.c.position).toEqual(before.nodes.c.position)
    expect(homeLoopsOf(sent!)).toEqual([])
  })
})
