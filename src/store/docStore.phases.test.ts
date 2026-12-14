import { beforeEach, describe, expect, it } from 'vitest'
import { applyMoveInto, readyMoveInto } from '../model/moveInto'
import { docAsOf, noSuchPhase, phasesOf, shapeAsOf, thereIn } from '../model/phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import { buildFragment, parseFragment, retargetFragment, serializeFragment } from '../commands/fragment'
import type { ArchDocument, ID } from '../model/types'
import { applyUnwrap, planUnwrap } from '../model/unwrap'
import { parseDocument, serializeDocument } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { useDoc } from './docStore'

const s = () => useDoc.getState()
const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

/** Runs an action that must be one undo step, and answers the document before it: Undo is then its exact reverse. */
function oneStep(act: () => void): ArchDocument {
  const before = s().doc
  const steps = s().past.length
  act()
  expect(s().past.length).toBe(steps + 1)
  return before
}

function undone(before: ArchDocument): void {
  s().undo()
  expect(s().doc).toEqual(before)
}

beforeEach(() => {
  s().setDocument(phasesFixture())
  s().setPhaseForNew(null)
})

describe('the phases of a drawing in the store', () => {
  it('makes a phase in one undo step and answers its id', () => {
    let answer: unknown = null
    const before = oneStep(() => (answer = s().setPhases([{ name: 'Later' }])))
    expect(phasesOf(s().doc).map((phase) => phase.name)).toEqual(['Today', 'Pilot', 'Scale', 'Later'])
    expect(answer).toMatchObject({ ok: true, ids: [phasesOf(s().doc)[3].id] })
    undone(before)
  })

  it('makes the first two phases of a drawing in ONE undo step', () => {
    s().newDocument('Plain')
    const before = oneStep(() => s().setPhases([{ name: 'Today' }, { name: 'Next' }]))
    expect(phasesOf(s().doc).map((phase) => phase.name)).toEqual(['Today', 'Next'])
    undone(before)
    expect(s().doc.phases).toBeUndefined()
  })

  it('renames and moves a phase, and changes nothing, with no undo step, where the plan is refused: the answer says why', () => {
    const before = oneStep(() => s().setPhases([{ id: PILOT, name: 'Trial' }]))
    expect(phasesOf(s().doc)[1]).toMatchObject({ id: PILOT, name: 'Trial' })
    undone(before)
    const steps = s().past.length
    expect(s().setPhases([{ id: SCALE, index: 1 }])).toEqual({ ok: false, why: expect.stringContaining('“Scale” cannot go before “Pilot”.') })
    expect(s().setPhases([{ id: PILOT, name: 'today' }])).toEqual({ ok: false, why: expect.stringContaining('There is a phase “today” already') })
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(steps)
  })

  it('an input that changes nothing is no undo step', () => {
    const steps = s().past.length
    expect(s().setPhases([{ name: 'Pilot' }])).toMatchObject({ ok: true, ids: [PILOT] })
    expect(s().past.length).toBe(steps)
  })

  it('removes a phase in one undo step, answers what became of its things, and deletes nothing', () => {
    let answer: unknown = null
    const before = oneStep(() => (answer = s().removePhase(PILOT)))
    expect(answer).toMatchObject({ comeLater: 5, comeSooner: 0, leaveLater: 1, noLongerLeave: 2, changesGone: 0 })
    expect(phasesOf(s().doc).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(Object.keys(s().doc.nodes)).toEqual(Object.keys(before.nodes))
    expect(Object.keys(s().doc.edges)).toEqual(Object.keys(before.edges))
    expect(s().doc.nodes.n_reviewer_agent.phase).toBe(SCALE)
    undone(before)
    expect(s().removePhase('p_none')).toEqual({ ok: false, why: noSuchPhase(s().doc, 'p_none') })
  })

  it('removes a phase merged into the phase before in one undo step: what was in that phase alone is deleted, and Undo brings it back', () => {
    let answer: unknown = null
    const before = oneStep(() => (answer = s().removePhase(PILOT, 'before')))
    expect(answer).toMatchObject({ comeSooner: 5, deleted: { shapes: [], connectors: [{ id: 'e_build_review' }] } })
    expect(phasesOf(s().doc).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(s().doc.nodes.n_reviewer_agent.phase).toBeUndefined()
    expect(Object.keys(s().doc.nodes)).toEqual(Object.keys(before.nodes))
    expect(Object.keys(s().doc.edges)).toEqual(Object.keys(before.edges).filter((id) => id !== 'e_build_review'))
    undone(before)
  })

  it('removes a phase merged into the phase after in one undo step: what was in it alone goes from the diagram inside and from the stories', () => {
    const told = phasesFixture()
    told.factory!.scenarios[1].steps[1].hops.push({ edge: 'e_reviewer_agent_read_checklist', diagram: FIXTURE_INSIDE })
    s().setDocument(told)
    const before = oneStep(() => s().removePhase(PILOT, 'after'))
    const inside = s().doc.diagrams![FIXTURE_INSIDE]
    expect(inside.nodes.n_reviewer_agent_checklist).toBeUndefined()
    expect(inside.edges.e_reviewer_agent_read_checklist).toBeUndefined()
    expect(JSON.stringify(before.factory)).toContain('e_reviewer_agent_read_checklist')
    expect(JSON.stringify(s().doc.factory)).not.toContain('e_reviewer_agent_read_checklist')
    for (const phase of [TODAY, SCALE]) expect(thereIn(s().doc, phase, null)).toEqual(thereIn(before, phase, null))
    undone(before)
  })

  it('removes a phase while the diagram inside is open: what it deletes goes from the open diagram, and Undo brings it back', () => {
    s().enterDiagram('n_reviewer_agent')
    const before = oneStep(() => s().removePhase(PILOT, 'after'))
    expect(s().doc.nodes.n_reviewer_agent_checklist).toBeUndefined()
    expect(s().doc.trail?.[0].nodes.n_reviewer_agent.phase).toBe(SCALE)
    undone(before)
  })

  it('removes a phase while the diagram inside is open, and writes the marks of the diagrams under it too', () => {
    s().enterDiagram('n_reviewer_agent')
    expect(s().doc.openDiagramId).toBe(FIXTURE_INSIDE)
    const before = oneStep(() => s().removePhase(SCALE))
    expect(s().doc.nodes.n_reviewer_agent_rules.phase).toBe(PILOT)
    expect(s().doc.nodes.n_reviewer_agent_checklist.until).toBeUndefined()
    expect(s().doc.trail?.[0].nodes.n_deploy_pipeline.phase).toBe(PILOT)
    expect(s().doc.trail?.[0].nodes.n_manual_deploy.until).toBeUndefined()
    undone(before)
  })
})

describe('what a phase says of a shape that is deleted', () => {
  it('a deleted shape takes the phase\'s change of it along in the same undo step, and Undo brings both back', () => {
    const before = oneStep(() => s().removeNodes(['n_review']))
    expect(phasesOf(s().doc)[2]).toEqual({ id: SCALE, name: 'Scale', about: before.phases![2].about })
    const read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    undone(before)
    expect(phasesOf(s().doc)[2].changes).toHaveLength(1)
  })

  it('an edit that removes nothing a phase names leaves the list of phases the object it was', () => {
    const phases = s().doc.phases
    s().removeNodes(['n_ticket'])
    s().updateNode('n_review', { label: 'Read by a person' })
    expect(s().doc.phases).toBe(phases)
  })
})

describe('giving shapes and connectors a phase in the store', () => {
  it('gives three shapes and a connector the second phase in one undo step, and stores no field for the first', () => {
    const items = { nodes: ['n_ticket', 'n_build', 'n_review'], edges: ['e_ticket_build'] }
    const before = oneStep(() => expect(s().setPhaseOf(items, { phase: PILOT })).toMatchObject({ ok: true, changed: 4 }))
    for (const id of items.nodes) expect(s().doc.nodes[id].phase).toBe(PILOT)
    expect(s().doc.edges.e_ticket_build.phase).toBe(PILOT)
    oneStep(() => s().setPhaseOf(items, { phase: TODAY }))
    expect(s().doc).toEqual(before)
    for (const id of items.nodes) expect(s().doc.nodes[id]).not.toHaveProperty('phase')
  })

  it('forty shapes at once are one undo step', () => {
    const layerId = s().doc.groundLayerId
    const forty = Array.from({ length: 40 }, (_, index) => s().addNode({ layerId, x: index * 10, z: 600 }))
    const before = oneStep(() => expect(s().setPhaseOf({ nodes: forty, edges: [] }, { phase: PILOT, until: SCALE })).toMatchObject({ ok: true, changed: 40 }))
    expect(forty.every((id) => s().doc.nodes[id].phase === PILOT && s().doc.nodes[id].until === SCALE)).toBe(true)
    undone(before)
  })

  it('"gone from" the phase a thing comes in with changes nothing, says why, and is no undo step', () => {
    const before = s().doc
    const steps = s().past.length
    expect(s().setPhaseOf({ nodes: ['n_reviewer_agent'], edges: [] }, { until: PILOT })).toEqual({
      ok: false,
      why: 'Nothing changed: 1 shape comes in with “Pilot” and cannot be gone from “Pilot”. “Gone from” takes a later phase than “Comes in with”.',
    })
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(steps)
  })

  it('what stands already is no undo step', () => {
    const steps = s().past.length
    expect(s().setPhaseOf({ nodes: ['n_reviewer_agent'], edges: [] }, { phase: PILOT })).toMatchObject({ ok: true, changed: 0 })
    expect(s().past.length).toBe(steps)
  })
})

describe('what is drawn while a phase is in hand', () => {
  const layerId = (): ID => s().doc.groundLayerId
  /** How many of these shapes and of these connectors of a diagram are there as of each phase, first to last. */
  const thereInEachPhase = (diagram: ID | null, shapes: readonly ID[], connectors: readonly ID[]): number[][] =>
    [TODAY, PILOT, SCALE].map((phase) => {
      const there = thereIn(s().doc, phase, diagram)
      return [there.shapes.filter((id) => shapes.includes(id)).length, there.connectors.filter((id) => connectors.includes(id)).length]
    })

  it('a new shape and a new connector come in with the phase in hand', () => {
    s().setPhaseForNew(PILOT)
    const shape = s().addNode({ layerId: layerId(), x: 0, z: 600 })
    const connector = s().addEdge({ source: 'n_build', target: shape }) as ID
    expect(s().doc.nodes[shape].phase).toBe(PILOT)
    expect(s().doc.edges[connector].phase).toBe(PILOT)
    expect(thereIn(s().doc, TODAY, null).shapes).not.toContain(shape)
  })

  it('with no phase in hand, and with the first in hand, a new thing is there from the first', () => {
    for (const inHand of [null, TODAY]) {
      s().setPhaseForNew(inHand)
      const shape = s().addNode({ layerId: layerId(), x: 0, z: 600 })
      expect(s().doc.nodes[shape]).not.toHaveProperty('phase')
    }
  })

  it('what the maker asks wins over the phase in hand: a phase, or null for "from the first"', () => {
    s().setPhaseForNew(PILOT)
    const later = s().addNode({ layerId: layerId(), phase: SCALE })
    const always = s().addNode({ layerId: layerId(), phase: null })
    const connector = s().addEdge({ source: 'n_ticket', target: 'n_review', phase: null }) as ID
    expect(s().doc.nodes[later].phase).toBe(SCALE)
    expect(s().doc.nodes[always]).not.toHaveProperty('phase')
    expect(s().doc.edges[connector]).not.toHaveProperty('phase')
  })

  it('the phase in hand is not of the document: Undo leaves it, and it is no undo step', () => {
    const steps = s().past.length
    s().setPhaseForNew(SCALE)
    expect(s().past.length).toBe(steps)
    s().addNode({ layerId: layerId() })
    s().undo()
    expect(s().phaseForNew).toBe(SCALE)
  })

  /** Build is there from the first phase, the reviewer agent comes in with Pilot, the manual deploy is gone from Scale. */
  const THREE: readonly ID[] = ['n_build', 'n_reviewer_agent', 'n_manual_deploy']
  const AS_THE_ORIGINALS = [{}, { phase: PILOT }, { until: SCALE }]
  const WITH_PILOT = [{ phase: PILOT }, { phase: PILOT }, { phase: PILOT, until: SCALE }]
  /** The two fields of the copies of the three, in the order of the three. */
  const marksOf = (copies: readonly ID[]) => THREE.map((id) => copies.map((copy) => s().doc.nodes[copy]).find((node) => node.label === s().doc.nodes[id].label)!).map(({ phase, until }) => ({ phase, until }))
  /** Copies of the three as Duplicate lays them: straight from the drawing. */
  const duplicated = () => s().insertFragment({ nodes: THREE.map((id) => s().doc.nodes[id]), edges: [] }, { fallbackLayerId: layerId() })
  /** Copies of the three as Paste lays them: through the clipboard's text, with the connector between them. */
  const pasted = (ids: readonly ID[]) => {
    const text = serializeFragment(buildFragment(s().doc, ids, layerId())!)
    return s().insertFragment(retargetFragment(parseFragment(text)!, s().doc, layerId()), { fallbackLayerId: layerId() })
  }
  /** The phase of each copied connector. The one from the ticket to the build is there from the first phase. */
  const phasesOfConnectors = (copies: { edgeIds: readonly ID[] }) => copies.edgeIds.map((id) => s().doc.edges[id].phase)
  const TICKET_TO_BUILD: readonly ID[] = ['n_ticket', 'n_build']

  it('a copy made with a later phase in hand comes in with it and keeps a "gone from" that is still later; the phases before are drawn as they were', () => {
    s().setPhaseForNew(PILOT)
    const today = thereIn(s().doc, TODAY, null)
    expect(marksOf(duplicated().nodeIds)).toEqual(WITH_PILOT)
    expect(thereIn(s().doc, TODAY, null)).toEqual(today)
  })

  it('a copy that went through the clipboard\'s text comes in with the phase in hand, its shapes and the connector between them', () => {
    s().setPhaseForNew(PILOT)
    expect(marksOf(pasted(THREE).nodeIds)).toEqual(WITH_PILOT)
    expect(phasesOfConnectors(pasted(TICKET_TO_BUILD))).toEqual([PILOT])
  })

  it('with no phase in hand a copy keeps its original\'s two fields, duplicated and pasted, shapes and the connector between them', () => {
    expect(marksOf(duplicated().nodeIds)).toEqual(AS_THE_ORIGINALS)
    const copies = pasted(THREE)
    expect(marksOf(copies.nodeIds)).toEqual(AS_THE_ORIGINALS)
    expect(phasesOfConnectors(copies)).toEqual([PILOT])
    expect(phasesOfConnectors(pasted(TICKET_TO_BUILD))).toEqual([undefined])
  })

  it('with the first phase in hand a copy is there from the first', () => {
    s().setPhaseForNew(TODAY)
    expect(marksOf(duplicated().nodeIds)).toEqual([{}, {}, { until: SCALE }])
  })

  it('a copy made with a phase in hand is one undo step', () => {
    s().setPhaseForNew(PILOT)
    undone(oneStep(() => duplicated()))
  })

  it('a thing pasted from another drawing loses a phase this drawing has not', () => {
    const strange = { ...s().doc.nodes.n_build, phase: 'p_elsewhere', until: 'p_other' }
    const [id] = s().insertFragment({ nodes: [strange], edges: [] }, { fallbackLayerId: layerId() }).nodeIds
    expect(s().doc.nodes[id]).not.toHaveProperty('phase')
    expect(s().doc.nodes[id]).not.toHaveProperty('until')
  })

  it('what comes out of an unwrapped shape is there in the phases it was there in inside it, and in no other', () => {
    const plan = planUnwrap(s().doc, s().doc, 'n_reviewer_agent')!
    const inside = thereInEachPhase(FIXTURE_INSIDE, plan.shapes.map((one) => one.from), plan.edges.map((one) => one.from))
    const before = oneStep(() => s().apply((d) => applyUnwrap(d as ArchDocument, d as ArchDocument, null, plan)))
    expect(thereInEachPhase(null, plan.shapes.map((one) => one.id), plan.edges.map((one) => one.id))).toEqual(inside)
    expect(inside).toEqual([[0, 0], [2, 1], [2, 1]])
    undone(before)
  })

  it('a shape moved into the diagram inside another keeps its two fields', () => {
    const ready = readyMoveInto(s().doc, ['n_manual_deploy'], 'n_reviewer_agent')!
    s().apply((d) => applyMoveInto(d as ArchDocument, d as ArchDocument, null, ready.plan, ready.ids))
    const moved = Object.values(s().doc.diagrams![FIXTURE_INSIDE].nodes).find((node) => node.label === 'Manual deploy')!
    expect(moved).not.toHaveProperty('phase')
    expect(moved.until).toBe(SCALE)
  })

  it('a shape made to hold two shapes of Today has no phase, whatever is in hand, and all three are there as of Today', () => {
    s().setPhaseForNew(PILOT)
    const before = oneStep(() => s().wrapNodes(['n_review', 'n_manual_deploy'], { concept: 'factory-stage', label: 'Release' }))
    const holder = Object.values(s().doc.nodes).find((node) => node.label === 'Release')!
    expect(holder).not.toHaveProperty('phase')
    expect(thereIn(s().doc, TODAY, null).shapes).toContain(holder.id)
    expect(thereIn(s().doc, TODAY, holder.explodesTo!).shapes).toEqual(['n_review', 'n_manual_deploy'])
    undone(before)
  })

  it('a shape made to hold shapes that all come later comes in with the earliest of them, in the same undo step', () => {
    const before = oneStep(() => s().wrapNodes(['n_reviewer_agent', 'n_deploy_pipeline'], { concept: 'factory-stage', label: 'Automation' }))
    const holder = Object.values(s().doc.nodes).find((node) => node.label === 'Automation')!
    expect(holder.phase).toBe(PILOT)
    expect(Object.keys(docAsOf(s().doc, TODAY).nodes)).not.toContain(holder.id)
    expect(thereIn(s().doc, PILOT, holder.explodesTo!).shapes).toEqual(['n_reviewer_agent'])
    undone(before)
  })
})

describe('a shape that is another shape from a later phase on, in the store', () => {
  const REVIEW = FIXTURE_TURNED.shape
  /** The sort of shape "Review" is drawn as, as of each phase the drawing has. */
  const drawn = (): Array<string | undefined> => phasesOf(s().doc).map((phase) => shapeAsOf(s().doc, s().doc.nodes[REVIEW], phase.id).concept)
  /** The drawing written and read again by the app says no repair and is the same text. */
  const expectNoRepair = (): void => expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)

  beforeEach(() => s().setDocument(phasesFixtureTurned()))

  it('“Comes in with” the phase of the change makes it that shape from its start, in one undo step', () => {
    const before = oneStep(() => s().setPhaseOf({ nodes: [REVIEW], edges: [] }, { phase: PILOT }))
    expect([s().doc.nodes[REVIEW].concept, s().doc.nodes[REVIEW].phase, s().doc.nodes[REVIEW].later]).toEqual(['database', PILOT, undefined])
    expect(drawn().slice(1)).toEqual(['database', 'database'])
    expectNoRepair()
    undone(before)
  })

  it('“Gone from” the phase of the change takes the change with it, in one undo step', () => {
    const today = drawn()[0]
    const before = oneStep(() => s().setPhaseOf({ nodes: [REVIEW], edges: [] }, { until: PILOT }))
    expect(s().doc.nodes[REVIEW].later).toBeUndefined()
    expect(drawn()[0]).toBe(today)
    expectNoRepair()
    undone(before)
  })

  it('a phase removed into the phase before leaves that phase drawn as the removed one was, and into the phase after every phase as it was, each in one undo step', () => {
    const [today] = drawn()
    const before = oneStep(() => s().removePhase(PILOT, 'before'))
    expect(drawn()).toEqual(['database', 'database'])
    expectNoRepair()
    undone(before)
    oneStep(() => s().removePhase(PILOT, 'after'))
    expect(drawn()).toEqual([today, 'database'])
    expect(s().doc.nodes[REVIEW].later).toEqual([{ from: SCALE, concept: 'database' }])
    expectNoRepair()
    undone(before)
  })

  it('a phase that moves past the phase of a change leaves the change with its phase, in one undo step', () => {
    s().setPhases([{ name: 'Earlier', index: 1 }])
    const [today] = drawn()
    expect(drawn()).toEqual([today, today, 'database', 'database'])
    const before = oneStep(() => s().setPhases([{ name: 'Earlier', index: 2 }]))
    expect(phasesOf(s().doc).map((phase) => phase.name)).toEqual(['Today', 'Pilot', 'Earlier', 'Scale'])
    expect(drawn()).toEqual([today, 'database', 'database', 'database'])
    expect(s().doc.nodes[REVIEW].later).toEqual(FIXTURE_TURNED.later)
    expectNoRepair()
    undone(before)
  })

  it('showing a phase and taking one in hand write nothing', () => {
    const before = s().doc
    s().setPhaseForNew(PILOT)
    expect(s().doc).toBe(before)
  })
})

describe('a shape that stands in another place from a later phase on, in the store', () => {
  const REVIEW = FIXTURE_MOVED.shape
  const [{ position: FROM_PILOT }] = FIXTURE_MOVED.later
  const expectNoRepair = (): void => expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)

  beforeEach(() => s().setDocument(phasesFixtureMoved()))

  it('“Comes in with” the phase of the place makes it stand there from its start, in one undo step', () => {
    const before = oneStep(() => s().setPhaseOf({ nodes: [REVIEW], edges: [] }, { phase: PILOT }))
    expect([s().doc.nodes[REVIEW].position, s().doc.nodes[REVIEW].phase, s().doc.nodes[REVIEW].later]).toEqual([FROM_PILOT, PILOT, undefined])
    expectNoRepair()
    undone(before)
  })

  it('a phase removed into the phase after keeps the place from that phase on, and “Gone from” the phase of the place takes the place with it, each in one undo step', () => {
    const before = oneStep(() => s().removePhase(PILOT, 'after'))
    expect(s().doc.nodes[REVIEW].later).toEqual([{ from: SCALE, position: FROM_PILOT }])
    expectNoRepair()
    undone(before)
    oneStep(() => s().setPhaseOf({ nodes: [REVIEW], edges: [] }, { until: PILOT }))
    expect(s().doc.nodes[REVIEW].later).toBeUndefined()
    expectNoRepair()
  })
})
