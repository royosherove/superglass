// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { docAsOf, thereIn } from '../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import type { ID, NodeItem } from '../model/types'
import { useDoc } from './docStore'
import { anotherShapeFrom, otherPlaceFrom, shapeOnStage, useDocWithShapesOnStage, useShapeOnStage, withShapesOnStage } from './shapeOnStage'
import { useUI } from './uiStore'

/*
 * A shape as the stage draws it. The drawing: "Review", a reviewer of "Today", is a database from "Pilot" on.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const REVIEW = FIXTURE_TURNED.shape
const doc = () => useDoc.getState().doc
const review = () => doc().nodes[REVIEW]

/** A press on a phase, as the window makes it: the phase holds the stage with what is there as of it. */
const hold = (phase: ID): void => {
  const { shapes, gone } = thereIn(doc(), phase, null)
  useUI.getState().holdPhase({ phase, shapes, gone })
}

/** What the body of a shape is drawn from. */
const body = ({ kind, concept, size }: NodeItem) => ({ kind, concept, ...size })

beforeEach(() => useDoc.getState().setDocument(phasesFixtureTurned()))
afterEach(() => useUI.getState().holdPhase(null))

describe('a shape as the stage draws it', () => {
  it('is the shape of the file itself where no phase holds the stage, and as of a phase before its first change', () => {
    expect(shapeOnStage(doc(), review())).toBe(review())
    hold(FIXTURE_PHASES.today)
    expect(shapeOnStage(doc(), review())).toBe(review())
  })

  it('is the shape it is from that phase on while a later phase holds the stage', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(body(shapeOnStage(doc(), review()))).toEqual({ kind: 'cylinder', concept: 'database', width: 120, depth: 120, height: 90 })
    hold(FIXTURE_PHASES.scale)
    expect(body(shapeOnStage(doc(), review()))).toEqual({ kind: 'cylinder', concept: 'database', width: 120, depth: 120, height: 90 })
  })

  it('keeps the place, the layer, the turn, the phase and the name that a person gave', () => {
    hold(FIXTURE_PHASES.pilot)
    const kept = ({ position, layerId, rotation, lift, phase, label }: NodeItem) => ({ position, layerId, rotation, lift, phase, label })
    expect(kept(shapeOnStage(doc(), review()))).toEqual(kept(review()))
  })

  it('hands every shape that says no later change on as the same object, in every phase', () => {
    for (const phase of [FIXTURE_PHASES.today, FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      hold(phase)
      for (const shape of Object.values(doc().nodes)) if (shape.id !== REVIEW) expect(shapeOnStage(doc(), shape)).toBe(shape)
    }
  })

  it('says from which phase on a shape is drawn as another shape, and nothing where it is drawn as the file has it', () => {
    expect(anotherShapeFrom(doc(), review())).toBeUndefined()
    hold(FIXTURE_PHASES.today)
    expect(anotherShapeFrom(doc(), review())).toBeUndefined()
    hold(FIXTURE_PHASES.scale)
    expect(anotherShapeFrom(doc(), review())?.id).toBe(FIXTURE_PHASES.pilot)
    expect(anotherShapeFrom(doc(), Object.values(doc().nodes).find((shape) => shape.id !== REVIEW)!)).toBeUndefined()
  })
})

describe('the drawing with every shape as the stage draws it', () => {
  it('is the document of the store itself where no phase holds, and where no shape is another as of the phase', () => {
    expect(withShapesOnStage(doc())).toBe(doc())
    hold(FIXTURE_PHASES.today)
    expect(withShapesOnStage(doc())).toBe(doc())
  })

  it('differs from the document in the shapes that are another shape alone, and leaves nothing out', () => {
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    expect(Object.keys(drawn.nodes)).toEqual(Object.keys(doc().nodes))
    expect(Object.keys(drawn.nodes).filter((id) => drawn.nodes[id] !== doc().nodes[id])).toEqual([REVIEW])
    expect({ ...drawn, nodes: doc().nodes }).toEqual(doc())
    expect(drawn.edges).toBe(doc().edges)
    expect(withShapesOnStage(doc())).toBe(drawn)
  })

  it('is the same object in a later phase that changes no shape again, and for its own answer', () => {
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    expect(withShapesOnStage(drawn)).toBe(drawn)
    hold(FIXTURE_PHASES.scale)
    expect(withShapesOnStage(doc())).toBe(drawn)
    expect(withShapesOnStage(drawn)).toBe(drawn)
  })

  it('hands the stage the box that an export of that phase is handed', () => {
    hold(FIXTURE_PHASES.pilot)
    const exported = docAsOf(doc(), FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    for (const shape of Object.values(exported.nodes)) {
      const { kind, concept, size, style, label, position, rotation } = drawn.nodes[shape.id]
      expect({ kind, concept, size, style, label, position, rotation }).toEqual({ kind: shape.kind, concept: shape.concept, size: shape.size, style: shape.style, label: shape.label, position: shape.position, rotation: shape.rotation })
    }
  })

  it('writes nothing: the document is the same object with the same text after a press, with no step of Undo and the selection as it was', () => {
    useUI.getState().select({ nodeIds: [REVIEW], edgeIds: [] })
    const before = doc()
    const text = JSON.stringify(before)
    hold(FIXTURE_PHASES.pilot)
    withShapesOnStage(doc())
    shapeOnStage(doc(), review())
    expect(doc()).toBe(before)
    expect(JSON.stringify(doc())).toBe(text)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(useUI.getState().selection.nodeIds).toEqual([REVIEW])
  })
})

describe('a press on a phase', () => {
  it('draws anew the shapes that change between the two phases and no other', () => {
    const drawn = new Map<ID, number>()
    const Shape = ({ id }: { id: ID }) => {
      useShapeOnStage(id)
      drawn.set(id, (drawn.get(id) ?? 0) + 1)
      return null
    }
    const ids = Object.keys(doc().nodes)
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(ids.map((id) => createElement(Shape, { id, key: id }))))
    const anew = (): ID[] => ids.filter((id) => drawn.get(id) !== 1)
    expect(anew()).toEqual([])
    act(() => hold(FIXTURE_PHASES.today))
    expect(anew()).toEqual([])
    act(() => hold(FIXTURE_PHASES.pilot))
    expect(anew()).toEqual([REVIEW])
    expect(drawn.get(REVIEW)).toBe(2)
    act(() => hold(FIXTURE_PHASES.scale))
    expect(drawn.get(REVIEW)).toBe(2)
    act(() => useUI.getState().holdPhase(null))
    expect([anew(), drawn.get(REVIEW)]).toEqual([[REVIEW], 3])
    act(() => root.unmount())
  })

  it('hands whoever takes the drawing whole another document only where a shape is another', () => {
    const seen: unknown[] = []
    const Whole = () => {
      seen.push(useDocWithShapesOnStage())
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(createElement(Whole)))
    act(() => hold(FIXTURE_PHASES.today))
    expect(seen).toEqual([doc()])
    act(() => hold(FIXTURE_PHASES.pilot))
    expect(seen).toHaveLength(2)
    expect(seen[1]).toBe(withShapesOnStage(doc()))
    act(() => root.unmount())
  })
})

describe('a shape that stands in another place from a later phase on, as the stage draws it', () => {
  const SOUTH = FIXTURE_MOVED.later[0].position
  beforeEach(() => useDoc.getState().setDocument(phasesFixtureMoved()))

  it('stands where the file has it with no phase and with the first phase on the stage, and at the place of its entry while a later phase holds the stage', () => {
    expect(shapeOnStage(doc(), review())).toBe(review())
    hold(FIXTURE_PHASES.today)
    expect(shapeOnStage(doc(), review())).toBe(review())
    expect(withShapesOnStage(doc())).toBe(doc())
    hold(FIXTURE_PHASES.pilot)
    expect(shapeOnStage(doc(), review())).toEqual({ ...review(), position: SOUTH })
  })

  it('is handed to the connectors and the pointer in a document in which it alone differs', () => {
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    expect(drawn.nodes[REVIEW]).toBe(shapeOnStage(doc(), review()))
    expect(drawn.nodes[REVIEW].position).toEqual(SOUTH)
    for (const shape of Object.values(doc().nodes)) if (shape.id !== REVIEW) expect(drawn.nodes[shape.id]).toBe(shape)
    expect(drawn.edges).toBe(doc().edges)
  })

  it('is the same shape in the same document after a press on a later phase that says no place of its own', () => {
    hold(FIXTURE_PHASES.pilot)
    const [shape, drawn] = [shapeOnStage(doc(), review()), withShapesOnStage(doc())]
    hold(FIXTURE_PHASES.scale)
    expect(shapeOnStage(doc(), review())).toBe(shape)
    expect(withShapesOnStage(doc())).toBe(drawn)
  })

  it('says from which phase on it stands at a place of an entry, and is no other shape for that', () => {
    expect(otherPlaceFrom(doc(), review())).toBeUndefined()
    hold(FIXTURE_PHASES.today)
    expect(otherPlaceFrom(doc(), review())).toBeUndefined()
    for (const phase of [FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      hold(phase)
      expect(otherPlaceFrom(doc(), review())?.name).toBe('Pilot')
      expect(anotherShapeFrom(doc(), review())).toBeUndefined()
      expect(otherPlaceFrom(doc(), doc().nodes.n_build)).toBeUndefined()
    }
  })
})
