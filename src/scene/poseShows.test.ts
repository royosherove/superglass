import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { contentBounds } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import type { ArchDocument, CameraPose } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { quickestOf } from '../testing/time'
import { bridge } from './bridge'
import { standInStage } from './overlay/testing/fakeStage'
import { LEAST_DRAWN, poseShowsDiagram, stageShowsFrom } from './poseShows'

// The layers' heights as they are, counted: how often one asking of the shapes' boxes asks them.
vi.mock('../model/layerRoom', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layerRoom')>()
  return { ...real, layerHeights: vi.fn(real.layerHeights) }
})

const STAGE = { width: 1280, height: 720 }

/** Two shapes 420 units apart, as a small diagram inside a shape has them: `reads` about the middle, `writes` south-east of it. */
function twoShapes(): ArchDocument {
  const doc = createDocument('Inside')
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['reads', 0, 0], ['writes', 420, 180]] as const) doc.nodes[id] = createNode({ id, layerId, x, z })
  return doc
}

/** Straight down on a point of the ground, flat, at a zoom. */
const flatOver = (x: number, z: number, zoom: number): CameraPose => ({ position: [x, 500, z], target: [x, 0, z], projection: 'orthographic', zoom })
const shows = (pose: CameraPose, doc = twoShapes()): boolean => poseShowsDiagram(pose, doc, STAGE)

beforeEach(() => {
  useUI.setState({ shownNodeIds: null })
})

describe('whether a saved view would show anything of the diagram on the stage', () => {
  it('shows it where the shapes stand in the picture, flat and through the lens', () => {
    expect(shows(flatOver(210, 90, 1))).toBe(true)
    expect(shows({ position: [210, 600, 900], target: [210, 0, 90], projection: 'perspective', zoom: 1 })).toBe(true)
  })

  it.each<[string, CameraPose]>([
    ['flat, nine million units to the side', { position: [9e6, 9e6 + 500, 9e6], target: [9e6, 9e6, 9e6], projection: 'orthographic', zoom: 1 }],
    ['flat, the picture just west of every shape', flatOver(-900, 0, 1)],
    ['flat, the picture just north of every shape', flatOver(0, -600, 1)],
    ['through the lens, with every shape behind the eye', { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }],
    ['through the lens, looking level past the shapes, which lie to the left', { position: [5000, 20, 400], target: [5000, 20, -400], projection: 'perspective', zoom: 1 }],
    ['through the lens from far to the side, the eye’s own plane cutting through a shape', { position: [5e6, 20, 10], target: [5e6, 20, -490], projection: 'perspective', zoom: 1 }],
  ])('shows nothing where no shape meets the picture: %s', (_what, pose) => {
    expect(shows(pose)).toBe(false)
  })

  it('shows nothing where the whole diagram would be a speck: the wheel’s least zoom on a small diagram, and a file’s zoom below it', () => {
    expect(shows(flatOver(210, 90, 0.02))).toBe(false)
    expect(shows(flatOver(210, 90, 0.0001))).toBe(false)
  })

  it('shows a diagram that is drawn as long as the least size, and none that is drawn shorter', () => {
    const one = createDocument('Inside')
    one.nodes.only = createNode({ id: 'only', layerId: one.layers[0].id, x: 0, z: 0, size: { width: 200, depth: 100, height: 20 } })
    const zoomFor = (pixels: number): number => pixels / 200
    expect(shows(flatOver(0, 0, zoomFor(LEAST_DRAWN + 0.5)), one)).toBe(true)
    expect(shows(flatOver(0, 0, zoomFor(LEAST_DRAWN - 0.5)), one)).toBe(false)
  })

  it.each<[string, CameraPose]>([
    ['one shape close, flat at a zoom past the most', flatOver(0, 0, 1_000_000)],
    ['a shape whose edge alone is in the picture', flatOver(-700, 0, 1)],
    ['through the lens, the camera a hair from its target', { position: [0, 5e-324, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 }],
    ['from under the ground, through the lens', { position: [0, -500, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 }],
    ['from under the ground, through a flat lens', { position: [0, -500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }],
  ])('shows it where a person may look at it so: %s', (_what, pose) => {
    expect(shows(pose)).toBe(true)
  })

  it('reckons with the shapes that are on the stage alone: one that "show only" leaves out is not in sight', () => {
    const overWrites = flatOver(2420, 180, 1)
    const far = twoShapes()
    far.nodes.writes.position.x = 2420
    expect(shows(overWrites, far)).toBe(true)
    useUI.setState({ shownNodeIds: ['reads'] })
    expect(shows(overWrites, far)).toBe(false)
  })

  it('shows any view of a diagram with no shape on the stage, and on a stage that has no size yet: there is nothing to hold it against', () => {
    const far = flatOver(9e6, 9e6, 1)
    expect(shows(far, createDocument('Empty'))).toBe(true)
    expect(poseShowsDiagram(far, twoShapes(), { width: 0, height: 0 })).toBe(true)
  })
})

describe('asked of the stage itself', () => {
  afterEach(() => {
    bridge.store = null
  })

  it('holds a view against the drawing on the stage at the stage’s own size, and shows any view while the stage has no size yet', () => {
    useDoc.getState().setDocument(twoShapes())
    const far = flatOver(9e6, 9e6, 1)
    expect(stageShowsFrom(far)).toBe(true)
    standInStage({ size: STAGE })
    expect([stageShowsFrom(far), stageShowsFrom(flatOver(210, 90, 1))]).toEqual([false, true])
  })
})

describe('what one reckoning costs on a drawing of many shapes that a file has just brought', () => {
  /** That many shapes on a square grid, as the file's reader hands a drawing on: its list of shapes is not frozen before the first edit. */
  function fromAFile(count: number): ArchDocument {
    const doc = createDocument('Many')
    const side = Math.ceil(Math.sqrt(count))
    for (let i = 0; i < count; i++) doc.nodes[`n${i}`] = createNode({ id: `n${i}`, layerId: doc.layers[0].id, x: (i % side) * 200, z: Math.floor(i / side) * 200 })
    return parseDocument(JSON.parse(serializeDocument(doc))).doc
  }
  /** A view that shows nothing, so that every shape is held against it, and one over the first shapes. */
  const FAR = flatOver(9e6, 9e6, 1)
  const NEAR = flatOver(100, 100, 1)

  it.each<[string, CameraPose, boolean]>([
    ['that shows nothing', FAR, false],
    ['that shows the first shapes', NEAR, true],
  ])('asks the layers’ heights once for a view %s, and not once a shape', (_what, pose, shown) => {
    const doc = fromAFile(60)
    const asked = vi.mocked(layerHeights)
    asked.mockClear()
    expect(shows(pose, doc)).toBe(shown)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('asks them once for the box around all the shapes too, by which the stage frames a drawing', () => {
    const doc = fromAFile(60)
    const asked = vi.mocked(layerHeights)
    asked.mockClear()
    contentBounds(doc)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('reckons 2,000 shapes in a time that does not grow with their square', () => {
    const doc = fromAFile(2000)
    expect(quickestOf(3, () => shows(FAR, doc))).toBeLessThan(100)
  })
})
