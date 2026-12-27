// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backgroundOf } from '../../../model/backgroundOf'
import { createDocument, createNode } from '../../../model/defaults'
import { newSubDiagram, trailOf } from '../../../model/diagrams'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'

/**
 * The marks of a pointer at work ask the store for the background that the diagram on the stage is drawn on
 * (`../../../model/backgroundOf.ts`). These rows hold, with the store itself, what that question answers while
 * a diagram inside a shape is open, and how often a component that asks it is drawn.
 */

const s = () => useDoc.getState()

/** A drawing on a background of its own: its shape line opens a diagram, whose shape cell opens another. */
function plant(): ArchDocument {
  const doc = createDocument()
  doc.settings.background = '#17324d'
  doc.nodes.line = { ...createNode({ layerId: doc.layers[0].id, id: 'line' }), explodesTo: 'g_line' }
  const inside = newSubDiagram('Inside the line', 'g_line')
  inside.nodes.cell = { ...createNode({ layerId: inside.layers[0].id, id: 'cell' }), explodesTo: 'g_cell' }
  doc.diagrams = { g_line: inside, g_cell: newSubDiagram('Inside the cell', 'g_cell') }
  return doc
}

/** Asks the store as a mark of the stage does, and writes down each background it is drawn with. */
function Ground({ drawn }: { drawn: string[] }) {
  const background = useDoc((state) => backgroundOf(state.doc))
  drawn.push(background)
  return <i>{background}</i>
}

let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  root = createRoot(document.body.appendChild(document.createElement('div')))
  s().setDocument(plant())
})

afterEach(() => {
  act(() => root.unmount())
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the background that the store answers for the diagram on the stage', () => {
  it('is the background of the document with the diagram of a shape open, one level down and two', () => {
    expect(s().enterDiagram('line')).toBe(true)
    expect(s().doc.openDiagramId).toBe('g_line')
    expect(backgroundOf(s().doc)).toBe('#17324d')
    expect(s().enterDiagram('cell')).toBe(true)
    expect(s().doc.openDiagramId).toBe('g_cell')
    expect(trailOf(s().doc)).toHaveLength(2)
    expect(backgroundOf(s().doc)).toBe('#17324d')
  })

  it('draws a component that asks it 0 times again while a shape moves fifty times, and once at each of three changes of the background', () => {
    const drawn: string[] = []
    act(() => root.render(<Ground drawn={drawn} />))
    expect(drawn).toEqual(['#17324d'])
    let moves = 0
    for (let step = 1; step <= 50; step++) {
      const before = s().doc
      act(() => s().updateNode('line', { position: { x: step * 20 } }))
      if (s().doc !== before && s().doc.nodes.line.position.x !== before.nodes.line.position.x) moves += 1
    }
    expect(moves).toBe(50)
    expect(drawn).toHaveLength(1)
    for (const [changes, background] of ['#0b1f14', '#f4efe6', '#3c1053'].entries()) {
      act(() => s().updateSettings({ background }))
      expect(drawn).toHaveLength(changes + 2)
    }
    expect(drawn).toEqual(['#17324d', '#0b1f14', '#f4efe6', '#3c1053'])
  })
})
