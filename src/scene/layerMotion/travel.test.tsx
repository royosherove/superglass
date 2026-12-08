// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { mountOnStage } from '../layerCarry/testing'
import type { TestStage } from '../layerCarry/testing'
import { LayerSheets } from '../LayerSheets'
import { NodeMesh } from '../nodes/NodeMesh'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { layerMotionActive, TRAVEL_MS } from './motion'

/**
 * A shape that is sent to another layer, on the stage: the real sheets' component (it follows the acts, and its
 * frame callback is the one place that asks for frames while a shape travels) and one real shape, on a stage
 * with no graphics card behind it that draws a frame when the test says and counts the frames the scene asked
 * for. Three layers 240 apart, bottom to top Base (the ground), Mid and Top; the shape `a` stands on Mid. The
 * wall's clock, which a travel goes by, is the test's own.
 */

let stage: TestStage
let clock: number

/** The height the shape is drawn at. */
const drawn = (): number => stage.named('node:a')[0].position.y

/** One act: the shape is sent to that layer, and the act is over. */
const send = (layerId: ID): Promise<void> =>
  act(async () => {
    useDoc.getState().moveNodesToLayer(['a'], layerId)
    await actIsOver()
  })

/** Draws one frame at this moment of the wall's clock; answers how many frames the scene asked for in it. */
function frameAt(now: number): number {
  clock = now
  const before = stage.framesAsked()
  stage.frame()
  return stage.framesAsked() - before
}

beforeEach(() => {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const doc = createDocument('Travel')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  // The sheets themselves are not this test's: with none drawn, nothing but a travel asks for a frame.
  doc.settings = { ...doc.settings, layerSpacing: 240, showLayerPlanes: false, showGrid: false }
  doc.nodes.a = createNode({ id: 'a', layerId: 'mid', label: '' })
  // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on every layer.
  for (const layer of doc.layers) doc.nodes[`stays-${layer.id}`] = createNode({ id: `stays-${layer.id}`, layerId: layer.id, label: '' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '3d', exporting: false, presenting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setActiveLayer('mid')
  stage = mountOnStage(
    <>
      <LayerSheets />
      <NodeMesh id="a" />
    </>,
  )
  // The first frames of a stage settle what was just mounted.
  for (let i = 0; i < 3; i++) stage.frame()
})

afterEach(() => {
  stage.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useUI.setState({ exporting: false })
})

describe('a shape that is sent to another layer, on the stage', () => {
  it('asks for no frame at rest', () => {
    expect(frameAt(1000)).toBe(0)
    expect(frameAt(2000)).toBe(0)
    expect(layerMotionActive()).toBe(false)
    expect(drawn()).toBe(240)
  })

  it('is drawn where it stood in the first frame after the act, on its way in the frames between, and at the document\'s height from the end on', async () => {
    await send('top')
    expect(useDoc.getState().doc.nodes.a.layerId).toBe('top')
    frameAt(1000)
    expect(drawn()).toBe(240)
    frameAt(1000 + TRAVEL_MS / 2)
    expect(drawn()).toBeCloseTo(360, 6)
    frameAt(1000 + TRAVEL_MS)
    expect(drawn()).toBe(480)
  })

  it('is drawn where it stood in the first frame after the act however late that frame comes, and takes its whole time from there', async () => {
    await send('top')
    // The app's own work for a key: the stage draws nothing for 120 ms.
    frameAt(1120)
    expect(drawn()).toBe(240)
    frameAt(1136)
    expect(drawn()).toBeLessThan(241)
    frameAt(1120 + TRAVEL_MS / 2)
    expect(drawn()).toBeCloseTo(360, 6)
    frameAt(1120 + TRAVEL_MS)
    expect(drawn()).toBe(480)
  })

  it('asks for one frame in every frame while the shape travels, for one more when it has landed, and for none after', async () => {
    await send('top')
    expect(layerMotionActive()).toBe(true)
    expect(frameAt(1000)).toBe(1)
    expect(frameAt(1100)).toBe(1)
    expect(frameAt(1339)).toBe(1)
    // The clock alone ends nothing: no frame has drawn the shape at rest.
    clock = 1341
    expect(layerMotionActive()).toBe(true)
    // The frame that first finds nothing on its way asks for the frame at rest (and so does the stage itself,
    // for the same frame, when the travel's mark is taken off it).
    expect(frameAt(1341)).toBeGreaterThanOrEqual(1)
    expect(layerMotionActive()).toBe(true)
    expect(frameAt(1342)).toBe(0)
    expect(layerMotionActive()).toBe(false)
    expect(drawn()).toBe(480)
    expect(frameAt(1400)).toBe(0)
  })

  it('goes on from where it is drawn when a second act comes: down two layers without a halt', async () => {
    await send('top')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1000 + TRAVEL_MS)
    clock = 2000
    await send('mid')
    frameAt(2000)
    frameAt(2170)
    const half = drawn()
    expect(half).toBeCloseTo(360, 6)
    await send('base')
    // The frame after the second act comes late, as it does while the app works on a key: no part of the way is leapt.
    frameAt(2250)
    expect(drawn()).toBeCloseTo(half, 6)
    // At speed: in the 16 ms after the second act it covers more than it does in the first 16 ms of a course from rest.
    frameAt(2266)
    expect(drawn()).toBeLessThan(half - 8)
    frameAt(2250 + TRAVEL_MS)
    expect(drawn()).toBe(0)
  })

  it("goes on from where the wall's clock has it when the app works on the second act before it tells of it: the first frame after the act never draws the picture before it again", async () => {
    await send('top')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1000 + TRAVEL_MS)
    clock = 2000
    await send('mid')
    frameAt(2000)
    frameAt(2170)
    const half = drawn()
    // The second key: the app works on it for 90 ms and draws nothing, and only then is the act told.
    clock = 2260
    await send('base')
    frameAt(2266)
    const further = drawn()
    expect(further).toBeLessThan(half - 60)
    frameAt(2282)
    expect(drawn()).toBeLessThan(further)
    frameAt(2266 + TRAVEL_MS)
    expect(drawn()).toBe(0)
  })

  it('travels back for Undo', async () => {
    await send('top')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1000 + TRAVEL_MS)
    expect(layerMotionActive()).toBe(false)
    await act(async () => {
      useDoc.getState().undo()
      await actIsOver()
    })
    frameAt(1100 + TRAVEL_MS)
    expect(useDoc.getState().doc.nodes.a.layerId).toBe('mid')
    expect(drawn()).toBeGreaterThan(240)
    expect(layerMotionActive()).toBe(true)
  })

  it('is at its end place in the first frame for a person who asked for less motion, and asks for no frame', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    await send('top')
    expect(layerMotionActive()).toBe(false)
    frameAt(1000)
    expect(drawn()).toBe(480)
    expect(frameAt(1001)).toBe(0)
  })

  it('is at its end place in the frame a capture draws, though it began in the middle of the travel', async () => {
    await send('top')
    frameAt(1100)
    expect(drawn()).toBeLessThan(480)
    act(() => useUI.setState({ exporting: true }))
    frameAt(1101)
    expect(drawn()).toBe(480)
    expect(layerMotionActive()).toBe(false)
  })

  it('travels though it was the last shape of its layer, which goes in the same change: up to the sheet above as it stood, then down with it as the stack closes', async () => {
    await act(async () => {
      useDoc.getState().removeItems(['stays-mid'], [])
      await actIsOver()
    })
    await send('top')
    expect(useDoc.getState().doc.layers.map((layer) => layer.id)).toEqual(['base', 'top'])
    frameAt(1000)
    expect(drawn()).toBe(240)
    frameAt(1000 + TRAVEL_MS / 2)
    expect(drawn()).toBeCloseTo(360, 6)
    frameAt(1000 + TRAVEL_MS)
    expect(drawn()).toBe(480)
    frameAt(1000 + TRAVEL_MS * 1.5)
    expect(drawn()).toBeCloseTo(360, 6)
    frameAt(1000 + TRAVEL_MS * 2)
    expect(drawn()).toBe(240)
    frameAt(1000 + TRAVEL_MS * 2)
    expect(layerMotionActive()).toBe(false)
  })
})
