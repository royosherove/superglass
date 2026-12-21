// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, CameraPose } from '../../model/types'

/**
 * The view that a block asks, on the still stage: the stage is in that mode before it is mounted, the start
 * view of the drawing is honoured where it is of that mode and passed over where it is of the other, and the
 * drawing is the same drawing whatever was asked. Each row begins on a page of its own, as a frame does.
 */

const IN_3D: CameraPose = { position: [820, 640, 760], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const FLAT: CameraPose = { position: [30, 1000, 50], target: [30, 0, 50], projection: 'orthographic', zoom: 2 }
/** Through the lens with every shape behind the eye: nothing of the drawing would show. */
const FAR_IN_3D: CameraPose = { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }
/** One frame of the stand-in stage, in milliseconds of the test's clock. */
const FRAME = 16

/** A drawing with one shape, and with a start view through this camera when one is given. */
function drawing(pose?: CameraPose): ArchDocument {
  const doc = createDocument('Loading bay')
  doc.nodes.n_dock = createNode({ id: 'n_dock', layerId: doc.layers[0].id })
  if (pose) doc.views = [{ id: 'v_first', name: 'First look', pose, start: true }]
  return doc
}

/** What a row reads of a stage after it was mounted and has framed its drawing. */
interface Mounted {
  mode: string
  /** The mode as the stage was mounted in. */
  modeAtTheMount: string
  /** How often the mode turned from the mount on. */
  turnsAfterTheMount: number
  /** The saved cameras that the stage was sent to. */
  cameras: unknown[]
  revision: number
  document: string
}

/** A fresh page puts the drawing on the still stage with the view that was asked; then its stage is mounted and frames the drawing. */
async function shown(doc: ArchDocument, asked?: '2d' | '3d'): Promise<Mounted> {
  vi.resetModules()
  const [{ holdStill }, { useUI }, { useDoc }, { bridge }] = await Promise.all([import('./holdStill'), import('../../store/uiStore'), import('../../store/docStore'), import('../../scene/bridge')])
  holdStill(doc, asked)
  const modeAtTheMount = useUI.getState().viewMode
  let turnsAfterTheMount = 0
  useUI.subscribe((now, before) => void (now.viewMode !== before.viewMode && turnsAfterTheMount++))
  const setPose = vi.fn()
  bridge.camera = { setPose } as unknown as typeof bridge.camera
  bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
  vi.advanceTimersByTime(8 * FRAME)
  const { revision, doc: held } = useDoc.getState()
  return { mode: useUI.getState().viewMode, modeAtTheMount, turnsAfterTheMount, cameras: setPose.mock.calls.map(([pose]) => pose), revision, document: JSON.stringify(held) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), FRAME))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a block that asks a view', () => {
  it('asks 3D of a drawing with no start view: the stage is mounted in 3D and frames the drawing by itself', async () => {
    expect(await shown(drawing(), '3d')).toMatchObject({ modeAtTheMount: '3d', mode: '3d', turnsAfterTheMount: 0, cameras: [] })
  })

  it('asks flat of a drawing whose start view is in 3D: the stage is mounted flat and the saved camera is not taken', async () => {
    expect(await shown(drawing(IN_3D), '2d')).toMatchObject({ modeAtTheMount: '2d', mode: '2d', turnsAfterTheMount: 0, cameras: [] })
  })

  it('asks 3D of a drawing whose start view is flat: the stage is mounted in 3D and the saved camera is not taken', async () => {
    expect(await shown(drawing(FLAT), '3d')).toMatchObject({ modeAtTheMount: '3d', mode: '3d', turnsAfterTheMount: 0, cameras: [] })
  })

  it.each<['2d' | '3d', CameraPose]>([
    ['3d', IN_3D],
    ['2d', FLAT],
  ])('asks %s, the mode of the start view: the stage is sent the camera of that view', async (asked, pose) => {
    expect(await shown(drawing(pose), asked)).toMatchObject({ modeAtTheMount: asked, mode: asked, turnsAfterTheMount: 0, cameras: [pose] })
  })

  it('asks the mode of a start view from which nothing of the drawing would show: the asked mode stands and no camera is sent', async () => {
    expect(await shown(drawing(FAR_IN_3D), '3d')).toMatchObject({ modeAtTheMount: '3d', mode: '3d', turnsAfterTheMount: 0, cameras: [] })
  })

  it.each(['2d', '3d'] as const)('asks %s and leaves the drawing as it is: the same letters at the same revision as with nothing asked', async (asked) => {
    const doc = drawing(IN_3D)
    const plain = await shown(structuredClone(doc))
    const withAView = await shown(structuredClone(doc), asked)
    expect([withAView.revision, withAView.document]).toEqual([plain.revision, plain.document])
  })
})

describe('a block that asks no view', () => {
  it('opens a drawing with a start view in the mode of that view, through its camera', async () => {
    expect(await shown(drawing(IN_3D))).toMatchObject({ modeAtTheMount: '3d', mode: '3d', turnsAfterTheMount: 0, cameras: [IN_3D] })
  })

  it('opens a drawing with no start view flat', async () => {
    expect(await shown(drawing())).toMatchObject({ modeAtTheMount: '2d', mode: '2d', turnsAfterTheMount: 0, cameras: [] })
  })

  it('puts the stage back flat where the start view shows nothing of the drawing', async () => {
    expect(await shown(drawing(FAR_IN_3D))).toMatchObject({ modeAtTheMount: '3d', mode: '2d', cameras: [] })
  })
})
