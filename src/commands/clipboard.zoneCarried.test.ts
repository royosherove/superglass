// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { copySelection, cutSelection, duplicateSelection, pasteText } from './clipboard'
import { doc, node, resetApp, select, ui } from './defs/testkit'
import { parseFragment } from './fragment'

/**
 * The kit's drawing with a zone laid on its base layer: "Yard" holds Client (a), Route (b) and Queue (k) with
 * the connectors a to b and b to k; Store (c) stands outside it, at the far end of the connector b to c.
 */
function layYard(): void {
  useDoc.getState().apply((draft) => {
    const yard = createNode({ id: 'yard', layerId: 'base', kind: 'zone', x: 120, z: 40, label: 'Yard' })
    draft.nodes.yard = { ...yard, size: { ...yard.size, width: 520, depth: 360 } }
    const queue = createNode({ id: 'k', layerId: 'base', x: 120, z: 130, label: 'Queue' })
    draft.nodes.k = { ...queue, size: { ...queue.size, width: 60, depth: 40 } }
    draft.edges.bk = createEdge({ id: 'bk', source: 'b', target: 'k' })
  })
}

/** A zone inside the yard, round Queue alone. */
function layPen(): void {
  useDoc.getState().apply((draft) => {
    const pen = createNode({ id: 'pen', layerId: 'base', kind: 'zone', x: 120, z: 130, label: 'Pen' })
    draft.nodes.pen = { ...pen, size: { ...pen.size, width: 140, depth: 90 } }
  })
}

const BEFORE = ['a', 'b', 'c', 'k', 'm', 'pen', 'yard']
const arrived = (): NodeItem[] => Object.values(doc().nodes).filter((shape) => !BEFORE.includes(shape.id))
const named = (label: string): NodeItem => arrived().find((shape) => shape.label === label)!
const idsOf = (text: string | null): string[] => parseFragment(text!)!.nodes.map((shape) => shape.id).sort()
const connectorsOf = (text: string | null): string[] => parseFragment(text!)!.edges.map((line) => line.id).sort()

/** How far a shape stands from the middle of its zone. */
function fromZone(shape: NodeItem, zone: NodeItem): { x: number; z: number } {
  return { x: shape.position.x - zone.position.x, z: shape.position.z - zone.position.z }
}

/** Where Client, Route and Queue stood on the yard before anything was copied. */
function placesOnYard(): Array<{ x: number; z: number }> {
  return ['a', 'b', 'k'].map((id) => fromZone(node(id), node('yard')))
}

function arrivedOnYard(): Array<{ x: number; z: number }> {
  return ['Client', 'Route', 'Queue'].map((label) => fromZone(named(label), named('Yard')))
}

beforeEach(() => {
  resetApp()
  // The kit leaves standing which shapes are shown alone.
  useUI.setState({ shownNodeIds: null })
  layYard()
})

describe('copy of a zone that is selected alone', () => {
  it('takes the shapes that stand on it and the connectors among them; a connector to a shape outside stays', () => {
    select(['yard'])
    const text = copySelection()
    expect(idsOf(text)).toEqual(['a', 'b', 'k', 'yard'])
    expect(connectorsOf(text)).toEqual(['ab', 'bk'])
  })

  it('takes a zone that stands on it with the shapes of that zone', () => {
    layPen()
    select(['yard'])
    expect(idsOf(copySelection())).toEqual(['a', 'b', 'k', 'pen', 'yard'])
    select(['pen'])
    expect(idsOf(copySelection())).toEqual(['k', 'pen'])
  })

  it('takes a shape once that is selected with its zone', () => {
    select(['yard', 'a'])
    expect(idsOf(copySelection())).toEqual(['a', 'b', 'k', 'yard'])
  })

  it('leaves what a drag of the zone leaves: a shape of another layer, one that is not shown, one larger than the zone', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.m.position = { x: 120, z: 40 }
      const slab = createNode({ id: 'slab', layerId: 'base', x: 120, z: 40, label: 'Slab' })
      draft.nodes.slab = { ...slab, size: { ...slab.size, width: 900, depth: 900 } }
    })
    useUI.setState({ shownNodeIds: ['yard', 'a', 'k', 'slab', 'm'] })
    select(['yard'])
    expect(idsOf(copySelection())).toEqual(['a', 'k', 'yard'])
  })

  it('takes a locked shape that stands on the zone, and its copy arrives unlocked as the copy of a selected locked shape does', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['yard'])
    const text = copySelection()!
    expect(idsOf(text)).toEqual(['a', 'b', 'k', 'yard'])
    expect(node('a').locked).toBe(true)
    pasteText(text)
    expect(named('Client').locked).toBeUndefined()
  })

  it('takes the shapes of a locked zone', () => {
    useDoc.getState().updateNode('yard', { locked: true })
    select(['yard'])
    expect(idsOf(copySelection())).toEqual(['a', 'b', 'k', 'yard'])
  })

  it('takes the shapes of a zone that was selected on a locked layer', () => {
    useDoc.getState().updateLayer('base', { locked: true })
    select(['yard'])
    expect(idsOf(copySelection())).toEqual(['a', 'b', 'k', 'yard'])
  })

  it('leaves a shape that stands on no selected zone', () => {
    select(['c'])
    expect(idsOf(copySelection())).toEqual(['c'])
  })
})

describe('paste of a zone that was copied alone', () => {
  it('lays the zone with its shapes, each where it stood on the zone, and the connectors among them', () => {
    const places = placesOnYard()
    select(['yard'])
    const text = copySelection()!
    pasteText(text)
    expect(arrived().map((shape) => shape.label).sort()).toEqual(['Client', 'Queue', 'Route', 'Yard'])
    expect(arrivedOnYard()).toEqual(places)
    expect(Object.keys(doc().edges)).toHaveLength(5)
  })

  it('keeps each shape on the zone on another layer', () => {
    const places = placesOnYard()
    select(['yard'])
    const text = copySelection()!
    useUI.getState().setActiveLayer('mid')
    pasteText(text)
    expect(arrived().map((shape) => shape.layerId)).toEqual(['mid', 'mid', 'mid', 'mid'])
    expect(arrivedOnYard()).toEqual(places)
  })

  it('keeps each shape on the zone in another drawing, where only the text arrives', () => {
    const places = placesOnYard()
    select(['yard'])
    const text = copySelection()!
    resetApp(createDocument('Another drawing'))
    pasteText(text)
    expect(Object.values(doc().nodes).map((shape) => shape.label).sort()).toEqual(['Client', 'Queue', 'Route', 'Yard'])
    expect(arrivedOnYard()).toEqual(places)
    expect(Object.keys(doc().edges)).toHaveLength(2)
  })
})

describe('cut of a zone that is selected alone', () => {
  it('takes the zone and its shapes off the drawing, and one undo gives the drawing back as it was', () => {
    const before = structuredClone(doc())
    select(['yard'])
    const text = cutSelection()
    expect(idsOf(text)).toEqual(['a', 'b', 'k', 'yard'])
    expect(connectorsOf(text)).toEqual(['ab', 'bk'])
    expect(Object.keys(doc().nodes).sort()).toEqual(['c', 'm'])
    expect(Object.keys(doc().edges)).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('leaves a locked shape of the zone on the drawing and off the clipboard', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['yard'])
    expect(idsOf(cutSelection())).toEqual(['b', 'k', 'yard'])
    expect(Object.keys(doc().nodes).sort()).toEqual(['a', 'c', 'm'])
  })

  it('brings the zone back with its shapes where it is pasted', () => {
    const places = placesOnYard()
    select(['yard'])
    pasteText(cutSelection()!)
    expect(arrived().map((shape) => shape.label).sort()).toEqual(['Client', 'Queue', 'Route', 'Yard'])
    expect(arrivedOnYard()).toEqual(places)
  })
})

describe('duplicate of a zone that is selected alone', () => {
  it('lays a copy of the zone with copies of its shapes, each where it stands on the zone, and of the connectors among them', () => {
    const places = placesOnYard()
    select(['yard'])
    expect(duplicateSelection()).toBe(true)
    expect(arrived().map((shape) => shape.label).sort()).toEqual(['Client', 'Queue', 'Route', 'Yard'])
    expect(arrivedOnYard()).toEqual(places)
    expect(Object.keys(doc().edges)).toHaveLength(5)
    expect(ui().selection.nodeIds).toContain(named('Yard').id)
  })

  it('takes a locked shape that stands on the zone, and its copy is not locked', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['yard'])
    duplicateSelection()
    expect(arrived().map((shape) => shape.label).sort()).toEqual(['Client', 'Queue', 'Route', 'Yard'])
    expect(named('Client').locked).toBeUndefined()
    expect(node('a').locked).toBe(true)
  })

  it('is taken back whole by one undo', () => {
    const before = structuredClone(doc())
    select(['yard'])
    duplicateSelection()
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })
})
