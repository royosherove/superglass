import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from './defaults'
import { footprintBounds } from './geometry'
import { applyIsland, islandBox } from './layerIsland'
import type { Island } from './layerIsland'
import { keepSheetBox, keepSheetShape, sheetBoxKept } from './layerSheet'
import { sheetBoxRect, sheetPlaces } from './sheetPlace'
import { storeyRuns } from './storey'
import { harbourPiers } from './testing/harbourPiers'
import { layersNamed } from './testing/storeyStack'
import type { ArchDocument, ID } from './types'
import { EXTENT, LIMITS, parseDocument, serializeDocument } from './validate'

/** The floors of the harbour drawing, the lowest first. */
const floorsOf = (doc: ArchDocument) => storeyRuns(doc.layers)

/** The box of an island on that floor for one shape that goes there from where it stands, or null. */
function boxFor(doc: ArchDocument, floor: number, id: ID) {
  return islandBox(doc, floorsOf(doc)[floor], new Set([id]), doc.nodes[id].position)
}

/** The harbour drawing with one layer changed in place. */
function harbourWith(layerId: ID, change: (layer: ArchDocument['layers'][number]) => void): ArchDocument {
  const doc = harbourPiers()
  change(doc.layers.find((layer) => layer.id === layerId)!)
  return doc
}

/** The sheet around one shape of the harbour drawing that stands at x 0: its footprint with the margin of a sheet. */
const AROUND_THE_MIDDLE = { x: 0, z: 0, width: 400, depth: 320 }

describe('where a send makes an island', () => {
  it('makes one on the open ground between two sheets that are kept, from the floor below and from the floor above', () => {
    expect(boxFor(harbourPiers(), 1, 'buoy')).toEqual(AROUND_THE_MIDDLE)
    expect(boxFor(harbourPiers(), 1, 'hook')).toEqual(AROUND_THE_MIDDLE)
  })

  it('makes none where the sheet of a layer of the floor holds the middle of the shape', () => {
    expect(boxFor(harbourPiers(), 1, 'underWest')).toBeNull()
    expect(boxFor(harbourPiers(), 1, 'underEast')).toBeNull()
  })

  it('makes one beside the one layer of a floor that keeps a box, off its sheet, and none on its sheet', () => {
    expect(boxFor(harbourPiers(), 2, 'depot')).toEqual({ ...AROUND_THE_MIDDLE, x: 600 })
    expect(boxFor(harbourPiers(), 2, 'underEast')).toEqual({ ...AROUND_THE_MIDDLE, x: 600 })
    expect(boxFor(harbourPiers(), 2, 'buoy')).toBeNull()
  })

  it('makes none on a floor where a layer keeps no box: its sheet follows its shapes', () => {
    expect(boxFor(harbourWith('east', (layer) => keepSheetBox(layer, null)), 1, 'buoy')).toBeNull()
    expect(boxFor(harbourWith('water', () => {}), 0, 'shed')).toBeNull()
  })

  it('counts the sheet of a hidden layer and of a locked layer: no island on either', () => {
    expect(boxFor(harbourWith('west', (layer) => (layer.visible = false)), 1, 'underWest')).toBeNull()
    expect(boxFor(harbourWith('east', (layer) => (layer.locked = true)), 1, 'underEast')).toBeNull()
    expect(boxFor(harbourWith('west', (layer) => (layer.visible = false)), 1, 'buoy')).toEqual(AROUND_THE_MIDDLE)
  })

  it('counts a sheet with an outline of its own by its rim: a corner of its box is open ground', () => {
    const doc = harbourWith('west', (layer) => keepSheetShape(layer, 'circle'))
    doc.nodes.corner = createNode({ id: 'corner', layerId: 'water', kind: 'box', x: -780, z: -180 })
    expect(boxFor(doc, 1, 'corner')).toEqual({ ...AROUND_THE_MIDDLE, x: -780, z: -180 })
    expect(boxFor(doc, 1, 'underWest')).toBeNull()
    expect(boxFor(harbourWith('west', () => {}), 1, 'underWest')).toBeNull()
  })

  it('counts a sheet as it lies: a kept box that has grown to hold a shape of its layer holds the ground it grew over', () => {
    const doc = harbourPiers()
    doc.nodes.near = createNode({ id: 'near', layerId: 'water', kind: 'box', x: 320, z: 0 })
    expect(boxFor(doc, 1, 'near')).toEqual({ ...AROUND_THE_MIDDLE, x: 320 })
    doc.nodes.hut = createNode({ id: 'hut', layerId: 'east', kind: 'box', x: 380, z: 0 })
    expect(boxFor(doc, 1, 'near')).toBeNull()
  })

  it('makes none in a drawing that holds as many layers as it may', () => {
    const doc = harbourPiers()
    const more = layersNamed(...Array.from({ length: LIMITS.layers - doc.layers.length }, (_, at) => `more${at}`))
    doc.layers = [...doc.layers, ...more]
    expect(doc.layers).toHaveLength(LIMITS.layers)
    expect(boxFor(doc, 1, 'buoy')).toBeNull()
    doc.layers = doc.layers.slice(0, -1)
    expect(boxFor(doc, 1, 'buoy')).toEqual(AROUND_THE_MIDDLE)
  })

  it('keeps one box around every shape that goes, cut to what a file may keep', () => {
    const doc = harbourPiers()
    expect(islandBox(doc, floorsOf(doc)[1], new Set(['buoy', 'underEast']), doc.nodes.buoy.position)).toEqual({ x: 300, z: 0, width: 1000, depth: 320 })
    doc.nodes.far = createNode({ id: 'far', layerId: 'water', kind: 'box', x: EXTENT + 4000, z: 0 })
    expect(islandBox(doc, floorsOf(doc)[1], new Set(['buoy', 'far']), doc.nodes.buoy.position)?.width).toBe(EXTENT)
  })
})

describe('the island as it is made', () => {
  /** Makes the island "isle" on the floor of the piers for those shapes of the water. */
  function made(going: ID[], doc = harbourPiers()): { doc: ArchDocument; island: Island } {
    const box = islandBox(doc, floorsOf(doc)[1], new Set(going), doc.nodes[going[0]].position)
    if (!box) throw new Error('no island')
    const island = { floor: 1, box }
    applyIsland(doc, island, going, createLayer('Isle', doc.layers.length, 'isle'))
    return { doc, island }
  }

  it('is the last layer of its floor, stands beside and keeps its box; the shapes that went name it', () => {
    const { doc } = made(['buoy'])
    expect(floorsOf(doc).map((run) => run.map((layer) => layer.id))).toEqual([['water'], ['west', 'east', 'isle'], ['crane']])
    const isle = doc.layers[3]
    expect(isle.beside).toBe(true)
    expect(sheetBoxKept(isle)).toEqual(AROUND_THE_MIDDLE)
    expect(doc.nodes.buoy.layerId).toBe('isle')
  })

  it('changes no other layer and no place of a shape', () => {
    const before = harbourPiers()
    const { doc } = made(['buoy', 'underEast'])
    expect(doc.layers.filter((layer) => layer.id !== 'isle')).toEqual(before.layers)
    for (const [id, node] of Object.entries(doc.nodes)) {
      const went = id === 'buoy' || id === 'underEast'
      expect(node).toEqual({ ...before.nodes[id], layerId: went ? 'isle' : before.nodes[id].layerId })
    }
  })

  it('lies where its box says under both choices of what a sheet fits', () => {
    const { doc, island } = made(['buoy'])
    for (const own of [true, false]) expect(sheetPlaces(doc, own).layers.get('isle')).toEqual(sheetBoxRect(island.box))
  })

  it('still holds shapes that reach wider than a box may be kept', () => {
    const doc = harbourPiers()
    doc.nodes.far = createNode({ id: 'far', layerId: 'water', kind: 'box', x: EXTENT + 4000, z: 0 })
    const { island } = made(['buoy', 'far'], doc)
    expect(island.box.width).toBe(EXTENT)
    const sheet = sheetPlaces(doc, true).layers.get('isle')!
    for (const id of ['buoy', 'far']) {
      const { minX, maxX } = footprintBounds(doc.nodes[id])
      expect([sheet.minX < minX, sheet.maxX > maxX]).toEqual([true, true])
    }
  })

  it('is written to a file and read again as it is', () => {
    const { doc } = made(['buoy'])
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
    expect(read.doc.layers[3]).toMatchObject({ id: 'isle', beside: true, sheetX: 0, sheetWidth: 400 })
  })

  it('writes nothing where the drawing has no such floor or holds as many layers as it may', () => {
    const doc = harbourPiers()
    const before = serializeDocument(doc)
    applyIsland(doc, { floor: 7, box: AROUND_THE_MIDDLE }, ['buoy'], createLayer('Isle', 4, 'isle'))
    expect(serializeDocument(doc)).toBe(before)
    doc.layers = [...doc.layers, ...layersNamed(...Array.from({ length: LIMITS.layers - doc.layers.length }, (_, at) => `more${at}`))]
    const full = serializeDocument(doc)
    applyIsland(doc, { floor: 1, box: AROUND_THE_MIDDLE }, ['buoy'], createLayer('Isle', 4, 'isle'))
    expect(serializeDocument(doc)).toBe(full)
  })
})
