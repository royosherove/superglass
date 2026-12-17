import { beforeEach, describe, expect, it } from 'vitest'
import { HALOS_MOST } from '../../look/glow'
import { BACKGROUNDS, createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle, NodeStyle, ShapeKind } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { GLOW_MAX_SELECTED } from '../nodes/constants'
import { haloWearersNow, haloWearersOf } from './wearers'

const canvas = (id: string): string => BACKGROUNDS.find((preset) => preset.id === id)!.color
const NOTHING = { nodeIds: [], edgeIds: [] }
const AMBER = '#ffb627'
const INK = '#1d1f24'
const BLUE = '#1f55e0'

function drawing(background = canvas('blueprint')): ArchDocument {
  const doc = createDocument('Test')
  doc.settings.background = background
  return doc
}

function shape(doc: ArchDocument, id: string, style: Partial<NodeStyle> = { glow: 0.8 }, kind: ShapeKind = 'box', layerId = doc.layers[0].id): void {
  doc.nodes[id] = createNode({ id, kind, layerId, x: Object.keys(doc.nodes).length * 300, label: id, style })
}

function connector(doc: ArchDocument, id: string, source: string, target: string, style: Partial<EdgeStyle> = { glow: 0.8 }): void {
  doc.edges[id] = createEdge({ id, source, target, style })
}

const worn = (doc: ArchDocument, selection = NOTHING) => {
  const found = haloWearersOf(doc, selection)
  return { shapes: [...found.shapes], connectors: [...found.connectors] }
}

describe('which things of a drawing wear their standing halo', () => {
  it('is every shape and connector whose style says glow, and no other', () => {
    const doc = drawing()
    shape(doc, 'a')
    shape(doc, 'b', {})
    shape(doc, 'c')
    connector(doc, 'ab', 'a', 'b')
    connector(doc, 'bc', 'b', 'c', {})
    expect(worn(doc)).toEqual({ shapes: ['a', 'c'], connectors: ['ab'] })
  })

  it('is no text shape, and nothing on a layer that is not shown: neither takes a place', () => {
    const doc = drawing()
    const hidden = { ...doc.layers[0], id: 'hidden', name: 'Hidden', visible: false }
    doc.layers.push(hidden)
    shape(doc, 'words', { glow: 0.8 }, 'text')
    shape(doc, 'away', { glow: 0.8 }, 'box', hidden.id)
    shape(doc, 'a')
    connector(doc, 'reach', 'a', 'away')
    expect(worn(doc)).toEqual({ shapes: ['a'], connectors: [] })
  })

  it.each(['paper', 'white'])('is no thing in dark ink with no hue on the light canvas %s; a thing in a light colour or in a strong blue there is', (id) => {
    const doc = drawing(canvas(id))
    shape(doc, 'ink', { glow: 0.8, stroke: INK })
    shape(doc, 'lit', { glow: 0.8, stroke: AMBER })
    shape(doc, 'blue', { glow: 0.8, stroke: BLUE })
    connector(doc, 'plain', 'ink', 'lit')
    connector(doc, 'bright', 'lit', 'ink', { glow: 0.8, color: AMBER })
    connector(doc, 'strong', 'lit', 'blue', { glow: 0.8, color: BLUE })
    expect(worn(doc)).toEqual({ shapes: ['lit', 'blue'], connectors: ['bright', 'strong'] })
  })

  it.each(['blueprint', 'graphite', 'black'])('is a thing with no colour of its own on the dark canvas %s', (id) => {
    const doc = drawing(canvas(id))
    shape(doc, 'a')
    shape(doc, 'b')
    connector(doc, 'ab', 'a', 'b')
    expect(worn(doc)).toEqual({ shapes: ['a', 'b'], connectors: ['ab'] })
  })

  it('is the bound at the most in a drawing of twenty thousand glowing shapes, the selected among them', () => {
    const doc = drawing()
    for (let at = 0; at < 20000; at++) shape(doc, `n${at}`)
    const found = haloWearersOf(doc, { nodeIds: ['n19999'], edgeIds: [] })
    expect(found.shapes.size).toBe(HALOS_MOST)
    expect(found.shapes.has('n19999')).toBe(true)
    expect(found.shapes.has(`n${HALOS_MOST - 2}`)).toBe(true)
    expect(found.shapes.has(`n${HALOS_MOST - 1}`)).toBe(false)
  })

  it('has the bound that the soft glow of selected shapes has', () => {
    expect(GLOW_MAX_SELECTED).toBe(HALOS_MOST)
  })
})

describe('the wearers of the drawing in hand', () => {
  beforeEach(() => {
    const doc = drawing()
    shape(doc, 'a')
    shape(doc, 'b')
    useUI.setState({ selection: NOTHING })
    useDoc.getState().setDocument(doc)
  })

  it('are chosen once for a drawing and a selection, however many ask', () => {
    const first = haloWearersNow()
    for (let asked = 0; asked < 20000; asked++) expect(haloWearersNow()).toBe(first)
    expect([...first.shapes]).toEqual(['a', 'b'])
  })

  it('are chosen again when the drawing changes', () => {
    const first = haloWearersNow()
    const { doc } = useDoc.getState()
    const { glow: _was, ...style } = doc.nodes.a.style
    useDoc.getState().setDocument({ ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, style } } })
    expect(haloWearersNow()).not.toBe(first)
    expect([...haloWearersNow().shapes]).toEqual(['b'])
  })

  it('are chosen again when the selection changes', () => {
    const first = haloWearersNow()
    useUI.setState({ selection: { nodeIds: ['b'], edgeIds: [] } })
    expect(haloWearersNow()).not.toBe(first)
    expect([...haloWearersNow().shapes]).toEqual(['b', 'a'])
  })
})
