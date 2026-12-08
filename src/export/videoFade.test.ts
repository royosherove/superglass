import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import type { ArchDocument } from '../model/types'
import {
  fadeDistances,
  ghostedLayerIds,
  layerPresence,
  resetDive,
  setDiveFollowsCamera,
  stepDive,
  unrevealedLayerIds,
} from '../scene/layerDive'
import type { DiveLatch } from '../scene/layerDive'
import { useDoc } from '../store/docStore'
import { directFade } from './video'

/**
 * What a clip that unfolds the stack shows of the layer fade (docs/ARCHITECTURE.md §4.9): the stack opens from
 * flat with every layer solid, and the layers go back to how the stage has them as it opens.
 */

const OPTICS = { tanHalfFov: Math.tan((35 * Math.PI) / 360), aspect: 1.5 }
const SPACING = 300

/** Three layers (bottom, middle, top) with a diagram about 1000 wide on each. */
function stack(): ArchDocument {
  const doc = createDocument()
  doc.settings.layerSpacing = SPACING
  doc.layers[0].id = 'bottom'
  doc.groundLayerId = 'bottom'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  for (const layer of ['bottom', 'middle', 'top']) {
    for (const x of [-500, 0, 500]) {
      const node = createNode({ id: `${layer}_${x}`, layerId: layer, x, z: 0 })
      doc.nodes[node.id] = node
    }
  }
  return doc
}

const doc = () => useDoc.getState().doc
const setSpacing = (value: number) =>
  useDoc.getState().apply(
    (draft) => {
      draft.settings.layerSpacing = value
    },
    { history: false },
  )

/** The stage's camera: it does not move during the clip. Looking straight down from above the top layer. */
let camera = { y: 0, forwardY: -1, ...OPTICS }
const above = (distance: number) => ({ y: layerElevation(doc(), 'top') + distance, forwardY: -1, ...OPTICS })

/** One frame of the stage, as its rig steps the fade: latched to the user's zooming (`latch.zoom`), or to nothing. */
function frame(enabled: { dive: boolean; reveal: boolean }, latch: DiveLatch = {}, delta = 1 / 30): void {
  stepDive(doc(), camera, enabled, delta, latch)
}
function settle(enabled: { dive: boolean; reveal: boolean }, latch: DiveLatch = {}): void {
  for (let i = 0; i < 300; i++) frame(enabled, latch, 1 / 60)
}
const presences = () => ['top', 'middle', 'bottom'].map((id) => Math.round(layerPresence(id) * 1000) / 1000)

beforeEach(() => {
  resetDive()
  setDiveFollowsCamera(false)
  useDoc.getState().setDocument(stack())
})

describe('directFade', () => {
  const DIVE = { dive: true, reveal: false }
  const REVEAL = { dive: true, reveal: true }

  /** The user zooms in until the top layer alone has turned to a ghost. */
  function zoomPastTheTop() {
    const top = fadeDistances(doc(), OPTICS).get('top')!
    camera = above(top.start * 1.5)
    settle(DIVE, { clean: true })
    camera = above(top.end)
    settle(DIVE, { zoom: 'in' })
    expect(ghostedLayerIds()).toEqual(['top'])
  }

  it('brings a ghost layer back to a ghost as the stack opens, after a folded stack that is solid', () => {
    zoomPastTheTop()
    const stage = presences()
    const refade = directFade()

    // The clip opens on the folded stack: one sheet with every layer on it.
    setSpacing(0)
    refade()
    settle(DIVE)
    expect(presences()).toEqual([1, 1, 1])
    expect(ghostedLayerIds()).toEqual([])

    // The first frame with space between the layers: the fade is asked for again, and eases in from solid.
    setSpacing(20)
    refade()
    frame(DIVE)
    const top = layerPresence('top')
    expect(top).toBeLessThan(1)
    expect(top).toBeGreaterThan(stage[0])

    // By the time the stack is open the layers are as the stage has them.
    setSpacing(SPACING)
    refade()
    settle(DIVE)
    expect(presences()).toEqual(stage)
    expect(ghostedLayerIds()).toEqual(['top'])
  })

  it('is what makes the difference: without it the layers stay solid once the stack has been folded', () => {
    zoomPastTheTop()
    setSpacing(0)
    settle(DIVE)
    setSpacing(SPACING)
    settle(DIVE)
    expect(presences()).toEqual([1, 1, 1])
  })

  it('takes the layers the stage has not revealed out of sight again as the stack opens', () => {
    camera = above(fadeDistances(doc(), OPTICS).get('top')!.start * 1.5)
    settle(REVEAL, { clean: true })
    const waiting = unrevealedLayerIds().sort()
    expect(waiting).toEqual(['bottom', 'middle'])
    const stage = presences()
    const refade = directFade()

    setSpacing(0)
    refade()
    settle(REVEAL)
    expect(unrevealedLayerIds()).toEqual([])
    expect(presences()).toEqual([1, 1, 1])

    setSpacing(SPACING / 2)
    refade()
    settle(REVEAL)
    expect(unrevealedLayerIds().sort()).toEqual(waiting)
    expect(presences()).toEqual(stage)
  })

  it('changes nothing in a clip of a stage where every layer is solid', () => {
    camera = above(fadeDistances(doc(), OPTICS).get('top')!.start * 1.5)
    settle(DIVE, { clean: true })
    const refade = directFade()
    setSpacing(0)
    refade()
    settle(DIVE)
    setSpacing(SPACING)
    refade()
    settle(DIVE)
    expect(presences()).toEqual([1, 1, 1])
    expect(ghostedLayerIds()).toEqual([])
  })

  it('asks once: what happens to the fade later in the clip is left alone', () => {
    zoomPastTheTop()
    const refade = directFade()
    setSpacing(0)
    settle(DIVE)
    setSpacing(SPACING)
    refade()
    settle(DIVE)
    expect(ghostedLayerIds()).toEqual(['top'])
    // Something else makes every layer solid (the stage starting clean, say): the next frame does not undo it.
    resetDive()
    refade()
    settle(DIVE)
    expect(presences()).toEqual([1, 1, 1])
  })
})
