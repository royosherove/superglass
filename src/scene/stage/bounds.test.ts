import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { sheetRect } from '../../model/geometry'
import type { ArchDocument } from '../../model/types'
import { captionBlock, CAPTION_GAP } from '../nodes/labelLayout'
import {
  boxCorners,
  captionsBox,
  clipVolume,
  fitBox,
  focusSlab,
  pickDistance,
  pickNode,
  shadowVolume,
  shapesBox,
  sheetRectOf,
  TAB_REACH,
  visibleElevations,
} from './bounds'
import { keepLayerNames } from './sheets/nameTabs'

afterEach(() => keepLayerNames(true))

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

describe('sheet rectangle cache', () => {
  it('is the model’s sheet rectangle, computed once per document', () => {
    const doc = twoLayers()
    expect(sheetRectOf(doc)).toEqual(sheetRect(doc))
    expect(sheetRectOf(doc)).toBe(sheetRectOf(doc))
  })
})

describe('what to frame', () => {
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
    // the tabs hang from the edges nearest the camera: the south ones as a diagram opens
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

  it('the name turns with its shape', () => {
    const doc = withPerson()
    doc.nodes.p.rotation = 90
    const block = captionBlock(doc.nodes.p)
    const box = captionsBox(doc, [doc.nodes.p])
    // a quarter turn carries what was south of the shape to its west
    expect(box?.min.x).toBeCloseTo(-(36 + CAPTION_GAP + (block?.depth ?? 0)))
    expect(box?.max.x).toBeCloseTo(-(36 + CAPTION_GAP))
    expect(box?.min.z).toBeCloseTo(300 - (block?.width ?? 0) / 2)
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
