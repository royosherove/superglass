import { OrthographicCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { layerElevation } from '../../../model/layers'
import { SHEET_SHAPES } from '../../../model/layerSheet'
import type { SheetShape } from '../../../model/layerSheet'
import type { ArchDocument, Vec3 } from '../../../model/types'
import { pickNode } from '../../interaction/pick'
import { resetDive } from '../../layerDive'
import { stageView } from '../viewState'
import { pointThroughSheets, pointUnderFloor } from './floorView'
import { layerRim, layerSheet } from './sheetBox'
import { floorAlong, floorsNow, hiddenByFloor, shownThrough } from './solid'
import type { SheetStage } from './solid'

/**
 * What a sheet with an outline of its own hides and where it takes the pointer: inside its rim, and nowhere in
 * the corners of its box that the outline leaves bare. The square sheet answers by its box, as it always did.
 */

const SHAPED = SHEET_SHAPES.filter((shape) => shape !== 'square')

/** Two layers 200 apart, a shape on each; the upper sheet is that solid and has that outline. */
function sample(shape: string | undefined, solid = 1): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), { ...createLayer('Top', 1, 'top'), solid, ...(shape === undefined ? {} : { sheetShape: shape }) }]
  doc.groundLayerId = 'base'
  doc.settings.layerSpacing = 200
  for (const layer of doc.layers) {
    const node = createNode({ id: `on_${layer.id}`, layerId: layer.id })
    doc.nodes[node.id] = node
  }
  return doc
}

/** The 3D view with every layer fully there. */
const STAGE: SheetStage = { flat: 0, presence: () => 1, cutAway: () => false }

/** A place of the lowest plane just inside a corner of the box of the upper sheet. */
function corner(doc: ArchDocument): Vec3 {
  const rect = layerSheet(doc, 'top')
  return { x: rect.maxX - 1, y: layerElevation(doc, 'base'), z: rect.maxZ - 1 }
}

/** The place of the lowest plane under the middle of the upper sheet. */
function middle(doc: ArchDocument): Vec3 {
  const rect = layerSheet(doc, 'top')
  return { x: (rect.minX + rect.maxX) / 2, y: layerElevation(doc, 'base'), z: (rect.minZ + rect.maxZ) / 2 }
}

/** The eye straight above a place, high over the stack. */
const over = (place: Vec3): Vec3 => ({ ...place, y: place.y + 5000 })

/** A ray straight down onto a place from that eye. */
const down = (place: Vec3) => ({ origin: over(place), direction: { x: 0, y: -1, z: 0 } })

/** A camera that looks straight down, as the flat lines of sight of a view from above run. */
function fromAbove(): OrthographicCamera {
  const camera = new OrthographicCamera(-2000, 2000, 2000, -2000, 0.1, 20000)
  camera.position.set(0, 6000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  return camera
}

// The stage as the camera and the pointer ask it: the 3D view, every layer fully there.
beforeEach(() => {
  resetDive()
  stageView.flat = 0
})
afterEach(() => {
  stageView.flat = 1
})

describe.each(SHAPED)('a solid %s sheet', (shape: SheetShape) => {
  it('hides what lies under its middle and nothing under a corner of its box', () => {
    const doc = sample(shape)
    expect(hiddenByFloor(doc, over(middle(doc)), middle(doc), STAGE)).toBe(true)
    expect(hiddenByFloor(doc, over(corner(doc)), corner(doc), STAGE)).toBe(false)
  })

  it('stops a ray inside its rim and lets one through a corner of its box', () => {
    const doc = sample(shape)
    expect(floorAlong(doc, down(middle(doc)), STAGE)).toBeCloseTo(5000 - 200 + 0.5)
    expect(floorAlong(doc, down(corner(doc)), STAGE)).toBeNull()
  })

  it('lets all of a place under a corner of its box through, at every number', () => {
    const doc = sample(shape, 0.5)
    expect(shownThrough(doc, over(middle(doc)), middle(doc), STAGE)).toBe(0.5)
    expect(shownThrough(doc, over(corner(doc)), corner(doc), STAGE)).toBe(1)
  })

  it('says its rim once for a drawing, and the floor carries it', () => {
    const doc = sample(shape)
    const rim = layerRim(doc, 'top')
    expect(rim).not.toBeNull()
    expect(layerRim(doc, 'top')).toBe(rim)
    expect(floorsNow(doc, STAGE)).toEqual([{ y: 200 - 0.5, rect: layerSheet(doc, 'top'), rim }])
  })

  it('is asked the same by the camera of the stage and by the pointer', () => {
    const doc = sample(shape)
    const camera = fromAbove()
    const { x, y, z } = corner(doc)
    expect(pointUnderFloor(camera, x, y, z, doc)).toBe(false)
    expect(pointUnderFloor(camera, middle(doc).x, y, middle(doc).z, doc)).toBe(true)
    // A shape of the lower layer that stands under that corner is pressed through it.
    doc.nodes.on_base.position = { x, z }
    expect(pickNode(doc, down(corner(doc)), () => true)?.id).toBe('on_base')
  })
})

describe('a sheet with no outline of its own', () => {
  it.each([undefined, 'square', 'a word of a later build'])('answers by its box where its layer says %s', (word) => {
    const doc = sample(word)
    expect(layerRim(doc, 'top')).toBeNull()
    expect(floorsNow(doc, STAGE)).toEqual([{ y: 200 - 0.5, rect: layerSheet(doc, 'top'), rim: null }])
    expect(hiddenByFloor(doc, over(corner(doc)), corner(doc), STAGE)).toBe(true)
    expect(floorAlong(doc, down(corner(doc)), STAGE)).toBeCloseTo(5000 - 200 + 0.5)
    const { x, y, z } = corner(doc)
    expect(pointUnderFloor(fromAbove(), x, y, z, doc)).toBe(true)
    expect(pointThroughSheets(fromAbove(), x, y, z, doc)).toBe(0)
  })

  it('lets through what its number says under a corner of its box, as under its middle', () => {
    const doc = sample(undefined, 0.5)
    expect(shownThrough(doc, over(corner(doc)), corner(doc), STAGE)).toBe(0.5)
    expect(shownThrough(doc, over(middle(doc)), middle(doc), STAGE)).toBe(0.5)
  })
})
