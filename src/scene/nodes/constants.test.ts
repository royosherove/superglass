import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { nodeStandingHeight } from '../../model/geometry'
import { ROOM_AIR } from '../../model/layerRoom'
import { readSankeys } from '../../model/sankey'
import { loadSample, SAMPLES } from '../../samples'
import { easeOutBack } from '../liveChanges'
import { SHEET_DROP } from '../stage/sheets/solid'
import {
  ARRIVE_FROM,
  drawnAbove,
  LEAVE_TO,
  PULSE_BUMP,
  PULSE_RISE_MOST,
  pulseBump,
  raycastIfDrawn,
  swollenScale,
} from './constants'

/** A shape's group as the scene builds it: the group answers for whether it is drawn, a mesh under it is the target. */
function shape() {
  const group = new Group()
  group.raycast = raycastIfDrawn
  const inner = new Group()
  const target = new Mesh(new BoxGeometry(10, 10, 10), new MeshBasicMaterial())
  // pick targets are never drawn themselves
  target.visible = false
  inner.add(target)
  group.add(inner)
  group.updateMatrixWorld(true)
  return { group, inner, target }
}

/** A ray straight down onto the origin, as the pointer casts one. */
function ray(): Raycaster {
  return new Raycaster(new Vector3(0, 100, 0), new Vector3(0, -1, 0))
}

describe('what is not drawn cannot be pointed at', () => {
  it('lets the ray through to the pick target of a shape that is drawn', () => {
    const { group, target } = shape()
    const hits = ray().intersectObject(group, true)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].object).toBe(target)
  })

  it('keeps the ray from everything under a shape that is not drawn, and lets it back in when the shape appears', () => {
    const { group } = shape()
    group.visible = false
    expect(ray().intersectObject(group, true)).toHaveLength(0)
    // also when the ray is cast at something above the shape, such as the group all shapes are in
    const stage = new Group()
    stage.add(group)
    expect(ray().intersectObject(stage, true)).toHaveLength(0)
    group.visible = true
    expect(ray().intersectObject(stage, true).length).toBeGreaterThan(0)
  })

  it('tells a pick target that is asked directly whether anything above it is hidden', () => {
    const { group, inner, target } = shape()
    // its own visibility does not count: a pick target is never drawn
    expect(drawnAbove(target)).toBe(true)
    group.visible = false
    expect(drawnAbove(target)).toBe(false)
    group.visible = true
    inner.visible = false
    expect(drawnAbove(target)).toBe(false)
    inner.visible = true
    expect(drawnAbove(target)).toBe(true)
  })
})

/**
 * Every shape of every example as it opens, the diagrams inside them too: all of them, or the bars of Sankeys
 * alone, or all but those. A Sankey steps down in 3D, so the bars of its first columns stand tall.
 */
function exampleShapes(which: 'all' | 'bars' | 'no bars' = 'all') {
  const shapes = SAMPLES.flatMap(({ id }) => {
    const doc = loadSample(id)!
    return [doc, ...Object.values(doc.diagrams ?? {})].flatMap((diagram) => {
      const read = readSankeys(diagram)
      return Object.values(diagram.nodes).map((shape) => ({ shape, bar: read.sankeyOfBar(shape.id) !== undefined }))
    })
  })
  expect(shapes.length).toBeGreaterThan(400)
  return shapes.filter(({ bar }) => which === 'all' || bar === (which === 'bars')).map(({ shape }) => shape)
}

describe('how far a pulse swells a shape', () => {
  it('is the whole fraction for every shape of every example as it opens, the diagrams inside them too', () => {
    for (const shape of exampleShapes()) expect(pulseBump(nodeStandingHeight(shape))).toBe(PULSE_BUMP)
  })

  it('is the whole fraction up to 266 tall, a flat shape too, and lifts the top of a taller one by 12 and no more', () => {
    for (const standing of [0, 1, 28, 90, 240, 266]) expect(pulseBump(standing)).toBe(PULSE_BUMP)
    for (const standing of [267, 400, 522, 600, 1000, 100_000]) {
      expect(pulseBump(standing)).toBeLessThan(PULSE_BUMP)
      expect(standing * pulseBump(standing)).toBeCloseTo(PULSE_RISE_MOST, 9)
    }
  })

  it('leaves a swollen top at least 11.5 under the sheet of the layer that makes room for it', () => {
    expect(ROOM_AIR - SHEET_DROP - PULSE_RISE_MOST).toBeGreaterThanOrEqual(11.5)
  })
})

describe('the scale a shape is drawn at while it swells, arrives or leaves', () => {
  /** How far a shape has grown at the peak of its arrival's overshoot, of its own size (NodeMesh.tsx). */
  const peak = Math.max(...Array.from({ length: 1001 }, (_, i) => ARRIVE_FROM + (1 - ARRIVE_FROM) * easeOutBack(i / 1000)))

  it('is the pulse times the growth, uncapped, for every shape of every example as it opens that is no bar of a Sankey', () => {
    for (const shape of exampleShapes('no bars')) {
      const standing = nodeStandingHeight(shape)
      for (const pulse of [0, 0.5, 1])
        for (const grow of [ARRIVE_FROM, 1, peak]) expect(swollenScale(standing, pulse, grow)).toBe((1 + pulse * PULSE_BUMP) * grow)
    }
  })

  it('lifts the top of every bar of a Sankey of the examples by 12 and no more, the tall bars of the first columns too', () => {
    const bars = exampleShapes('bars')
    expect(Math.max(...bars.map(nodeStandingHeight))).toBeGreaterThan(200)
    for (const bar of bars) {
      const standing = nodeStandingHeight(bar)
      for (const pulse of [0, 0.5, 1]) expect(standing * (swollenScale(standing, pulse, peak) - 1)).toBeLessThanOrEqual(PULSE_RISE_MOST + 1e-9)
    }
  })

  it('lifts the top of a tall shape at the peak of its arrival by 12 and no more, with a pulse on it or without', () => {
    expect(peak).toBeGreaterThan(1.028)
    for (const standing of [426, 834, 900, 1000, 5000, 100_000])
      for (const pulse of [0, 0.5, 1]) expect(standing * (swollenScale(standing, pulse, peak) - 1)).toBeCloseTo(PULSE_RISE_MOST, 6)
  })

  it('caps nothing while a shape is drawn smaller than it stands, arriving or leaving', () => {
    for (const standing of [0, 28, 1000, 100_000])
      for (const grow of [ARRIVE_FROM, LEAVE_TO, 0.99]) expect(swollenScale(standing, 0, grow)).toBe(grow)
  })
})
