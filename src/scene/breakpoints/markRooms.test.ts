import { Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { markBox, markFoot } from './breakRules'
import { markRooms, signsDrawn } from './markRooms'

/** Which shapes wear a breakpoint's sign in a drawing, and the rooms the names keep off: one reckoning, asked by the marks and by the names. */

/** Two boxes, a note and a zone on one layer. */
function diagram(): ArchDocument {
  const doc = createDocument('rooms')
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', kind: 'box', x: -300, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', kind: 'box', x: 0, z: 0, layerId: layer })
  doc.nodes.note = createNode({ id: 'note', kind: 'note', x: 300, z: 0, layerId: layer })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const DRAWN = { exporting: false, diagramTransition: null } as const
/** The flat view at its own size: a point of the diagram is seen at its x and its z. */
const flat = (point: Vector3): { x: number; y: number } => ({ x: point.x, y: point.z })

beforeEach(() => {
  useUI.setState({ exporting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useDoc.getState().setDocument(diagram())
})

afterEach(() => useRunDebug.setState({ kept: [], stopped: null }))

describe('the shapes whose sign is drawn', () => {
  it('are none while no breakpoint is set', () => {
    expect(signsDrawn(doc(), DRAWN)).toEqual([])
    expect(markRooms(doc(), DRAWN, flat)).toEqual([])
  })

  it('are the shapes that have a breakpoint and are drawn themselves; a note takes none', () => {
    setBreakpoints(doc(), ['a', 'b', 'note'], true)
    expect(signsDrawn(doc(), DRAWN).map((node) => node.id)).toEqual(['a', 'b'])
    useUI.setState({ shownNodeIds: ['b'] })
    expect(signsDrawn(doc(), DRAWN).map((node) => node.id)).toEqual(['b'])
  })

  it('are none while a picture or a film is made, and none during the passage into or out of a diagram inside a shape', () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    expect(signsDrawn(doc(), { exporting: true, diagramTransition: null })).toEqual([])
    for (const passage of ['entering', 'leaving'] as const) {
      expect(signsDrawn(doc(), { exporting: false, diagramTransition: passage })).toEqual([])
      expect(markRooms(doc(), { exporting: false, diagramTransition: passage }, flat)).toEqual([])
    }
    expect(signsDrawn(doc(), DRAWN)).toHaveLength(2)
  })
})

describe('the rooms the names keep off', () => {
  beforeEach(() => void setBreakpoints(doc(), ['a', 'b'], true))

  it('are the plain sign’s box, 22 by 27 px, on each sign’s foot as the caller sees it', () => {
    const rooms = markRooms(doc(), DRAWN, flat)
    expect(rooms).toEqual(['a', 'b'].map((id) => ({ ...markBox(flat(markFoot(doc(), doc().nodes[id])), false), shape: id })))
    for (const room of rooms) expect([room.width, room.height]).toEqual([22, 27])
  })

  it('are the same boxes when a run stops at one of the shapes: no name moves at a stop', () => {
    const before = markRooms(doc(), DRAWN, flat)
    useRunDebug.setState({ stopped: { shape: 'b' } as never })
    expect(markRooms(doc(), DRAWN, flat)).toEqual(before)
  })

  it('are the same when asked twice by a caller whose way of seeing changes the point it is given (the names’ does)', () => {
    const changing = (point: Vector3): { x: number; y: number } => {
      const at = { x: point.x, y: point.z }
      point.set(Number.NaN, Number.NaN, Number.NaN)
      return at
    }
    const first = markRooms(doc(), DRAWN, changing)
    expect(markRooms(doc(), DRAWN, changing)).toEqual(first)
    expect(first).toEqual(markRooms(doc(), DRAWN, flat))
  })

  it('have no room for a sign whose foot is behind the eye', () => {
    const behind = (point: Vector3): { x: number; y: number } | null => (point.x < -100 ? null : flat(point))
    expect(markRooms(doc(), DRAWN, behind)).toEqual([{ ...markBox(flat(markFoot(doc(), doc().nodes.b)), false), shape: 'b' }])
  })

  it('are gone when the breakpoint is cleared', () => {
    setBreakpoints(doc(), ['a'], false)
    expect(markRooms(doc(), DRAWN, flat)).toHaveLength(1)
    setBreakpoints(doc(), ['b'], false)
    expect(markRooms(doc(), DRAWN, flat)).toEqual([])
  })
})
