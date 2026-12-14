import { describe, expect, it } from 'vitest'
import { layCopies } from './copy'
import type { Fragment } from './copy'
import { createDocument, createNode } from './defaults'
import { boundByHolder, docAsOf, layPhases, layRemoval, phasesOf, planRemovePhase, planSetPhaseOf, planSetPhases, shapeAsOf } from './phases'
import type { MergeInto } from './phases'
import { lookOf as look, readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from './phasesFixture'
import type { ArchDocument, ID, LaterShape, NodeItem } from './types'

/**
 * A shape that is another shape from a later phase on keeps that change wherever its phases are written: a copy,
 * "Comes in with" and "Gone from", a phase that is moved and a phase that is removed. The measure at every door:
 * the document written and read again says no repair and is the same text, and every shape is drawn in every
 * phase as before that reading. "Review" is a database from Pilot on in `phasesFixtureTurned`.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_TURNED.shape
const DATABASE: LaterShape = { from: PILOT, concept: 'database' }
const QUEUE: LaterShape = { from: SCALE, concept: 'queue' }

/** What is drawn of a shape as of each of these phases. */
function looks(doc: ArchDocument, id: ID, phases: readonly ID[] = phasesOf(doc).map((phase) => phase.id)): unknown[] {
  return phases.map((phase) => look(shapeAsOf(doc, doc.nodes[id], phase)))
}

/** The document written and read again by the app: no repair, the same text, and every shape of the main diagram drawn in every phase as before. */
function expectKeptTrue(doc: ArchDocument): void {
  const read = readAgain(doc)
  expect(read).toMatchObject(READ_AS_WRITTEN)
  for (const id of Object.keys(doc.nodes)) expect(looks(read.doc, id)).toEqual(looks(doc, id))
}

/** The drawing with these changes of shape on "Review". */
function reviewSaying(...later: LaterShape[]): ArchDocument {
  const doc = phasesFixtureTurned()
  doc.nodes[REVIEW].later = later.map((change) => ({ ...change }))
  return doc
}

/** Copies of these shapes laid into the main diagram with a phase in hand; the copies, in order. */
function copied(doc: ArchDocument, fragment: Fragment, inHand: ID | null): NodeItem[] {
  let made = 0
  const { nodeIds } = layCopies(doc, doc, fragment, { fallbackLayerId: doc.groundLayerId, inHand, id: (prefix) => `${prefix}_copy${++made}` })
  return nodeIds.map((id) => doc.nodes[id])
}

const copyOfReview = (doc: ArchDocument, inHand: ID | null): NodeItem => copied(doc, { nodes: [doc.nodes[REVIEW]], edges: [] }, inHand)[0]

describe('a copy of a shape that is another shape from a later phase on', () => {
  it('is, with that phase in hand, the shape that is drawn there: it comes in with the phase, says no change, and its original is not written', () => {
    const doc = phasesFixtureTurned()
    const original = structuredClone(doc.nodes[REVIEW])
    const drawn = look(shapeAsOf(doc, doc.nodes[REVIEW], PILOT))
    const copy = copyOfReview(doc, PILOT)
    expect(look(copy)).toEqual(drawn)
    expect(copy.concept).toBe('database')
    expect(copy.phase).toBe(PILOT)
    expect(copy.later).toBeUndefined()
    expect(looks(doc, copy.id, [PILOT, SCALE])).toEqual([drawn, drawn])
    expect(doc.nodes[REVIEW]).toEqual(original)
    expectKeptTrue(doc)
  })

  it('keeps the changes of the phases after the one in hand, and is drawn as its original there', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const copy = copyOfReview(doc, PILOT)
    expect(copy.later).toEqual([QUEUE])
    expect(looks(doc, copy.id, [PILOT, SCALE])).toEqual(looks(doc, REVIEW, [PILOT, SCALE]))
    const last = copyOfReview(doc, SCALE)
    expect(last.later).toBeUndefined()
    expect(look(last)).toEqual(looks(doc, REVIEW, [SCALE])[0])
    expectKeptTrue(doc)
  })

  it('keeps what its original says, changes too, with the first phase in hand and with none', () => {
    for (const inHand of [TODAY, null]) {
      const doc = reviewSaying(DATABASE, QUEUE)
      const copy = copyOfReview(doc, inHand)
      expect(copy.phase).toBeUndefined()
      expect(copy.later).toEqual([DATABASE, QUEUE])
      expect(looks(doc, copy.id)).toEqual(looks(doc, REVIEW))
      expectKeptTrue(doc)
    }
  })

  it('loses a change from a phase that the drawing it is laid into has not', () => {
    const from = reviewSaying(DATABASE, QUEUE)
    const other = createDocument('Another drawing')
    other.phases = [{ id: 'p_now', name: 'Now' }, { id: SCALE, name: 'Scale' }]
    const [copy] = copied(other, { nodes: [from.nodes[REVIEW]], edges: [] }, null)
    expect(copy.later).toEqual([QUEUE])
    const plain = createDocument('No phases')
    expect(copied(plain, { nodes: [from.nodes[REVIEW]], edges: [] }, null)[0].later).toBeUndefined()
    expectKeptTrue(other)
    expectKeptTrue(plain)
  })

  it('is, of a shape that says no change, to the letter the copy it was: its original with a new id and the phase in hand', () => {
    const doc = phasesFixtureTurned()
    const build = doc.nodes.n_build
    expect(copied(doc, { nodes: [build], edges: [] }, PILOT)[0]).toEqual({ ...structuredClone(build), id: 'n_copy1', phase: PILOT })
    expect(copied(doc, { nodes: [build], edges: [] }, null)[0]).toEqual({ ...structuredClone(build), id: 'n_copy1' })
  })
})

/** Lays "Comes in with" and "Gone from" on "Review". */
function mark(doc: ArchDocument, set: { phase?: ID | null; until?: ID | null }): void {
  const plan = planSetPhaseOf(doc, { nodes: [REVIEW], edges: [] }, set)
  if (!plan.ok) throw new Error(plan.why)
  layPhases(doc, plan)
}

describe('“Comes in with” and “Gone from” of a shape that changes shape', () => {
  it('leave it drawn as it was in every phase it is still in: a change from the phase it now comes in with is laid into the shape', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const before = looks(doc, REVIEW, [PILOT, SCALE])
    mark(doc, { phase: PILOT })
    expect(doc.nodes[REVIEW].concept).toBe('database')
    expect(doc.nodes[REVIEW].later).toEqual([QUEUE])
    expect(looks(doc, REVIEW, [PILOT, SCALE])).toEqual(before)
    mark(doc, { phase: SCALE })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expect(looks(doc, REVIEW, [SCALE])).toEqual([before[1]])
    expectKeptTrue(doc)
  })

  it('take a change from a phase that the shape is gone by with them', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const today = looks(doc, REVIEW, [TODAY])
    // The connectors that come in at "Review" with Pilot are gone with it: only the shape is looked at here.
    mark(doc, { until: SCALE })
    expect(doc.nodes[REVIEW].later).toEqual([DATABASE])
    mark(doc, { until: PILOT })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expect(looks(doc, REVIEW, [TODAY])).toEqual(today)
    expectKeptTrue(doc)
  })

  it('write nothing into a shape whose changes all stand', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const [review, later] = [doc.nodes[REVIEW], doc.nodes[REVIEW].later]
    const plan = planSetPhaseOf(doc, { nodes: ['n_build'], edges: [] }, { phase: PILOT })
    if (!plan.ok) throw new Error(plan.why)
    layPhases(doc, plan)
    expect(doc.nodes[REVIEW]).toBe(review)
    expect(doc.nodes[REVIEW].later).toBe(later)
  })
})

/** A drawing of the three phases with one shape that nothing is gone from, so that its phases can stand in any order. */
function oneShape(...later: LaterShape[]): ArchDocument {
  const doc = createDocument('One shape')
  doc.phases = [{ id: TODAY, name: 'Today' }, { id: PILOT, name: 'Pilot' }, { id: SCALE, name: 'Scale' }]
  doc.nodes[REVIEW] = { ...createNode({ id: REVIEW, concept: 'human-step', layerId: doc.groundLayerId }), later }
  return doc
}

/** Moves a phase to a place in the order. */
function moved(doc: ArchDocument, id: ID, index: number): void {
  const plan = planSetPhases(doc, [{ id, index }])
  if (!plan.ok) throw new Error(plan.why)
  layPhases(doc, plan)
}

describe('a phase that is moved, where a shape changes shape from it', () => {
  it('takes the change with it: a shape that changes from the phase that is now the first is that shape in every phase', () => {
    const doc = oneShape(DATABASE)
    const database = looks(doc, REVIEW, [PILOT])[0]
    moved(doc, PILOT, 0)
    expect(doc.nodes[REVIEW].concept).toBe('database')
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expect(looks(doc, REVIEW)).toEqual([database, database, database])
    expectKeptTrue(doc)
  })

  it('keeps the changes in the order of the phases', () => {
    const doc = oneShape(DATABASE, QUEUE)
    moved(doc, SCALE, 1)
    expect(doc.nodes[REVIEW].later).toEqual([QUEUE, DATABASE])
    expectKeptTrue(doc)
  })
})

/** Removes a phase from the drawing one way; what the plan said before anything was done. */
function removed(doc: ArchDocument, id: ID, into?: MergeInto): { changes: number; shapes: string[] } {
  const plan = planRemovePhase(doc, id, into)
  if (!plan.ok) throw new Error(plan.why)
  layRemoval(doc, plan)
  return { changes: plan.shapeChangesGone.changes, shapes: plan.shapeChangesGone.shapes.map((shape) => shape.name) }
}

describe('a phase that is removed, where a shape changes shape from it', () => {
  it('merged into the phase before: that phase is drawn as the removed one was, and no change goes', () => {
    const doc = phasesFixtureTurned()
    const [, pilot, scale] = looks(doc, REVIEW)
    expect(removed(doc, PILOT, 'before')).toEqual({ changes: 0, shapes: [] })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expect(looks(doc, REVIEW)).toEqual([pilot, scale])
    expectKeptTrue(doc)
  })

  it('merged into the phase after, and with no way: every phase that stays is drawn as it was, and the change is from the phase after', () => {
    for (const into of ['after', undefined] as const) {
      const doc = phasesFixtureTurned()
      const [today, , scale] = looks(doc, REVIEW)
      expect(removed(doc, PILOT, into)).toEqual({ changes: 0, shapes: [] })
      expect(doc.nodes[REVIEW].later).toEqual([{ from: SCALE, concept: 'database' }])
      expect(looks(doc, REVIEW)).toEqual([today, scale])
      expectKeptTrue(doc)
    }
  })

  it('where the phase it follows to has a change of the same shape: the removed one stands merged into the phase before, the other one otherwise, and the plan counts the one that goes', () => {
    const before = reviewSaying(DATABASE, QUEUE)
    expect(removed(before, SCALE, 'before')).toEqual({ changes: 1, shapes: ['Review'] })
    expect(before.nodes[REVIEW].later).toEqual([{ from: PILOT, concept: 'queue' }])
    expectKeptTrue(before)
    for (const into of ['after', undefined] as const) {
      const doc = reviewSaying(DATABASE, QUEUE)
      const [today] = looks(doc, REVIEW)
      expect(removed(doc, PILOT, into)).toEqual({ changes: 1, shapes: ['Review'] })
      expect(doc.nodes[REVIEW].later).toEqual([QUEUE])
      expect(looks(doc, REVIEW, [TODAY])).toEqual([today])
      expectKeptTrue(doc)
    }
  })

  it('the last phase with no way: its change goes, as its changed numbers go, and the plan says so before', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const [today, pilot] = looks(doc, REVIEW)
    expect(removed(doc, SCALE)).toEqual({ changes: 1, shapes: ['Review'] })
    expect(doc.nodes[REVIEW].later).toEqual([DATABASE])
    expect(looks(doc, REVIEW)).toEqual([today, pilot])
    expectKeptTrue(doc)
  })

  it('counts every change that goes and names each shape once; a shape that the way deletes is not counted', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    doc.nodes.n_build.later = [{ from: SCALE, kind: 'cylinder' }]
    expect(removed(doc, SCALE)).toEqual({ changes: 2, shapes: ['Build', 'Review'] })
    expectKeptTrue(doc)
    // "Build" in Pilot alone: merged into the phase after, Pilot's picture is lost and "Build" is deleted with it.
    const alone = reviewSaying(DATABASE, QUEUE)
    Object.assign(alone.nodes.n_build, { phase: PILOT, until: SCALE, later: [{ from: SCALE, kind: 'cylinder' }] })
    const plan = planRemovePhase(alone, PILOT, 'after')
    if (!plan.ok) throw new Error(plan.why)
    expect(plan.deleted.shapes.map((shape) => shape.name)).toContain('Build')
    expect(plan.shapeChangesGone).toEqual({ changes: 1, shapes: [{ id: REVIEW, diagram: null, name: 'Review' }] })
  })

  it('the only phase: every change goes with the phases', () => {
    const doc = phasesFixtureTurned()
    for (const id of [SCALE, PILOT]) removed(doc, id)
    expect(removed(doc, TODAY)).toEqual({ changes: 0, shapes: [] })
    expect(phasesOf(doc)).toEqual([])
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expectKeptTrue(doc)
  })

  it('answers no count where no shape changes shape', () => {
    const doc = phasesFixtureTurned()
    delete doc.nodes[REVIEW].later
    for (const into of ['before', 'after', undefined] as const) {
      const plan = planRemovePhase(doc, PILOT, into)
      expect(plan.ok && plan.shapeChangesGone).toEqual({ changes: 0, shapes: [] })
    }
  })
})

describe('a shape that comes out of the shape that held it', () => {
  it('is settled against the phase it then comes in with: it is drawn as it was in every phase it is still in', () => {
    const doc = reviewSaying(DATABASE, QUEUE)
    const before = looks(doc, REVIEW, [PILOT, SCALE])
    boundByHolder(doc, { phase: PILOT }, [doc.nodes[REVIEW], doc.edges.e_build_review, undefined])
    expect(doc.nodes[REVIEW].phase).toBe(PILOT)
    expect(doc.nodes[REVIEW].later).toEqual([QUEUE])
    expect(looks(doc, REVIEW, [PILOT, SCALE])).toEqual(before)
  })
})

/** Where "Review" stands from a later phase on in these rows: one step south of its row, and two. */
const SOUTH = { x: 120, z: 360 }
const FAR_SOUTH = { x: 120, z: 600 }

describe('a shape that stands in another place from a later phase on', () => {
  it('is, copied with that phase in hand, a shape that stands there from its start', () => {
    const doc = reviewSaying({ ...DATABASE, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    const original = structuredClone(doc.nodes[REVIEW])
    const copy = copyOfReview(doc, PILOT)
    expect(copy.position).toEqual(SOUTH)
    expect(copy.concept).toBe('database')
    expect(copy.later).toEqual([{ from: SCALE, position: FAR_SOUTH }])
    expect(doc.nodes[REVIEW]).toEqual(original)
    expectKeptTrue(doc)
  })

  it('stands there from its start once it comes in with that phase, and keeps the places of the phases after', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: FAR_SOUTH })
    mark(doc, { phase: PILOT })
    expect(doc.nodes[REVIEW].position).toEqual(SOUTH)
    expect(doc.nodes[REVIEW].later).toEqual([{ from: SCALE, position: FAR_SOUTH }])
    mark(doc, { phase: SCALE })
    expect(doc.nodes[REVIEW].position).toEqual(FAR_SOUTH)
    expect(doc.nodes[REVIEW].later).toBeUndefined()
    expectKeptTrue(doc)
  })

  it('keeps the place of an entry whose change of shape is what the shape is already, and loses a place where it stands already', () => {
    const doc = reviewSaying({ from: PILOT, concept: 'reviewer', position: SOUTH }, { from: SCALE, concept: 'database', position: SOUTH })
    mark(doc, { until: null })
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, position: SOUTH }, { from: SCALE, concept: 'database' }])
    expectKeptTrue(doc)
  })

  it('loses an entry that says the place where the shape stands and nothing else', () => {
    const doc = reviewSaying({ from: PILOT, position: { ...phasesFixtureTurned().nodes[REVIEW].position } })
    mark(doc, { until: null })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
  })

  it('where a removed phase and the phase that takes its place both say something, the two are one, key by key, and no change of shape is counted as gone', () => {
    const before = reviewSaying(DATABASE, { from: SCALE, position: SOUTH })
    expect(removed(before, SCALE, 'before')).toEqual({ changes: 0, shapes: [] })
    expect(before.nodes[REVIEW].later).toEqual([{ from: PILOT, concept: 'database', position: SOUTH }])
    const after = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, concept: 'queue', position: FAR_SOUTH })
    expect(removed(after, PILOT, 'after')).toEqual({ changes: 0, shapes: [] })
    expect(after.nodes[REVIEW].later).toEqual([{ from: SCALE, concept: 'queue', position: FAR_SOUTH }])
    for (const doc of [before, after]) expectKeptTrue(doc)
  })

  it('counts one change of shape as gone where both phases say one, and keeps the place of the one that loses', () => {
    const doc = reviewSaying({ ...DATABASE, position: SOUTH }, QUEUE)
    expect(removed(doc, SCALE, 'before')).toEqual({ changes: 1, shapes: ['Review'] })
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, concept: 'queue', position: SOUTH }])
  })

  it('a place that goes with a removed phase is not counted as a change of shape', () => {
    const doc = reviewSaying({ from: SCALE, position: SOUTH })
    expect(removed(doc, SCALE)).toEqual({ changes: 0, shapes: [] })
    expect(doc.nodes[REVIEW].later).toBeUndefined()
  })

  it('copied at a distance, stands at that distance from its original in every phase, and the original is not written', () => {
    const [by, from] = [{ x: 24, z: -48 }, { from: PILOT, position: SOUTH }]
    for (const inHand of [null, TODAY]) {
      const doc = reviewSaying({ ...from }, { from: SCALE, concept: 'database', position: FAR_SOUTH })
      const original = structuredClone(doc.nodes[REVIEW])
      const { nodeIds } = layCopies(doc, doc, { nodes: [doc.nodes[REVIEW]], edges: [] }, { fallbackLayerId: doc.groundLayerId, inHand, offset: by, id: (prefix) => `${prefix}_far` })
      const copy = doc.nodes[nodeIds[0]]
      const moved = (at: { x: number; z: number }) => ({ x: at.x + by.x, z: at.z + by.z })
      expect(copy.position).toEqual(moved(original.position))
      expect(copy.later).toEqual([{ from: PILOT, position: moved(SOUTH) }, { from: SCALE, concept: 'database', position: moved(FAR_SOUTH) }])
      expect(doc.nodes[REVIEW]).toEqual(original)
      expectKeptTrue(doc)
    }
    const doc = reviewSaying({ ...from })
    const { nodeIds } = layCopies(doc, doc, { nodes: [doc.nodes[REVIEW]], edges: [] }, { fallbackLayerId: doc.groundLayerId, inHand: PILOT, offset: by, id: (prefix) => `${prefix}_far` })
    expect([doc.nodes[nodeIds[0]].position, doc.nodes[nodeIds[0]].later]).toEqual([{ x: SOUTH.x + by.x, z: SOUTH.z + by.z }, undefined])
  })

  it('is the shape itself before the phase of its entry, and from that phase on the same shape at the place of the entry', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH })
    expect(shapeAsOf(doc, doc.nodes[REVIEW], TODAY)).toBe(doc.nodes[REVIEW])
    for (const phase of [PILOT, SCALE]) expect(shapeAsOf(doc, doc.nodes[REVIEW], phase)).toEqual({ ...doc.nodes[REVIEW], position: SOUTH })
  })

  it('is, as of every phase, drawn as the same entry without the place draws it, and from the phase of the entry on at its place', () => {
    const [placed, plain] = [reviewSaying({ ...DATABASE, position: SOUTH }), reviewSaying(DATABASE)]
    const butLater = (shape: NodeItem, position = shape.position): NodeItem => ({ ...shape, later: undefined, position })
    for (const phase of [TODAY, PILOT, SCALE]) {
      const at = phase === TODAY ? undefined : SOUTH
      expect(butLater(shapeAsOf(placed, placed.nodes[REVIEW], phase))).toEqual(butLater(shapeAsOf(plain, plain.nodes[REVIEW], phase), at))
      expect(butLater(docAsOf(placed, phase).nodes[REVIEW])).toEqual(butLater(docAsOf(plain, phase).nodes[REVIEW], at))
    }
  })
})
