import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { landedInView } from './landing'
import type { StageSeen } from './landing'

/** A stage of 1000 x 600 px that draws a unit of the ground as a pixel, the diagram's origin at `origin`, and a unit of height as a pixel up the page. */
const stageAt = (origin: { x: number; y: number }, corners: StageSeen['corners'] = [], free: StageSeen['free'] = null): StageSeen => ({
  width: 1000,
  height: 600,
  free,
  corners,
  draws: (point: Vec3) => ({ x: origin.x + point.x, y: origin.y + point.z - point.y }),
})

describe('whether a shape that was sent landed in view', () => {
  let doc: ArchDocument
  /** The body of the one shape: 100 wide and deep about the origin, 40 tall, on the ground. */
  const size = { width: 100, depth: 100, height: 40 }

  beforeEach(() => {
    useDoc.getState().newDocument('landing')
    useDoc.getState().addNode({ id: 'a', layerId: useDoc.getState().doc.layers[0].id, x: 0, z: 0, size })
    doc = useDoc.getState().doc
  })

  it('is so where every corner of its body is on the stage, however near the top: no strip under the top is kept free', () => {
    // The body's box on the page: 50 px each way across, from 90 px over the origin (its top's far edge) to 50 under it.
    expect(landedInView(doc, ['a'], stageAt({ x: 500, y: 300 }))).toBe(true)
    expect(landedInView(doc, ['a'], stageAt({ x: 500, y: 90 }))).toBe(true)
    expect(landedInView(doc, ['a'], stageAt({ x: 50, y: 550 }))).toBe(true)
  })

  it.each([
    ['the top', { x: 500, y: 89 }],
    ['the foot', { x: 500, y: 551 }],
    ['the left', { x: 49, y: 300 }],
    ['the right', { x: 951, y: 300 }],
  ])('is not where its body is cut by %s of the stage, by a pixel', (_edge, origin) => {
    expect(landedInView(doc, ['a'], stageAt(origin))).toBe(false)
  })

  it('is not where its body reaches into a corner of the stage that something stands in, and is where it only touches one', () => {
    const corner = { x: 700, y: 500, width: 300, height: 100 }
    expect(landedInView(doc, ['a'], stageAt({ x: 660, y: 460 }, [corner]))).toBe(false)
    expect(landedInView(doc, ['a'], stageAt({ x: 650, y: 460 }, [corner]))).toBe(true)
    expect(landedInView(doc, ['a'], stageAt({ x: 800, y: 450 }, [corner]))).toBe(true)
  })

  it('is not where its body is cut by an edge of the free part of the stage, by a pixel, and is where it only touches one', () => {
    // What a card along the left and a bar along the foot leave of the stage.
    const free = { x: 300, y: 0, width: 700, height: 540 }
    expect(landedInView(doc, ['a'], stageAt({ x: 350, y: 490 }, [], free))).toBe(true)
    expect(landedInView(doc, ['a'], stageAt({ x: 349, y: 490 }, [], free))).toBe(false)
    expect(landedInView(doc, ['a'], stageAt({ x: 350, y: 491 }, [], free))).toBe(false)
    expect(landedInView(doc, ['a'], stageAt({ x: 150, y: 300 }, [], free))).toBe(false)
  })

  it('is not where the stage draws a corner nowhere: behind the lens', () => {
    expect(landedInView(doc, ['a'], { ...stageAt({ x: 500, y: 300 }), draws: () => null })).toBe(false)
  })

  it('asks every shape of the send, and nothing of one the document does not have', () => {
    useDoc.getState().addNode({ id: 'far', layerId: doc.layers[0].id, x: 2000, z: 0, size })
    const both = useDoc.getState().doc
    expect(landedInView(both, ['a', 'far'], stageAt({ x: 500, y: 300 }))).toBe(false)
    expect(landedInView(both, ['a', 'gone'], stageAt({ x: 500, y: 300 }))).toBe(true)
    expect(landedInView(both, [], stageAt({ x: 500, y: 300 }))).toBe(true)
  })
})
