import { freeze, produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { renderSvg } from '../export/svg'
import { docAsOf, endElsewhereFirst, endElsewhereFrom, thereIn, withShapesAsOf } from './phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from './phasesFixture'
import type { ArchDocument, ID, LaterShape, Vec2 } from './types'

/*
 * The bend points of a connector of which an end stands elsewhere as of a phase. The drawing: "Review", a shape
 * of "Today", stands one step south of its row from "Pilot" on (`phasesFixtureMoved`). Of its connectors the
 * one from Build is bent and is drawn in "Today" alone, the one to the deploy pipeline is bent and comes in
 * with "Scale", and the one to the manual deploy, which "Today" and "Pilot" both draw, is bent here.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_MOVED.shape
const SOUTH: Vec2 = FIXTURE_MOVED.later[0].position
const [FROM_BUILD, TO_MANUAL, TO_PIPELINE, AWAY] = ['e_build_review', 'e_review_manual_deploy', 'e_review_deploy_pipeline', 'e_deploy_pipeline_production']
const BENDS: Vec2[] = [{ x: 180, z: 0 }, { x: 300, z: 0 }]

/** A drawing with the connector from "Review" to the manual deploy bent by hand. */
function bent(drawing: () => ArchDocument = phasesFixtureMoved): ArchDocument {
  const doc = drawing()
  doc.edges[TO_MANUAL].waypoints = BENDS.map((point) => ({ ...point }))
  return doc
}

/** The drawing with these entries on "Review". */
function reviewSaying(...later: LaterShape[]): ArchDocument {
  const doc = bent(phasesFixture)
  doc.nodes[REVIEW].later = later.map((entry) => ({ ...entry }))
  return doc
}

/** How many connectors of an answer are not the objects that another answer holds. */
const madeAnew = (now: ArchDocument, before: ArchDocument): number => Object.keys(now.edges).filter((id) => now.edges[id] !== before.edges[id]).length

const ANSWERS = [
  ['the open diagram with every shape as of the phase', withShapesAsOf],
  ['the document as of the phase', docAsOf],
] as const

describe.each(ANSWERS)('a connector of which an end stands elsewhere as of a phase, in %s', (_name, answer) => {
  it('is without its bend points and the same in all else, and the file keeps them', () => {
    const file = bent()
    const text = JSON.stringify(file)
    const drawn = answer(file, PILOT).edges[TO_MANUAL]
    expect(Object.hasOwn(drawn, 'waypoints')).toBe(false)
    expect({ ...drawn, waypoints: BENDS }).toEqual(file.edges[TO_MANUAL])
    expect(JSON.stringify(file)).toBe(text)
  })

  it('keeps its bend points with no phase, as of the first phase and as of a phase in which both ends stand where the file has them', () => {
    const file = bent()
    expect(answer(file, null)).toBe(file)
    expect(answer(file, TODAY).edges[TO_MANUAL].waypoints).toEqual(BENDS)
    expect(answer(file, 'no phase').edges[TO_MANUAL].waypoints).toEqual(BENDS)
    expect(answer(file, SCALE).edges[AWAY].waypoints).toEqual(file.edges[AWAY].waypoints)
    const back = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: { ...phasesFixture().nodes[REVIEW].position } })
    expect(answer(back, SCALE).edges[TO_PIPELINE].waypoints).toEqual(back.edges[TO_PIPELINE].waypoints)
  })

  it('keeps its bend points where a shape at an end is another sort at the place of the file', () => {
    const turned = bent(phasesFixtureTurned)
    expect(answer(turned, PILOT).nodes[REVIEW].concept).not.toBe(turned.nodes[REVIEW].concept)
    expect(answer(turned, PILOT).edges[TO_MANUAL].waypoints).toEqual(BENDS)
  })

  it('is without them where its two ends moved alike', () => {
    const both = bent()
    const manual = both.edges[TO_MANUAL].target.nodeId
    both.nodes[manual].later = [{ from: PILOT, position: { x: both.nodes[manual].position.x, z: SOUTH.z } }]
    expect(answer(both, PILOT).edges[TO_MANUAL].waypoints).toBeUndefined()
  })

  it('never writes what it is handed and throws nothing, whatever memory holds as bend points', () => {
    for (const held of [null, 'north', 7, {}, [], [null], [{ x: 'far' }]]) {
      const doc = phasesFixtureMoved()
      ;(doc.edges[TO_PIPELINE] as { waypoints?: unknown }).waypoints = held
      const file = freeze(doc, true)
      const drawn = answer(file, SCALE).edges[TO_PIPELINE] as { waypoints?: unknown }
      expect(drawn.waypoints, JSON.stringify(held)).toEqual(Array.isArray(held) && held.length > 0 ? undefined : held)
    }
  })
})

describe('the open diagram with every shape as of a phase', () => {
  it('hands a connector with no bend points, and one whose ends stand where the file has them, on as the same object', () => {
    const file = bent()
    const drawn = withShapesAsOf(file, PILOT)
    expect(Object.keys(drawn.edges)).toEqual(Object.keys(file.edges))
    expect(Object.keys(file.edges).filter((id) => drawn.edges[id] !== file.edges[id])).toEqual([FROM_BUILD, TO_MANUAL, TO_PIPELINE])
  })

  it('hands on the very record of the connectors where none is set aside: a shape that is another sort, and one that moved with no bent connector', () => {
    const turned = bent(phasesFixtureTurned)
    expect(withShapesAsOf(turned, PILOT)).not.toBe(turned)
    expect(withShapesAsOf(turned, PILOT).edges).toBe(turned.edges)
    const ticket = phasesFixture()
    ticket.nodes.n_ticket.later = [{ from: PILOT, position: { x: -600, z: 480 } }]
    expect(withShapesAsOf(ticket, PILOT).nodes.n_ticket.position).toEqual({ x: -600, z: 480 })
    expect(withShapesAsOf(ticket, PILOT).edges).toBe(ticket.edges)
  })

  it('makes no connector anew at a second ask, at another phase that moves no end and at a step that changes one shape among many', () => {
    const file = bent()
    // A crowd in a chain: every shape stands elsewhere from "Pilot" on and every connector between two is bent.
    for (let n = 0; n < 200; n++) {
      const id = `n_more_${n}`
      file.nodes[id] = { ...file.nodes.n_ticket, id, position: { x: n * 10, z: 2400 }, later: [{ from: PILOT, position: { x: n * 10, z: 2880 } }] }
      if (n > 0) file.edges[`e_more_${n}`] = { ...file.edges.e_ticket_build, id: `e_more_${n}`, source: { ...file.edges.e_ticket_build.source, nodeId: `n_more_${n - 1}` }, target: { ...file.edges.e_ticket_build.target, nodeId: id }, waypoints: [{ x: n * 10 - 5, z: 2300 }] }
    }
    const first = withShapesAsOf(file, PILOT)
    expect(madeAnew(first, file)).toBe(202)
    expect(madeAnew(withShapesAsOf(file, PILOT), first)).toBe(0)
    expect(madeAnew(withShapesAsOf(file, SCALE), first)).toBe(0)
    const stepped = produce(file, (draft) => {
      draft.nodes.n_more_7.position.x += 3
    })
    expect(madeAnew(withShapesAsOf(stepped, PILOT), first)).toBe(0)
    // The document as of the phase hands on the same copies where no phase says a change of a number.
    expect(docAsOf(file, PILOT).edges[TO_MANUAL]).toBe(first.edges[TO_MANUAL])
  })
})

describe('the document as of a phase', () => {
  it('holds each diagram against its own shapes: a bent connector of a diagram inside whose shape stands elsewhere there', () => {
    const file = bent()
    const inside = file.diagrams![FIXTURE_INSIDE]
    const [line] = thereIn(file, SCALE, FIXTURE_INSIDE).connectors
    const end = inside.nodes[inside.edges[line].source.nodeId]
    inside.edges[line].waypoints = [{ x: end.position.x, z: end.position.z - 90 }]
    expect(docAsOf(file, SCALE).diagrams![FIXTURE_INSIDE].edges[line].waypoints).toEqual(inside.edges[line].waypoints)
    end.later = [{ from: SCALE, position: { x: end.position.x, z: end.position.z + 90 } }]
    expect(docAsOf(file, SCALE).diagrams![FIXTURE_INSIDE].edges[line].waypoints).toBeUndefined()
    expect(inside.edges[line].waypoints).toHaveLength(1)
  })

  it('gives the SVG of the drawing in which the shape stands there and the connector is not bent; as of Today the SVG with the bend points', () => {
    const svg = (doc: ArchDocument, phase: ID): string => renderSvg(docAsOf(doc, phase)).svg
    const unbentThere = phasesFixture()
    unbentThere.nodes[REVIEW].position = { ...SOUTH }
    expect(svg(bent(), PILOT)).toBe(svg(unbentThere, PILOT))
    expect(svg(bent(), TODAY)).toBe(svg(bent(phasesFixture), TODAY))
    expect(svg(bent(), TODAY)).not.toBe(svg(phasesFixture(), TODAY))
  })
})

describe('the phase from which on an end of a connector stands elsewhere than the file has it', () => {
  const from = (doc: ArchDocument, id: ID, phase: ID | null): ID | undefined => endElsewhereFrom(doc, doc.edges[id], phase)?.id

  it('is the first phase as of which it does, up to the phase named: none with no phase, as of the first phase and for a connector between two shapes that stay', () => {
    const file = bent()
    expect([null, TODAY, PILOT, SCALE, 'no phase'].map((phase) => from(file, TO_MANUAL, phase))).toEqual([undefined, undefined, PILOT, PILOT, undefined])
    expect(from(file, 'e_reviewer_agent_review', SCALE)).toBe(PILOT)
    expect(from(file, AWAY, SCALE)).toBeUndefined()
  })

  it('is asked for every phase of a drawing at once: the first, in their order, as of which an end stands elsewhere, and none for a connector between two shapes that stay', () => {
    const file = bent()
    const first = (doc: ArchDocument, id: ID): ID | undefined => endElsewhereFirst(doc, doc.nodes, doc.edges[id])?.id
    expect([TO_MANUAL, 'e_reviewer_agent_review', AWAY].map((id) => first(file, id))).toEqual([PILOT, PILOT, undefined])
    expect(first(phasesFixture(), TO_MANUAL)).toBeUndefined()
  })

  it('is none where a later entry brings the shape back to the place of the file, and none for another sort at that place', () => {
    const back = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: { ...phasesFixture().nodes[REVIEW].position } })
    expect([PILOT, SCALE].map((phase) => from(back, TO_MANUAL, phase))).toEqual([PILOT, undefined])
    expect(from(bent(phasesFixtureTurned), TO_MANUAL, SCALE)).toBeUndefined()
  })

  it('is the phase since which it has stood elsewhere without a break: two phases that say two places name the first', () => {
    const twice = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: { x: SOUTH.x + 240, z: SOUTH.z } })
    expect(from(twice, TO_MANUAL, SCALE)).toBe(PILOT)
    const late = reviewSaying({ from: SCALE, position: SOUTH })
    expect([PILOT, SCALE].map((phase) => from(late, TO_MANUAL, phase))).toEqual([undefined, SCALE])
  })
})
