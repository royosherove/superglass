import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from './defaults'
import { floorSheets, layerTaking } from './layerAcross'
import type { FloorSheet } from './layerAcross'
import { keepSheetBox } from './layerSheet'
import { sheetBoxRect } from './sheetPlace'
import { keepBeside } from './storey'
import type { ArchDocument, Layer } from './types'

/** A square sheet of 400 by 400 about that middle. */
function square(id: string, x: number, z = 0): FloorSheet {
  return { id, rect: sheetBoxRect({ x, z, width: 400, depth: 400 }), rim: null }
}

const WEB = square('web', -300)
const DATA = square('data', 300)

describe('which layer of its floor takes a thing by the place of its middle', () => {
  it('on the sheet of a mate and off the sheet of its own layer: the mate', () => {
    expect(layerTaking([WEB, DATA], 'web', { x: 300, z: 0 })).toBe('data')
  })

  it('on its own sheet, and on open ground between the sheets: the layer it is on', () => {
    expect(layerTaking([WEB, DATA], 'web', { x: -300, z: 0 })).toBe('web')
    expect(layerTaking([WEB, DATA], 'web', { x: 0, z: 0 })).toBe('web')
  })

  it('out past the far edge of the mate that took it: still the mate', () => {
    expect(layerTaking([WEB, DATA], 'data', { x: 900, z: 0 })).toBe('data')
  })

  it('back on the sheet it came from: that layer again', () => {
    expect(layerTaking([WEB, DATA], 'data', { x: -300, z: 0 })).toBe('web')
  })

  it('where its own sheet and that of a mate both hold the place: the layer it is on', () => {
    const wide = square('data', 0)
    expect(layerTaking([WEB, wide], 'web', { x: -150, z: 0 })).toBe('web')
    expect(layerTaking([WEB, wide], 'data', { x: -150, z: 0 })).toBe('data')
  })

  it('where the sheets of several mates hold the place: the first of the list', () => {
    const cache = square('cache', 350)
    expect(layerTaking([WEB, DATA, cache], 'web', { x: 320, z: 0 })).toBe('data')
    expect(layerTaking([WEB, cache, DATA], 'web', { x: 320, z: 0 })).toBe('cache')
  })

  it('a sheet with an outline of its own takes a thing inside its rim, not in the bare corner of its box', () => {
    const round: FloorSheet = { ...DATA, rim: [{ x: 300, z: -200 }, { x: 500, z: 0 }, { x: 300, z: 200 }, { x: 100, z: 0 }] }
    expect(layerTaking([WEB, round], 'web', { x: 300, z: 0 })).toBe('data')
    expect(layerTaking([WEB, round], 'web', { x: 480, z: 180 })).toBe('web')
  })

  it('a floor of one layer: the layer it is on', () => {
    expect(layerTaking([WEB], 'web', { x: 300, z: 0 })).toBe('web')
    expect(layerTaking([], 'web', { x: 300, z: 0 })).toBe('web')
  })

  it('on a layer whose sheet does not count: the mate whose sheet holds its middle, and its own layer on open ground', () => {
    expect(layerTaking([DATA], 'web', { x: 300, z: 0 })).toBe('data')
    expect(layerTaking([DATA], 'web', { x: -300, z: 0 })).toBe('web')
  })
})

/** A layer that stands beside the one before it and keeps a box of 400 by 400 about that middle. */
function mate(name: string, order: number, id: string, x: number): Layer {
  const layer = createLayer(name, order, id)
  keepBeside(layer, true)
  keepSheetBox(layer, { x, z: 0, width: 400, depth: 400 })
  return layer
}

/** One floor of two layers side by side, each with a kept box and one shape, and a layer above them. */
function sideBySide(): ArchDocument {
  const doc = createDocument('test')
  doc.layers[0].id = doc.groundLayerId = 'web'
  keepSheetBox(doc.layers[0], { x: -300, z: 0, width: 400, depth: 400 })
  doc.layers.push(mate('Data', 1, 'data', 300), createLayer('Above', 2, 'above'))
  doc.nodes.a = createNode({ id: 'a', layerId: 'web', x: -300, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'data', x: 300, z: 0 })
  doc.nodes.c = createNode({ id: 'c', layerId: 'above', x: 0, z: 0 })
  return doc
}

const ids = (sheets: readonly FloorSheet[]) => sheets.map((sheet) => sheet.id)
const NONE: ReadonlySet<string> = new Set()

describe('the sheets of a floor that may take a thing, reckoned without the things in hand', () => {
  it('the layers of the floor of that layer, in the order of the list, each where its sheet lies', () => {
    const doc = sideBySide()
    expect(floorSheets(doc, 'web', new Set(['a']), true)).toEqual([WEB, DATA])
    expect(ids(floorSheets(doc, 'data', new Set(['b']), true))).toEqual(['web', 'data'])
  })

  it('a thing that already lies across a mate joins it at once: its own sheet is reckoned without it', () => {
    const doc = sideBySide()
    doc.nodes.a.position = { x: 300, z: 100 }
    const place = { x: 300, z: 100 }
    expect(layerTaking(floorSheets(doc, 'web', NONE, true), 'web', place)).toBe('web')
    expect(layerTaking(floorSheets(doc, 'web', new Set(['a']), true), 'web', place)).toBe('data')
  })

  it('a mate that is locked or hidden is no target', () => {
    for (const mark of [{ locked: true }, { visible: false }]) {
      const doc = sideBySide()
      Object.assign(doc.layers[1], mark)
      expect(ids(floorSheets(doc, 'web', new Set(['a']), true))).toEqual(['web'])
    }
  })

  it('a floor of one layer has no sheet that counts', () => {
    expect(floorSheets(sideBySide(), 'above', new Set(['c']), true)).toEqual([])
  })

  it('sheets fitted to their own shapes: a thing on a layer that keeps no box crosses onto the sheet of a mate', () => {
    const doc = sideBySide()
    for (const layer of doc.layers) keepSheetBox(layer, null)
    doc.nodes.a2 = createNode({ id: 'a2', layerId: 'web', x: -500, z: 0 })
    const beside = floorSheets(doc, 'web', new Set(['a']), true)
    expect(ids(beside)).toEqual(['web', 'data'])
    expect(layerTaking(beside, 'web', { x: 300, z: 0 })).toBe('data')
    expect(layerTaking(beside, 'web', { x: -500, z: 0 })).toBe('web')
  })

  it('sheets fitted to their own shapes: the last thing of a layer that keeps no box leaves no sheet behind and crosses', () => {
    const doc = sideBySide()
    for (const layer of doc.layers) keepSheetBox(layer, null)
    const beside = floorSheets(doc, 'web', new Set(['a']), true)
    expect(ids(beside)).toEqual(['data'])
    expect(layerTaking(beside, 'web', doc.nodes.b.position)).toBe('data')
    expect(layerTaking(beside, 'web', { x: -300, z: 0 })).toBe('web')
  })

  it('one sheet for the whole drawing: that sheet is the sheet of a layer that keeps no box, so nothing on it crosses', () => {
    const doc = sideBySide()
    keepSheetBox(doc.layers[0], null)
    doc.nodes.a2 = createNode({ id: 'a2', layerId: 'web', x: -500, z: 0 })
    const beside = floorSheets(doc, 'web', new Set(['a']), false)
    expect(ids(beside)).toEqual(['web', 'data'])
    expect(layerTaking(beside, 'web', { x: 300, z: 0 })).toBe('web')
  })

  it('sheets fitted to their own shapes: a mate that keeps no box is a target by the sheet around its shapes, and none once it has no shape', () => {
    const doc = sideBySide()
    keepSheetBox(doc.layers[1], null)
    const [, data] = floorSheets(doc, 'web', new Set(['a']), true)
    expect(data.id).toBe('data')
    expect(layerTaking([WEB, data], 'web', { x: 300, z: 0 })).toBe('data')
    delete doc.nodes.b
    expect(ids(floorSheets(doc, 'web', new Set(['a']), true))).toEqual(['web'])
  })

  it('a sheet with an outline of its own comes with its rim', () => {
    const doc = sideBySide()
    doc.layers[1].sheetShape = 'circle'
    const [web, data] = floorSheets(doc, 'web', new Set(['a']), true)
    expect(web.rim).toBeNull()
    expect(data.rim?.length).toBeGreaterThan(8)
    expect(layerTaking([web, data], 'web', { x: 300, z: 0 })).toBe('data')
    expect(layerTaking([web, data], 'web', { x: data.rect.maxX - 1, z: data.rect.maxZ - 1 })).toBe('web')
  })
})
