import { describe, expect, it } from 'vitest'
import { lookOf, readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { layCopies } from './copy'
import { boundByHolder, docAsOf, layPhases, layRemoval, planRemovePhase, planSetPhaseOf } from './phases'
import type { MergeInto } from './phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from './phasesFixture'
import type { ArchDocument, ID, LaterShape, NodeItem, Vec2 } from './types'
import { WORLD } from './validate'

/*
 * A shape that stands in another place from a later phase on, through every act that lays an entry into the
 * shape itself: each leaves every phase that stays drawn as it was, but where the act says otherwise. The
 * measure: the whole drawing as of a phase, before against after, and the document written and read again says
 * no repair and is the same text. "Review" stands one step south from "Pilot" on (`phasesFixtureMoved`).
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_MOVED.shape
const SOUTH: Vec2 = FIXTURE_MOVED.later[0].position
const FAR_SOUTH: Vec2 = { x: SOUTH.x, z: SOUTH.z + 240 }

/** Every shape of the main diagram and of the diagrams inside as of a phase: what is drawn of it and where it stands. */
function drawn(doc: ArchDocument, phase: ID): unknown {
  const asOf = docAsOf(doc, phase)
  const of = (nodes: Record<ID, NodeItem>): unknown => Object.fromEntries(Object.values(nodes).map((shape) => [shape.id, { ...lookOf(shape), position: shape.position }]))
  return { main: of(asOf.nodes), inside: Object.entries(asOf.diagrams ?? {}).map(([id, diagram]) => [id, of(diagram.nodes)]) }
}

/** "Review" alone as of a phase: where no way is given, what came in with the removed phase comes later, so the rest of the drawing is not what it was. */
function review(doc: ArchDocument, phase: ID): unknown {
  const shape = docAsOf(doc, phase).nodes[REVIEW]
  return { ...lookOf(shape), position: shape.position }
}

function expectReadAsWritten(doc: ArchDocument): void {
  expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
}

/** The drawing with these entries on "Review". */
function reviewSaying(...later: LaterShape[]): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[REVIEW].later = later.map((entry) => ({ ...entry }))
  return doc
}

/** Removes a phase one way; the places that the plan said would go, before anything was done. */
function removed(doc: ArchDocument, id: ID, into?: MergeInto): { places: number; shapes: string[] } {
  const plan = planRemovePhase(doc, id, into)
  if (!plan.ok) throw new Error(plan.why)
  layRemoval(doc, plan)
  return { places: plan.placesGone.places, shapes: plan.placesGone.shapes.map((shape) => shape.name) }
}
const NONE_GONE = { places: 0, shapes: [] }

describe('a phase that is removed, where a shape stands in another place from a later phase on', () => {
  it('merged into the phase before: that phase is drawn as the removed one was, the shape standing where the removed phase drew it, and the phase after as it was', () => {
    const doc = phasesFixtureMoved()
    const [pilot, scale] = [drawn(doc, PILOT), drawn(doc, SCALE)]
    expect(removed(doc, PILOT, 'before')).toEqual(NONE_GONE)
    expect(doc.nodes[REVIEW]).toMatchObject({ position: SOUTH })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expect(drawn(doc, TODAY)).toEqual(pilot)
    expect(drawn(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })

  it.each([undefined, 'after'] as const)('the first phase (way: %s): the shape starts where the next phase drew it, and every phase that stays is drawn as it was', (into) => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const [pilot, scale] = [drawn(doc, PILOT), drawn(doc, SCALE)]
    expect(removed(doc, TODAY, into)).toEqual(NONE_GONE)
    expect(doc.nodes[REVIEW].position).toEqual(SOUTH)
    expect(doc.nodes[REVIEW].later).toEqual([{ from: SCALE, position: FAR_SOUTH }])
    expect(drawn(doc, PILOT)).toEqual(pilot)
    expect(drawn(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })

  it.each([undefined, 'after'] as const)('a phase in the middle (way: %s): its place is from the phase after, which is drawn as it was, and nothing is counted as gone', (into) => {
    const doc = phasesFixtureMoved()
    const measure = into ? drawn : review
    const [today, scale] = [measure(doc, TODAY), measure(doc, SCALE)]
    expect(removed(doc, PILOT, into)).toEqual(NONE_GONE)
    expect(doc.nodes[REVIEW].later).toEqual([{ from: SCALE, position: SOUTH }])
    expect(measure(doc, TODAY)).toEqual(today)
    expect(measure(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })

  it.each([undefined, 'after'] as const)('a phase in the middle (way: %s) where the phase after says a place too: that one stands, and the place of the removed phase is counted as gone', (into) => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const measure = into ? drawn : review
    const [today, scale] = [measure(doc, TODAY), measure(doc, SCALE)]
    expect(removed(doc, PILOT, into)).toEqual({ places: 1, shapes: ['Review'] })
    expect(doc.nodes[REVIEW].later).toEqual([{ from: SCALE, position: FAR_SOUTH }])
    expect(measure(doc, TODAY)).toEqual(today)
    expect(measure(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })

  it('the last phase: the place that it drew is drawn in no phase and is counted, each shape once, beside the changes of shape', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, concept: 'database', position: FAR_SOUTH })
    doc.nodes.n_build.later = [{ from: SCALE, position: { x: 0, z: 480 } }]
    const [today, pilot] = [review(doc, TODAY), review(doc, PILOT)]
    const plan = planRemovePhase(doc, SCALE)
    expect(plan.ok && plan.placesGone).toEqual({ places: 2, shapes: [{ id: 'n_build', diagram: null, name: 'Build' }, { id: REVIEW, diagram: null, name: 'Review' }] })
    expect(plan.ok && plan.shapeChangesGone).toEqual({ changes: 1, shapes: [{ id: REVIEW, diagram: null, name: 'Review' }] })
    expect(removed(doc, SCALE)).toEqual({ places: 2, shapes: ['Build', 'Review'] })
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, position: SOUTH }])
    expect(doc.nodes.n_build.later).toBeUndefined()
    expect(review(doc, TODAY)).toEqual(today)
    expect(review(doc, PILOT)).toEqual(pilot)
    expectReadAsWritten(doc)
  })

  it('counts a place that the removed phase alone drew, and none where no shape says a place', () => {
    for (const [id, into] of [[SCALE, undefined], [PILOT, 'before'], [TODAY, 'after']] as const) {
      const plain = planRemovePhase(phasesFixture(), id, into)
      expect(plain.ok && plain.placesGone).toEqual(NONE_GONE)
    }
    // The manual deploy is gone from Scale: merged into Scale, Pilot's picture is lost, and its place with it.
    const doc = phasesFixture()
    doc.nodes.n_manual_deploy.later = [{ from: PILOT, position: { x: 0, z: 480 } }]
    const plan = planRemovePhase(doc, PILOT, 'after')
    expect(plan.ok && plan.placesGone).toEqual({ places: 1, shapes: [{ id: 'n_manual_deploy', diagram: null, name: 'Manual deploy' }] })
  })

  it('in a diagram inside a shape: the last phase removed, the place of a shape inside is counted with its diagram', () => {
    const doc = phasesFixture()
    const inside = doc.diagrams![FIXTURE_INSIDE]
    const [first] = Object.values(inside.nodes)
    first.later = [{ from: SCALE, position: { x: first.position.x, z: first.position.z + 240 } }]
    expect(docAsOf(doc, SCALE).diagrams![FIXTURE_INSIDE].nodes[first.id].position).toEqual(first.later[0].position)
    const inPilot = (): unknown => docAsOf(doc, PILOT).diagrams![FIXTURE_INSIDE].nodes[first.id].position
    const pilot = inPilot()
    const plan = planRemovePhase(doc, SCALE)
    expect(plan.ok && plan.placesGone).toEqual({ places: 1, shapes: [{ id: first.id, diagram: FIXTURE_INSIDE, name: first.label }] })
    removed(doc, SCALE)
    expect(doc.diagrams![FIXTURE_INSIDE].nodes[first.id].later).toBeUndefined()
    expect(inPilot()).toEqual(pilot)
    expectReadAsWritten(doc)
  })
})

describe('“Comes in with” a later phase, of a shape that stands in another place from that phase on', () => {
  it('leaves it out before that phase and standing from it on where that phase drew it: each phase in which it is still there is drawn as it was', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const [pilot, scale] = [drawn(doc, PILOT), drawn(doc, SCALE)]
    const plan = planSetPhaseOf(doc, { nodes: [REVIEW], edges: [] }, { phase: PILOT })
    if (!plan.ok) throw new Error(plan.why)
    layPhases(doc, plan)
    expect(doc.nodes[REVIEW]).toMatchObject({ phase: PILOT, position: SOUTH, later: [{ from: SCALE, position: FAR_SOUTH }] })
    expect(docAsOf(doc, TODAY).nodes[REVIEW]).toBeUndefined()
    expect(drawn(doc, PILOT)).toEqual(pilot)
    expect(drawn(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })
})

describe('copies made with a later phase in hand, of shapes of which one stands in another place from that phase on', () => {
  it('stand at the distance from their originals as that phase draws them, two of one block as the block is drawn there, and keep the places of the phases after, moved as far', () => {
    const by: Vec2 = { x: 40, z: -80 }
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const originals = [REVIEW, 'n_build'].map((id) => doc.nodes[id])
    const asPilot = docAsOf(doc, PILOT).nodes
    const { nodeIds } = layCopies(doc, doc, { nodes: originals, edges: [] }, { fallbackLayerId: doc.groundLayerId, inHand: PILOT, offset: by, id: (prefix) => `${prefix}_copy_${Object.keys(doc.nodes).length}` })
    const [review, build] = nodeIds.map((id) => doc.nodes[id])
    const moved = (at: Vec2): Vec2 => ({ x: at.x + by.x, z: at.z + by.z })
    expect(review).toMatchObject({ phase: PILOT, position: moved(asPilot[REVIEW].position), later: [{ from: SCALE, position: moved(FAR_SOUTH) }] })
    expect(build).toMatchObject({ phase: PILOT, position: moved(asPilot.n_build.position) })
    for (const phase of [PILOT, SCALE]) {
      const there = docAsOf(doc, phase).nodes
      expect(there[review.id].position).toEqual(moved(there[REVIEW].position))
    }
    expectReadAsWritten(doc)
  })

  it('laid at the bound of a drawing, stand within it with every place that they say, and are read again as written', () => {
    const [corner, by] = [{ x: WORLD, z: -WORLD }, { x: 40, z: -40 }]
    const laid = (from: Vec2): NodeItem => {
      const doc = reviewSaying({ from: PILOT, position: corner })
      doc.nodes[REVIEW].position = from
      const { nodeIds } = layCopies(doc, doc, { nodes: [doc.nodes[REVIEW]], edges: [] }, { fallbackLayerId: doc.groundLayerId, inHand: null, offset: by, id: (prefix) => `${prefix}_far` })
      expectReadAsWritten(doc)
      return doc.nodes[nodeIds[0]]
    }
    expect(laid({ x: WORLD - 100, z: 100 - WORLD })).toMatchObject({ position: { x: WORLD - 60, z: 60 - WORLD }, later: [{ from: PILOT, position: corner }] })
    // At the corner itself the copy stands where its entry says: the entry then says nothing and is not kept.
    const atCorner = laid({ x: WORLD - 10, z: 10 - WORLD })
    expect(atCorner.position).toEqual(corner)
    expect(atCorner.later).toBeUndefined()
  })
})

describe('a shape that comes out of the shape that held it, and stands in another place from a later phase on', () => {
  it('comes in with the later of the two phases and stands where that phase drew it inside', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const [pilot, scale] = [drawn(doc, PILOT), drawn(doc, SCALE)]
    boundByHolder(doc, { phase: PILOT }, [doc.nodes[REVIEW]])
    expect(doc.nodes[REVIEW]).toMatchObject({ phase: PILOT, position: SOUTH, later: [{ from: SCALE, position: FAR_SOUTH }] })
    expect(drawn(doc, PILOT)).toEqual(pilot)
    expect(drawn(doc, SCALE)).toEqual(scale)
    expectReadAsWritten(doc)
  })
})
