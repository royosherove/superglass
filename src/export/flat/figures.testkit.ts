import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import type { ArchDocument, NodeItem } from '../../model/types'
import { BICYCLE, LEGO_PERSON } from '../../solid/testing/figures'
import { partsOf } from '../../solid/testing/partsOf'

/** Shapes made of parts for the rows that count and paint their pictures, here and in the server. */

/** A figure of three parts that differs from every other by one number. */
export const figure = (at: number): unknown => ({
  superglass: 'shape/1',
  parts: [
    { is: 'box', at: [0, 10, 0], size: [20, 20, 20], colour: '#1f5fbf' },
    { is: 'box', at: [0, 30, 0], size: [10 + at, 20, 10], colour: '#d01c1f' },
    { is: 'cylinder', at: [0, 50, 0], size: [8, 20], colour: '#f5c518' },
  ],
})

/** A shape made of these parts, on the base that fits them. */
export const shapeOf = (id: string, layerId: string, parts: unknown): NodeItem => createNode({ id, layerId, parts: partsOf(parts) })

/** The same shape on another base. */
export const onBase = (node: NodeItem, width: number, depth: number, height = node.size.height): NodeItem => ({ ...node, size: { width, depth, height } })

/**
 * A drawing of three layers and a diagram inside: a person and a bicycle below with a plain shape and a connector,
 * the person again and another figure on the layer `l_upper`, one more figure on the hidden layer `l_hidden`, and
 * two figures in the diagram that the plain shape leads into (one of them the bicycle of the layer below).
 */
export function figuresOnLayers(): ArchDocument {
  const doc = createDocument('Figures')
  const below = doc.layers[0].id
  const upper = createLayer('Upper', 1, 'l_upper')
  const hidden = { ...createLayer('Hidden', 2, 'l_hidden'), visible: false }
  doc.layers.push(upper, hidden)
  doc.nodes.person = shapeOf('person', below, LEGO_PERSON)
  doc.nodes.bicycle = { ...shapeOf('bicycle', below, BICYCLE), position: { x: 300, z: 0 } }
  doc.nodes.plain = createNode({ id: 'plain', layerId: below, label: 'Plain', x: 600 })
  doc.edges.rides = createEdge({ id: 'rides', source: 'person', target: 'bicycle' })
  doc.nodes.again = shapeOf('again', upper.id, LEGO_PERSON)
  doc.nodes.other = { ...shapeOf('other', upper.id, figure(1)), position: { x: 300, z: 0 } }
  doc.nodes.unseen = shapeOf('unseen', hidden.id, figure(2))
  const inside = newSubDiagram('Inside', 'g_inside')
  inside.nodes.within = shapeOf('within', inside.layers[0].id, figure(3))
  inside.nodes.ridden = { ...shapeOf('ridden', inside.layers[0].id, BICYCLE), position: { x: 300, z: 0 } }
  doc.diagrams = { [inside.id]: inside }
  doc.nodes.plain.explodesTo = inside.id
  return doc
}
