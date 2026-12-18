// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { docAsOf, shapeAsOf, thereIn, withShapesAsOf } from '../model/phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import { NOTHING_WORN } from '../factory/story/looksAt'
import type { ShapeDiffers } from '../model/shapeDiffers'
import type { ID, NodeItem } from '../model/types'
import { useDoc } from './docStore'
import { anotherShapeFrom, bendsAsideFrom, otherPlaceFrom, shapeOnStage, useDocWithShapesOnStage, useShapeOnStage, wearOnStage, withShapesOnStage } from './shapeOnStage'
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

describe('a shape that wears a look of a story step, as the stage draws it', () => {
  const GREY = '#8a8f98'
  const closed = (): ReadonlyMap<ID, ShapeDiffers> => new Map([[REVIEW, { label: 'Review: closed', style: { fill: GREY } }]])
  const look = ({ label, style }: NodeItem) => ({ label, fill: style.fill })

  afterEach(() => wearOnStage(NOTHING_WORN))

  it('wears the name and the fill colour that the story hands over, and is the same object when asked again', () => {
    wearOnStage(closed())
    const drawn = shapeOnStage(doc(), review())
    expect(look(drawn)).toEqual({ label: 'Review: closed', fill: GREY })
    expect(shapeOnStage(doc(), review())).toBe(drawn)
    expect(shapeOnStage(doc(), drawn)).toBe(drawn)
  })

  it('differs from the shape of the file in its name and its fill colour alone: every measure is as drawn', () => {
    wearOnStage(closed())
    const { label: _label, style: { fill: _fill, ...style }, ...rest } = shapeOnStage(doc(), review())
    const { label: _name, style: { fill: _colour, ...styleOfFile }, ...restOfFile } = review()
    expect({ ...rest, style }).toEqual({ ...restOfFile, style: styleOfFile })
  })

  it('is the shape of the file itself where nothing is worn, where the look says what the shape has, and after the story takes the look off', () => {
    expect(shapeOnStage(doc(), review())).toBe(review())
    wearOnStage(new Map([[REVIEW, { label: review().label, style: { fill: review().style.fill } }]]))
    expect(shapeOnStage(doc(), review())).toBe(review())
    expect(withShapesOnStage(doc())).toBe(doc())
    wearOnStage(closed())
    expect(shapeOnStage(doc(), review())).not.toBe(review())
    wearOnStage(NOTHING_WORN)
    expect(shapeOnStage(doc(), review())).toBe(review())
    expect(withShapesOnStage(doc())).toBe(doc())
  })

  it('lies over the shape as the phase that holds the stage draws it: the file, then the phase, then the step', () => {
    wearOnStage(closed())
    hold(FIXTURE_PHASES.pilot)
    const drawn = shapeOnStage(doc(), review())
    expect({ ...body(drawn), ...look(drawn) }).toEqual({ kind: 'cylinder', concept: 'database', width: 120, depth: 120, height: 90, label: 'Review: closed', fill: GREY })
    expect(withShapesOnStage(doc()).nodes[REVIEW]).toBe(drawn)
    hold(FIXTURE_PHASES.today)
    expect({ ...body(shapeOnStage(doc(), review())), ...look(shapeOnStage(doc(), review())) }).toEqual({ ...body(review()), label: 'Review: closed', fill: GREY })
  })

  it('hands whoever takes the drawing whole a document in which the shapes that wear a look alone differ, and its own answer back', () => {
    wearOnStage(closed())
    const drawn = withShapesOnStage(doc())
    expect(drawn).not.toBe(doc())
    expect(Object.keys(drawn.nodes)).toEqual(Object.keys(doc().nodes))
    expect(Object.values(drawn.nodes).filter((shape) => shape !== doc().nodes[shape.id])).toEqual([shapeOnStage(doc(), review())])
    expect(drawn.edges).toBe(doc().edges)
    expect(withShapesOnStage(drawn)).toBe(drawn)
    expect(Object.isFrozen(drawn.nodes)).toBe(Object.isFrozen(doc().nodes))
  })

  it('a beat that changes the look of no shape draws no shape and no drawing anew, and one that changes one look draws that shape alone', () => {
    const drawn = new Map<ID, number>()
    const Shape = ({ id }: { id: ID }) => {
      useShapeOnStage(id)
      drawn.set(id, (drawn.get(id) ?? 0) + 1)
      return null
    }
    const whole: unknown[] = []
    const Whole = () => {
      whole.push(useDocWithShapesOnStage())
      return null
    }
    const ids = Object.keys(doc().nodes)
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render([createElement(Whole, { key: 'whole' }), ...ids.map((id) => createElement(Shape, { id, key: id }))]))
    const counts = (): number[] => [drawn.get(REVIEW) ?? 0, ids.filter((id) => id !== REVIEW && drawn.get(id) !== 1).length, whole.length]
    expect(counts()).toEqual([1, 0, 1])
    act(() => wearOnStage(closed()))
    expect(counts()).toEqual([2, 0, 2])
    const worn = shapeOnStage(doc(), review())
    // The next beats say the same of every shape, each in objects of its own.
    act(() => wearOnStage(closed()))
    act(() => wearOnStage(closed()))
    expect(counts()).toEqual([2, 0, 2])
    expect(shapeOnStage(doc(), review())).toBe(worn)
    act(() => wearOnStage(new Map([[REVIEW, { label: 'Review: closed', style: { fill: '#d64545' } }]])))
    expect(counts()).toEqual([3, 0, 3])
    act(() => wearOnStage(NOTHING_WORN))
    expect(counts()).toEqual([4, 0, 4])
    act(() => wearOnStage(NOTHING_WORN))
    expect(counts()).toEqual([4, 0, 4])
    act(() => root.unmount())
  })

  it('a beat that turns the state of a shape alone tells its hearers, the same state again tells nobody, and a state that the shape has is the shape of the file itself', () => {
    let drawn = 0
    const Shape = () => {
      useShapeOnStage(REVIEW)
      drawn++
      return null
    }
    const stated = (state: string): ReadonlyMap<ID, ShapeDiffers> => new Map([[REVIEW, { state }]])
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(createElement(Shape)))
    act(() => wearOnStage(stated('open')))
    expect(drawn).toBe(2)
    expect(shapeOnStage(doc(), review())).toEqual({ ...review(), state: 'open' })
    act(() => wearOnStage(stated('open')))
    expect(drawn).toBe(2)
    act(() => wearOnStage(stated('closed')))
    expect(drawn).toBe(3)
    expect(shapeOnStage(doc(), review()).state).toBe('closed')
    expect(review().state).toBeUndefined()
    act(() => root.unmount())
    useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, [REVIEW]: { ...review(), state: 'closed' } } })
    expect(shapeOnStage(doc(), review())).toBe(review())
    expect(withShapesOnStage(doc())).toBe(doc())
  })

  it('passes over a look of a shape that the drawing does not hold', () => {
    wearOnStage(new Map([['no_such_shape', { label: 'Nobody' }]]))
    expect(withShapesOnStage(doc())).toBe(doc())
  })

  it('writes nothing: the document is the same object with the same text while a look is worn, with no step of Undo', () => {
    const before = doc()
    const text = JSON.stringify(before)
    wearOnStage(closed())
    withShapesOnStage(doc())
    shapeOnStage(doc(), review())
    expect(doc()).toBe(before)
    expect(JSON.stringify(doc())).toBe(text)
    expect(useDoc.getState().past).toHaveLength(0)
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

  it('is handed to the connectors and the pointer in a document in which it alone differs, and its bent connectors in their bend points', () => {
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    expect(drawn.nodes[REVIEW]).toBe(shapeOnStage(doc(), review()))
    expect(drawn.nodes[REVIEW].position).toEqual(SOUTH)
    for (const shape of Object.values(doc().nodes)) if (shape.id !== REVIEW) expect(drawn.nodes[shape.id]).toBe(shape)
    const others = Object.keys(doc().edges).filter((id) => drawn.edges[id] !== doc().edges[id])
    expect(others).toEqual(['e_build_review', 'e_review_deploy_pipeline'])
    for (const id of others) expect({ ...drawn.edges[id], waypoints: doc().edges[id].waypoints }).toEqual(doc().edges[id])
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

  it('is frozen as the drawing of the store is, and a drawing that is not frozen is handed back with nothing of it frozen', () => {
    const frozen = (parts: Record<string, object>) => Object.entries(parts).filter(([, part]) => Object.isFrozen(part)).map(([name]) => name)
    const file = doc()
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    const copied = { drawing: drawn, shapes: drawn.nodes, review: drawn.nodes[REVIEW], connectors: drawn.edges, 'a connector without its bend points': drawn.edges.e_build_review }
    expect(frozen(copied)).toEqual(Object.keys(copied))
    expect(withShapesOnStage(doc())).toBe(drawn)
    expect(doc()).toBe(file)

    const own = phasesFixtureMoved()
    expect(Object.isFrozen(withShapesOnStage(own).nodes)).toBe(false)
    expect(frozen({ drawing: own, shapes: own.nodes, review: own.nodes[REVIEW], 'a shape that stays': own.nodes.n_build, connectors: own.edges, 'a connector that stays': own.edges.e_ticket_build, layers: own.layers })).toEqual([])
  })
})

describe('the drawing with every shape as of a phase, as the model answers it', () => {
  it('is the document itself for no phase, for the first phase and for a word that is no phase', () => {
    for (const phase of [null, FIXTURE_PHASES.today, 'no such phase']) expect(withShapesAsOf(doc(), phase)).toBe(doc())
  })

  it('is the document itself as of a phase in which no shape differs', () => {
    const plain = { ...doc(), nodes: { ...doc().nodes, [REVIEW]: { ...review(), later: undefined } } }
    expect(withShapesAsOf(plain, FIXTURE_PHASES.pilot)).toBe(plain)
  })

  it.each([
    ['is another shape', phasesFixtureTurned],
    ['stands in another place', phasesFixtureMoved],
  ])('holds every shape as it is as of the phase where one %s, the others as the same objects, and leaves nothing out', (_, drawing) => {
    const file = drawing()
    for (const phase of [FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      const drawn = withShapesAsOf(file, phase)
      expect(Object.keys(drawn.nodes)).toEqual(Object.keys(file.nodes))
      for (const shape of Object.values(file.nodes)) expect(drawn.nodes[shape.id]).toBe(shapeAsOf(file, shape, phase))
      expect(Object.keys(drawn.nodes).filter((id) => drawn.nodes[id] !== file.nodes[id])).toEqual([REVIEW])
      expect({ ...drawn, nodes: file.nodes, edges: file.edges }).toEqual(file)
      for (const key of ['phases', 'factory', 'diagrams'] as const) expect(drawn[key]).toBe(file[key])
      // The very record of the connectors, but where an end stands elsewhere and bend points are set aside.
      expect(drawn.edges === file.edges).toBe(drawing === phasesFixtureTurned)
    }
  })

  it('never writes the document that it is handed', () => {
    const file = phasesFixtureMoved()
    const text = JSON.stringify(file)
    withShapesAsOf(file, FIXTURE_PHASES.pilot)
    expect(JSON.stringify(file)).toBe(text)
  })

  it('answers the shapes of the diagram that is open: those of a diagram inside a shape while that is open', () => {
    useDoc.getState().enterDiagram('n_reviewer_agent')
    expect(doc().openDiagramId).toBe(FIXTURE_INSIDE)
    const [first] = Object.keys(doc().nodes)
    const south = { x: 0, z: 480 }
    const inside = { ...doc(), nodes: { ...doc().nodes, [first]: { ...doc().nodes[first], later: [{ from: FIXTURE_PHASES.scale, position: south }] } } }
    expect(withShapesAsOf(inside, FIXTURE_PHASES.pilot)).toBe(inside)
    const drawn = withShapesAsOf(inside, FIXTURE_PHASES.scale)
    expect(Object.keys(drawn.nodes).filter((id) => drawn.nodes[id] !== inside.nodes[id])).toEqual([first])
    expect(drawn.nodes[first].position).toEqual(south)
    expect(drawn.diagrams).toBe(inside.diagrams)
  })

  it('is what the stage draws: shape for shape the drawing of the phase that holds the stage', () => {
    for (const phase of [FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      hold(phase)
      const [onStage, asOf] = [withShapesOnStage(doc()), withShapesAsOf(doc(), phase)]
      for (const id of Object.keys(doc().nodes)) expect(onStage.nodes[id]).toBe(asOf.nodes[id])
    }
  })
})

describe('a connector of which an end stands elsewhere while a later phase holds the stage', () => {
  const [BENT, LATE, AWAY] = ['e_build_review', 'e_review_deploy_pipeline', 'e_ticket_build']
  beforeEach(() => useDoc.getState().setDocument(phasesFixtureMoved()))

  it('is drawn without its bend points, the file keeps them, and a press on another phase that moves no end hands on the same connectors', () => {
    const file = doc()
    hold(FIXTURE_PHASES.pilot)
    const drawn = withShapesOnStage(doc())
    expect(drawn.edges[BENT].waypoints).toBeUndefined()
    expect(drawn.edges[AWAY]).toBe(doc().edges[AWAY])
    hold(FIXTURE_PHASES.scale)
    expect(withShapesOnStage(doc()).edges).toBe(drawn.edges)
    hold(FIXTURE_PHASES.today)
    expect(withShapesOnStage(doc())).toBe(file)
    expect(doc()).toBe(file)
    expect(doc().edges[BENT].waypoints).toHaveLength(2)
  })

  it('says from which phase on its bend points are set aside: none with no phase, with the first phase and for a connector between shapes that stay', () => {
    const from = (id: ID): string | undefined => bendsAsideFrom(doc(), doc().edges[id])?.name
    expect(from(BENT)).toBeUndefined()
    hold(FIXTURE_PHASES.today)
    expect(from(BENT)).toBeUndefined()
    for (const phase of [FIXTURE_PHASES.pilot, FIXTURE_PHASES.scale]) {
      hold(phase)
      expect([BENT, LATE, AWAY].map(from)).toEqual(['Pilot', 'Pilot', undefined])
    }
  })

  it('says none exactly where a later phase brings the shape back to the place of the file, though the shape says a place there', () => {
    const home = { ...review().position }
    useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, [REVIEW]: { ...review(), later: [...FIXTURE_MOVED.later, { from: FIXTURE_PHASES.scale, position: home }] } } })
    hold(FIXTURE_PHASES.scale)
    expect(otherPlaceFrom(doc(), review())?.name).toBe('Pilot')
    expect(bendsAsideFrom(doc(), doc().edges[LATE])).toBeUndefined()
    expect(withShapesOnStage(doc()).edges).toBe(doc().edges)
  })
})
