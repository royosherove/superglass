import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { dropEmptyLayers } from '../../model/layersLeft'
import { keepBeside } from '../../model/storey'
import type { ArchDocument, ID, Layer } from '../../model/types'
import { stackSheet } from '../stage/sheets/sheetBox'
import { layerChanges, layersBack, stackChanges, stackUnclosed } from './changes'

/** A stack of three layers, 240 apart, the lowest at 0: "low" stands on the lowest, "mid" on the middle one. */
function stack(): ArchDocument {
  const doc = createDocument('Stack')
  doc.layers = [createLayer('Data', 0, 'base'), createLayer('Services', 1, 'mid'), createLayer('Experience', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.settings.layerSpacing = 240
  doc.nodes = { low: createNode({ id: 'low', layerId: 'base' }), mid: createNode({ id: 'mid', layerId: 'mid' }) }
  return doc
}

/** The same document with a shape on another layer, as the store writes it: a new object for the shape and for `nodes`. */
function sent(doc: ArchDocument, id: ID, layerId: ID): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], layerId } } }
}

const withLayers = (doc: ArchDocument, change: (layers: Layer[]) => Layer[]): ArchDocument => ({ ...doc, layers: change(doc.layers) })
const hidden = (doc: ArchDocument, id: ID): ArchDocument => withLayers(doc, (layers) => layers.map((layer) => (layer.id === id ? { ...layer, visible: false } : layer)))

/** A document that fails the test when its layers are read: which shapes are drawn was asked. */
function layersUnread(doc: ArchDocument): ArchDocument {
  return Object.defineProperty({ ...doc }, 'layers', {
    get: () => {
      throw new Error('the layers were read')
    },
  })
}

describe('which shapes an act sent to another layer', () => {
  it('names the shape, the height it left, the height it lands on and how many layers up it went', () => {
    const before = stack()
    expect(layerChanges(before, sent(before, 'mid', 'top'))).toEqual({ travels: [{ id: 'mid', from: 240, to: 480, layers: 1 }] })
    expect(layerChanges(before, sent(before, 'mid', 'base'))).toEqual({ travels: [{ id: 'mid', from: 240, to: 0, layers: -1 }] })
    expect(layerChanges(before, sent(before, 'low', 'top'))).toEqual({ travels: [{ id: 'low', from: 0, to: 480, layers: 2 }] })
  })

  it('names every shape of the act, and none that stayed on its layer', () => {
    const before = stack()
    const after = sent(sent(before, 'mid', 'top'), 'low', 'mid')
    expect(layerChanges(before, after).travels.map((travel) => travel.id).sort()).toEqual(['low', 'mid'])
  })

  it('is the same rule for Undo: the shape goes back the way it came', () => {
    const before = stack()
    expect(layerChanges(sent(before, 'mid', 'top'), before)).toEqual({ travels: [{ id: 'mid', from: 480, to: 240, layers: -1 }] })
  })

  it('reads the way to a layer the act made, above the stack and below the ground layer', () => {
    const before = stack()
    const above = withLayers(sent(before, 'mid', 'new'), (layers) => [...layers, createLayer('New', 3, 'new')])
    expect(layerChanges(before, above)).toEqual({ travels: [{ id: 'mid', from: 240, to: 720, layers: 2 }] })
    const below = withLayers(sent(before, 'low', 'new'), (layers) => [createLayer('New', 3, 'new'), ...layers])
    expect(layerChanges(before, below)).toEqual({ travels: [{ id: 'low', from: 0, to: -240, layers: -1 }] })
  })

  it('counts the layers by the order of the stack: at a spread of 0 the two heights are equal', () => {
    const before = stack()
    before.settings.layerSpacing = 0
    expect(layerChanges(before, sent(before, 'mid', 'top'))).toEqual({ travels: [{ id: 'mid', from: 0, to: 0, layers: 1 }] })
  })

  it('counts one layer for a shape sent past a tall shape, which holds the layer above further off than the spread', () => {
    const before = stack()
    before.nodes.tower = createNode({ id: 'tower', layerId: 'mid', kind: 'box', size: { height: 500 } })
    const up = sent(before, 'mid', 'top')
    expect(layerChanges(before, up)).toEqual({ travels: [{ id: 'mid', from: 240, to: 764, layers: 1 }] })
    expect(layerChanges(up, before)).toEqual({ travels: [{ id: 'mid', from: 764, to: 240, layers: -1 }] })
  })

  it('takes the lift of the shape with it, before and after', () => {
    const before = stack()
    before.nodes.mid.lift = 30
    const after = sent(before, 'mid', 'top')
    after.nodes.mid.lift = 10
    expect(layerChanges(before, after)).toEqual({ travels: [{ id: 'mid', from: 270, to: 490, layers: 1 }] })
  })

  it('names a shape that is drawn in both: with one layer shown alone, the layer it left may be hidden after', () => {
    const before = hidden(hidden(stack(), 'base'), 'top')
    const after = hidden(withLayers(sent(before, 'mid', 'top'), (layers) => layers.map((layer) => (layer.id === 'top' ? { ...layer, visible: true } : layer))), 'mid')
    expect(layerChanges(before, after)).toEqual({ travels: [{ id: 'mid', from: 240, to: 480, layers: 1 }] })
  })

  it('names no shape that lands on a hidden layer or comes from one: it is not drawn', () => {
    const before = hidden(stack(), 'top')
    expect(layerChanges(before, sent(before, 'mid', 'top')).travels).toEqual([])
    expect(layerChanges(sent(before, 'mid', 'top'), before).travels).toEqual([])
  })

  it('names no shape that joins the layer beside its own, at the height it stood at; one that comes up to that layer from the floor beneath travels', () => {
    const before = stack()
    const beside = createLayer('Services 2', 2, 'mid2')
    keepBeside(beside, true)
    before.layers.splice(2, 0, beside)
    expect(layerChanges(before, sent(before, 'mid', 'mid2')).travels).toEqual([])
    expect(layerChanges(before, sent(before, 'low', 'mid2')).travels).toEqual([{ id: 'low', from: 0, to: 240, layers: 1 }])
  })

  it('names nothing for a change of lift alone, for a shape that is new and for one that is gone', () => {
    const before = stack()
    const lifted = { ...before, nodes: { ...before.nodes, mid: { ...before.nodes.mid, lift: 60 } } }
    expect(layerChanges(before, lifted).travels).toEqual([])
    const added = { ...before, nodes: { ...before.nodes, more: createNode({ id: 'more', layerId: 'top' }) } }
    expect(layerChanges(before, added).travels).toEqual([])
    expect(layerChanges(added, before).travels).toEqual([])
  })

  it('names nothing of another document or another diagram of it: that is another picture', () => {
    const before = stack()
    const after = sent(before, 'mid', 'top')
    expect(layerChanges(before, { ...after, id: 'other' }).travels).toEqual([])
    expect(layerChanges(before, { ...after, openDiagramId: 'inside' }).travels).toEqual([])
    expect(layerChanges({ ...before, openDiagramId: 'inside' }, { ...after, openDiagramId: 'inside' }).travels).toHaveLength(1)
  })

  it('names nothing while the spread of the layers changes: what a hand holds does not lag', () => {
    const before = stack()
    const after = sent(before, 'mid', 'top')
    expect(layerChanges(before, { ...after, settings: { ...after.settings, layerSpacing: 300 } }).travels).toEqual([])
  })

  it('asks which shapes are drawn only once a shape names another layer', () => {
    const before = stack()
    // Two documents that share their shapes: a layer renamed, a setting changed.
    expect(layerChanges(layersUnread(before), layersUnread({ ...before, name: 'Renamed' })).travels).toEqual([])
    // A shape dragged on its sheet: another object for it, the same layer.
    const dragged = { ...before, nodes: { ...before.nodes, mid: { ...before.nodes.mid, position: { x: 40, z: 0 } } } }
    expect(layerChanges(layersUnread(before), layersUnread(dragged)).travels).toEqual([])
    expect(() => layerChanges(layersUnread(before), layersUnread(sent(before, 'mid', 'top')))).toThrow('the layers were read')
  })
})

/** The same stack with its two shapes at places of their own in plan: "low" round (100, -40), "mid" round (-200, 60). */
function placed(): ArchDocument {
  const doc = stack()
  doc.nodes.low.position = { x: 100, z: -40 }
  doc.nodes.mid.position = { x: -200, z: 60 }
  return doc
}

/** The middle of the sheets' rectangle of a document. */
function middleOfSheets(doc: ArchDocument): { x: number; z: number } {
  const rect = stackSheet(doc)
  return { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 }
}

const layer = (id: ID, more: Partial<Layer> = {}): Layer => ({ ...createLayer(id, 3, id), ...more })
/** The same document with a layer put in at this place of the stack. */
const withLayerAt = (doc: ArchDocument, index: number, made: Layer): ArchDocument => withLayers(doc, (layers) => [...layers.slice(0, index), made, ...layers.slice(index)])
/** The same document without this layer and the shapes on it, as "Delete layer" leaves it. */
function without(doc: ArchDocument, id: ID): ArchDocument {
  const layers = doc.layers.filter((l) => l.id !== id)
  const nodes = Object.fromEntries(Object.entries(doc.nodes).filter(([, node]) => node.layerId !== id))
  return { ...doc, layers, nodes, groundLayerId: doc.groundLayerId === id ? layers[0].id : doc.groundLayerId }
}

describe('what an act did to the stack itself', () => {
  it('names a layer made beyond an end of the stack, and nothing slides for it', () => {
    const before = placed()
    expect(stackChanges(before, withLayerAt(before, 3, layer('new')))).toEqual({ came: [{ id: 'new', origin: middleOfSheets(before) }], gone: [], slides: [], rides: [] })
    const below = stackChanges(before, withLayerAt(before, 0, layer('new')))
    expect(below?.came.map((came) => came.id)).toEqual(['new'])
    expect(below?.slides).toEqual([])
  })

  it('names the layers above a layer made in the middle as slides, and their shapes as rides, never as travels', () => {
    const before = placed()
    const after = withLayerAt(before, 1, layer('new'))
    const stack = stackChanges(before, after)
    expect(stack?.came.map((came) => came.id)).toEqual(['new'])
    expect(stack?.slides).toEqual([
      { id: 'mid', from: 240, to: 480 },
      { id: 'top', from: 480, to: 720 },
    ])
    expect(stack?.rides).toEqual([{ id: 'mid', from: 240, to: 480 }])
    expect(layerChanges(before, after).travels).toEqual([])
  })

  it('names a deleted layer with the document it was last part of; with the ground layer gone the stack slides down onto the next', () => {
    const before = placed()
    const stack = stackChanges(before, without(before, 'base'))
    expect(stack?.gone).toEqual([{ layer: before.layers[0], doc: before, origin: { x: 100, z: -40 } }])
    expect(stack?.gone[0].doc).toBe(before)
    expect(stack?.slides).toEqual([
      { id: 'mid', from: 240, to: 0 },
      { id: 'top', from: 480, to: 240 },
    ])
    expect(stack?.rides).toEqual([{ id: 'mid', from: 240, to: 0 }])
  })

  it('names the layers of a reorder as slides: none came and none went', () => {
    const before = placed()
    const [base, mid, top] = before.layers
    expect(stackChanges(before, { ...before, layers: [base, top, mid] })).toEqual({
      came: [],
      gone: [],
      slides: [
        { id: 'top', from: 480, to: 240 },
        { id: 'mid', from: 240, to: 480 },
      ],
      rides: [{ id: 'mid', from: 240, to: 480 }],
    })
  })

  it('names the layer a merge took away, closing to the shapes that went on to the layer that stays: those travel, as before', () => {
    const before = placed()
    const after = withLayers(sent(before, 'mid', 'base'), (layers) => layers.filter((l) => l.id !== 'mid'))
    const stack = stackChanges(before, after)
    expect(stack?.gone.map((gone) => [gone.layer.id, gone.origin])).toEqual([['mid', { x: -200, z: 60 }]])
    expect(stack?.slides).toEqual([{ id: 'top', from: 480, to: 240 }])
    expect(stack?.rides).toEqual([])
    expect(layerChanges(before, after)).toEqual({ travels: [{ id: 'mid', from: 240, to: 0, layers: -1 }] })
  })

  it('opens a layer from the middle of the shapes that changed layer to it', () => {
    const before = placed()
    const after = withLayerAt(sent(before, 'mid', 'new'), 3, layer('new'))
    expect(stackChanges(before, after)?.came).toEqual([{ id: 'new', origin: { x: -200, z: 60 } }])
  })

  it('opens it, where no shape changed layer to it, from the middle of the shapes that arrived with it', () => {
    const before = placed()
    const made = withLayerAt(before, 3, layer('new'))
    const a = createNode({ id: 'a', layerId: 'new', x: 300, z: 0 })
    const b = createNode({ id: 'b', layerId: 'new', x: 500, z: 200 })
    const after = { ...made, nodes: { ...made.nodes, a, b } }
    expect(stackChanges(before, after)?.came).toEqual([{ id: 'new', origin: { x: 400, z: 100 } }])
    // And the same layer, taken back, closes to the same place.
    expect(stackChanges(after, before)?.gone.map((gone) => gone.origin)).toEqual([{ x: 400, z: 100 }])
  })

  it('opens an empty layer from the shapes the same act sent past it: of the layers a batch of sends makes, each opens where the shape rises', () => {
    const before = placed()
    // Two layers above the stack in one act, and "mid" sent to the upper one: it passed the lower.
    const after = withLayerAt(withLayerAt(sent(before, 'mid', 'far'), 3, layer('near')), 4, layer('far'))
    expect(stackChanges(before, after)?.came).toEqual([
      { id: 'near', origin: { x: -200, z: 60 } },
      { id: 'far', origin: { x: -200, z: 60 } },
    ])
    // Taken back in one act, both close to the shape as it sinks.
    expect(stackChanges(after, before)?.gone.map((gone) => gone.origin)).toEqual([
      { x: -200, z: 60 },
      { x: -200, z: 60 },
    ])
    // A layer that a shape only went up to, or that stands beyond its way, is not passed.
    const beside = withLayerAt(withLayerAt(sent(before, 'mid', 'top'), 3, layer('near')), 0, layer('under'))
    expect(stackChanges(before, beside)?.came.map((came) => came.origin)).toEqual([middleOfSheets(beside), middleOfSheets(beside)])
  })

  it('opens it, where it has no shape, from the middle of the sheets', () => {
    const before = placed()
    const after = withLayerAt(before, 1, layer('new'))
    expect(stackChanges(before, after)?.came).toEqual([{ id: 'new', origin: middleOfSheets(after) }])
    expect(stackChanges(after, before)?.gone.map((gone) => gone.origin)).toEqual([middleOfSheets(after)])
  })

  it('names nothing for a layer that is hidden, shown or renamed: it neither came nor went', () => {
    const before = placed()
    expect(stackChanges(before, hidden(before, 'top'))).toBeNull()
    expect(stackChanges(hidden(before, 'top'), before)).toBeNull()
    expect(stackChanges(before, withLayers(before, (layers) => layers.map((l) => (l.id === 'mid' ? { ...l, name: 'Renamed' } : l))))).toBeNull()
  })

  it('names no layer that comes hidden or goes hidden: it has no sheet; the layers that slide for it still do', () => {
    const before = placed()
    expect(stackChanges(before, withLayerAt(before, 3, layer('new', { visible: false })))).toBeNull()
    expect(stackChanges(withLayerAt(before, 3, layer('new', { visible: false })), before)).toBeNull()
    const inTheMiddle = stackChanges(before, withLayerAt(before, 1, layer('new', { visible: false })))
    expect(inTheMiddle?.came).toEqual([])
    expect(inTheMiddle?.slides.map((slide) => slide.id)).toEqual(['mid', 'top'])
  })

  it('names nothing while the spread of the layers changes, and nothing of another document or another diagram of it', () => {
    const before = placed()
    const after = withLayerAt(before, 1, layer('new'))
    expect(stackChanges(before, { ...after, settings: { ...after.settings, layerSpacing: 300 } })).toBeNull()
    expect(stackChanges(before, { ...after, id: 'other' })).toBeNull()
    expect(stackChanges(before, { ...after, openDiagramId: 'inside' })).toBeNull()
  })

  it('asks by identity first: an act that left the stack alone reads no layer of it', () => {
    const before = placed()
    const unread = new Proxy(before.layers, {
      get: () => {
        throw new Error('a layer was read')
      },
    })
    // Two documents that share their layers, as two documents of the store do when an act changed shapes alone.
    const was = { ...before, layers: unread }
    const dragged = { ...was, nodes: { ...before.nodes, mid: { ...before.nodes.mid, position: { x: 40, z: 0 } } } }
    expect(stackChanges(was, dragged)).toBeNull()
  })

  it('counts a ground layer that another layer became: every layer stands at another height', () => {
    const before = placed()
    expect(stackChanges(before, { ...before, groundLayerId: 'mid' })?.slides).toEqual([
      { id: 'base', from: 0, to: -240 },
      { id: 'mid', from: 240, to: 0 },
      { id: 'top', from: 480, to: 240 },
    ])
  })
})

describe('the stack before it closed over the layers an act took away', () => {
  /** The shape goes to that layer, and the layer it was the last on goes with it, by the model's own rule. */
  const sentOffTheLast = (doc: ArchDocument, id: ID, layerId: ID): ArchDocument => {
    const after = structuredClone(sent(doc, id, layerId))
    dropEmptyLayers(after, [doc.nodes[id].layerId])
    return after
  }

  it('is the document itself where the act took no layer away, also where it made one', () => {
    const before = stack()
    const after = sent(before, 'mid', 'top')
    expect(stackUnclosed(before, after)).toBe(after)
    const made = withLayers(after, (layers) => [...layers, createLayer('New', 3, 'new')])
    expect(stackUnclosed(before, made)).toBe(made)
  })

  it('puts a layer that went back where it stood: the shape that was the last on it went up one layer, to a sheet a spacing higher', () => {
    const before = stack()
    const after = sentOffTheLast(before, 'mid', 'top')
    // In the closed stack the layer above stands where the shape stood: no way to go and no layer to count.
    expect(layerChanges(before, after)).toEqual({ travels: [{ id: 'mid', from: 240, to: 240, layers: 0 }] })
    const open = stackUnclosed(before, after)
    expect(open.layers.map((layer) => layer.id)).toEqual(['base', 'mid', 'top'])
    expect(open.nodes).toBe(after.nodes)
    expect(layerChanges(before, open)).toEqual({ travels: [{ id: 'mid', from: 240, to: 480, layers: 1 }] })
    expect(stackChanges(open, after)).toMatchObject({ slides: [{ id: 'top', from: 480, to: 240 }], rides: [{ id: 'mid', from: 480, to: 240 }] })
  })

  it('keeps the ground where it was when the ground layer is the one that went', () => {
    const before = stack()
    const after = sentOffTheLast(before, 'low', 'mid')
    expect(after.groundLayerId).toBe('mid')
    const open = stackUnclosed(before, after)
    expect(open.groundLayerId).toBe('base')
    expect(layerChanges(before, open)).toEqual({ travels: [{ id: 'low', from: 0, to: 240, layers: 1 }] })
  })

  it('leaves a layer that the same act made where the act put it, above the one that went', () => {
    const before = sent(stack(), 'mid', 'top')
    const after = { ...sent(before, 'mid', 'new'), layers: [before.layers[0], before.layers[1], createLayer('New', 3, 'new')] }
    expect(stackUnclosed(before, after).layers.map((layer) => layer.id)).toEqual(['base', 'mid', 'top', 'new'])
  })
})

describe('the layers that are on the stage again after they were hidden in this window', () => {
  it('names each of them that is shown, in the order of the stack, and every shape that is drawn on one', () => {
    const doc = stack()
    expect(layersBack(doc, ['mid', 'base'])).toEqual({ layers: ['base', 'mid'], shapes: ['low', 'mid'] })
    expect(layersBack(doc, ['mid'])).toEqual({ layers: ['mid'], shapes: ['mid'] })
  })

  it('names nothing for a layer whose eye is closed, nor for one the drawing does not have: nothing of it is seen coming', () => {
    expect(layersBack(hidden(stack(), 'mid'), ['mid', 'no layer of this drawing'])).toEqual({ layers: [], shapes: [] })
  })
})
