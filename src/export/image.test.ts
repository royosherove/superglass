import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stillPicture } from '../factory/stage'
import { workStill } from '../factory/workShown'
import { getRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { contentBounds } from '../model/geometry'
import { loopSignAt } from '../scene/edges/loopSignPlace'
import { sayNamesOnPlates } from '../scene/names'
import { boxCorners } from '../scene/stage/bounds'
import { useUI } from '../store/uiStore'
import { beginCapture, framedPoints } from './capture'
import { captureImage, layerNamesInPicture, namesInPicture } from './image'

/*
 * A single picture says to the stage that it is ONE picture, for as long as it is taken (ai-factory-toc.md,
 * T2.7: the signs "in every PNG, JPEG and WebP at their fullest"). What the stage does
 * with it is its own test (src/factory/stage.signs.test.ts: every sign's beat is 1 while it is set). Here: when
 * the exporter says it and takes it back. The capture itself stands in: there is no canvas in a test.
 */
const order = vi.hoisted(() => ({ calls: [] as string[] }))

vi.mock('../factory/stage', async (original) => ({
  ...(await original<typeof import('../factory/stage')>()),
  stillPicture: vi.fn((on: boolean) => {
    order.calls.push(`still ${on}`)
  }),
}))
vi.mock('../factory/workShown', async (original) => ({ ...(await original<typeof import('../factory/workShown')>()), workStill: vi.fn() }))
vi.mock('./download', async (original) => ({ ...(await original<typeof import('./download')>()), blobToDataUrl: vi.fn(async () => 'data:image/png;base64,AA==') }))
vi.mock('./capture', async (original) => ({
  ...(await original<typeof import('./capture')>()),
  withCaptureLock: <T>(work: () => Promise<T>): Promise<T> => work(),
  whenDiagramIsSteady: vi.fn(async () => {
    order.calls.push('steady')
  }),
  stageSize: vi.fn(() => ({ width: 800, height: 600 })),
  maxTextureSize: vi.fn(() => 8192),
  beginCapture: vi.fn(async (request: { width: number; height: number }) => {
    order.calls.push('begin')
    return {
      width: request.width,
      height: request.height,
      canvas: {
        toBlob: (done: (blob: Blob | null) => void, type: string) => {
          order.calls.push('read')
          done(new Blob(['picture'], { type }))
        },
      },
      render: () => {
        order.calls.push('draw')
      },
      end: () => {
        order.calls.push('end')
      },
    }
  }),
}))

describe('the names of the layers in a single picture', () => {
  it('keep off the shapes and the lines: its capture is told so', async () => {
    await captureImage({ framing: 'whole' })
    expect(vi.mocked(beginCapture).mock.lastCall![0]).toMatchObject({ framing: 'whole', namesAside: true })
  })
})

describe('the names of the layers in a single picture, as they are told', () => {
  it('are those of its own last frame, and none of the picture before', async () => {
    await captureImage({ framing: 'fit' })
    const { hearsLayerNames } = vi.mocked(beginCapture).mock.lastCall![0]
    hearsLayerNames?.([{ id: 'yard', high: 9 }])
    hearsLayerNames?.([{ id: 'yard', high: 6 }])
    expect(layerNamesInPicture()).toEqual([{ id: 'yard', high: 6 }])
    await captureImage({ framing: 'view' })
    expect(layerNamesInPicture()).toEqual([])
  })
})

describe('the names of a single picture', () => {
  it('are told as high as the file has them, each with whether a plate shows it', async () => {
    const takeBack = sayNamesOnPlates(() => null, () => [{ id: 'oven', high: 11, onPlate: true }, { id: 'shop', high: 30, onPlate: false }])
    await captureImage({ width: 400, height: 300 })
    expect(namesInPicture()).toEqual([{ id: 'oven', high: 5.5, onPlate: true }, { id: 'shop', high: 15, onPlate: false }])
    // A frame of another shape has the stage in it whole.
    await captureImage({ width: 1600, height: 600 })
    expect(namesInPicture()?.[0].high).toBe(11)
    takeBack()
    await captureImage({ width: 400, height: 300 })
    expect(namesInPicture()).toEqual([])
  })
})

describe('a single picture says that it is one picture (ai-factory-toc.md, T2.7)', () => {
  beforeEach(() => {
    useUI.getState().setAppMode('factory')
    vi.clearAllMocks()
    order.calls.length = 0
  })

  it('says it before the first drawing and takes it back once the picture is taken and the stage is put back', async () => {
    const picture = await captureImage({ format: 'png', scale: 1 })
    expect(picture).toMatchObject({ width: 800, height: 600 })
    expect(picture.blob.type).toBe('image/png')
    // The stage settles as itself first: nothing of the live stage is changed while the picture waits its turn.
    expect(order.calls).toEqual(['steady', 'still true', 'begin', 'draw', 'read', 'end', 'still false'])
    expect(vi.mocked(stillPicture).mock.calls).toEqual([[true], [false]])
  })

  it('says it for every format of a single picture, and with the run left out', async () => {
    for (const format of ['png', 'jpeg', 'webp'] as const) {
      order.calls.length = 0
      await captureImage({ format, run: false })
      expect(order.calls, format).toEqual(['steady', 'still true', 'begin', 'draw', 'read', 'end', 'still false'])
    }
  })

  it('takes it back when the capture cannot begin, and when the picture cannot be drawn', async () => {
    vi.mocked(beginCapture).mockRejectedValueOnce(new Error('The graphics card is busy.'))
    await expect(captureImage()).rejects.toThrow('The graphics card is busy.')
    expect(order.calls).toEqual(['steady', 'still true', 'still false'])

    order.calls.length = 0
    vi.mocked(beginCapture).mockResolvedValueOnce({
      width: 8,
      height: 8,
      canvas: {} as HTMLCanvasElement,
      render: () => {
        throw new Error('The graphics card ran out of memory.')
      },
      end: () => {
        order.calls.push('end')
      },
    })
    await expect(captureImage()).rejects.toThrow('The graphics card ran out of memory.')
    expect(order.calls).toEqual(['steady', 'still true', 'end', 'still false'])
  })

  it('says nothing to the stage in Basic, which draws no sign; the ring of a shape that holds a dot is told alone, before the first drawing, and that the picture is taken', async () => {
    useUI.getState().setAppMode('basic')
    try {
      await captureImage({ format: 'png' })
      // Taking it back is always safe: the stage's switch does nothing when it is not set.
      expect(order.calls).toEqual(['steady', 'begin', 'draw', 'read', 'end', 'still false'])
      expect(vi.mocked(stillPicture).mock.calls).toEqual([[false]])
      expect(vi.mocked(workStill).mock.calls).toEqual([[true], [false]])
    } finally {
      useUI.getState().setAppMode('factory')
    }
  })

  it('does not say it while the stage is not ready: nothing is begun', async () => {
    const { stageSize } = await import('./capture')
    vi.mocked(stageSize).mockReturnValueOnce(null)
    await expect(captureImage()).rejects.toThrow('The stage is not ready yet. Try again in a moment.')
    expect(order.calls).toEqual(['steady'])
  })
})

describe('the frame of a picture of chosen shapes alone', () => {
  it('counts each shape by its own corners: no point of it stands where no shape does, as a corner of the one box of them all would', () => {
    const doc = createDocument('Two layers')
    const ground = doc.layers[0].id
    doc.layers.push({ ...doc.layers[0], id: 'above', name: 'Above' })
    doc.nodes.low = createNode({ id: 'low', layerId: ground, label: 'Low', x: -200, z: 0 })
    doc.nodes.high = createNode({ id: 'high', layerId: 'above', label: 'High', x: 200, z: 0 })
    const chosen = new Set(['low', 'high'])
    const top = (points: Array<{ x: number; y: number }>, side: (x: number) => boolean) => Math.max(...points.filter((point) => side(point.x)).map((point) => point.y))
    const points = framedPoints(doc, false, new Set(), chosen)
    // Over the low shape nothing reaches as high as the high shape: the low shape ends at its own top.
    expect(top(points, (x) => x < 0)).toBeLessThan(top(points, (x) => x > 0))
    // Point for point, the eight corners of each chosen shape's own box and nothing else.
    const own = ['low', 'high'].flatMap((id) => boxCorners(contentBounds(doc, [id])))
    expect(points.map((point) => point.toArray())).toEqual(own.map((corner) => [corner.x, corner.y, corner.z]))
  })
})

describe('a picture of a drawing with a loop', () => {
  it('is framed on the loop too: the place of the loop’s sign lies inside what a fitted picture holds, and every number of it is one', () => {
    const doc = createDocument('A loop')
    doc.nodes.tests = createNode({ id: 'tests', layerId: doc.layers[0].id, label: 'Tests' })
    doc.edges.round = { ...createEdge({ id: 'round', source: 'tests', target: 'tests' }), logic: 'while' }
    const points = framedPoints(doc, false)
    expect(points.every((point) => point.toArray().every(Number.isFinite))).toBe(true)
    const sign = loopSignAt(getRoutes(doc).get('round')?.samples ?? [], doc.nodes.tests.position)
    // The loop rounds the corner outside its shape: without its bends the frame would end at the shape's edge.
    expect(sign?.x).toBeGreaterThan(doc.nodes.tests.size.width / 2)
    expect(Math.max(...points.map((point) => point.x))).toBeGreaterThanOrEqual(sign?.x ?? Infinity)
    expect(Math.min(...points.map((point) => point.z))).toBeLessThanOrEqual(sign?.z ?? -Infinity)
  })
})
