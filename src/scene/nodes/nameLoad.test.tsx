// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

/**
 * The bound of the names by the pen, on the stage: names are weighed as they are drawn, so no phase, no step of a
 * story and no linked diagram puts more of them on the stage than the bound lets through.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => ({
  CameraControlsImpl: class {
    static ACTION = new Proxy({}, { get: () => 1 })
    static install() {}
  },
  CameraControls: () => null,
  ...(await import('./ringLooks.testkit')).drei,
}))

import { NOTHING_WORN } from '../../factory/story/looksAt'
import { freehandSet } from '../../freehand/on'
import { createDocument, createNode } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { resetLiveChanges, startLiveChanges } from '../liveChanges'
import { NodesView } from '../NodesView'
import { PEN_TEXT } from './penText'
import { closeStage, frame, openStage, show, state } from './ringStage.testkit'

const COUNT = 200
/** A name that is so heavy by the pen that two hundred of it pass the bound, and one that weighs next to nothing. */
const HEAVY = '@'.repeat(200)
const LIGHT = 'a'

let now = 1000
let stop: () => void = () => {}

function drawing(label: string, more: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Names')
  doc.settings.shapeTheme = freehandSet()!
  doc.phases = [
    { id: 'today', name: 'Today' },
    { id: 'later', name: 'Later' },
  ]
  for (let i = 0; i < COUNT; i++) {
    const node = createNode({ id: `t${i}`, kind: 'text', layerId: doc.layers[0].id, x: (i % 20) * 900, z: Math.floor(i / 20) * 300, label })
    doc.nodes[node.id] = { ...node, ...more }
  }
  return doc
}

/** Time passes by that much, and the stage draws. */
function pass(ms: number): void {
  now += ms
  frame()
}

function stand(doc: ArchDocument): void {
  act(() => useDoc.getState().setDocument(doc))
  show(<NodesView />)
  const gl = state().gl as unknown as { getDrawingBufferSize: (into: { set: (width: number, height: number) => unknown }) => unknown }
  gl.getDrawingBufferSize = (into) => into.set(800, 600)
  stop = startLiveChanges()
  pass(2000)
  pass(16)
}

/** How many names the pen has on the stage now, and how many shapes are leaving it. */
function onStage(): { pen: number; leaving: number } {
  const found = { pen: 0, leaving: 0 }
  state().scene.traverse((item) => {
    if (item.name === PEN_TEXT) found.pen++
    if (item.name.startsWith('node-leaving:')) found.leaving++
  })
  return found
}

function hold(phase: string): void {
  act(() => useUI.getState().holdPhase({ phase, ...thereIn(useDoc.getState().doc, phase, null) }))
  pass(16)
}

function wear(label: string): void {
  act(() => wearOnStage(new Map(Object.keys(useDoc.getState().doc.nodes).map((id) => [id, { label }]))))
  pass(16)
}

function removeAll(): void {
  act(() => useDoc.getState().removeNodes(Object.keys(useDoc.getState().doc.nodes)))
  pass(16)
  pass(16)
}

beforeEach(async () => {
  await openStage()
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  useUI.setState({ viewMode: '2d' })
})

afterEach(() => {
  act(() => {
    stop()
    stop = () => {}
    resetLiveChanges()
    wearOnStage(NOTHING_WORN)
    useWorkspaceNames.setState({ names: null })
    useUI.getState().holdPhase(null)
  })
  closeStage()
  vi.restoreAllMocks()
})

it('light names are by the pen, and a phase that makes them heavy has them printed', () => {
  stand(drawing(LIGHT, { later: [{ from: 'later', label: HEAVY }] }))
  expect(onStage().pen).toBe(COUNT)
  hold('later')
  expect(onStage().pen).toBe(0)
})

it('light names are by the pen, and a step of a story that makes them heavy has them printed', () => {
  stand(drawing(LIGHT))
  expect(onStage().pen).toBe(COUNT)
  wear(HEAVY)
  expect(onStage().pen).toBe(0)
})

it('notes that are boxes from a phase on are weighed as boxes there', () => {
  stand(drawing(HEAVY, { kind: 'note', later: [{ from: 'later', kind: 'box' }] }))
  hold('later')
  expect(onStage().pen).toBe(0)
})

it('names that are heavy in the file leave printed, also where a phase had made them light', () => {
  stand(drawing(HEAVY, { later: [{ from: 'later', label: LIGHT }] }))
  hold('later')
  expect(onStage().pen).toBe(COUNT)
  removeAll()
  expect(onStage()).toEqual({ pen: 0, leaving: COUNT })
})

it('names that are heavy in the file leave printed, also where a step of a story had made them light', () => {
  stand(drawing(HEAVY))
  wear(LIGHT)
  expect(onStage().pen).toBe(COUNT)
  removeAll()
  expect(onStage()).toEqual({ pen: 0, leaving: COUNT })
})

it('a shape with a link keeps the usual letters where the name of the linked diagram draws nothing', () => {
  act(() => useWorkspaceNames.setState({ names: new Map([['pay', String.fromCharCode(0x200e)]]) }))
  stand(drawing(HEAVY, { kind: 'box', concept: 'linked-diagram', linkedDiagram: 'pay.superglass.json' }))
  expect(onStage().pen).toBe(0)
})
