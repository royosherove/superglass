import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import type { ArchDocument } from '../model/types'
import { buildModel } from './glb'
import type { LabelPainter, MarkPicture, MarkPictures } from './glb'
import { PaintedSquare } from './testing/glbFile'

// The height of a layer as it is, with its askings counted.
vi.mock('../model/layers', async (original) => {
  const real = await original<typeof import('../model/layers')>()
  return { ...real, layerElevation: vi.fn(real.layerElevation) }
})

/* What the marks of a 3D model file cost: the drawing is asked for the height of a layer once a layer. */

const square = () => new PaintedSquare() as unknown as MarkPicture
const pictures: MarkPictures = { form: () => square(), sign: () => square() }
const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })

/** Shapes in a row on one layer, each with a state. */
function stated(count: number): ArchDocument {
  const doc = createDocument('States')
  for (let at = 0; at < count; at += 1) {
    const node = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: at * 220, z: 0, label: '' })
    doc.nodes[node.id] = { ...node, state: 'planned' }
  }
  return doc
}

/** How often a model of that many stated shapes asks the height of a layer. */
function asked(count: number): number {
  vi.mocked(layerElevation).mockClear()
  buildModel(stated(count), { base: false, sheets: false }, paint, new Map(), new Map(), pictures)
  return vi.mocked(layerElevation).mock.calls.length
}

describe('the marks of a 3D model file', () => {
  beforeEach(() => {
    vi.mocked(layerElevation).mockClear()
  })

  it('ask the height of a layer no more often for 400 shapes with states than for 4', () => {
    expect(asked(400)).toBe(asked(4))
  })
})
