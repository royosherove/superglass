import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { footprintBounds } from './geometry'
import type { Rect2 } from './geometry'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from './layerSplit'
import type { LayerSplit } from './layerSplit'
import { keepSheet, keepSheetBox, keepSheetShape, sheetBoxKept } from './layerSheet'
import { applyLayerMerge, nodesOnLayer, planLayerMerge } from './layers'
import { keptSheetMargin, sheetBoxRect, sheetPlaces } from './sheetPlace'
import { storeyRuns } from './storey'
import { layersNamed, stackOf } from './testing/storeyStack'
import type { ArchDocument, ID } from './types'
import { EXTENT, LIMITS, parseDocument, serializeDocument, WORLD } from './validate'

/** The five shapes of the layer "mill", in the order they were made. */
const MILL = ['box1', 'box2', 'box3', 'box4', 'box5']

/** Three layers, the lowest "yard" with one shape, "mill" with five and "loft" with one, and two connectors. */
function works(): ArchDocument {
  const doc = stackOf(['yard', 'mill', 'loft'], [['yard', 40], ['mill', 40], ['mill', 40], ['mill', 40], ['mill', 40], ['mill', 40], ['loft', 40]])
  const edges = [createEdge({ id: 'inside', source: 'box1', target: 'box2' }), createEdge({ id: 'across', source: 'box0', target: 'box3' })]
  doc.edges = Object.fromEntries(edges.map((edge) => [edge.id, edge]))
  return doc
}

/** The plan of a split that is not refused. */
function planned(doc: ArchDocument, layerId: ID, selected: readonly ID[]): LayerSplit {
  const plan = planLayerSplit(doc, layerId, selected)
  if ('refusal' in plan) throw new Error(plan.refusal)
  return plan
}

/** Splits a layer of the drawing; the new layer is called by the id "half". */
function split(doc: ArchDocument, layerId: ID, selected: readonly ID[], id: ID = 'half'): LayerSplit {
  const plan = planned(doc, layerId, selected)
  applyLayerSplit(doc, plan, id)
  return plan
}

const idsOn = (doc: ArchDocument, layerId: ID): ID[] => nodesOnLayer(doc, layerId).map((node) => node.id).sort()
const names = (doc: ArchDocument): string[][] => storeyRuns(doc.layers).map((run) => run.map((layer) => layer.id))
const copyOf = (doc: ArchDocument): ArchDocument => JSON.parse(JSON.stringify(doc))

/** The sheet that a layer keeps. */
function keptRect(doc: ArchDocument, layerId: ID): Rect2 {
  const box = sheetBoxKept(doc.layers.find((layer) => layer.id === layerId)!)
  if (!box) throw new Error(`${layerId} keeps no box`)
  return sheetBoxRect(box)
}

/** Merges those layers into "mill" as the store does it for a person: the way back of a split, then the merge. */
function mergedBack(doc: ArchDocument, ids: readonly ID[]): void {
  const merge = planLayerMerge(doc.layers, ids, 'mill')!
  letGoOfSplitBox(doc, merge.keep, merge.gone)
  applyLayerMerge(doc, merge)
}

const sharePoint = (a: Rect2, b: Rect2): boolean => a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ

describe('a split of a layer', () => {
  it('sends the selected shapes of the layer to a new layer that is the next of the list on the same storey', () => {
    const doc = works()
    const plan = split(doc, 'mill', ['box2', 'box4', 'box5'])
    expect(plan).toMatchObject({ from: 'mill', goes: ['box2', 'box4', 'box5'], locked: 0 })
    expect(idsOn(doc, 'half')).toEqual(['box2', 'box4', 'box5'])
    expect(idsOn(doc, 'mill')).toEqual(['box1', 'box3'])
    expect(doc.layers.map((layer) => layer.id)).toEqual(['yard', 'mill', 'half', 'loft'])
    expect(doc.layers[2]).toMatchObject({ beside: true, visible: true, locked: false })
    expect(names(doc)).toEqual([['yard'], ['mill', 'half'], ['loft']])
  })

  it('changes nothing else of the drawing: the other layers, the connectors, the place of each shape, the ground layer', () => {
    const doc = works()
    const before = copyOf(doc)
    split(doc, 'mill', ['box2', 'box4', 'box5'])
    expect([doc.layers[0], doc.layers[3]]).toEqual([before.layers[0], before.layers[2]])
    expect(doc.edges).toEqual(before.edges)
    expect(doc.groundLayerId).toBe(before.groundLayerId)
    const placed = (of: ArchDocument) => Object.values(of.nodes).map((node) => ({ ...node, layerId: '' }))
    expect(placed(doc)).toEqual(placed(before))
  })

  it('with no shape of the layer selected makes an empty layer beside it and moves no shape', () => {
    const doc = works()
    const before = copyOf(doc)
    expect(split(doc, 'mill', [])).toMatchObject({ goes: [], locked: 0 })
    expect(doc.nodes).toEqual(before.nodes)
    expect(idsOn(doc, 'half')).toEqual([])
    expect(names(doc)).toEqual([['yard'], ['mill', 'half'], ['loft']])
  })

  it('leaves a selected shape of another layer where it is', () => {
    const doc = works()
    expect(split(doc, 'mill', ['box0', 'box2', 'box6', 'nothing']).goes).toEqual(['box2'])
    expect([doc.nodes.box0.layerId, doc.nodes.box6.layerId]).toEqual(['yard', 'loft'])
  })

  it('leaves a locked shape among the selected on its layer and counts it', () => {
    const doc = works()
    doc.nodes.box4.locked = true
    expect(split(doc, 'mill', ['box2', 'box4'])).toMatchObject({ goes: ['box2'], locked: 1 })
    expect(doc.nodes.box4.layerId).toBe('mill')
  })

  it('takes a shape that is named twice once', () => {
    expect(planned(works(), 'mill', ['box2', 'box2']).goes).toEqual(['box2'])
  })

  it('of a layer that stands beside another gives one run of three in the order of the list', () => {
    const doc = stackOf(['yard', 'mill', 'kiln+', 'loft'], [['mill', 40], ['kiln', 40], ['kiln', 40]])
    split(doc, 'mill', [])
    expect(names(doc)).toEqual([['yard'], ['mill', 'half', 'kiln'], ['loft']])
    split(doc, 'kiln', ['box1'], 'third')
    expect(names(doc)).toEqual([['yard'], ['mill', 'half', 'kiln', 'third'], ['loft']])
  })

  it('of the lowest layer leaves the lowest without a mark', () => {
    const doc = works()
    split(doc, 'yard', [])
    expect(names(doc)).toEqual([['yard', 'half'], ['mill'], ['loft']])
    expect('beside' in doc.layers[0]).toBe(false)
  })

  it('gives the new layer a colour of its own and the look and the outline of the sheet that it came from', () => {
    const doc = works()
    keepSheet(doc.layers[1], { solid: 0.6 })
    keepSheetShape(doc.layers[1], 'hexagon')
    doc.layers[1].visible = false
    split(doc, 'mill', ['box1'])
    const [, mill, half] = doc.layers
    expect(half).toMatchObject({ solid: 0.6, sheetShape: 'hexagon', visible: true, locked: false })
    expect(half.color).not.toBe(mill.color)
  })

  it.each([
    [['yard', 'mill', 'loft'], 'mill', 'mill 2'],
    [['yard', 'mill', 'mill 2'], 'mill', 'mill 3'],
    [['yard', 'mill 2', 'loft'], 'mill 2', 'mill 3'],
    [['yard', 'mill 7', 'mill', 'mill 2'], 'mill 7', 'mill 3'],
  ])('names the new layer of %j, split at %s, %s: a name that no layer bears', (layers, at, name) => {
    expect(planned(stackOf(layers), at, []).name).toBe(name)
  })
})

describe('a split that is refused says what to do in one sentence, and the drawing is as it was', () => {
  it('a split that would take every shape of the layer', () => {
    const doc = works()
    const before = copyOf(doc)
    expect(planLayerSplit(doc, 'mill', MILL)).toEqual({ refusal: 'Every shape on “mill” is selected: leave one out, or drag the layer by its name to move it whole' })
    expect(doc).toEqual(before)
  })

  it('a locked layer', () => {
    const doc = works()
    doc.layers[1].locked = true
    expect(planLayerSplit(doc, 'mill', ['box1'])).toEqual({ refusal: '“mill” is locked: unlock it to split it' })
  })

  it('a layer that is not there', () => {
    expect(planLayerSplit(works(), 'attic', ['box1'])).toEqual({ refusal: 'There is no layer to split' })
  })

  it('every shape of the layer selected and one of them locked is no refusal: that one stays', () => {
    const doc = works()
    doc.nodes.box3.locked = true
    expect(planned(doc, 'mill', MILL)).toMatchObject({ goes: ['box1', 'box2', 'box4', 'box5'], locked: 1 })
  })
})

describe('the sheets of the two layers of a split', () => {
  /** Whether the sheet that a layer keeps holds each shape of the layer with the margin of a kept box. */
  function holdsItsShapes(doc: ArchDocument, layerId: ID): boolean {
    const sheet = keptRect(doc, layerId)
    const margin = keptSheetMargin(doc.settings.gridSize)
    return nodesOnLayer(doc, layerId).every((node) => {
      const shape = footprintBounds(node)
      return shape.minX - margin >= sheet.minX && shape.maxX + margin <= sheet.maxX && shape.minZ - margin >= sheet.minZ && shape.maxZ + margin <= sheet.maxZ
    })
  }

  it('each keeps a box that holds its shapes, and the sheets are the same under both choices of what a sheet fits', () => {
    const doc = works()
    split(doc, 'mill', ['box4', 'box5'])
    const [own, whole] = [sheetPlaces(doc, true), sheetPlaces(doc, false)]
    for (const id of ['mill', 'half']) {
      expect(own.layers.get(id)).toEqual(keptRect(doc, id))
      expect(whole.layers.get(id)).toEqual(keptRect(doc, id))
      expect(holdsItsShapes(doc, id)).toBe(true)
    }
    expect(keptRect(doc, 'mill')).not.toEqual(keptRect(doc, 'half'))
    expect(doc.layers.filter((layer) => sheetBoxKept(layer)).map((layer) => layer.id)).toEqual(['mill', 'half'])
  })

  it('the layer that is split keeps the box that it kept', () => {
    const doc = works()
    const box = { x: 500, z: 20, width: 1400, depth: 600 }
    keepSheetBox(doc.layers[1], box)
    split(doc, 'mill', ['box5'])
    expect(sheetBoxKept(doc.layers[1])).toEqual(box)
  })

  it('an empty half keeps the least sheet one step of the grid clear of the sheet that it came from, on the side of growing x', () => {
    const doc = works()
    split(doc, 'mill', [])
    const [mill, half] = [keptRect(doc, 'mill'), keptRect(doc, 'half')]
    expect(sharePoint(mill, half)).toBe(false)
    expect(half.minX - mill.maxX).toBe(doc.settings.gridSize)
    expect((half.minZ + half.maxZ) / 2).toBe((mill.minZ + mill.maxZ) / 2)
    const least = sheetPlaces({ ...doc, layers: stackOf(['bare', 'full']).layers, nodes: { box0: { ...doc.nodes.box0, layerId: 'full' } } }, true).layers.get('bare')!
    expect([half.maxX - half.minX, half.maxZ - half.minZ]).toEqual([least.maxX - least.minX, least.maxZ - least.minZ])
  })

  it('a second empty half of the same layer lies past the first: no two sheets of the storey share a point', () => {
    const doc = works()
    split(doc, 'mill', [])
    split(doc, 'mill', [], 'second')
    const [mill, second, half] = ['mill', 'second', 'half'].map((id) => keptRect(doc, id))
    expect(doc.layers.map((layer) => layer.id)).toEqual(['yard', 'mill', 'second', 'half', 'loft'])
    expect([sharePoint(mill, half), sharePoint(mill, second), sharePoint(half, second)]).toEqual([false, false, false])
    expect(second.minX - half.maxX).toBe(doc.settings.gridSize)
  })

  it('an empty half of a layer with a round sheet keeps a box that its own outline does not grow', () => {
    const doc = works()
    keepSheetShape(doc.layers[1], 'circle')
    split(doc, 'mill', [])
    for (const id of ['mill', 'half']) expect(sheetPlaces(doc, true).layers.get(id)).toEqual(keptRect(doc, id))
    expect(sharePoint(keptRect(doc, 'mill'), keptRect(doc, 'half'))).toBe(false)
  })
})

describe('a drawing after a split', () => {
  it('written as a file and read back is the same file to the byte', () => {
    for (const selected of [['box2', 'box4', 'box5'], []]) {
      const doc = works()
      split(doc, 'mill', selected)
      const text = serializeDocument(doc)
      const read = parseDocument(text)
      expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
      expect(names(read.doc)).toEqual([['yard'], ['mill', 'half'], ['loft']])
    }
  })

  it('merged down from the new half is one layer again with all five shapes, and no layer that leads a storey bears the mark', () => {
    const doc = works()
    split(doc, 'mill', ['box2', 'box4', 'box5'])
    applyLayerMerge(doc, planLayerMerge(doc.layers, ['half', 'mill'], 'mill')!)
    expect(names(doc)).toEqual([['yard'], ['mill'], ['loft']])
    expect(idsOn(doc, 'mill')).toEqual(MILL)
    expect(doc.layers.some((layer) => 'beside' in layer)).toBe(false)
  })

  it('merged into the new half: the half leads the storey and bears no mark', () => {
    const doc = works()
    split(doc, 'mill', ['box2'])
    applyLayerMerge(doc, planLayerMerge(doc.layers, ['half', 'mill'], 'half')!)
    expect(names(doc)).toEqual([['yard'], ['half'], ['loft']])
    expect(doc.layers.some((layer) => 'beside' in layer)).toBe(false)
  })
})

describe('a split and then a merge back into the layer that was split, with no sheet moved or sized between', () => {
  /** Splits "mill", then merges the new half back into it. */
  function splitAndBack(doc: ArchDocument, selected: readonly ID[]): void {
    split(doc, 'mill', selected)
    mergedBack(doc, ['half', 'mill'])
  }

  it('give the drawing that it was, to the byte of its file: the layer keeps no box where it kept none', () => {
    for (const selected of [['box2', 'box4', 'box5'], []]) {
      const doc = works()
      const before = serializeDocument(doc)
      splitAndBack(doc, selected)
      expect(serializeDocument(doc)).toBe(before)
    }
  })

  it('give the drawing that it was where the layer kept a box before', () => {
    const doc = works()
    keepSheetBox(doc.layers[1], { x: 300, z: -40, width: 1600, depth: 900 })
    const before = serializeDocument(doc)
    splitAndBack(doc, ['box2'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('give the drawing that it was where the layer has a round sheet', () => {
    const doc = works()
    keepSheetShape(doc.layers[1], 'circle')
    const before = serializeDocument(doc)
    splitAndBack(doc, ['box2', 'box3'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('keep the box of a half whose sheet was moved or sized in between', () => {
    for (const change of [{ x: 60 }, { width: 2400 }]) {
      const doc = works()
      split(doc, 'mill', ['box2'])
      const kept = { ...sheetBoxKept(doc.layers[1])!, ...change }
      keepSheetBox(doc.layers[1], kept)
      mergedBack(doc, ['half', 'mill'])
      expect(sheetBoxKept(doc.layers[1])).toEqual(kept)
    }
  })

  it('a merge of layers of two storeys lets go of no box, whatever the box says', () => {
    const doc = works()
    split(doc, 'mill', ['box2'])
    const kept = sheetBoxKept(doc.layers[1])
    mergedBack(doc, ['loft', 'mill'])
    expect(sheetBoxKept(doc.layers[1])).toEqual(kept)
  })
})

describe('what a split writes is what a file keeps', () => {
  /** The drawing read back from its file, and what the reader said of it. */
  const readBack = (doc: ArchDocument) => parseDocument(serializeDocument(doc))

  it('an empty half of a layer whose sheet lies at the bound of the world lies on its other side, inside the bound', () => {
    const doc = works()
    for (const [at, id] of MILL.entries()) doc.nodes[id].position.x = WORLD - at * 200
    split(doc, 'mill', [])
    const [mill, half] = [keptRect(doc, 'mill'), keptRect(doc, 'half')]
    expect(half.maxX).toBe(mill.minX - doc.settings.gridSize)
    expect(half.minX).toBeGreaterThanOrEqual(-WORLD)
    expect(readBack(doc).warnings).toEqual([])
  })

  it('an empty half lies inside the bound where the sheets of its storey reach both ends of the world', () => {
    const doc = works()
    doc.nodes.box1.position.x = -WORLD
    doc.nodes.box5.position.x = WORLD
    split(doc, 'mill', [])
    const half = keptRect(doc, 'half')
    expect([half.minX >= -WORLD, half.maxX <= WORLD]).toEqual([true, true])
    expect(readBack(doc).warnings).toEqual([])
  })

  it('a half around shapes that lie further apart than a sheet may be wide keeps a box as wide as a file may say', () => {
    const doc = works()
    doc.nodes.box1.position.x = -EXTENT
    doc.nodes.box2.position.x = EXTENT
    doc.nodes.box4.position.z = -EXTENT
    doc.nodes.box5.position.z = EXTENT
    const before = serializeDocument(doc)
    split(doc, 'mill', ['box4', 'box5'])
    expect([sheetBoxKept(doc.layers[1])!.width, sheetBoxKept(doc.layers[2])!.depth]).toEqual([EXTENT, EXTENT])
    expect(readBack(doc).warnings).toEqual([])
    mergedBack(doc, ['half', 'mill'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('the half of a layer whose name is as long as a name may be has a name of that length that ends in its number', () => {
    const doc = works()
    doc.layers[1].name = 'm'.repeat(LIMITS.name)
    const plan = split(doc, 'mill', ['box2'])
    expect([plan.name.length, plan.name.endsWith(' 2')]).toEqual([LIMITS.name, true])
    expect(readBack(doc).warnings).toEqual([])
    expect(planned(doc, 'mill', []).name.endsWith(' 3')).toBe(true)
  })
})

describe('a split in a drawing that holds as many layers as it may', () => {
  /** "mill" with two shapes under so many layers more. */
  function crowd(layers: number): ArchDocument {
    const doc = stackOf(['mill'], [['mill', 40], ['mill', 40]])
    doc.layers.push(...layersNamed(...Array.from({ length: layers - 1 }, (_, at) => `floor${at}`)))
    return doc
  }

  it('is refused in one sentence, and the drawing is as it was', () => {
    const doc = crowd(LIMITS.layers)
    const before = copyOf(doc)
    expect(planLayerSplit(doc, 'mill', ['box0'])).toEqual({ refusal: `A diagram holds ${LIMITS.layers} layers at the most: remove or merge one to split “mill”` })
    expect(doc).toEqual(before)
  })

  it('with one layer fewer splits, and the file is read back with no sentence', () => {
    const doc = crowd(LIMITS.layers - 1)
    split(doc, 'mill', ['box0'])
    expect([doc.layers.length, idsOn(doc, 'half')]).toEqual([LIMITS.layers, ['box0']])
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })
})

describe('a split of a layer of 2,000 shapes', () => {
  /** The drawing with a count of how often its shapes are walked: each walk asks for the list of their ids once. */
  function counted(doc: ArchDocument): { doc: ArchDocument; walks: () => number } {
    let walks = 0
    const nodes = new Proxy(doc.nodes, { ownKeys: (target) => ((walks += 1), Reflect.ownKeys(target)) })
    return { doc: { ...doc, nodes }, walks: () => walks }
  }

  it('walks the shapes once to plan it and once to carry it out, however many go', () => {
    const boxes = Array.from({ length: 2000 }, (): readonly [ID, number] => ['mill', 40])
    for (const goes of [0, 1, 1999]) {
      const { doc, walks } = counted(stackOf(['yard', 'mill', 'loft'], boxes))
      const plan = planned(doc, 'mill', Array.from({ length: goes }, (_, at) => `box${at}`))
      expect(walks()).toBe(1)
      applyLayerSplit(doc, plan, 'half')
      expect([walks(), idsOn(doc, 'half').length]).toEqual([2, goes])
    }
  })
})
