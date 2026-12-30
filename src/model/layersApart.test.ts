import { freeze } from 'immer'
import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { flattenToRoot, newSubDiagram } from './diagrams'
import { footprintBounds } from './geometry'
import { laidApart, openLaidApart } from './layersApart'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import { docAsOf } from './phases'
import { keepBeside } from './storey'
import { bakeryStack, joinIn, pairsOverOneAnother } from './testing/bakeryStack'
import { withSankeyOf } from './testing/sankeys'
import type { ArchDocument, ID } from './types'
import { serializeDocument, WORLD } from './validate'

/** How far down the page each layer went, by its first shape. */
function wentDown(was: ArchDocument, now: ArchDocument): Record<ID, number> {
  return Object.fromEntries(['Shop', 'Kitchen', 'Stores'].map((layer) => [layer, now.nodes[`${layer}1`].position.z - was.nodes[`${layer}1`].position.z]))
}

/** The stack with one shape moved: `z` of its place, and `x` where it is said. */
function withPlace(doc: ArchDocument, id: ID, z: number, x = doc.nodes[id].position.x): ArchDocument {
  doc.nodes[id].position = { x, z }
  return doc
}

describe('the layers of a drawing laid apart for the flat view', () => {
  it('a drawing that does not ask for it is the very same drawing', () => {
    const doc = bakeryStack(false)
    expect(laidApart(doc)).toBe(doc)
  })

  it('of a true stack no shape lies over one of another layer: the top layer stays and each next one begins 120 below it, on the grid', () => {
    const doc = bakeryStack()
    expect(pairsOverOneAnother(doc)).toHaveLength(12)
    const apart = laidApart(doc)
    expect(pairsOverOneAnother(apart)).toEqual([])
    // A layer is 320 deep: with 120 between them that is 440, and the next line of the grid of 20 is 440 itself.
    expect(doc.settings.gridSize).toBe(20)
    expect(wentDown(doc, apart)).toEqual({ Shop: 0, Kitchen: 440, Stores: 880 })
    expect(Object.values(apart.nodes).map((shape) => shape.position.x)).toEqual(Object.values(doc.nodes).map((shape) => shape.position.x))
  })

  it('a layer goes down by whole steps of the grid', () => {
    const doc = bakeryStack()
    doc.settings.gridSize = 50
    expect(wentDown(doc, laidApart(doc))).toEqual({ Shop: 0, Kitchen: 450, Stores: 900 })
  })

  it('the drawing that is handed in is not changed, and its file says the same before and after', () => {
    const doc = bakeryStack()
    const text = serializeDocument(doc)
    laidApart(doc)
    expect(serializeDocument(doc)).toBe(text)
  })

  it('what is laid apart is not laid apart again', () => {
    const apart = laidApart(bakeryStack())
    expect(apart.settings).not.toHaveProperty('layersApart')
    expect(laidApart(apart)).toBe(apart)
  })

  it('layers that lie clear of one another stay, in any order on the page and side by side', () => {
    const down = bakeryStack()
    for (const shape of Object.values(down.nodes)) shape.position.z += { Stores: 0, Kitchen: 400, Shop: 800 }[shape.layerId] ?? 0
    expect(wentDown(down, laidApart(down))).toEqual({ Shop: 0, Kitchen: 0, Stores: 0 })
    const beside = bakeryStack()
    for (const shape of Object.values(beside.nodes)) shape.position.x += { Stores: 0, Kitchen: 600, Shop: 1200 }[shape.layerId] ?? 0
    expect(wentDown(beside, laidApart(beside))).toEqual({ Shop: 0, Kitchen: 0, Stores: 0 })
  })

  it('a layer that lies low enough already stays where it is', () => {
    const doc = bakeryStack()
    for (const shape of Object.values(doc.nodes)) if (shape.layerId === 'Stores') shape.position.z += 2000
    expect(wentDown(doc, laidApart(doc))).toEqual({ Shop: 0, Kitchen: 440, Stores: 0 })
  })

  it('layers that stand beside one another go down together', () => {
    const doc = bakeryStack()
    for (const shape of Object.values(doc.nodes)) if (shape.layerId === 'Kitchen') shape.position.x += 600
    keepBeside(doc.layers[1], true)
    expect(wentDown(doc, laidApart(doc))).toEqual({ Shop: 0, Kitchen: 440, Stores: 440 })
  })

  it('a hidden layer keeps its room, and a layer without a shape takes none', () => {
    const doc = bakeryStack()
    doc.layers[1].visible = false
    expect(wentDown(doc, laidApart(doc)).Stores).toBe(880)
    const empty = bakeryStack()
    for (const id of Object.keys(empty.nodes)) if (id.startsWith('Kitchen')) delete empty.nodes[id]
    const apart = laidApart(empty)
    expect(apart.nodes.Stores1.position.z).toBe(440)
  })

  it('a turned shape counts with its corners', () => {
    const doc = bakeryStack()
    doc.nodes.Shop4 = { ...doc.nodes.Shop4, rotation: 90 }
    // On its side the shape is 160 deep: it reaches 280, and 280 + 120 + 60 is 460.
    expect(wentDown(doc, laidApart(doc)).Kitchen).toBe(460)
  })
})

describe('what goes down with a layer', () => {
  it('its zones and notes', () => {
    const doc = bakeryStack()
    doc.nodes.oven = createNode({ id: 'oven', layerId: 'Kitchen', kind: 'zone', x: 150, z: 100, size: { width: 600, depth: 400 } })
    doc.nodes.note = createNode({ id: 'note', layerId: 'Kitchen', kind: 'note', x: 700, z: 0 })
    const apart = laidApart(doc)
    const down = apart.nodes.Kitchen1.position.z
    expect(down).toBeGreaterThan(0)
    expect(apart.nodes.oven.position.z).toBe(100 + down)
    expect(apart.nodes.note.position.z).toBe(down)
    expect(pairsOverOneAnother(apart)).toEqual([])
  })

  it('the bends of a connector inside it, which count for the room of the layer', () => {
    const doc = bakeryStack()
    joinIn(doc, 'Kitchen3', 'Kitchen4')
    doc.edges['Kitchen3-Kitchen4'].waypoints = [{ x: 0, z: 400 }, { x: 300, z: 400 }]
    const apart = laidApart(doc)
    expect(apart.edges['Kitchen3-Kitchen4'].waypoints).toEqual([{ x: 0, z: 840 }, { x: 300, z: 840 }])
    // 840 + 120 + 60 is 1020: the layer below begins under the bends.
    expect(wentDown(doc, apart).Stores).toBe(1020)
  })

  it('a connector between two layers is drawn without its bends, and one whose two layers stay keeps them', () => {
    const doc = bakeryStack()
    const bends = [{ x: 150, z: 100 }]
    doc.edges['Shop1-Kitchen1'].waypoints = bends
    expect(laidApart(doc).edges['Shop1-Kitchen1']).not.toHaveProperty('waypoints')
    expect(doc.edges['Shop1-Kitchen1'].waypoints).toBe(bends)
    const clear = bakeryStack()
    for (const shape of Object.values(clear.nodes)) shape.position.z += { Stores: 1600, Kitchen: 800 }[shape.layerId] ?? 0
    clear.edges['Shop1-Kitchen1'].waypoints = bends
    expect(laidApart(clear).edges['Shop1-Kitchen1'].waypoints).toEqual(bends)
  })

  it('the sheet that it keeps', () => {
    const doc = bakeryStack()
    keepSheetBox(doc.layers[1], { x: 150, z: 100, width: 900, depth: 700 })
    const apart = laidApart(doc)
    expect(sheetBoxKept(apart.layers[1])).toEqual({ x: 150, z: 540, width: 900, depth: 700 })
    expect(sheetBoxKept(doc.layers[1])?.z).toBe(100)
    expect(apart.layers[0]).toBe(doc.layers[0])
  })

  it('a Sankey goes with its bars, and the layers that its bars stand on go down as one', () => {
    const doc = withSankeyOf(bakeryStack(), [['Stores1', 'Stores2', 4]])
    expect(laidApart(doc).sankeys?.sk1.at).toEqual({ x: 0, z: 880 })
    const across = withSankeyOf(bakeryStack(), [['Kitchen1', 'Stores2', 4]])
    const apart = laidApart(across)
    expect(wentDown(across, apart)).toEqual({ Shop: 0, Kitchen: 440, Stores: 440 })
    expect(apart.sankeys?.sk1.at.z).toBe(440)
    expect(across.sankeys?.sk1.at.z).toBe(0)
  })

  it('the diagrams inside are laid apart each by itself, also while one of them is open', () => {
    const inside = { ...newSubDiagram('Kitchen inside', 'inside'), ...pick(bakeryStack(false)) }
    const doc = bakeryStack()
    doc.nodes.Shop1.explodesTo = 'inside'
    doc.diagrams = { inside }
    const apart = laidApart(doc)
    expect(apart.diagrams?.inside.nodes.Stores1.position.z).toBe(880)
    const open: ArchDocument = { ...doc, ...pick(inside), openDiagramId: 'inside', trail: [{ ...pick(doc), diagramId: null, viaNodeId: 'Shop1' }] }
    const root = flattenToRoot(laidApart(open))
    expect(root.nodes.Stores1.position.z).toBe(880)
    expect(root.diagrams?.inside.nodes.Stores1.position.z).toBe(880)
  })

  it('for a page of one diagram that diagram alone is laid apart, and the others are handed on unread', () => {
    const doc = bakeryStack()
    doc.diagrams = { inside: { ...newSubDiagram('Oven', 'inside'), ...pick(bakeryStack(false)) } }
    const apart = openLaidApart(doc)
    expect(apart.nodes).toEqual(laidApart(doc).nodes)
    expect(apart.settings).not.toHaveProperty('layersApart')
    expect(apart.diagrams).toBe(doc.diagrams)
  })
})

describe('the layers laid apart and the phases', () => {
  /** The stack in two phases: from the second on the shape `Shop4` stands at `z`. */
  const inPhases = (z: number): ArchDocument => {
    const doc = bakeryStack()
    doc.phases = [{ id: 'now', name: 'Now' }, { id: 'summer', name: 'Summer' }]
    doc.nodes.Shop4.later = [{ from: 'summer', position: { x: 300, z } }]
    return doc
  }

  it('a place of a later phase counts, and goes down with its layer', () => {
    const doc = inPhases(600)
    const apart = laidApart(doc)
    // From summer on the top layer reaches 660: 660 + 120 + 60 is 840, in every phase.
    expect(wentDown(doc, apart)).toEqual({ Shop: 0, Kitchen: 840, Stores: 1280 })
    for (const phase of ['now', 'summer']) expect(docAsOf(apart, phase).nodes.Kitchen1.position.z).toBe(840)
    const lower = inPhases(200)
    lower.nodes.Stores1.later = [{ from: 'summer', position: { x: 0, z: 100 } }]
    expect(docAsOf(laidApart(lower), 'summer').nodes.Stores1.position.z).toBe(980)
  })

  it('a shape that has left or is still to come keeps the room of its layer', () => {
    const doc = inPhases(200)
    withPlace(doc, 'Shop3', 500).nodes.Shop3.phase = 'summer'
    const apart = laidApart(doc)
    expect(docAsOf(apart, 'now').nodes).not.toHaveProperty('Shop3')
    expect(docAsOf(apart, 'now').nodes.Kitchen1.position.z).toBe(740)
  })
})

describe('a drawing with many phases', () => {
  /** The stack in twelve phases: in each one after the first `Shop4` becomes another sort, and stands somewhere else. */
  const twelve = (): ArchDocument => {
    const doc = bakeryStack()
    doc.phases = Array.from({ length: 12 }, (_, at) => ({ id: `p${at}`, name: `Phase ${at}` }))
    doc.nodes.Shop4.later = doc.phases.slice(1).map(({ id }, at) => ({ from: id, ...(at % 2 ? { kind: 'box' as const } : { concept: 'jenkins' }), position: { x: 300, z: 200 + ((at * 7) % 11) * 40 } }))
    return doc
  }

  /** How often the places of the entries of `Shop4` are read while the drawing is laid apart, with this many of them; and once more after another shape changed. */
  const readings = (entries: number): [first: number, again: number] => {
    let read = 0
    const doc = twelve()
    doc.nodes.Shop4.later = doc.nodes.Shop4.later!.slice(0, entries).map(({ position, ...entry }) => Object.defineProperty(entry, 'position', { enumerable: true, get: () => (read++, position) }))
    freeze(doc, true)
    const apart = openLaidApart(doc)
    const first = read
    const renamed = { ...doc, nodes: { ...doc.nodes, Kitchen1: { ...doc.nodes.Kitchen1, label: 'Ovens' } } }
    expect(wentDown(renamed, openLaidApart(renamed))).toEqual(wentDown(doc, apart))
    return [first, read - first]
  }

  it('each entry of a shape is read once, however many phases there are, and none again for a shape that did not change', () => {
    const [one] = readings(1)
    expect(one).toBeGreaterThan(0)
    expect(readings(11)).toEqual([11 * one, 0])
  })

  it('a layer has the room of its shapes as each phase draws them, also where a phase says two things of a shape or the entries are out of order', () => {
    const doc = twelve()
    doc.nodes.Shop4.later!.reverse()
    doc.nodes.Shop4.later!.push({ from: 'p3', size: { depth: 900 } }, { from: 'p5', size: { depth: 60 } })
    const reach = Math.max(...doc.phases!.map(({ id }) => footprintBounds(docAsOf(doc, id).nodes.Shop4).maxZ), 260)
    // The next layer begins 120 below that on the grid, and its first shape has its middle 60 further down.
    expect(wentDown(doc, laidApart(doc)).Kitchen).toBe(Math.ceil((reach + 120 + 60) / 20) * 20)
  })

  it('a box that was kept is worked out again when the phases are others', () => {
    const doc = freeze(twelve(), true)
    openLaidApart(doc)
    const none = { ...doc, phases: doc.phases!.slice(0, 1) }
    expect(wentDown(none, openLaidApart(none)).Kitchen).toBe(440)
  })
})

describe('the bounds of a file', () => {
  it('a bend between two layers that go down alike stays within them', () => {
    const doc = bakeryStack()
    doc.edges = {}
    doc.nodes = Object.fromEntries(['Shop1', 'Kitchen1', 'Stores1'].map((id) => [id, doc.nodes[id]]))
    withPlace(doc, 'Stores1', 240)
    joinIn(doc, 'Kitchen1', 'Stores1')
    doc.edges['Kitchen1-Stores1'].waypoints = [{ x: 0, z: WORLD }]
    const apart = laidApart(doc)
    expect(wentDown(doc, apart)).toEqual({ Shop: 0, Kitchen: 240, Stores: 240 })
    expect(apart.edges['Kitchen1-Stores1'].waypoints).toEqual([{ x: 0, z: WORLD }])
  })

  it('where a layer would pass them no layer of that diagram goes down', () => {
    const doc = bakeryStack()
    for (const shape of Object.values(doc.nodes)) shape.position.z += WORLD - 1000
    const apart = laidApart(doc)
    expect(wentDown(doc, apart)).toEqual({ Shop: 0, Kitchen: 0, Stores: 0 })
    expect(apart.settings).not.toHaveProperty('layersApart')
  })

  it('nor where a kept sheet or the corner of a Sankey would', () => {
    const doc = bakeryStack()
    keepSheetBox(doc.layers[0], { x: 0, z: WORLD - 100, width: 900, depth: 700 })
    expect(wentDown(doc, laidApart(doc))).toEqual({ Shop: 0, Kitchen: 0, Stores: 0 })
    const flows = withSankeyOf(bakeryStack(), [['Stores1', 'Stores2', 4]])
    flows.sankeys = { sk1: { ...flows.sankeys!.sk1, at: { x: 0, z: 99_900 } } }
    expect(wentDown(flows, laidApart(flows))).toEqual({ Shop: 0, Kitchen: 0, Stores: 0 })
  })

  it('two hundred deep layers over one another are answered, and every place is one that a file may hold', () => {
    const doc = bakeryStack()
    doc.layers = Array.from({ length: 200 }, (_, at) => ({ ...doc.layers[0], id: `floor${at}`, name: `Floor ${at}` }))
    doc.groundLayerId = 'floor0'
    doc.edges = {}
    doc.nodes = Object.fromEntries(doc.layers.map(({ id }) => [id, createNode({ id, layerId: id, kind: 'zone', x: 0, z: 0, size: { width: 9000, depth: 9000 } })]))
    const places = Object.values(laidApart(doc).nodes).map((shape) => shape.position.z)
    expect(Math.max(...places)).toBeLessThanOrEqual(WORLD)
    expect(new Set(places).size).toBe(1)
  })
})

/** What a diagram holds, without the document around it. */
function pick({ layers, groundLayerId, nodes, edges, views }: ArchDocument | ReturnType<typeof newSubDiagram>) {
  return { layers, groundLayerId, nodes, edges, views }
}
