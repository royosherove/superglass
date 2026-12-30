import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { goesRoundItsPair, layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { getRoutes } from '../../geometry/routing'
import { bandBowHeld } from '../../geometry/sankeyBand'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import { settledInto } from '../../geometry/testing/sankeys'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { boxAround, contentBounds, nodeBaseY, sheetRect } from '../../model/geometry'
import type { Box3 } from '../../model/geometry'
import { layerHeights } from '../../model/layerRoom'
import { layerElevation } from '../../model/layers'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { shapesShownIn } from '../../store/selectors'
import { standAsArch } from '../homeLoops/arched'
import { drawLoop, loopsToDraw } from '../homeLoops/sheaves'
import { captionBlock, CAPTION_GAP, nameOnStage } from '../nodes/labelLayout'
import {
  boxCorners,
  captionsBox,
  clipVolume,
  fitBox,
  focusSlab,
  loopsBox,
  pickDistance,
  pickNode,
  shadowVolume,
  shapesBox,
  TAB_REACH,
  visibleElevations,
} from './bounds'
import { keepLayerNames } from './sheets/nameTabs'
import { layerSheet } from './sheets/sheetBox'
import { wordsBox } from '../sankey/labelPlace'
import { fitSheetsToOwnShapes } from './sheets/sheetFit'

// The layout of the loops is counted, and answers what it always answers.
vi.mock('../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../geometry/homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops) }
})

// The heights of the layers are counted too: each asking walks every shape of the drawing.
vi.mock('../../model/layerRoom', async (original) => {
  const real = await original<typeof import('../../model/layerRoom')>()
  return { ...real, layerHeights: vi.fn(real.layerHeights) }
})

afterEach(() => {
  keepLayerNames(true)
  fitSheetsToOwnShapes(true)
})

/** Two layers 240 apart: a box and a tall cylinder on the ground, a box on the upper layer. */
function twoLayers(): ArchDocument {
  const doc = createDocument('test')
  const ground = doc.layers[0]
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  const add = (input: Parameters<typeof createNode>[0]) => {
    const node = createNode(input)
    doc.nodes[node.id] = node
  }
  add({ id: 'a', layerId: ground.id, x: 0, z: 0 }) // 160 × 80 × 28
  add({ id: 'b', layerId: ground.id, kind: 'cylinder', x: 400, z: 100 }) // 120 × 120 × 90
  add({ id: 'c', layerId: upper.id, x: 0, z: 0 })
  return doc
}

describe('each layer sheet around its own shapes: a wide ground under a narrow upper layer', () => {
  /** `twoLayers` with the cylinder of the ground far to the east. */
  function wideGround(): ArchDocument {
    const doc = twoLayers()
    doc.nodes.b.position = { x: 3000, z: 100 }
    return doc
  }
  const withTheGroundHidden = (doc: ArchDocument): ArchDocument => ({ ...doc, layers: doc.layers.map((layer, index) => (index === 0 ? { ...layer, visible: false } : layer)) })
  const plan = (box: ReturnType<typeof fitBox>) => [box.min.x, box.max.x, box.min.z, box.max.z]

  it('the fit holds the sheets of the layers that show: all of them as the one sheet did, and with the wide layer hidden the narrow sheet with its tab and no more', () => {
    const doc = wideGround()
    const one = sheetRect(doc)
    expect(plan(fitBox(doc, undefined, true))).toEqual([one.minX, one.maxX, one.minZ, one.maxZ + TAB_REACH])
    const hidden = withTheGroundHidden(doc)
    const upper = layerSheet(hidden, 'l_upper')
    expect(upper.maxX).toBeLessThan(1000)
    expect(plan(fitBox(hidden, undefined, true))).toEqual([upper.minX, upper.maxX, upper.minZ, upper.maxZ + TAB_REACH])
  })

  it('with every sheet as large as the whole drawing the fit holds the one sheet, a layer hidden or not, as it always did', () => {
    fitSheetsToOwnShapes(false)
    const hidden = withTheGroundHidden(wideGround())
    const one = sheetRect(hidden)
    expect(plan(fitBox(hidden, undefined, true))).toEqual([one.minX, one.maxX, one.minZ, one.maxZ + TAB_REACH])
  })

  it('the clip of the camera is kept for a document and reckoned anew when the choice turns under it', () => {
    // A least sheet that reaches past the one sheet around all the shapes: the stack is another box each way.
    const doc = twoLayers()
    doc.nodes.a.size = { ...doc.nodes.a.size, width: 40, depth: 40 }
    delete doc.nodes.b
    doc.nodes.c.position = { x: 2000, z: 0 }
    const west = (volume: ReturnType<typeof clipVolume>) => Math.min(...volume.corners.map((corner) => corner.x))
    const own = clipVolume(doc)
    expect(clipVolume(doc)).toBe(own)
    // As far past the west edge of the stack as a tab reaches.
    expect(west(own)).toBe(-160 - TAB_REACH)
    fitSheetsToOwnShapes(false)
    expect(west(clipVolume(doc))).toBe(-140 - TAB_REACH)
    fitSheetsToOwnShapes(true)
    expect(west(clipVolume(doc))).toBe(-160 - TAB_REACH)
  })

  it('while diving, empty space under the pointer is a sheet only where that sheet lies: beside the narrow sheet the ray goes on to the wide one under it', () => {
    const doc = wideGround()
    const down = new THREE.Vector3(0, -1, 0)
    const dive = { activeLayerId: doc.layers[0].id, dive: true }
    // Over the upper sheet, beside its one shape: the upper sheet, 240 up.
    expect(pickDistance(doc, new THREE.Vector3(150, 1000, 120), down, dive)).toBeCloseTo(1000 - 240, 6)
    // East of the upper sheet, over the ground's: the ground.
    expect(pickDistance(doc, new THREE.Vector3(2000, 1000, 120), down, dive)).toBeCloseTo(1000, 6)
  })
})

describe('what to frame', () => {
  it('everything visible holds the words beside the bars of a Sankey, which reach past its bars', () => {
    const doc = settledInto(budget())
    const words = wordsBox(doc)!
    const bars = contentBounds(doc)
    expect(words.min.x).toBeLessThan(bars.min.x)
    expect(words.max.x).toBeGreaterThan(bars.max.x)
    for (const spatial of [false, true]) {
      const fit = fitBox(doc, undefined, spatial)
      expect(fit.min.x).toBeLessThanOrEqual(words.min.x)
      expect(fit.max.x).toBeGreaterThanOrEqual(words.max.x)
    }
  })

  it('everything visible holds a bent band of a Sankey where it leaves the two ends of its line: as far as its line goes and half its width more', () => {
    const flat = settledInto(budget())
    const lowest = Object.keys(flat.edges).reduce((best, id) => (getRoutes(flat).get(id)!.points[1].z > getRoutes(flat).get(best)!.points[1].z ? id : best))
    const straight = getRoutes(flat).get(lowest)!
    const bow = bandBowHeld(straight.points[0], straight.points[1], straight.reach! * 2, 1e9)
    const doc = { ...flat, edges: { ...flat.edges, [lowest]: { ...flat.edges[lowest], bow } } }
    const bent = getRoutes(doc).get(lowest)!
    const farthest = Math.max(...bent.samples.map((point) => point.z)) + bent.reach!
    for (const spatial of [false, true]) {
      const [before, fit] = [fitBox(flat, undefined, spatial), fitBox(doc, undefined, spatial)]
      expect(farthest).toBeGreaterThan(before.max.z)
      expect(fit.max.z).toBeGreaterThanOrEqual(farthest)
      expect([fit.min.x, fit.max.x, fit.min.z, fit.min.y, fit.max.y]).toEqual([before.min.x, before.max.x, before.min.z, before.min.y, before.max.y])
    }
  })

  it('everything visible holds a Sankey that steps down up to the top of its highest bars, and its bands with them', () => {
    const flat = settledInto(budget())
    const stepped = budget()
    stepped.sankeys = { sk1: { ...sankeyRecord(), fall: 40 } }
    const stairs = settledInto(stepped)
    const [level, raised] = [fitBox(flat, undefined, true), fitBox(stairs, undefined, true)]
    // Three columns: the first stands two steps over the last, and the bands leave it 3 above its base.
    expect(raised.max.y - level.max.y).toBe(80)
    expect(raised.max.y).toBeGreaterThan(nodeBaseY(stairs, stairs.nodes.Salary) + 3)
    expect(raised.min.y).toBe(level.min.y)
    expect([raised.min.x, raised.max.x, raised.min.z, raised.max.z]).toEqual([level.min.x, level.max.x, level.min.z, level.max.z])
  })

  it('2D: everything visible', () => {
    const box = fitBox(twoLayers(), undefined, false)
    expect(box.min.x).toBe(-80)
    expect(box.max.x).toBe(460)
    expect(box.min.y).toBe(0)
    expect(box.max.y).toBe(240 + 28)
  })

  it('3D: the sheets and their name tabs are part of the picture', () => {
    const doc = twoLayers()
    const rect = sheetRect(doc)
    // the reach of the tabs is past the edges nearest the camera: the south ones as a diagram opens
    const box = fitBox(doc, undefined, true)
    expect(box.min.x).toBe(rect.minX)
    expect(box.max.x).toBe(rect.maxX)
    expect(box.min.z).toBe(rect.minZ)
    expect(box.max.z).toBe(rect.maxZ + TAB_REACH)
    // and the north ones when the stack is seen from the north
    const fromNorth = fitBox(doc, undefined, true, null, true)
    expect(fromNorth.min.z).toBe(rect.minZ - TAB_REACH)
    expect(fromNorth.max.z).toBe(rect.maxZ)
  })

  it('3D with the sheets switched off and the names of the layers switched off with them: just the content', () => {
    const doc = twoLayers()
    doc.settings.showLayerPlanes = false
    keepLayerNames(false)
    expect(fitBox(doc, undefined, true)).toEqual(fitBox(doc, undefined, false))
  })

  it('3D with the sheets shown and the names of the layers switched off: the sheets, with no reach for a name', () => {
    const doc = twoLayers()
    const named = fitBox(doc, undefined, true)
    const fromNorth = fitBox(doc, undefined, true, null, true)
    keepLayerNames(false)
    const bare = fitBox(doc, undefined, true)
    expect(named.max.z - bare.max.z).toBe(TAB_REACH)
    expect(bare.min.z - fromNorth.min.z).toBe(TAB_REACH)
    expect([bare.min.x, bare.max.x]).toEqual([named.min.x, named.max.x])
    expect(fitBox(doc, undefined, true, null, true)).toEqual(bare)
  })

  it('3D with the sheets switched off while the names of the layers stay: what it is with the sheets, from the south and from the north', () => {
    const doc = twoLayers()
    const withSheets = [fitBox(doc, undefined, true), fitBox(doc, undefined, true, null, true)]
    doc.settings.showLayerPlanes = false
    expect([fitBox(doc, undefined, true), fitBox(doc, undefined, true, null, true)]).toEqual(withSheets)
  })

  it('connectors are content too: one that swings wide of its shapes is not cut off', () => {
    const doc = twoLayers()
    const bare = fitBox(doc, undefined, false)
    // from the cylinder's east side round to the box's west side: the route has to go around both
    const edge = createEdge({ id: 'e', source: 'b', target: 'a', sourceSide: 'e', targetSide: 'w' })
    doc.edges[edge.id] = edge
    const route = getRoutes(doc).get('e')
    expect(route).toBeDefined()
    const xs = route?.points.map((p) => p.x) ?? []
    expect(Math.max(...xs)).toBeGreaterThan(bare.max.x)
    const box = fitBox(doc, undefined, false)
    expect(box.max.x).toBeCloseTo(Math.max(...xs))
    expect(box.min.x).toBeCloseTo(Math.min(bare.min.x, ...xs))
    // a connector to a hidden layer is drawn only as a line that fades from its shown shape: the frame leaves it out
    const up = createEdge({ id: 'up', source: 'b', target: 'c', sourceSide: 'e', targetSide: 'e' })
    doc.edges = { up }
    doc.layers[1].visible = false
    expect(fitBox(doc, undefined, false).max.x).toBe(460)
  })

  it('specific shapes: only those, sheets or not', () => {
    const box = fitBox(twoLayers(), ['b'], true)
    expect(box.min.x).toBe(340)
    expect(box.max.x).toBe(460)
    expect(box.max.y).toBe(90)
  })

  it('hidden layers do not count', () => {
    const doc = twoLayers()
    doc.layers[1].visible = false
    expect(visibleElevations(doc)).toEqual([0])
    expect(fitBox(doc, undefined, true).max.y).toBe(90)
  })

  it('an empty document frames its (empty) sheet', () => {
    const doc = createDocument('empty')
    const box = fitBox(doc, undefined, false)
    expect(box.max.x - box.min.x).toBeGreaterThan(100)
    expect(boxCorners(box)).toHaveLength(8)
  })
})

describe('names under shapes are part of what is framed', () => {
  /** `twoLayers()` plus a person south of everything, whose name lies under it: 64 × 72, at (0, 300). */
  function withPerson(label = 'On call person'): ArchDocument {
    const doc = twoLayers()
    const person = createNode({ id: 'p', layerId: doc.layers[0].id, kind: 'person', label, x: 0, z: 300 })
    doc.nodes[person.id] = person
    return doc
  }

  it('2D: the frame reaches to the bottom of the lowest name, not just to the lowest footprint', () => {
    const doc = withPerson()
    const block = captionBlock(doc.nodes.p)
    expect(block).not.toBeNull()
    const box = fitBox(doc, undefined, false)
    // the footprint ends at 300 + 36; the name starts a gap below it and runs its lines further south
    expect(box.max.z).toBeCloseTo(336 + CAPTION_GAP + (block?.depth ?? 0))
    expect(box.max.z).toBeGreaterThan(336 + CAPTION_GAP + 13)
    // a shape with its name on its face frames as before
    expect(fitBox(twoLayers(), undefined, false).max.z).toBe(160)
  })

  it('a name wider than its shape widens the frame; an empty name adds nothing', () => {
    const doc = withPerson('Somebody with a very long name')
    doc.nodes.p.position.x = -300
    const box = fitBox(doc, ['p'], false)
    const block = captionBlock(doc.nodes.p)
    expect(block?.width).toBeGreaterThan(64)
    expect(box.min.x).toBeCloseTo(-300 - (block?.width ?? 0) / 2)
    expect(box.max.x).toBeCloseTo(-300 + (block?.width ?? 0) / 2)
    doc.nodes.p.label = '  '
    expect(captionsBox(doc, [doc.nodes.p])).toBeNull()
    expect(fitBox(doc, ['p'], false).max.z).toBe(336)
  })

  it('the name of a rotated shape stays level: it is framed under the south of the stage', () => {
    const doc = withPerson()
    doc.nodes.p.rotation = 90
    const name = nameOnStage(doc.nodes.p)!
    const box = captionsBox(doc, [doc.nodes.p])
    expect(box?.min.x).toBeCloseTo(-name.halfWidth)
    expect(box?.max.x).toBeCloseTo(name.halfWidth)
    expect(box?.min.z).toBeCloseTo(300 + name.top)
    expect(box?.max.z).toBeCloseTo(300 + name.bottom)
    expect(box?.min.y).toBe(0)
  })

  it('the selection, a named shape and what "show only" leaves on the stage are framed with their names too', () => {
    const doc = withPerson()
    const bottom = 336 + CAPTION_GAP + (captionBlock(doc.nodes.p)?.depth ?? 0)
    expect(fitBox(doc, ['p'], false).max.z).toBeCloseTo(bottom)
    expect(fitBox(doc, undefined, false, new Set(['a', 'p'])).max.z).toBeCloseTo(bottom)
    expect(shapesBox(doc, ['a', 'p'], false).max.z).toBeCloseTo(bottom)
    // a name on a hidden layer is not drawn, so it is not framed
    doc.nodes.p.layerId = doc.layers[1].id
    doc.layers[1].visible = false
    expect(fitBox(doc, undefined, false).max.z).toBe(160)
  })

  it('3D: names that lie flat count; names that face the camera hover over their shapes and do not', () => {
    // No sheet and no name of a layer is on the stage: the content alone says how far south the box goes.
    keepLayerNames(false)
    const doc = withPerson()
    doc.settings.showLayerPlanes = false
    const bottom = 336 + CAPTION_GAP + (captionBlock(doc.nodes.p)?.depth ?? 0)
    expect(fitBox(doc, undefined, true).max.z).toBeCloseTo(bottom)
    expect(fitBox(doc, ['p'], true).max.z).toBeCloseTo(bottom)
    const facing = withPerson()
    facing.settings.showLayerPlanes = false
    facing.settings.labelMode = 'billboard'
    expect(fitBox(facing, undefined, true).max.z).toBe(336)
    expect(fitBox(facing, ['p'], true).max.z).toBe(336)
    // the 2D view always draws the name underneath
    expect(fitBox(facing, undefined, false).max.z).toBeCloseTo(bottom)
  })
})

describe('clip volume and focus band', () => {
  it('holds every layer and every shape, with room to spare', () => {
    const doc = twoLayers()
    const { corners, reach } = clipVolume(doc)
    const ys = corners.map((c) => c.y)
    expect(Math.min(...ys)).toBeLessThanOrEqual(0)
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(268)
    expect(reach).toBeGreaterThan(400)
    // the name tabs on either side of the sheets are inside it, wherever the camera is
    const rect = sheetRect(doc)
    const zs = corners.map((c) => c.z)
    expect(Math.min(...zs)).toBeLessThanOrEqual(rect.minZ - TAB_REACH)
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(rect.maxZ + TAB_REACH)
    expect(clipVolume(doc)).toBe(clipVolume(doc))
  })

  it('the focus band runs from the lowest visible layer to the top of the tallest visible shape', () => {
    const doc = twoLayers()
    expect(focusSlab(doc)).toEqual({ min: 0, max: 268 })
    doc.layers[1].visible = false
    expect(focusSlab(doc)).toEqual({ min: 0, max: 90 })
  })

  it('layers under the ground reach below zero', () => {
    const doc = twoLayers()
    doc.groundLayerId = 'l_upper'
    expect(focusSlab(doc).min).toBe(-240)
  })
})

describe('shadow volume', () => {
  it('is the box of the visible shapes, down to the lowest visible layer', () => {
    const doc = twoLayers()
    const volume = shadowVolume(doc)
    expect(volume?.casters).toHaveLength(8)
    expect(volume?.floor).toBe(0)
  })

  it('is nothing when nothing can cast', () => {
    expect(shadowVolume(createDocument('empty'))).toBeNull()
  })
})

describe('what is under the pointer', () => {
  const down = new THREE.Vector3(0, -1, 0)
  const from = (x: number, z: number) => new THREE.Vector3(x, 500, z)

  it('hits the top of a shape', () => {
    const doc = twoLayers()
    doc.layers[1].visible = false
    const opts = { activeLayerId: doc.layers[0].id }
    expect(pickDistance(doc, from(10, 5), down, opts)).toBeCloseTo(500 - 28)
    expect(pickDistance(doc, from(400, 100), down, opts)).toBeCloseTo(500 - 90)
  })

  it('hits the nearest shape first: the one on the upper layer', () => {
    const doc = twoLayers()
    expect(pickDistance(doc, from(10, 5), down, { activeLayerId: doc.layers[0].id })).toBeCloseTo(500 - 268)
  })

  it('falls back to the active layer’s plane on empty space', () => {
    const doc = twoLayers()
    expect(pickDistance(doc, from(-300, 300), down, { activeLayerId: doc.layers[0].id })).toBeCloseTo(500)
    expect(pickDistance(doc, from(-300, 300), down, { activeLayerId: 'l_upper' })).toBeCloseTo(260)
  })

  it('finds nothing when the ray leaves the diagram, or the active layer is hidden', () => {
    const doc = twoLayers()
    const opts = { activeLayerId: doc.layers[0].id }
    expect(pickDistance(doc, from(-300, 300), new THREE.Vector3(0, 1, 0), opts)).toBeNull()
    doc.layers[0].visible = false
    expect(pickDistance(doc, from(-300, 300), down, opts)).toBeNull()
  })

  it('respects a shape’s rotation', () => {
    const doc = twoLayers()
    doc.layers[1].visible = false
    doc.nodes.a.rotation = 90 // the 160 × 80 box now spans 80 in x and 160 in z
    expect(pickDistance(doc, from(60, 0), down, { activeLayerId: 'none' })).toBeNull()
    expect(pickDistance(doc, from(0, 70), down, { activeLayerId: 'none' })).toBeCloseTo(472)
  })

  it('hits a side when coming in at an angle', () => {
    const doc = twoLayers()
    doc.layers[1].visible = false
    // level ray travelling north toward the south face of box "a" (z = +40), at half its height
    const t = pickDistance(doc, new THREE.Vector3(0, 14, 300), new THREE.Vector3(0, 0, -1), { activeLayerId: 'none' })
    expect(t).toBeCloseTo(260)
  })
})

describe('diving through layers', () => {
  const down = new THREE.Vector3(0, -1, 0)
  const from = (x: number, z: number) => new THREE.Vector3(x, 500, z)
  const ghosts = new Set(['l_upper'])

  it('empty space is the highest solid sheet under the pointer, whatever the active layer', () => {
    const doc = twoLayers()
    const ground = doc.layers[0].id
    // inside the sheets: the upper sheet comes first
    expect(pickDistance(doc, from(-150, 150), down, { activeLayerId: ground, dive: true })).toBeCloseTo(260)
    // outside the sheets there is only the active layer's plane
    expect(pickDistance(doc, from(-5000, 0), down, { activeLayerId: ground, dive: true })).toBeCloseTo(500)
  })

  it('a ghosted layer is passed through: the next step heads for the layer below', () => {
    const doc = twoLayers()
    const ground = doc.layers[0].id
    // over the shape on the (ghosted) upper layer: the shape below it is what counts
    expect(pickDistance(doc, from(10, 5), down, { activeLayerId: ground, dive: true, ghosts })).toBeCloseTo(500 - 28)
    // over empty sheet: the ground sheet, not the ghost above it
    expect(pickDistance(doc, from(-150, 150), down, { activeLayerId: ground, dive: true, ghosts })).toBeCloseTo(500)
    // a ghosted active layer offers no plane to aim at
    expect(pickDistance(doc, from(-5000, 0), down, { activeLayerId: 'l_upper', ghosts })).toBeNull()
  })

  it('a shape on a layer that can fade stands for its layer: the camera has to get past a tall one', () => {
    const doc = twoLayers()
    const ground = doc.layers[0].id
    doc.nodes.c.size.height = 200
    // not diving: the top of the shape is what the camera closes in on, and never passes
    expect(pickDistance(doc, from(10, 5), down, { activeLayerId: ground })).toBeCloseTo(500 - 440)
    // diving: the plane of the upper layer, 200 further on, which is where that layer lets go
    expect(pickDistance(doc, from(10, 5), down, { activeLayerId: ground, dive: true })).toBeCloseTo(500 - 240)
    // the lowest layer never fades, so its shapes stay solid ground
    expect(pickDistance(doc, from(400, 100), down, { activeLayerId: ground, dive: true })).toBeCloseTo(500 - 90)
    // seen from underneath, the shape is what is in the way
    const up = new THREE.Vector3(0, 1, 0)
    expect(pickDistance(doc, new THREE.Vector3(10, 100, 5), up, { activeLayerId: ground, dive: true })).toBeCloseTo(140)
    // with the layers collapsed onto one plane nothing fades
    doc.settings.layerSpacing = 0
    expect(pickDistance(doc, from(10, 5), down, { activeLayerId: ground, dive: true })).toBeCloseTo(500 - 200)
  })

  it('the focus band leaves the ghosted layers out', () => {
    const doc = twoLayers()
    expect(focusSlab(doc)).toEqual({ min: 0, max: 268 })
    expect(focusSlab(doc, ghosts)).toEqual({ min: 0, max: 90 })
    // with everything ghosted there is nothing better than the whole stack
    expect(focusSlab(doc, new Set([doc.layers[0].id, 'l_upper']))).toEqual({ min: 0, max: 268 })
  })
})

describe('show only (§4.17)', () => {
  it('frames the shapes that are shown and the connectors between them, without the sheets', () => {
    const doc = twoLayers()
    const edge = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges[edge.id] = edge
    const everything = fitBox(doc, undefined, true)
    const shown = fitBox(doc, undefined, true, new Set(['a']))
    // the box on the ground alone: 160 × 80, and not the layer above it
    expect(shown.max.x - shown.min.x).toBeCloseTo(160)
    expect(shown.max.z - shown.min.z).toBeCloseTo(80)
    expect(shown.max.y).toBeLessThan(everything.max.y)
    // with both ends shown, their connector counts too
    const pair = fitBox(doc, undefined, true, new Set(['a', 'b']))
    expect(pair.max.x).toBeGreaterThanOrEqual(400)
    expect(pair.max.x).toBeLessThan(everything.max.x + 1)
    // a set with nothing on a visible layer falls back to everything
    expect(fitBox(doc, undefined, true, new Set(['gone']))).toEqual(everything)
    // and named shapes are framed as asked whatever is shown
    expect(fitBox(doc, ['c'], true, new Set(['a']))).toEqual(fitBox(doc, ['c'], true))
  })

  it('does not pick a shape that is out of sight, nor one on a ghosted layer', () => {
    const doc = twoLayers()
    const down = new THREE.Vector3(0, -1, 0)
    const above = new THREE.Vector3(10, 500, 5)
    expect(pickNode(doc, above, down)?.node.id).toBe('c')
    expect(pickNode(doc, above, down, new Set(['l_upper']))?.node.id).toBe('a')
    expect(pickNode(doc, above, down, undefined, new Set(['a']))?.node.id).toBe('a')
    expect(pickNode(doc, above, down, new Set(['l_upper']), new Set(['b']))).toBeNull()
    expect(pickNode(doc, new THREE.Vector3(2000, 500, 0), down)).toBeNull()
    // wheel zoom heads for what is on the stage
    const opts = { activeLayerId: doc.layers[0].id, shown: new Set(['a']) }
    expect(pickDistance(doc, above, down, opts)).toBeCloseTo(500 - 28)
  })
})

describe('the loops are part of what is framed', () => {
  /** A drawing by its shapes that are shown: all of a visible layer, or those that "show only" left of them. */
  const shownOf = (doc: ArchDocument, only?: readonly string[]) => shapesShownIn(doc, only ?? null)

  /** Every point that the flat view draws of every loop of a drawing. */
  const drawnPoints = (doc: ArchDocument, only?: readonly string[]) => loopsToDraw(doc, layoutHomeLoops(doc, { shown: shownOf(doc, only) }), 12).flatMap((loop) => drawLoop(loop).segments)

  /** The box of the loops of a drawing in which a loop is drawn. */
  const boxOf = (doc: ArchDocument, only?: readonly string[]): Box3 => {
    const box = loopsBox(doc, only ? new Set(only) : null)
    if (!box) throw new Error('No loop of the drawing is drawn.')
    return box
  }

  const ring = () =>
    drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 600, z: 0 },
      ],
      [['a', 'b']],
    )
  const aslant = () =>
    drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 600, z: 150 },
      ],
      [['a', 'b']],
    )
  const roundItsPair = () =>
    drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 20, z: 10, layer: 'upper' },
      ],
      [['a', 'b']],
    )
  const bent = () =>
    passing(
      drawingOf(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 800, z: 0 },
          { id: 'p1', x: 250, z: -420 },
          { id: 'p2', x: 550, z: -420 },
        ],
        [['a', 'b']],
      ),
      'a>b',
      'a',
      ['p1', 'p2'],
    )
  const twoOfOneHome = () =>
    drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 600, z: 0 },
        { id: 'c', x: 600, z: 200 },
      ],
      [
        ['a', 'b'],
        ['a', 'c'],
      ],
    )

  it.each<[string, () => ArchDocument, readonly string[] | undefined]>([
    ['a plain ring wider than its two shapes', ring, undefined],
    ['a ring that runs aslant', aslant, undefined],
    ['a ring round its pair', roundItsPair, undefined],
    ['a loop bent to two far shapes that it passes', bent, undefined],
    ['a loop that shares its home, with "show only" on its own two shapes', twoOfOneHome, ['a', 'b']],
  ])('with the shapes it holds every point that the flat view draws of %s, and reaches no further than they do', (_, drawing, only) => {
    const doc = drawing()
    const points = drawnPoints(doc, only)
    expect(points.length).toBeGreaterThan(0)
    const shapes = shapesBox(doc, [...shownOf(doc, only)], false)
    const framed = boxAround([shapes, boxOf(doc, only)])
    // The loop reaches past its shapes: the shapes alone would cut it.
    expect(framed).not.toEqual(shapes)
    for (const side of ['x', 'z'] as const) {
      const drawn = points.map((point) => point[side])
      expect(framed.min[side]).toBeLessThanOrEqual(Math.min(...drawn) + 1e-6)
      expect(framed.max[side]).toBeGreaterThanOrEqual(Math.max(...drawn) - 1e-6)
      expect(framed.min[side]).toBeGreaterThanOrEqual(Math.min(shapes.min[side], ...drawn) - 1)
      expect(framed.max[side]).toBeLessThanOrEqual(Math.max(shapes.max[side], ...drawn) + 1)
    }
  })

  it('the drawings of these rows are what they are called: one loop goes round its pair, one is bent', () => {
    const { a, b } = roundItsPair().nodes
    expect(goesRoundItsPair(a, b)).toBe(true)
    const doc = bent()
    expect(layoutHomeLoops(doc).get('a>b')?.bend).toBeDefined()
    expect(boxOf(doc).min.z).toBeLessThan(-380)
  })

  it('a loop counts where the stage draws it: not with its end on a hidden layer, not with its end taken off by "show only", not where nothing of it can be drawn', () => {
    const hidden = roundItsPair()
    hidden.layers[1].visible = false
    expect(loopsBox(hidden)).toBeNull()
    expect(loopsBox(ring(), new Set(['a']))).toBeNull()
    expect(boxOf(ring(), ['a', 'b'])).toEqual(boxOf(ring()))
    const onEachOther = drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 0, z: 0 },
      ],
      [['a', 'b']],
    )
    expect(layoutHomeLoops(onEachOther).get('a>b')?.unseen).toBe(true)
    expect(loopsBox(onEachOther)).toBeNull()
    expect(loopsBox(drawingOf([{ id: 'a', x: 0, z: 0 }], []))).toBeNull()
  })

  it('the layout is handed the shapes that the stage hands it, and no loop that a hand is drawing out', () => {
    const doc = twoOfOneHome()
    doc.layers.push(createLayer('Hidden', 1, 'l_hidden'))
    doc.layers[1].visible = false
    doc.nodes.d = createNode({ id: 'd', layerId: 'l_hidden', x: 0, z: 400 })
    const asked = vi.mocked(layoutHomeLoops)
    for (const only of [undefined, ['a', 'b', 'd']]) {
      asked.mockClear()
      loopsBox(doc, only ? new Set(only) : null)
      expect(asked).toHaveBeenCalledTimes(1)
      const [, handed] = asked.mock.calls[0]
      expect(handed?.shown).toEqual(shownOf(doc, only))
      expect(handed?.draft).toBeUndefined()
    }
  })

  it('it lies on the floor of the layer of its home, in both views and whichever trip stands as an arch', () => {
    const doc = roundItsPair()
    doc.nodes.c = createNode({ id: 'c', layerId: 'upper', x: 700, z: 0 })
    const { min, max } = boxOf({ ...doc })
    expect([min.y, max.y]).toEqual([layerElevation(doc, doc.nodes.a.layerId), layerElevation(doc, doc.nodes.a.layerId)])
    try {
      standAsArch('wayOut')
      expect(boxOf({ ...doc })).toEqual({ min, max })
    } finally {
      standAsArch('wayBack')
    }
  })

  it('every number of it is finite: a loop between shapes at places that are no numbers, or too far to reckon, adds nothing', () => {
    for (const far of [Number.NaN, Number.POSITIVE_INFINITY, 1e308, -1e308]) {
      const doc = ring()
      doc.nodes.b.position = { x: far, z: 0 }
      doc.nodes.c = createNode({ id: 'c', layerId: doc.layers[0].id, x: 0, z: 500 })
      const alone = loopsBox(doc)
      if (alone) expect(Object.values(alone).flatMap((corner) => Object.values(corner)).every(Number.isFinite)).toBe(true)
    }
  })

  it('the fit of everything holds a loop that reaches past its shapes, in the flat view and in 3D; a fit of named shapes counts no loop', () => {
    for (const drawing of [ring, bent, roundItsPair]) {
      const doc = drawing()
      const loops = boxOf(doc)
      for (const spatial of [false, true]) {
        const framed = fitBox(doc, undefined, spatial)
        expect(boxAround([framed, loops])).toEqual(framed)
        expect(fitBox(doc, ['a', 'b'], spatial)).toEqual(shapesBox(doc, ['a', 'b'], spatial))
      }
    }
    const doc = ring()
    expect(fitBox(doc, undefined, false).min.z).toBeLessThan(shapesBox(doc, ['a', 'b'], false).min.z - 50)
  })

  it('with "show only" a loop counts when both its shapes are shown, as a connector does; a set that names nothing in the picture is not believed', () => {
    const doc = twoOfOneHome()
    const pair = fitBox(doc, undefined, false, new Set(['a', 'b']))
    expect(boxAround([pair, boxOf(doc, ['a', 'b'])])).toEqual(pair)
    expect(pair.min.z).toBeLessThan(shapesBox(doc, ['a', 'b'], false).min.z)
    // the loop to the shape that is out of sight is not counted: the frame ends above it
    expect(pair.max.z).toBeLessThan(doc.nodes.c.position.z)
    expect(fitBox(doc, undefined, false, new Set(['a']))).toEqual(shapesBox(doc, ['a'], false))
    expect(fitBox(doc, undefined, false, new Set(['gone']))).toEqual(fitBox(doc, undefined, false))
  })

  it('a drawing with no loop, and one whose loop lies inside the box of its shapes, is framed to the number as without it', () => {
    const within = () => [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 500, z: 300 },
    ]
    for (const spatial of [false, true]) {
      const bare = fitBox(drawingOf(within(), []), undefined, spatial)
      expect(fitBox(drawingOf(within(), [['a', 'b']]), undefined, spatial)).toEqual(bare)
      expect(fitBox(drawingOf(within(), [['a', 'b']]), undefined, spatial, new Set(['a', 'b']))).toEqual(fitBox(drawingOf(within(), []), undefined, spatial, new Set(['a', 'b'])))
    }
  })

  it('a drawing with as many loops as a file keeps is laid out once, and the heights of its layers are asked once and not once a loop; a second asking of the same drawing and the same shown shapes lays nothing', () => {
    const shapes = Array.from({ length: LIMITS.loops }, (_, at) => [
      { id: `h${at}`, x: (at % 40) * 700, z: Math.floor(at / 40) * 400 },
      { id: `e${at}`, x: (at % 40) * 700 + 400, z: Math.floor(at / 40) * 400 },
    ]).flat()
    const doc = drawingOf(
      shapes,
      Array.from({ length: LIMITS.loops }, (_, at) => [`h${at}`, `e${at}`] as const),
    )
    const asked = vi.mocked(layoutHomeLoops)
    asked.mockClear()
    const heights = vi.mocked(layerHeights)
    heights.mockClear()
    const first = boxOf(doc)
    expect(boxOf(doc)).toBe(first)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(heights.mock.calls.length).toBeLessThanOrEqual(doc.layers.length)
    const some = shapes.slice(0, 80).map(({ id }) => id)
    const fewer = boxOf(doc, some)
    expect(fewer.max.z).toBeLessThan(first.max.z)
    expect(boxOf(doc, [...some])).toBe(fewer)
    expect(asked).toHaveBeenCalledTimes(2)
  })
})
