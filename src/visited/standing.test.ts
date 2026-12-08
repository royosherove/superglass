import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import type { Place } from './history'
import { diagramAt, inTheDrawing, openWay, standingOf } from './standing'
import type { Reach } from './standing'

/**
 * Two diagrams: the top one holds `door` (which opens the diagram "Inside") and `plain`, joined; "Inside" holds
 * `deep`. The same drawing with "Inside" open is `entered()`.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Factory')
  doc.id = 'd_one'
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.door = createNode({ id: 'door', layerId: 'base', x: 0, z: 0, label: 'Door' })
  doc.nodes.plain = createNode({ id: 'plain', layerId: 'base', x: 240, z: 0, label: 'Plain' })
  doc.edges.join = createEdge({ id: 'join', source: 'door', target: 'plain' })
  const inside = newSubDiagram('Inside', 'g')
  inside.nodes.deep = createNode({ id: 'deep', layerId: inside.groundLayerId, x: 0, z: 0, label: 'Deep' })
  doc.diagrams = { g: inside }
  doc.nodes.door.explodesTo = 'g'
  return doc
}

function entered(): ArchDocument {
  const { layers, groundLayerId, nodes, edges, views, ...rest } = drawing()
  return { ...rest, ...rest.diagrams!.g, id: rest.id, name: rest.name, openDiagramId: 'g', trail: [{ layers, groundLayerId, nodes, edges, views, diagramId: null, viaNodeId: 'door' }] }
}

const NOTHING_KNOWN = { dimmed: () => false, dimmedWhenLeft: () => () => false, drawing: () => false, asItLeft: () => undefined }
const all: Reach = { item: () => true, itemOf: () => true, ...NOTHING_KNOWN }
const none: Reach = { item: () => false, itemOf: () => false, ...NOTHING_KNOWN }
const at = (way: string[], nodeIds: string[], edgeIds: string[] = []): Place => ({ drawing: 'd_one', way, nodeIds, edgeIds, said: '“as it was”' })

describe('what stands at a visited place now', () => {
  it('a shape or a connector of the open diagram is there', () => {
    expect(standingOf(at([], ['plain']), drawing(), all)).toBe('there')
    expect(standingOf(at([], [], ['join']), drawing(), all)).toBe('there')
  })

  it('a place of a diagram inside is there whichever diagram is open, read from the whole drawing', () => {
    expect(standingOf(at(['door'], ['deep']), drawing(), all)).toBe('there')
    expect(standingOf(at([], ['plain']), entered(), all)).toBe('there')
    expect(standingOf(at(['door'], ['deep']), entered(), all)).toBe('there')
  })

  it('is gone where none of its items is in its diagram any more; one of several left is enough', () => {
    const doc = drawing()
    delete doc.nodes.plain
    expect(standingOf(at([], ['plain']), doc, all)).toBe('gone')
    expect(standingOf(at([], ['plain', 'door']), doc, all)).toBe('there')
  })

  it('is gone where a shape of its way no longer opens a diagram', () => {
    const doc = drawing()
    delete doc.nodes.door.explodesTo
    expect(standingOf(at(['door'], ['deep']), doc, all)).toBe('gone')
    const without = drawing()
    delete without.nodes.door
    expect(standingOf(at(['door'], ['deep']), without, all)).toBe('gone')
  })

  it('is out of reach where it is in the OPEN diagram and a hand reaches none of its items', () => {
    expect(standingOf(at([], ['plain']), drawing(), none)).toBe('out of reach')
    expect(standingOf(at([], ['plain', 'door']), drawing(), { ...none, item: (id) => id === 'door' })).toBe('there')
  })

  it('a place of a diagram that is not open is asked of THAT diagram, as the drawing keeps it: never of the open one', () => {
    const openAlone: Reach = { ...none, itemOf: () => true }
    expect(standingOf(at(['door'], ['deep']), drawing(), openAlone)).toBe('there')
    expect(standingOf(at([], ['plain']), entered(), openAlone)).toBe('there')
    const insideAlone: Reach = { ...all, itemOf: () => false }
    expect(standingOf(at(['door'], ['deep']), drawing(), insideAlone)).toBe('out of reach')
    expect(standingOf(at([], ['plain']), entered(), insideAlone)).toBe('out of reach')
  })

  it('and is hidden where its layer is hidden in that diagram, so that no arrow is lit for it from outside', () => {
    const doc = drawing()
    for (const layer of doc.diagrams!.g.layers) layer.visible = false
    expect(standingOf(at(['door'], ['deep']), doc, { ...all, itemOf: () => false })).toBe('hidden')
  })

  it('a diagram that is not open is asked what was dimmed in it when it left the stage, never what is dimmed on the stage', () => {
    expect(standingOf(at(['door'], ['deep']), drawing(), { ...none, dimmed: () => true })).toBe('out of reach')
    const leftDimmed: Reach = { ...none, dimmedWhenLeft: (drawing, diagram) => () => drawing === 'd_one' && diagram === 'g' }
    expect(standingOf(at(['door'], ['deep']), drawing(), leftDimmed)).toBe('dimmed')
    expect(standingOf(at([], ['plain']), entered(), leftDimmed)).toBe('out of reach')
  })

  it('the rule of reach is handed what was dimmed in the diagram that is not open', () => {
    const asked: boolean[] = []
    const reach: Reach = { ...all, itemOf: (_content, _id, dimmed) => asked.push(dimmed('any')) > 0, dimmedWhenLeft: () => () => true }
    expect(standingOf(at(['door'], ['deep']), drawing(), reach)).toBe('there')
    expect(asked).toEqual([true])
  })

  it('is elsewhere in a drawing that File, Recent diagrams opens, and lost in one that it does not', () => {
    const far = { ...at([], ['plain']), drawing: 'd_two' }
    expect(standingOf(far, drawing(), { ...all, drawing: (id) => id === 'd_two' })).toBe('elsewhere')
    expect(standingOf(far, drawing(), all)).toBe('lost')
  })

  describe('a place of a drawing that is not open is held as that drawing was when it left the stage', () => {
    const two = (change: (left: ArchDocument) => void): ArchDocument => {
      const left = { ...drawing(), id: 'd_two' }
      change(left)
      return left
    }
    const opens = (left: ArchDocument, reach: Reach = all): Reach => ({ ...reach, drawing: (id) => id === 'd_two', asItLeft: (id) => (id === 'd_two' ? left : undefined) })
    const far = (way: string[], nodeIds: string[]): Place => ({ ...at(way, nodeIds), drawing: 'd_two' })

    it('elsewhere where it stood there to go to, in the top diagram or inside', () => {
      const left = two(() => {})
      expect(standingOf(far([], ['plain']), drawing(), opens(left))).toBe('elsewhere')
      expect(standingOf(far(['door'], ['deep']), drawing(), opens(left))).toBe('elsewhere')
    })

    it('gone where it was deleted there, or a shape of its way opened its diagram no longer', () => {
      expect(standingOf(far([], ['plain']), drawing(), opens(two((left) => delete left.nodes.plain)))).toBe('gone')
      expect(standingOf(far(['door'], ['deep']), drawing(), opens(two((left) => delete left.nodes.door.explodesTo)))).toBe('gone')
    })

    it('hidden, dimmed or out of reach as it was there: every diagram of it is asked as one that is not open', () => {
      const hidden = two((left) => (left.layers[0].visible = false))
      const kept: Reach = { ...none, itemOf: (content) => content.layers.every((layer) => layer.visible && !layer.locked) }
      expect(standingOf(far([], ['plain']), drawing(), opens(hidden, kept))).toBe('hidden')
      expect(standingOf(far([], ['plain']), drawing(), opens(two((left) => (left.layers[0].locked = true)), kept))).toBe('out of reach')
      const dimmedThere: Reach = { ...none, dimmedWhenLeft: (drawing, diagram) => () => drawing === 'd_two' && diagram === null }
      expect(standingOf(far([], ['plain']), drawing(), opens(two(() => {}), dimmedThere))).toBe('dimmed')
      // The open drawing's own answers are never asked of it.
      expect(standingOf(far([], ['plain']), drawing(), opens(hidden, { ...kept, item: () => true, dimmed: () => true }))).toBe('hidden')
    })

    it('lost before all else where the drawing cannot be opened again', () => {
      const left = two((doc) => delete doc.nodes.plain)
      expect(standingOf(far([], ['plain']), drawing(), { ...all, asItLeft: () => left })).toBe('lost')
    })
  })
})

describe('why a hand reaches none of the items of a place', () => {
  /** `plain` on the base layer, `high` on the layer "Upper", joined by `riser`. */
  function twoLayers(): ArchDocument {
    const doc = drawing()
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.nodes.high = createNode({ id: 'high', layerId: 'upper', x: 0, z: 0, label: 'High' })
    doc.edges.riser = createEdge({ id: 'riser', source: 'plain', target: 'high' })
    return doc
  }
  const hidden = (...layerIds: string[]): ArchDocument => {
    const doc = twoLayers()
    for (const layer of doc.layers) if (layerIds.includes(layer.id)) layer.visible = false
    return doc
  }
  const dimmed = (...layerIds: string[]): Reach => ({ ...none, dimmed: (id) => layerIds.includes(id) })

  it('a shape on a hidden layer is hidden; on a dimmed one, dimmed', () => {
    expect(standingOf(at([], ['high']), hidden('upper'), none)).toBe('hidden')
    expect(standingOf(at([], ['high']), twoLayers(), dimmed('upper'))).toBe('dimmed')
  })

  it('a hidden layer that is dimmed too is hidden: it is not drawn at all', () => {
    expect(standingOf(at([], ['high']), hidden('upper'), dimmed('upper'))).toBe('hidden')
  })

  it('a connector is hidden where both of its ends are, and dimmed where both are shown and one is dimmed', () => {
    expect(standingOf(at([], [], ['riser']), hidden('base', 'upper'), none)).toBe('hidden')
    expect(standingOf(at([], [], ['riser']), twoLayers(), dimmed('upper'))).toBe('dimmed')
    expect(standingOf(at([], [], ['riser']), hidden('upper'), dimmed('base'))).toBe('out of reach')
  })

  it('several items share their one cause, or are out of reach: that holds of each', () => {
    expect(standingOf(at([], ['plain', 'door']), twoLayers(), dimmed('base'))).toBe('dimmed')
    expect(standingOf(at([], ['plain', 'high']), hidden('upper'), dimmed('base'))).toBe('out of reach')
  })

  it('anything else (a lock, "show only", a solid sheet over it) is out of reach', () => {
    expect(standingOf(at([], ['high']), twoLayers(), none)).toBe('out of reach')
  })
})

describe('the way to a diagram', () => {
  it('is the shapes gone through from the top diagram down', () => {
    expect(openWay(drawing())).toEqual([])
    expect(openWay(entered())).toEqual(['door'])
  })

  it('finds a diagram and its name by that way, from whichever diagram is open', () => {
    expect(diagramAt(entered(), [])?.name).toBe('Factory')
    expect(Object.keys(diagramAt(entered(), [])!.content.nodes)).toEqual(['door', 'plain'])
    expect(diagramAt(drawing(), ['door'])?.name).toBe('Inside')
    expect(diagramAt(drawing(), ['plain'])).toBeNull()
  })
})

describe('whether the drawing still holds a place, by whatever way', () => {
  it('holds it in the top diagram and in a diagram inside, whichever is open', () => {
    expect(inTheDrawing(at([], ['plain']), drawing())).toBe(true)
    expect(inTheDrawing(at(['door'], ['deep']), drawing())).toBe(true)
    expect(inTheDrawing(at([], ['plain']), entered())).toBe(true)
  })

  it('holds a place whose way is cut off for as long as its diagram is kept', () => {
    const doc = drawing()
    delete doc.nodes.door
    expect(standingOf(at(['door'], ['deep']), doc, all)).toBe('gone')
    expect(inTheDrawing(at(['door'], ['deep']), doc)).toBe(true)
  })

  it('does not hold an item that was deleted', () => {
    expect(inTheDrawing(at([], ['nowhere'], ['neither']), drawing())).toBe(false)
  })
})
