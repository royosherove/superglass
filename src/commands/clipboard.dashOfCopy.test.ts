// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, NodeItem, ShapeDash } from '../model/types'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, duplicateSelection, pasteFromMenu, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'

/**
 * A zone whose outline is dashed or dotted keeps it by every way that a person copies it: "Paddock" holds
 * Trough and Gate with the connector between them.
 */
function paddockDrawing(dash: ShapeDash): ArchDocument {
  const drawing = createDocument('Paddock drawing')
  drawing.layers = [createLayer('Base', 0, 'base')]
  drawing.groundLayerId = 'base'
  const paddock = createNode({ id: 'paddock', layerId: 'base', kind: 'zone', x: 0, z: 0, label: 'Paddock' })
  drawing.nodes.paddock = { ...paddock, size: { ...paddock.size, width: 520, depth: 360 }, style: { ...paddock.style, dash } }
  for (const [id, label, x] of [['trough', 'Trough', -120], ['gate', 'Gate', 120]] as const) {
    const shape = createNode({ id, layerId: 'base', x, z: 0, label })
    drawing.nodes[id] = { ...shape, size: { ...shape.size, width: 60, depth: 40 } }
  }
  drawing.edges.tg = createEdge({ id: 'tg', source: 'trough', target: 'gate' })
  return drawing
}

const STOOD = ['paddock', 'trough', 'gate']
const arrived = (): NodeItem[] => Object.values(doc().nodes).filter((shape) => !STOOD.includes(shape.id))
const zoneArrived = (): NodeItem => arrived().find((shape) => shape.kind === 'zone')!
const labelsArrived = (): string[] => arrived().map((shape) => shape.label).sort()
const connectors = (): number => Object.keys(doc().edges).length

describe('a dashed zone that is copied and pasted', () => {
  beforeEach(() => {
    resetApp(paddockDrawing('dashed'))
    select(['paddock'])
  })

  it('arrives dashed with its two shapes and their connector, and one undo takes all of it away', () => {
    const before = structuredClone(doc())
    pasteText(copySelection()!)
    expect(zoneArrived().style.dash).toBe('dashed')
    expect(labelsArrived()).toEqual(['Gate', 'Paddock', 'Trough'])
    expect(connectors()).toBe(2)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('arrives dashed in another drawing', () => {
    const text = copySelection()!
    resetApp(createDocument('Second drawing'))
    pasteText(text)
    expect(Object.values(doc().nodes).find((shape) => shape.kind === 'zone')!.style.dash).toBe('dashed')
    expect(Object.keys(doc().nodes)).toHaveLength(3)
  })

  it.each(['dark', 'neon'] as const)('arrives dashed in a drawing that wears the look %s', (look) => {
    const text = copySelection()!
    resetApp(createDocument('Drawing in a look'))
    useDoc.getState().setDrawingLook(look)
    pasteText(text)
    expect(Object.values(doc().nodes).find((shape) => shape.kind === 'zone')!.style.dash).toBe('dashed')
  })

  it('is dashed as a duplicate', () => {
    expect(duplicateSelection()).toBe(true)
    expect(zoneArrived().style.dash).toBe('dashed')
  })

  it('arrives dashed by the paste of the menu, which lays the copy that the app kept', async () => {
    copySelection()
    await pasteFromMenu()
    expect(zoneArrived().style.dash).toBe('dashed')
  })
})

describe('a dotted zone that is cut and pasted', () => {
  it('arrives dotted with its two shapes and their connector, and one undo takes all of it away', () => {
    resetApp(paddockDrawing('dotted'))
    select(['paddock'])
    const text = cutSelection()!
    expect(Object.keys(doc().nodes)).toEqual([])
    pasteText(text)
    expect(zoneArrived().style.dash).toBe('dotted')
    expect(labelsArrived()).toEqual(['Gate', 'Paddock', 'Trough'])
    expect(connectors()).toBe(1)
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(connectors()).toBe(0)
  })
})

describe('a dashed zone of the diagram inside a copied shape', () => {
  it('arrives dashed with the diagram, in a drawing where only the text arrives', () => {
    const drawing = paddockDrawing('dashed')
    const inside = newSubDiagram('Inside Gate', 'inner')
    inside.nodes.pen = { ...drawing.nodes.paddock, id: 'pen', label: 'Pen', layerId: inside.groundLayerId }
    drawing.diagrams = { inner: inside }
    drawing.nodes.gate.explodesTo = 'inner'
    resetApp(drawing)
    select(['gate'])
    const text = copySelection()!
    resetApp(createDocument('Second drawing'))
    pasteText(text)
    const landed = Object.values(doc().diagrams ?? {}).flatMap((diagram) => Object.values(diagram.nodes))
    expect(landed.map((shape) => [shape.label, shape.style.dash])).toEqual([['Pen', 'dashed']])
  })
})
