import { OrthographicCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { layerSheet } from '../stage/sheets/sheetBox'
import { fitSheetsToOwnShapes, sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { sheetsSeen } from './sheetsSeen'

/** A bakery on two floors: the shop, and over it the office, which is as large as one desk. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  const shop = doc.layers[0].id
  doc.layers.push(createLayer('Office', 1, 'office'))
  const at = (id: string, layerId: string, x: number) => (doc.nodes[id] = createNode({ id, layerId, x, z: 0, label: id }))
  at('oven', shop, -2000)
  at('till', shop, 2000)
  at('desk', 'office', 0)
  return doc
}
/** Straight up or down: a point of the stage is the point of the drawing with the same numbers, at every height. */
const ground = (x: number, z: number) => ({ x, z })
const camera = (down: boolean): OrthographicCamera => {
  const made = new OrthographicCamera()
  made.lookAt(0, down ? -1 : 1, 0)
  made.updateMatrixWorld()
  return made
}

const fitted = sheetsFitOwnShapes()
beforeEach(() => fitSheetsToOwnShapes(true))
afterEach(() => fitSheetsToOwnShapes(fitted))

describe('the sheets of the layers as the names read them', () => {
  it('say at a point the layer whose sheet is the nearest to the eye, and the layer of a shape', () => {
    const doc = bakery()
    const shop = doc.layers[0].id
    const { minX } = layerSheet(doc, 'office')
    const down = sheetsSeen(doc, camera(true), ground)!
    expect(minX).toBeGreaterThan(layerSheet(doc, shop).minX)
    expect([down.at(0, 0), down.at(minX - 1, 0), down.at(1e6, 0)]).toEqual(['office', shop, null])
    expect(sheetsSeen(doc, camera(false), ground)!.at(0, 0)).toBe(shop)
    expect([down.of('desk'), down.of('oven'), down.of('gone')]).toEqual(['office', shop, undefined])
  })

  it('are left out where the drawing shows none, or one alone', () => {
    const doc = bakery()
    expect(sheetsSeen({ ...doc, settings: { ...doc.settings, showLayerPlanes: false } }, camera(true), ground)).toBeUndefined()
    expect(sheetsSeen({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: layer.id === 'office' })) }, camera(true), ground)).toBeUndefined()
  })
})
