import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { withStageGaps } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'
import {
  CUT_MS,
  cutLayerIds,
  DIVE,
  diveFollowsCamera,
  fadeDistances,
  GHOST_SLACK,
  GHOST_THRESHOLD,
  ghostedLayerIds,
  ghostNext,
  isLayerCutAway,
  isLayerGhosted,
  isLayerUnrevealed,
  latchFade,
  latchReveal,
  layerCut,
  layerPresence,
  layersAboveCut,
  pinnedLayers,
  presenceOpacity,
  presenceTargets,
  protectedLayers,
  resetDive,
  restoreDive,
  revealTargets,
  setDiveFollowsCamera,
  setLayerCut,
  snapshotDive,
  stepDive,
  unrevealedLayerIds,
  withoutCut,
  zoomEffects,
  zoomTargets,
} from './layerDive'
import type { DiveLatch, PinState } from './layerDive'
import { DIMMED_OPACITY } from './nodes/constants'
import { endStepBack, startStepBack } from './stage/sheets/stepBack'
import { stageView } from './stage/viewState'

const OPTICS = { tanHalfFov: Math.tan((35 * Math.PI) / 360), aspect: 1.5 }

/** Three layers (bottom, middle, top), 300 apart, with a diagram about 1000 wide on each. */
function stack(): ArchDocument {
  const doc = createDocument()
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'bottom'
  doc.groundLayerId = 'bottom'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  for (const layer of ['bottom', 'middle', 'top']) {
    for (const x of [-500, 0, 500]) {
      const n = createNode({ id: `${layer}_${x}`, layerId: layer, x, z: 0 })
      doc.nodes[n.id] = n
    }
  }
  return doc
}

/** A camera looking straight down from `distance` above the top layer. */
const above = (doc: ArchDocument, distance: number) => ({ y: layerElevation(doc, 'top') + distance, forwardY: -1, ...OPTICS })

beforeEach(() => {
  // No cut is left standing from one test to the next (`resetDive` keeps a cut, on purpose).
  setLayerCut({ layers: [] }, null)
  resetDive()
  setDiveFollowsCamera(false)
})

describe('zoomEffects', () => {
  it('on the canvas of the app each effect runs as it is switched', () => {
    const switches = [true, false].flatMap((dive) => [true, false].map((reveal) => ({ dive, reveal })))
    expect(switches.map(zoomEffects)).toEqual(switches)
  })
})

describe('presenceTargets', () => {
  it('leaves every layer solid when the whole stack is in view', () => {
    const doc = stack()
    const far = fadeDistances(doc, OPTICS).get('top')!.start * 1.5
    expect([...presenceTargets(doc, above(doc, far)).values()]).toEqual([1, 1, 1])
  })

  it('fades the top layer early: it is a ghost while the layer underneath still fits the view', () => {
    const doc = stack()
    const top = fadeDistances(doc, OPTICS).get('top')!
    const p = presenceTargets(doc, above(doc, top.end))
    expect(p.get('top')).toBe(0)
    expect(p.get('middle')).toBe(1)
    expect(p.get('bottom')).toBe(1)
    // "Early" in numbers: the top layer has gone by the time it is 1.35 times the size of the view,
    // and at that moment the middle layer (300 further away) covers barely more than the view.
    expect(DIVE.end).toBeLessThan(1.5)
    const fill = top.end * 2 * OPTICS.tanHalfFov * DIVE.end
    const middleCoverage = fill / (2 * OPTICS.tanHalfFov * (top.end + 300))
    expect(middleCoverage).toBeLessThan(1.2)
  })

  it('gives each layer further down a wide range of zoom in which it is solid and alone', () => {
    const doc = stack()
    const bands = fadeDistances(doc, OPTICS)
    const top = bands.get('top')!
    const middle = bands.get('middle')!
    // Distances are measured to each layer's own plane; express the middle layer's band as camera height above the top.
    const middleStartsAt = middle.start - 300
    expect(middleStartsAt).toBeLessThan(top.end * 0.8)
    const between = presenceTargets(doc, above(doc, (top.end + middleStartsAt) / 2))
    expect(between.get('top')).toBe(0)
    expect(between.get('middle')).toBe(1)
    // …and it fades in its turn when the camera closes in on it
    const close = presenceTargets(doc, above(doc, Math.max(1, middle.end - 300)))
    expect(close.get('middle')).toBe(0)
    expect(close.get('bottom')).toBe(1)
  })

  it('never fades the lowest visible layer, and skips hidden layers', () => {
    const doc = stack()
    expect(presenceTargets(doc, above(doc, 1)).get('bottom')).toBe(1)
    expect(fadeDistances(doc, OPTICS).has('bottom')).toBe(false)
    doc.layers[0].visible = false
    // now the middle layer is the lowest visible one
    expect(fadeDistances(doc, OPTICS).has('middle')).toBe(false)
    expect(presenceTargets(doc, above(doc, 1)).get('middle')).toBe(1)
  })

  it('fades a layer that stands higher by room under it, and the layers that ride on it, as it fades them with none: the same camera, the same presence and the same reveal', () => {
    const drawn = stack()
    const raised = withStageGaps(drawn, { middle: 900 })
    expect(layerElevation(raised, 'top')).toBe(layerElevation(drawn, 'top') + 900)
    const top = fadeDistances(drawn, OPTICS).get('top')!
    for (const distance of [top.start * 1.2, (top.start + top.end) / 2, top.end, 400, 50]) {
      const camera = above(drawn, distance)
      expect([...presenceTargets(raised, camera)], `presence from ${distance} over the top layer`).toEqual([...presenceTargets(drawn, camera)])
      expect([...revealTargets(raised, camera)], `reveal from ${distance} over the top layer`).toEqual([...revealTargets(drawn, camera)])
    }
  })

  it('fades nothing when looking level or up, or when the stack is collapsed', () => {
    const doc = stack()
    expect([...presenceTargets(doc, { y: 310, forwardY: 0, ...OPTICS }).values()]).toEqual([1, 1, 1])
    expect([...presenceTargets(doc, { y: -900, forwardY: 0.8, ...OPTICS }).values()]).toEqual([1, 1, 1])
    doc.settings.layerSpacing = 0
    expect([...presenceTargets(doc, above(doc, 10)).values()]).toEqual([1, 1, 1])
  })

  it('treats a layer the camera is below as a ghost, and a far layer seen at a shallow angle as solid', () => {
    const doc = stack()
    expect(presenceTargets(doc, { y: 450, forwardY: -0.9, ...OPTICS }).get('top')).toBe(0)
    // just above the top layer but looking almost along it: diving is something you do from above
    expect(presenceTargets(doc, { y: 700, forwardY: -0.08, ...OPTICS }).get('top')).toBe(1)
    // and the effect comes in gradually as the view tilts down
    const tilted = presenceTargets(doc, { y: 700, forwardY: -0.3, ...OPTICS }).get('top')!
    expect(tilted).toBeGreaterThan(0)
    expect(tilted).toBeLessThan(1)
  })
})

describe('live presences', () => {
  it('eases toward the targets and reports when it has settled', () => {
    const doc = stack()
    const camera = above(doc, 10)
    expect(layerPresence('top')).toBe(1)
    expect(stepDive(doc, camera, true, 1 / 60)).toBe(true)
    const first = layerPresence('top')
    expect(first).toBeGreaterThan(0.5)
    expect(first).toBeLessThan(1)
    let moving = true
    for (let i = 0; i < 400 && moving; i++) moving = stepDive(doc, camera, true, 1 / 60)
    expect(moving).toBe(false)
    expect(layerPresence('top')).toBe(0)
    expect(isLayerGhosted('top')).toBe(true)
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'top'])
    expect(presenceOpacity('top')).toBeCloseTo(0.1)
    expect(presenceOpacity('bottom')).toBe(1)
  })

  it('brings every layer back when the dive is switched off, and forgets layers that are gone', () => {
    const doc = stack()
    for (let i = 0; i < 400; i++) stepDive(doc, above(doc, 10), true, 1 / 60)
    for (let i = 0; i < 400; i++) stepDive(doc, above(doc, 10), false, 1 / 60)
    expect(layerPresence('top')).toBe(1)
    expect(ghostedLayerIds()).toEqual([])
    doc.layers.pop()
    stepDive(doc, above(doc, 10), true, 1 / 60)
    expect(layerPresence('top')).toBe(1)
  })
})

describe('reveal on zoom', () => {
  it('from far above shows only the top layer, and brings each layer in as the one above reaches its fade', () => {
    const doc = stack()
    const bands = fadeDistances(doc, OPTICS)
    const top = bands.get('top')!
    const far = revealTargets(doc, above(doc, top.start * 1.5))
    expect(far.get('top')).toBe(1)
    expect(far.get('middle')).toBe(0)
    expect(far.get('bottom')).toBe(0)
    // at the point where the top layer has just faded, the middle one is fully in and the bottom one still out
    const handover = revealTargets(doc, above(doc, top.end))
    expect(handover.get('middle')).toBe(1)
    expect(handover.get('bottom')).toBe(0)
    // deep enough for the middle layer to fade: the bottom one is in
    const deep = revealTargets(doc, above(doc, Math.max(1, bands.get('middle')!.end - 300)))
    expect(deep.get('bottom')).toBe(1)
  })

  it('is the mirror image of the fade of the layer above, so the two cross over', () => {
    const doc = stack()
    const top = fadeDistances(doc, OPTICS).get('top')!
    const camera = above(doc, (top.start + top.end) / 2)
    const fading = presenceTargets(doc, camera).get('top')!
    const appearing = revealTargets(doc, camera).get('middle')!
    expect(fading + appearing).toBeCloseTo(1, 6)
  })

  it('shows everything when looking along the sheets, with one layer, or with the stack collapsed', () => {
    const doc = stack()
    expect([...revealTargets(doc, { y: 2000, forwardY: -0.05, ...OPTICS }).values()]).toEqual([1, 1, 1])
    doc.settings.layerSpacing = 0
    expect([...revealTargets(doc, above(doc, 5000)).values()]).toEqual([1, 1, 1])
    const single = stack()
    single.layers[1].visible = false
    single.layers[2].visible = false
    expect(revealTargets(single, above(single, 5000)).get('bottom')).toBe(1)
  })

  it('combines with the dive in the live values: not yet revealed means not there at all', () => {
    const doc = stack()
    const far = above(doc, fadeDistances(doc, OPTICS).get('top')!.start * 2)
    for (let i = 0; i < 400; i++) stepDive(doc, far, { dive: true, reveal: true }, 1 / 60)
    expect(presenceOpacity('top')).toBe(1)
    expect(presenceOpacity('middle')).toBe(0)
    expect(layerPresence('bottom')).toBe(0)
    expect(isLayerGhosted('middle')).toBe(true)
    expect(unrevealedLayerIds().sort()).toEqual(['bottom', 'middle'])
    expect(ghostedLayerIds().sort()).toEqual(['bottom', 'middle'])
    // switching the reveal off brings them back, without touching the dive
    for (let i = 0; i < 400; i++) stepDive(doc, far, { dive: true, reveal: false }, 1 / 60)
    expect(presenceOpacity('middle')).toBe(1)
    expect(unrevealedLayerIds()).toEqual([])
    // a plain boolean still means "the dive alone"
    for (let i = 0; i < 400; i++) stepDive(doc, far, true, 1 / 60)
    expect(presenceOpacity('bottom')).toBe(1)
  })
})

/* ------------------------------------------------------------------------------------------------------------
 * The latch (docs/ARCHITECTURE.md §4.9, rules 1 to 6): the stage's fade follows the user's zooming and nothing
 * else. These are the cases the review asked for, on the pure part.
 * ---------------------------------------------------------------------------------------------------------- */

const NOTHING: PinState = {
  selection: { nodeIds: [], edgeIds: [] },
  editing: null,
  gesture: null,
  hoveredNodeId: null,
  focusLayerIds: [],
  tool: 'select',
  placing: null,
  activeLayerId: 'bottom',
  pinnedLayerId: null,
}

/** Runs the stage's frames until the layers have settled, with the same latch in every frame. */
function settle(doc: ArchDocument, camera: ReturnType<typeof above>, latch: DiveLatch, enabled = { dive: true, reveal: false }): void {
  for (let i = 0; i < 400; i++) stepDive(doc, camera, enabled, 1 / 60, latch)
}

/** Deep inside the stack: by the plain rule the top and the middle layer are both ghosts here. */
const deep = (doc: ArchDocument) => above(doc, 10)
/** Where the top layer alone has gone. */
const pastTop = (doc: ArchDocument) => above(doc, fadeDistances(doc, OPTICS).get('top')!.end)
const overview = (doc: ArchDocument) => above(doc, fadeDistances(doc, OPTICS).get('top')!.start * 1.5)

describe('the fade is latched to the user\'s zooming', () => {
  it('fades nothing because of where the camera is: a pan, an orbit, an edit or a resize is a frame without a zoom', () => {
    const doc = stack()
    // the camera is deep inside the stack (a saved close-up, Zoom to selection, 3 from a zoomed-in 2D view)
    settle(doc, deep(doc), { clean: true })
    expect(ghostedLayerIds()).toEqual([])
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual([])
    expect([layerPresence('top'), layerPresence('middle'), layerPresence('bottom')]).toEqual([1, 1, 1])
  })

  it('(c) zooming in at empty space fades the top layer and leaves the next one solid; (d) zooming out brings it back', () => {
    const doc = stack()
    settle(doc, overview(doc), { clean: true })
    settle(doc, pastTop(doc), { zoom: 'in' })
    expect(ghostedLayerIds()).toEqual(['top'])
    expect(layerPresence('middle')).toBe(1)
    // …and it stays that way through frames in which the user is not zooming, wherever the camera goes
    settle(doc, overview(doc), {})
    expect(ghostedLayerIds()).toEqual(['top'])
    settle(doc, overview(doc), { zoom: 'out' })
    expect(ghostedLayerIds()).toEqual([])
    expect(layerPresence('top')).toBe(1)
  })

  it('zooming in can only fade and zooming out can only bring back', () => {
    const doc = stack()
    settle(doc, pastTop(doc), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
    // a zoom-in step from further out does not bring the layer back
    settle(doc, overview(doc), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
    // and a zoom-out step from deeper in does not fade the next one
    settle(doc, deep(doc), { zoom: 'out' })
    expect(isLayerGhosted('middle')).toBe(false)
    expect(latchFade(new Map([['a', 0.4]]), new Map([['a', 0.9]]), 'in').get('a')).toBe(0.4)
    expect(latchFade(new Map([['a', 0.4]]), new Map([['a', 0.1]]), 'out').get('a')).toBe(0.4)
    expect(latchFade(new Map(), new Map([['a', 0.2]]), 'in').get('a')).toBe(0.2)
    expect(latchFade(new Map([['a', 0.2]]), new Map([['a', 1]]), 'out').get('a')).toBe(1)
  })

  it('(a) a layer that holds the selection stays solid however far the user zooms in at it, and afterwards', () => {
    let doc = stack()
    const pinned = pinnedLayers(doc, { ...NOTHING, selection: { nodeIds: ['top_0'], edgeIds: [] }, activeLayerId: 'top' })
    expect([...pinned]).toEqual(['top'])
    settle(doc, overview(doc), { clean: true })
    for (let notch = 0; notch < 10; notch++) settle(doc, above(doc, 2000 / 1.2 ** (notch + 1)), { zoom: 'in', pinned })
    expect(isLayerGhosted('top')).toBe(false)
    expect(layerPresence('top')).toBe(1)
    // (b) Esc: nothing is pinned any more, and nothing fades for it; nor for a pan, a new layer or a longer sheet
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual([])
    doc.layers.push(createLayer('New', 3, 'new'))
    const far = createNode({ id: 'far', layerId: 'top', x: 4000, z: 0 })
    doc.nodes[far.id] = far
    doc.settings.layerSpacing = 500
    // An edit is a new document: what is kept for the old one is not asked again.
    doc = { ...doc }
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual([])
    // only the next zoom-in fades it
    settle(doc, deep(doc), { zoom: 'in' })
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'new', 'top'])
  })

  it('(g) pinning a faded layer brings it back, and it stays when the pin moves on, until the next zoom-in', () => {
    const doc = stack()
    settle(doc, pastTop(doc), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
    const pinned = pinnedLayers(doc, { ...NOTHING, activeLayerId: 'top', pinnedLayerId: 'top' })
    settle(doc, pastTop(doc), { pinned })
    expect(isLayerGhosted('top')).toBe(false)
    expect(layerPresence('top')).toBe(1)
    // the user picks another layer: nothing fades without a zoom
    settle(doc, pastTop(doc), { pinned: pinnedLayers(doc, { ...NOTHING, pinnedLayerId: 'bottom' }) })
    expect(isLayerGhosted('top')).toBe(false)
    settle(doc, pastTop(doc), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
  })

  it('(e, f) a clean start makes every layer solid wherever the camera is, until the user zooms in', () => {
    const doc = stack()
    settle(doc, deep(doc), { zoom: 'in' })
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'top'])
    settle(doc, deep(doc), { clean: true })
    expect(ghostedLayerIds()).toEqual([])
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual([])
  })

  it('(h) the layers in focus, of the label being edited, of a gesture and of an armed tool are pinned', () => {
    const doc = stack()
    doc.edges.e = { ...({} as ArchDocument['edges'][string]), id: 'e', source: { nodeId: 'top_0' }, target: { nodeId: 'middle_0' } } as ArchDocument['edges'][string]
    expect([...pinnedLayers(doc, { ...NOTHING, focusLayerIds: ['middle'] })]).toEqual(['middle'])
    expect([...pinnedLayers(doc, { ...NOTHING, editing: { type: 'node', id: 'top_500' } })]).toEqual(['top'])
    expect([...pinnedLayers(doc, { ...NOTHING, selection: { nodeIds: [], edgeIds: ['e'] } })].sort()).toEqual(['middle', 'top'])
    expect([...pinnedLayers(doc, { ...NOTHING, editing: { type: 'edge', id: 'e' } })].sort()).toEqual(['middle', 'top'])
    expect([...pinnedLayers(doc, { ...NOTHING, editing: { type: 'amount', id: 'e' } })].sort()).toEqual(['middle', 'top'])
    expect([...pinnedLayers(doc, { ...NOTHING, tool: 'connect', activeLayerId: 'middle' })]).toEqual(['middle'])
    expect([...pinnedLayers(doc, { ...NOTHING, tool: 'place', placing: { kind: 'box' }, activeLayerId: 'top' })]).toEqual(['top'])
    expect([...pinnedLayers(doc, { ...NOTHING, gesture: 'move', activeLayerId: 'top', hoveredNodeId: 'middle_0' })].sort()).toEqual(['middle', 'top'])
    // moving the camera is not work on a layer, and the plain Select tool pins nothing by itself
    expect([...pinnedLayers(doc, { ...NOTHING, gesture: 'pan', activeLayerId: 'top' })]).toEqual([])
    expect([...pinnedLayers(doc, NOTHING)]).toEqual([])
    // a layer in focus stays through a dive, with what lies under it; the layers above it go
    const pinned = pinnedLayers(doc, { ...NOTHING, focusLayerIds: ['middle'] })
    settle(doc, deep(doc), { zoom: 'in', pinned })
    expect(ghostedLayerIds()).toEqual(['top'])
  })

  it('aim: a zoom-in at a thing protects its layer and every layer below, and fades the ones above', () => {
    const doc = stack()
    expect([...protectedLayers(doc, ['middle'])]).toEqual(['bottom', 'middle'])
    expect([...protectedLayers(doc, ['bottom', 'top'])]).toEqual(['bottom', 'middle', 'top'])
    expect([...protectedLayers(doc, [])]).toEqual([])
    settle(doc, deep(doc), { zoom: 'in', protect: protectedLayers(doc, ['middle']) })
    expect(ghostedLayerIds()).toEqual(['top'])
    // the next zoom-in, at a gap, goes through
    settle(doc, deep(doc), { zoom: 'in' })
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'top'])
  })

  it('tilting toward level still brings everything back, and tilting down again shows what was latched', () => {
    const doc = stack()
    settle(doc, pastTop(doc), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
    settle(doc, { ...pastTop(doc), forwardY: -0.05 }, {})
    expect(ghostedLayerIds()).toEqual([])
    settle(doc, pastTop(doc), {})
    expect(isLayerGhosted('top')).toBe(true)
  })

  it('has hysteresis around the ghost threshold', () => {
    expect(ghostNext(false, GHOST_THRESHOLD - GHOST_SLACK / 2)).toBe(false)
    expect(ghostNext(false, GHOST_THRESHOLD - GHOST_SLACK - 0.01)).toBe(true)
    expect(ghostNext(true, GHOST_THRESHOLD + GHOST_SLACK / 2)).toBe(true)
    expect(ghostNext(true, GHOST_THRESHOLD + GHOST_SLACK + 0.01)).toBe(false)
    // a layer resting just under the threshold is not a ghost until it has gone clearly past it
    const doc = stack()
    const band = fadeDistances(doc, OPTICS).get('top')!
    const at = (presence: number) => {
      // find the height at which the plain rule gives this presence
      let lo = band.end
      let hi = band.start
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2
        if (zoomTargets(doc, above(doc, mid)).get('top')! < presence) lo = mid
        else hi = mid
      }
      return above(doc, (lo + hi) / 2)
    }
    settle(doc, at(0.46), { zoom: 'in' })
    expect(layerPresence('top')).toBeCloseTo(0.46, 2)
    expect(isLayerGhosted('top')).toBe(false)
    settle(doc, at(0.38), { zoom: 'in' })
    expect(isLayerGhosted('top')).toBe(true)
    settle(doc, at(0.54), { zoom: 'out' })
    expect(isLayerGhosted('top')).toBe(true)
    settle(doc, at(0.62), { zoom: 'out' })
    expect(isLayerGhosted('top')).toBe(false)
  })

  it('is frozen while a shape explodes or collapses', () => {
    const doc = stack()
    settle(doc, pastTop(doc), { zoom: 'in' })
    const before = layerPresence('top')
    expect(stepDive(doc, deep(doc), true, 1 / 60, { clean: true, zoom: 'out', frozen: true })).toBe(false)
    expect(layerPresence('top')).toBe(before)
    expect(isLayerGhosted('top')).toBe(true)
  })

  it('never fades the lowest visible layer, and brings a layer back for good when the one below it is hidden', () => {
    const doc = stack()
    settle(doc, deep(doc), { zoom: 'in' })
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'top'])
    doc.layers[0].visible = false
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual(['top'])
    doc.layers[0].visible = true
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual(['top'])
  })

  it('switching the dive off brings everything back, and switching it on again starts clean', () => {
    const doc = stack()
    settle(doc, deep(doc), { zoom: 'in' })
    settle(doc, deep(doc), {}, { dive: false, reveal: false })
    expect(ghostedLayerIds()).toEqual([])
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds()).toEqual([])
  })
})

describe('reveal, latched', () => {
  const both = { dive: true, reveal: true }

  it('(i) after a clean start is set from where the camera is: at an overview only the top layer shows, and pinned layers', () => {
    const doc = stack()
    settle(doc, overview(doc), { clean: true }, both)
    expect(unrevealedLayerIds().sort()).toEqual(['bottom', 'middle'])
    expect(presenceOpacity('top')).toBe(1)
    const pinned = pinnedLayers(doc, { ...NOTHING, pinnedLayerId: 'bottom' })
    settle(doc, overview(doc), { pinned }, both)
    expect(unrevealedLayerIds()).toEqual(['middle'])
    expect(presenceOpacity('bottom')).toBe(1)
    // switching it on is the same as a clean start
    resetDive()
    settle(doc, overview(doc), {}, both)
    expect(unrevealedLayerIds().sort()).toEqual(['bottom', 'middle'])
  })

  it('follows the user\'s zooming: in reveals, out hides, and nothing else does either', () => {
    const doc = stack()
    settle(doc, overview(doc), { clean: true }, both)
    settle(doc, pastTop(doc), {}, both)
    expect(unrevealedLayerIds().sort()).toEqual(['bottom', 'middle'])
    settle(doc, pastTop(doc), { zoom: 'in' }, both)
    expect(unrevealedLayerIds()).toEqual(['bottom'])
    expect(isLayerGhosted('top')).toBe(true)
    settle(doc, overview(doc), {}, both)
    expect(unrevealedLayerIds()).toEqual(['bottom'])
    settle(doc, overview(doc), { zoom: 'out' }, both)
    expect(unrevealedLayerIds().sort()).toEqual(['bottom', 'middle'])
    expect(latchReveal(new Map([['a', 0.3]]), new Map([['a', 0.9]]), 'in').get('a')).toBe(0.9)
    expect(latchReveal(new Map([['a', 0.3]]), new Map([['a', 0]]), 'in').get('a')).toBe(0.3)
    expect(latchReveal(new Map([['a', 0.8]]), new Map([['a', 0]]), 'out', new Set(['a'])).get('a')).toBe(0.8)
  })
})

describe('a camera path of its own (an exporter)', () => {
  it('without a latch, and while following is on, the fade follows the camera', () => {
    const doc = stack()
    settle(doc, overview(doc), { clean: true })
    setDiveFollowsCamera(true)
    expect(diveFollowsCamera()).toBe(true)
    // the stage's frames carry a latch, yet the camera is what counts now, pinned layers included
    settle(doc, pastTop(doc), { pinned: new Set(['top']) })
    expect(ghostedLayerIds()).toEqual(['top'])
    settle(doc, deep(doc), {})
    expect(ghostedLayerIds().sort()).toEqual(['middle', 'top'])
    settle(doc, overview(doc), {})
    expect(ghostedLayerIds()).toEqual([])
  })

  it('puts the stage\'s own fade back afterwards', () => {
    const doc = stack()
    settle(doc, pastTop(doc), { zoom: 'in' })
    const before = snapshotDive()
    setDiveFollowsCamera(true)
    settle(doc, overview(doc), {})
    expect(ghostedLayerIds()).toEqual([])
    setDiveFollowsCamera(false)
    restoreDive(before)
    expect(ghostedLayerIds()).toEqual(['top'])
    expect(layerPresence('top')).toBe(0)
    // and it is still latched: frames without a zoom leave it alone
    settle(doc, overview(doc), {})
    expect(ghostedLayerIds()).toEqual(['top'])
  })
})

describe('the cut: one layer and those beneath it, and nothing above', () => {
  /** Four layers: bottom, middle, top and one more above, `roof`. */
  function four(): ArchDocument {
    const doc = stack()
    doc.layers.push(createLayer('Roof', 3, 'roof'))
    return doc
  }
  const far = (doc: ArchDocument) => above(doc, 60000)
  /** One frame of the stage at the time `now` (milliseconds), with fading on or off. */
  const frame = (doc: ArchDocument, now: number, on = true) => stepDive(doc, far(doc), on, 1 / 60, {}, now)

  it('names the layers above a layer, shown or hidden, and none for a layer that is not there', () => {
    const doc = four()
    doc.layers[3].visible = false
    expect(layersAboveCut(doc, 'middle')).toEqual(['top', 'roof'])
    expect(layersAboveCut(doc, 'roof')).toEqual([])
    expect(layersAboveCut(doc, 'bottom')).toEqual(['middle', 'top', 'roof'])
    expect(layersAboveCut(doc, 'gone')).toEqual([])
    expect(layersAboveCut(doc, null)).toEqual([])
  })

  it('takes the layers above the cut away in 150 ms and leaves the layer and those beneath as they are', () => {
    const doc = four()
    frame(doc, 1000)
    setLayerCut(doc, 'middle', 1000)
    expect(layerCut()).toBe('middle')
    // from the moment of the cut they count as not there: nothing on them is picked or drawn on
    expect(cutLayerIds().sort()).toEqual(['roof', 'top'])
    expect(isLayerCutAway('top')).toBe(true)
    expect(isLayerGhosted('top')).toBe(true)
    expect(isLayerUnrevealed('roof')).toBe(true)
    expect(isLayerGhosted('middle')).toBe(false)
    expect(ghostedLayerIds().sort()).toEqual(['roof', 'top'])
    expect(unrevealedLayerIds().sort()).toEqual(['roof', 'top'])
    // half way they are half there, and the frames keep coming
    expect(frame(doc, 1000 + CUT_MS / 2)).toBe(true)
    expect(presenceOpacity('top')).toBeCloseTo(0.5, 5)
    expect(layerPresence('roof')).toBeCloseTo(0.5, 5)
    expect(presenceOpacity('middle')).toBe(1)
    expect(presenceOpacity('bottom')).toBe(1)
    // after 150 ms they are gone, and nothing moves any more
    expect(frame(doc, 1000 + CUT_MS)).toBe(false)
    expect(presenceOpacity('top')).toBe(0)
    expect(layerPresence('top')).toBe(0)
    expect(presenceOpacity('roof')).toBe(0)
    expect(presenceOpacity('middle')).toBe(1)
    expect(layerPresence('bottom')).toBe(1)
  })

  it('goes by the clock, not by the frames: one late frame shows the cut whole', () => {
    const doc = four()
    frame(doc, 0)
    setLayerCut(doc, 'bottom', 0)
    expect(frame(doc, 400)).toBe(false)
    expect(presenceOpacity('middle')).toBe(0)
    expect(presenceOpacity('roof')).toBe(0)
    expect(presenceOpacity('bottom')).toBe(1)
  })

  it('brings them back in 150 ms when the cut is taken away, and they count as there at once', () => {
    const doc = four()
    frame(doc, 0)
    setLayerCut(doc, 'middle', 0)
    frame(doc, 500)
    setLayerCut(doc, null, 500)
    expect(layerCut()).toBeNull()
    expect(isLayerGhosted('top')).toBe(false)
    expect(isLayerUnrevealed('top')).toBe(false)
    expect(cutLayerIds()).toEqual([])
    expect(frame(doc, 500 + CUT_MS / 3)).toBe(true)
    expect(presenceOpacity('top')).toBeCloseTo(1 / 3, 5)
    expect(frame(doc, 500 + CUT_MS)).toBe(false)
    expect(presenceOpacity('top')).toBe(1)
    expect(presenceOpacity('roof')).toBe(1)
  })

  it('moves: held at another layer, what is above that one goes and the rest comes back', () => {
    const doc = four()
    frame(doc, 0)
    setLayerCut(doc, 'middle', 0)
    frame(doc, 300)
    setLayerCut(doc, 'top', 300)
    frame(doc, 300 + CUT_MS)
    expect(presenceOpacity('top')).toBe(1)
    expect(presenceOpacity('roof')).toBe(0)
    setLayerCut(doc, 'bottom', 600)
    frame(doc, 600 + CUT_MS)
    expect(['middle', 'top', 'roof'].map(presenceOpacity)).toEqual([0, 0, 0])
    expect(presenceOpacity('bottom')).toBe(1)
  })

  it('works in the flat view and with fading switched off: the cut is not the dive', () => {
    const doc = four()
    frame(doc, 0, false)
    setLayerCut(doc, 'middle', 0)
    frame(doc, CUT_MS, false)
    expect(presenceOpacity('top')).toBe(0)
    expect(presenceOpacity('roof')).toBe(0)
    expect(presenceOpacity('middle')).toBe(1)
    // and with no latch at all (an exporter's own camera path): a clip shows what the stage shows
    stepDive(doc, far(doc), true, 1 / 60, undefined, CUT_MS + 16)
    expect(presenceOpacity('top')).toBe(0)
    expect(isLayerUnrevealed('roof')).toBe(true)
  })

  it('writes nothing to the document, and opens no eye that is closed', () => {
    const doc = four()
    doc.layers[0].visible = false
    const before = JSON.stringify(doc)
    frame(doc, 0)
    setLayerCut(doc, 'top', 0)
    frame(doc, 200)
    setLayerCut(doc, null, 200)
    frame(doc, 400)
    expect(JSON.stringify(doc)).toBe(before)
    expect(doc.layers[0].visible).toBe(false)
  })

  it('leaves the layers it took away out of the stack the fade ranks: the layer at the cut is the top one', () => {
    const doc = four()
    expect([...fadeDistances(doc, OPTICS).keys()]).toEqual(['roof', 'top', 'middle'])
    setLayerCut(doc, 'middle', 0)
    // the layer at the cut fades first now, where the top-most layer did, and the lowest still never does
    expect([...fadeDistances(doc, OPTICS).keys()]).toEqual(['middle'])
    const uncut = (() => {
      setLayerCut(doc, null, 0)
      const bands = fadeDistances(doc, OPTICS)
      setLayerCut(doc, 'middle', 0)
      return bands
    })()
    expect(fadeDistances(doc, OPTICS).get('middle')).toEqual(uncut.get('roof'))
  })

  it('takes a layer that is added above the cut away as well, when the stack is seen again', () => {
    const doc = stack()
    frame(doc, 0)
    setLayerCut(doc, 'middle', 0)
    frame(doc, CUT_MS)
    const grown = { ...doc, layers: [...doc.layers, createLayer('Roof', 3, 'roof')] }
    frame(grown, CUT_MS + 16)
    expect(isLayerCutAway('roof')).toBe(true)
    frame(grown, 2 * CUT_MS + 16)
    expect(presenceOpacity('roof')).toBe(0)
  })

  it('is no cut when its layer is not in the stack', () => {
    const doc = four()
    setLayerCut(doc, 'gone', 0)
    expect(cutLayerIds()).toEqual([])
    frame(doc, CUT_MS)
    expect(['bottom', 'middle', 'top', 'roof'].map(presenceOpacity)).toEqual([1, 1, 1, 1])
  })

  it('stands through a reset of the dive, with nothing fading: the layers above are simply gone', () => {
    const doc = four()
    frame(doc, 0)
    setLayerCut(doc, 'middle', 0)
    resetDive()
    expect(presenceOpacity('top')).toBe(0)
    expect(presenceOpacity('middle')).toBe(1)
    expect(isLayerCutAway('roof')).toBe(true)
  })

  it('gives the document as the cut leaves it to whoever works from the eyes', () => {
    const doc = four()
    expect(withoutCut(doc)).toBe(doc)
    setLayerCut(doc, 'middle', 0)
    const left = withoutCut(doc)
    expect(left.layers.map((l) => l.visible)).toEqual([true, true, false, false])
    expect(doc.layers.map((l) => l.visible)).toEqual([true, true, true, true])
    // nothing to change when what is above is hidden already
    const hidden = { ...doc, layers: doc.layers.map((l, i) => (i > 1 ? { ...l, visible: false } : l)) }
    setLayerCut(hidden, 'middle', 0)
    expect(withoutCut(hidden)).toBe(hidden)
  })
})

describe('a layer that steps back for another (stage/sheets/stepBack.ts)', () => {
  // The wall's clock stands still, 600 ms after the step began: the others are all the way back.
  const BEGAN = 1000
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue(BEGAN + 600)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    endStepBack()
    stageView.flat = 1
  })

  it('is drawn at the share of a layer out of focus, and the layer in hand whole', () => {
    stageView.flat = 1
    startStepBack('top', false, BEGAN)
    expect(presenceOpacity('top')).toBe(1)
    expect(presenceOpacity('middle')).toBeCloseTo(DIMMED_OPACITY, 5)
    expect(presenceOpacity('bottom')).toBeCloseTo(DIMMED_OPACITY, 5)
  })

  it('is no ghost: its presence is whole, it is not ghosted and not unrevealed, so its signs stay and it takes the pointer', () => {
    const doc = stack()
    startStepBack('top', false, BEGAN)
    stepDive(doc, above(doc, 5000), false, 1 / 60)
    for (const layer of ['bottom', 'middle']) {
      expect(layerPresence(layer)).toBe(1)
      expect(layerPresence(layer)).toBeGreaterThan(GHOST_THRESHOLD)
      expect(isLayerGhosted(layer)).toBe(false)
      expect(isLayerUnrevealed(layer)).toBe(false)
    }
    expect(ghostedLayerIds()).toEqual([])
  })

  it('multiplies with what the cut leaves of a layer', () => {
    const doc = stack()
    setLayerCut(doc, 'middle', 1000)
    stepDive(doc, above(doc, 5000), false, 1 / 60, undefined, 1000 + CUT_MS)
    startStepBack('bottom', false, BEGAN)
    expect(presenceOpacity('top')).toBe(0)
    expect(presenceOpacity('middle')).toBeCloseTo(DIMMED_OPACITY, 5)
    expect(presenceOpacity('bottom')).toBe(1)
  })

  it('changes nothing in 3D, and nothing once it is over', () => {
    stageView.flat = 0
    startStepBack('top', false, BEGAN)
    expect(['bottom', 'middle', 'top'].map(presenceOpacity)).toEqual([1, 1, 1])
    stageView.flat = 1
    endStepBack()
    expect(['bottom', 'middle', 'top'].map(presenceOpacity)).toEqual([1, 1, 1])
  })
})
