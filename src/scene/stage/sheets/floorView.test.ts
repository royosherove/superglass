import { OrthographicCamera, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { pickDropHit, pickDropTarget } from '../../handles/dropTarget'
import { pickNode } from '../../interaction/pick'
import { resetDive } from '../../layerDive'
import { sheetRectOf } from '../bounds'
import { stageView } from '../viewState'
import { edgeThroughSheets, pointThroughSheets, pointUnderFloor } from './floorView'
import { floorAlong } from './solid'

/**
 * What a floor hides, asked by the places that each have one condition: the shape a connector's
 * end lands on (`pickNode`), a drop (`pickDropHit`), and what is drawn over everything or works from the
 * document (`pointUnderFloor`: a connector's tags, a shape's line, a callout, the marquee). With no solid layer
 * every one of them answers as it always did.
 */

/** Stack bottom → top: base, mid, top, 200 apart; one shape on each, one above the other. */
function sample(solid: Partial<Record<'base' | 'mid' | 'top', number>> = {}): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.settings.layerSpacing = 200
  for (const layer of doc.layers) {
    const value = solid[layer.id as 'base' | 'mid' | 'top']
    if (value !== undefined) layer.solid = value
    const node = createNode({ id: `on_${layer.id}`, layerId: layer.id })
    doc.nodes[node.id] = node
  }
  return doc
}

const any = (): boolean => true
const only =
  (...ids: string[]) =>
  (node: NodeItem): boolean =>
    ids.includes(node.id)

/** A ray straight down onto the shapes, from high above the stack. */
function down(doc: ArchDocument) {
  const at = doc.nodes.on_base.position
  return { origin: { x: at.x, y: layerElevation(doc, 'top') + 2000, z: at.z }, direction: { x: 0, y: -1, z: 0 } }
}

/** A camera straight above the middle of the stack, looking down. */
function above<T extends PerspectiveCamera | OrthographicCamera>(camera: T, doc: ArchDocument): T {
  const rect = sheetRectOf(doc)
  const x = (rect.minX + rect.maxX) / 2
  const z = (rect.minZ + rect.maxZ) / 2
  camera.position.set(x, layerElevation(doc, 'top') + 3000, z)
  camera.up.set(0, 0, -1)
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld(true)
  return camera
}

beforeEach(() => {
  resetDive()
  stageView.flat = 0
})
afterEach(() => {
  stageView.flat = 1
})

describe('how much of a point shows through the sheets, for what is drawn over everything', () => {
  it('is all of it with no solid sheet or no camera, nothing under a floor, and a share under a sheet in between', () => {
    for (const camera of [above(new PerspectiveCamera(35, 1.6, 1, 100000), sample()), above(new OrthographicCamera(-800, 800, 500, -500, 1, 100000), sample())]) {
      const at = (doc: ArchDocument, layer: string) => pointThroughSheets(camera, doc.nodes.on_base.position.x, layerElevation(doc, layer) + 1, doc.nodes.on_base.position.z, doc)
      expect(at(sample(), 'base')).toBe(1)
      expect(at(sample({ mid: 0.75 }), 'base')).toBeCloseTo(0.25, 9)
      expect(at(sample({ mid: 0.75 }), 'mid')).toBe(1)
      expect(at(sample({ mid: 0.5, top: 0.5 }), 'base')).toBeCloseTo(0.25, 9)
      // Under a floor: nothing, exactly where pointUnderFloor says hidden.
      const floor = sample({ mid: 1 })
      expect(at(floor, 'base')).toBe(0)
      expect(pointUnderFloor(camera, floor.nodes.on_base.position.x, layerElevation(floor, 'base') + 1, floor.nodes.on_base.position.z, floor)).toBe(true)
      expect(at(floor, 'top')).toBe(1)
    }
    const doc = sample({ mid: 0.75 })
    expect(pointThroughSheets(null, 0, layerElevation(doc, 'base') + 1, 0, doc)).toBe(1)
    // The flat view draws no sheet.
    stageView.flat = 1
    const camera = above(new PerspectiveCamera(35, 1.6, 1, 100000), doc)
    expect(pointThroughSheets(camera, doc.nodes.on_base.position.x, layerElevation(doc, 'base') + 1, doc.nodes.on_base.position.z, doc)).toBe(1)
  })
})

describe('how much of a connector shows through the sheets, for its label', () => {
  /** The stack with a second shape on the bottom layer and the connector `e` between the two. */
  function joined(solid: Parameters<typeof sample>[0] = {}): ArchDocument {
    const doc = sample(solid)
    doc.nodes.beside = createNode({ id: 'beside', layerId: 'base', x: doc.nodes.on_base.position.x + 400 })
    doc.edges.e = createEdge({ id: 'e', source: 'on_base', target: 'beside' })
    return doc
  }
  const through = (doc: ArchDocument, id = 'e') => edgeThroughSheets(doc, { id }, above(new PerspectiveCamera(35, 1.6, 1, 100000), doc))

  it('is what the place of its label shows: all of it with no solid sheet, a share under a sheet in between, nothing under a floor', () => {
    expect(through(joined())).toBe(1)
    expect(through(joined({ mid: 0.75 }))).toBeCloseTo(0.25, 9)
    expect(through(joined({ mid: 0.5, top: 0.5 }))).toBeCloseTo(0.25, 9)
    expect(through(joined({ mid: 1 }))).toBe(0)
    // A connector the drawing does not have, and a stage with no camera: nothing is held back.
    expect(through(joined({ mid: 0.75 }), 'none')).toBe(1)
    expect(edgeThroughSheets(joined({ mid: 0.75 }), { id: 'e' }, null)).toBe(1)
  })
})

describe('with no solid layer everything answers as it always did', () => {
  it('a ray meets no floor, and no point is under one, whatever the camera', () => {
    for (const doc of [sample(), sample({ mid: 0.5, top: 0.99 })]) {
      expect(floorAlong(doc, down(doc))).toBeNull()
      const at = doc.nodes.on_base.position
      for (const camera of [above(new PerspectiveCamera(35, 1.6, 1, 100000), doc), above(new OrthographicCamera(-800, 800, 500, -500, 1, 100000), doc), null, undefined]) {
        expect(pointUnderFloor(camera, at.x, layerElevation(doc, 'base') + 1, at.z, doc)).toBe(false)
      }
    }
  })

  it('the shape a connector’s end lands on, and a drop, are the nearest along the ray', () => {
    const doc = sample()
    expect(pickNode(doc, down(doc), any)?.id).toBe('on_top')
    expect(pickNode(doc, down(doc), only('on_base', 'on_mid'))?.id).toBe('on_mid')
    expect(pickNode(doc, down(doc), only('on_base'))?.id).toBe('on_base')
    expect(pickDropHit(doc, down(doc), only('on_base'))?.node.id).toBe('on_base')
    expect(pickDropTarget(doc, down(doc), any)?.id).toBe('on_top')
  })
})

describe('under a floor', () => {
  it('a connector’s end and a drop do not land on a shape the solid sheet hides', () => {
    const doc = sample({ mid: 1 })
    // What stands on the floor, and over it, is found as before.
    expect(pickNode(doc, down(doc), any)?.id).toBe('on_top')
    expect(pickNode(doc, down(doc), only('on_base', 'on_mid'))?.id).toBe('on_mid')
    expect(pickDropHit(doc, down(doc), only('on_mid'))?.node.id).toBe('on_mid')
    // What lies under it is not.
    expect(pickNode(doc, down(doc), only('on_base'))).toBeNull()
    expect(pickDropHit(doc, down(doc), only('on_base'))).toBeNull()
    expect(pickDropTarget(doc, down(doc), only('on_base'))).toBeNull()
  })

  it('in the flat view, where no sheet is drawn, nothing is hidden', () => {
    stageView.flat = 1
    const doc = sample({ mid: 1 })
    expect(pickNode(doc, down(doc), only('on_base'))?.id).toBe('on_base')
    expect(pickDropHit(doc, down(doc), only('on_base'))?.node.id).toBe('on_base')
  })

  it('a point under the sheet is hidden from a camera above, with perspective or without; one on it or over it is not', () => {
    const doc = sample({ mid: 1 })
    const at = doc.nodes.on_base.position
    for (const camera of [above(new PerspectiveCamera(35, 1.6, 1, 100000), doc), above(new OrthographicCamera(-800, 800, 500, -500, 1, 100000), doc)]) {
      expect(pointUnderFloor(camera, at.x, layerElevation(doc, 'base') + 1, at.z, doc)).toBe(true)
      expect(pointUnderFloor(camera, at.x, layerElevation(doc, 'mid') + 1, at.z, doc)).toBe(false)
      expect(pointUnderFloor(camera, at.x, layerElevation(doc, 'top') + 1, at.z, doc)).toBe(false)
    }
    // With no camera to ask (the canvas has not mounted) nothing is hidden.
    expect(pointUnderFloor(null, at.x, layerElevation(doc, 'base') + 1, at.z, doc)).toBe(false)
  })

  it('a camera that looks in from the side, under the sheet, still sees what stands there', () => {
    const doc = sample({ mid: 1 })
    const rect = sheetRectOf(doc)
    const camera = new PerspectiveCamera(35, 1.6, 1, 100000)
    const base = layerElevation(doc, 'base')
    camera.position.set(rect.maxX + 3000, base + 100, (rect.minZ + rect.maxZ) / 2)
    camera.lookAt(rect.maxX, base, (rect.minZ + rect.maxZ) / 2)
    camera.updateMatrixWorld(true)
    const at = doc.nodes.on_base.position
    expect(pointUnderFloor(camera, at.x, base + 1, at.z, doc)).toBe(false)
  })
})
