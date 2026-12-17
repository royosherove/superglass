import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { changesFrom, sameInEveryPhase, takenBackFrom } from './laterSaid'
import { phasesOf, shapeAsOf } from './phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from './phasesFixture'
import { choiceOf, laterWritten } from './shapeDiffers'
import { dragged, phasesFixtureScaleSays, SCALE_SAYS } from './testing/phaseEdits'
import type { ArchDocument, ID, LaterShape, NodeItem, Vec2 } from './types'

const REVIEW = FIXTURE_MOVED.shape
const BUILD = 'n_build'
const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const ELSEWHERE: Vec2 = FIXTURE_MOVED.later[0].position
const NO_PHASE = 'p_none'

/** The drawing in three phases in which a shape says these entries, whatever they are. */
function saying(later: unknown, shape: ID = REVIEW, doc = phasesFixture()): ArchDocument {
  doc.nodes[shape].later = later as LaterShape[]
  return doc
}

const twoPlaces = (): ArchDocument =>
  saying([
    { from: PILOT, position: { ...ELSEWHERE } },
    { from: SCALE, position: { ...SCALE_SAYS } },
  ])
const turnedThenMoved = (): ArchDocument =>
  saying([
    { from: PILOT, concept: 'database' },
    { from: SCALE, position: { ...SCALE_SAYS } },
  ])
/** "Review" stands elsewhere from "Pilot" on, and "Scale" brings it back to the very place of the file. */
const broughtBack = (): ArchDocument => {
  const doc = phasesFixture()
  return saying(
    [
      { from: PILOT, position: { ...ELSEWHERE } },
      { from: SCALE, position: { ...doc.nodes[REVIEW].position } },
    ],
    REVIEW,
    doc,
  )
}
const twoShapes = (): ArchDocument => saying([{ from: PILOT, position: { x: -360, z: 480 } }], BUILD, phasesFixtureMoved())

const DRAWINGS: ReadonlyArray<[name: string, drawing: () => ArchDocument]> = [
  ['says nothing of later phases', phasesFixture],
  ['stands elsewhere from Pilot on', phasesFixtureMoved],
  ['is a database from Pilot on', phasesFixtureTurned],
  ['says a place from Scale on alone', phasesFixtureScaleSays],
  ['says a place from Pilot on and another from Scale on', twoPlaces],
  ['is a database from Pilot on and moves from Scale on', turnedThenMoved],
  ['is brought back by Scale to the place of the file', broughtBack],
  ['and another shape both stand elsewhere from Pilot on', twoShapes],
]

/** What memory may hold under what a shape says of later phases, beside what a file can. */
const HELD: ReadonlyArray<[name: string, later: unknown]> = [
  ['text', 'from Pilot on'],
  ['a list of lists', [[{ from: PILOT, position: ELSEWHERE }]]],
  [
    'two entries of one phase',
    [
      { from: PILOT, position: ELSEWHERE },
      { from: PILOT, concept: 'database', position: SCALE_SAYS },
    ],
  ],
  ['an entry of a phase that is not there', [{ from: NO_PHASE, position: ELSEWHERE }]],
  ['a place that is text', [{ from: PILOT, position: 'south' }]],
]

const sortOf = ({ kind, concept }: NodeItem): Pick<NodeItem, 'kind' | 'concept'> => ({ kind, concept })
const placeOf = ({ position: { x, z } }: NodeItem): Vec2 => ({ x, z })
/** A shape as a phase draws it: its sort and its place. */
const drawn = (doc: ArchDocument, id: ID, phase: ID): { sort: Pick<NodeItem, 'kind' | 'concept'>; place: Vec2 } => {
  const shape = shapeAsOf(doc, doc.nodes[id], phase)
  return { sort: sortOf(shape), place: placeOf(shape) }
}

/** THE LAW of the reader, worked out from the two shapes as of two neighbouring phases. */
function byTheLaw(doc: ArchDocument, shape: NodeItem): unknown[] {
  const phases = phasesOf(doc)
  return phases.slice(1).flatMap((phase, before) => {
    const [was, is] = [shapeAsOf(doc, shape, phases[before].id), shapeAsOf(doc, shape, phase.id)]
    const another = was.kind !== is.kind || was.concept !== is.concept
    const moved = was.position.x !== is.position.x || was.position.z !== is.position.z
    return another || moved ? [{ phase, ...(another && { sort: is }), differs: moved ? { position: placeOf(is) } : {} }] : []
  })
}

describe('the phases from which on a shape changes', () => {
  it.each([...DRAWINGS, ...HELD.map(([name, later]): [string, () => ArchDocument] => [`holds ${name}`, () => saying(later)])])(
    'answers, for every shape, each phase as of which it differs in its sort or its place from the phase before, and that difference alone: a drawing in which Review %s',
    (_name, drawing) => {
      const doc = drawing()
      for (const shape of Object.values(doc.nodes)) expect(changesFrom(doc, shape.id)).toEqual(byTheLaw(doc, shape))
    },
  )

  it('says the phase, the place and the shape as that phase draws it', () => {
    const [pilot, scale] = phasesOf(phasesFixture()).slice(1)
    expect(changesFrom(phasesFixtureMoved(), REVIEW)).toEqual([{ phase: pilot, differs: { position: ELSEWHERE } }])
    const turned = phasesFixtureTurned()
    expect(changesFrom(turned, REVIEW)).toEqual([{ phase: pilot, sort: shapeAsOf(turned, turned.nodes[REVIEW], PILOT), differs: {} }])
    expect(changesFrom(turned, REVIEW)[0].sort?.concept).toBe('database')
    expect(changesFrom(twoPlaces(), REVIEW).map(({ phase, differs }) => [phase, differs.position])).toEqual([
      [pilot, ELSEWHERE],
      [scale, SCALE_SAYS],
    ])
    const both = saying([{ from: PILOT, concept: 'database', position: { ...ELSEWHERE } }])
    expect(changesFrom(both, REVIEW)).toEqual([{ phase: pilot, sort: shapeAsOf(both, both.nodes[REVIEW], PILOT), differs: { position: ELSEWHERE } }])
  })

  it('answers none for a shape that says nothing of later phases, a zone, a drawing with no phases and an id that is no shape', () => {
    expect(changesFrom(phasesFixture(), REVIEW)).toEqual([])
    const zone = phasesFixtureMoved()
    zone.nodes[REVIEW].kind = 'zone'
    expect(changesFrom(zone, REVIEW)).toEqual([])
    const none = phasesFixtureMoved()
    delete none.phases
    expect(changesFrom(none, REVIEW)).toEqual([])
    expect(changesFrom(phasesFixtureMoved(), 'n_nobody')).toEqual([])
  })

  it.each(HELD)('throws nothing whatever memory holds: %s', (_name, later) => {
    const doc = saying(later)
    expect(() => changesFrom(doc, REVIEW)).not.toThrow()
  })
})

/** The phases of a drawing before one of them, and after it. */
function around(doc: ArchDocument, phase: ID): { before: ID[]; after: ID[] } {
  const ids = phasesOf(doc).map(({ id }) => id)
  const at = ids.indexOf(phase)
  return { before: ids.slice(0, at), after: ids.slice(at + 1) }
}

/** The entry of a phase that a shape says, as a file holds it. */
const entryOf = (shape: NodeItem, phase: ID): LaterShape | undefined => (shape.later ?? []).map(laterWritten).find((entry) => entry?.from === phase)

describe('taking back what shapes say from a phase on', () => {
  const TAKEN: ReadonlyArray<[name: string, drawing: () => ArchDocument, shapes: ID[], phase: ID]> = [
    ['a place from Pilot on', phasesFixtureMoved, [REVIEW], PILOT],
    ['a database from Pilot on', phasesFixtureTurned, [REVIEW], PILOT],
    ['a place from Scale on', phasesFixtureScaleSays, [REVIEW], SCALE],
    ['the first of two places', twoPlaces, [REVIEW], PILOT],
    ['the second of two places', twoPlaces, [REVIEW], SCALE],
    ['a database from Pilot on, under a move from Scale on', turnedThenMoved, [REVIEW], PILOT],
    ['a move from Scale on, over a database from Pilot on', turnedThenMoved, [REVIEW], SCALE],
    ['a place that Scale brings back to the place of the file', broughtBack, [REVIEW], PILOT],
    ['the places of two shapes', twoShapes, [REVIEW, BUILD], PILOT],
    ['two entries of one phase', () => saying(HELD[2][1]), [REVIEW], PILOT],
  ]

  it.each(TAKEN)('leaves every earlier phase as it was, draws the phase as the one before it, and a later phase keeps what its own entry says: %s', (_name, drawing, shapes, phase) => {
    const doc = drawing()
    const after = produce(doc, takenBackFrom(shapes, phase))
    const { before, after: later } = around(doc, phase)
    expect(after).not.toBe(doc)

    // (i) Every phase before the one named draws every shape as it did.
    for (const earlier of before) for (const id of Object.keys(doc.nodes)) expect(drawn(after, id, earlier)).toEqual(drawn(doc, id, earlier))
    for (const id of shapes) {
      // (ii) As of the phase named the shape is what it is as of the phase before.
      expect(drawn(after, id, phase)).toEqual(drawn(doc, id, before.at(-1)!))
      // (iii) A later phase keeps each thing that its own entry says, and follows the phase before it in what it does not say.
      let just = phase
      for (const next of later) {
        const entry = entryOf(doc.nodes[id], next)
        const [is, was] = [drawn(after, id, next), drawn(after, id, just)]
        expect(is.place).toEqual(entry?.position ?? was.place)
        expect(is.sort).toEqual(entry !== undefined && choiceOf(entry) !== undefined ? drawn(doc, id, next).sort : was.sort)
        just = next
      }
      expect(entryOf(after.nodes[id], phase)).toBeUndefined()
    }
    // (iv) Every other shape and every connector is the same object.
    for (const id of Object.keys(doc.nodes)) if (!shapes.includes(id)) expect(after.nodes[id]).toBe(doc.nodes[id])
    expect(after.edges).toBe(doc.edges)
    // (v) Written and read again it says no repair and is the same text.
    expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
  })

  it('takes the whole entry and holds the shape to what a file is held to: an entry that then says what the shape is already goes with it', () => {
    expect(produce(phasesFixtureMoved(), takenBackFrom([REVIEW], PILOT)).nodes[REVIEW].later).toBeUndefined()
    expect(produce(twoPlaces(), takenBackFrom([REVIEW], PILOT)).nodes[REVIEW].later).toEqual([{ from: SCALE, position: SCALE_SAYS }])
    expect(produce(twoPlaces(), takenBackFrom([REVIEW], SCALE)).nodes[REVIEW].later).toEqual([{ from: PILOT, position: ELSEWHERE }])
    expect(produce(turnedThenMoved(), takenBackFrom([REVIEW], PILOT)).nodes[REVIEW].later).toEqual([{ from: SCALE, position: SCALE_SAYS }])
    expect(produce(broughtBack(), takenBackFrom([REVIEW], PILOT)).nodes[REVIEW].later).toBeUndefined()
    const both = produce(twoShapes(), takenBackFrom([REVIEW, BUILD], PILOT))
    expect([both.nodes[REVIEW].later, both.nodes[BUILD].later]).toEqual([undefined, undefined])
  })

  it('leaves the document the same object for a shape that says nothing from that phase on, a zone, a phase that is not there and an id that is no shape', () => {
    const moved = phasesFixtureMoved()
    expect(produce(moved, takenBackFrom([REVIEW], SCALE))).toBe(moved)
    expect(produce(moved, takenBackFrom([REVIEW], TODAY))).toBe(moved)
    expect(produce(moved, takenBackFrom([BUILD], PILOT))).toBe(moved)
    expect(produce(moved, takenBackFrom(['n_nobody'], PILOT))).toBe(moved)
    expect(produce(moved, takenBackFrom([], PILOT))).toBe(moved)
    const zone = phasesFixtureMoved()
    zone.nodes[REVIEW].kind = 'zone'
    expect(produce(zone, takenBackFrom([REVIEW], PILOT))).toBe(zone)
    const noPhase = saying(HELD[3][1])
    expect(produce(noPhase, takenBackFrom([REVIEW], NO_PHASE))).toBe(noPhase)
    const text = saying(HELD[0][1])
    expect(produce(text, takenBackFrom([REVIEW], PILOT))).toBe(text)
  })
})

/** "Review" comes in with "Pilot" and moves from "Scale" on. */
const comesInThenMoves = (): ArchDocument => {
  const doc = phasesFixtureScaleSays()
  doc.nodes[REVIEW].phase = PILOT
  return doc
}
/** "Review" stands elsewhere from "Pilot" on, and a connector of it is bent by hand. */
const movedAndBent = (): ArchDocument => {
  const doc = phasesFixtureMoved()
  const connector = Object.values(doc.edges).find(({ source, target }) => [source.nodeId, target.nodeId].includes(REVIEW))!
  connector.waypoints = [{ x: 60, z: 300 }]
  return doc
}
/** Every field of a shape but what it says of later phases. */
const plain = ({ later: _later, ...fields }: NodeItem): Omit<NodeItem, 'later'> => fields

describe('making shapes the same in every phase', () => {
  const SAME: ReadonlyArray<[name: string, drawing: () => ArchDocument, shapes: ID[]]> = [
    ['a place from Pilot on', phasesFixtureMoved, [REVIEW]],
    ['a database from Pilot on', phasesFixtureTurned, [REVIEW]],
    ['a place from Pilot on and another from Scale on', twoPlaces, [REVIEW]],
    ['a database from Pilot on and a move from Scale on', turnedThenMoved, [REVIEW]],
    ['a shape that comes in with Pilot and moves from Scale on', comesInThenMoves, [REVIEW]],
    ['the places of two shapes', twoShapes, [REVIEW, BUILD]],
    ['a place from Pilot on, beside a connector bent by hand', movedAndBent, [REVIEW]],
  ]
  /** Each phase that can be handed over, and none. */
  const HANDED: ReadonlyArray<ID | null> = [null, TODAY, PILOT, SCALE]

  it.each(SAME.flatMap(([name, drawing, shapes]) => HANDED.map((phase) => [name, phase ?? 'no phase', drawing, shapes, phase] as const)))(
    'draws each shape in every phase as the phase handed over drew it, and writes nothing else: %s, handed %s',
    (_name, _handed, drawing, shapes, phase) => {
      const doc = drawing()
      const after = produce(doc, sameInEveryPhase(shapes, phase))
      expect(after).not.toBe(doc)
      for (const id of shapes) {
        const was = plain(shapeAsOf(doc, doc.nodes[id], phase))
        // (i) As of every phase, and of none, the shape is field by field what the phase handed over drew.
        for (const every of HANDED) expect(plain(shapeAsOf(after, after.nodes[id], every))).toEqual(was)
        // (ii) It says nothing of later phases.
        expect(after.nodes[id]).not.toHaveProperty('later')
        // (iii) The phase it comes in with and the phase it is gone from are as they were.
        expect([after.nodes[id].phase, after.nodes[id].until]).toEqual([doc.nodes[id].phase, doc.nodes[id].until])
      }
      // (iv) Every other shape and every connector is the same object.
      for (const id of Object.keys(doc.nodes)) if (!shapes.includes(id)) expect(after.nodes[id]).toBe(doc.nodes[id])
      expect(after.edges).toBe(doc.edges)
      // (v) Written and read again it says no repair and is the same text.
      expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
    },
  )

  it('with no phase and with the first phase the shape of the file stays and what it says of later phases goes', () => {
    for (const phase of [null, TODAY]) {
      const doc = turnedThenMoved()
      expect(produce(doc, sameInEveryPhase([REVIEW], phase)).nodes[REVIEW]).toEqual(plain(doc.nodes[REVIEW]))
    }
  })

  it('makes the shape of the file what the phase handed over draws: its sort and its place', () => {
    expect(produce(phasesFixtureMoved(), sameInEveryPhase([REVIEW], PILOT)).nodes[REVIEW].position).toEqual(ELSEWHERE)
    expect(produce(phasesFixtureTurned(), sameInEveryPhase([REVIEW], SCALE)).nodes[REVIEW].concept).toBe('database')
    expect(produce(twoPlaces(), sameInEveryPhase([REVIEW], PILOT)).nodes[REVIEW].position).toEqual(ELSEWHERE)
    const last = produce(turnedThenMoved(), sameInEveryPhase([REVIEW], SCALE)).nodes[REVIEW]
    expect([last.concept, last.position]).toEqual(['database', SCALE_SAYS])
    expect(produce(turnedThenMoved(), sameInEveryPhase([REVIEW], PILOT)).nodes[REVIEW].position).toEqual(phasesFixture().nodes[REVIEW].position)
  })

  it('leaves the bend points of the file as a move of that one shape made with the first phase shown leaves them', () => {
    const doc = movedAndBent()
    const { x, z } = doc.nodes[REVIEW].position
    const moved = produce(doc, dragged([REVIEW], [], { x: ELSEWHERE.x - x, z: ELSEWHERE.z - z }))
    const same = produce(doc, sameInEveryPhase([REVIEW], PILOT))
    expect(same.nodes[REVIEW].position).toEqual(moved.nodes[REVIEW].position)
    expect([same.edges, moved.edges]).toEqual([doc.edges, doc.edges])
    expect(same.edges).toBe(moved.edges)
  })

  it('leaves the document the same object for a shape that says nothing of later phases, a zone, an id that is no shape and a phase that is not there', () => {
    const plainOne = phasesFixture()
    for (const phase of HANDED) expect(produce(plainOne, sameInEveryPhase([REVIEW, BUILD], phase))).toBe(plainOne)
    const moved = phasesFixtureMoved()
    for (const phase of HANDED) {
      expect(produce(moved, sameInEveryPhase([BUILD], phase))).toBe(moved)
      expect(produce(moved, sameInEveryPhase(['n_nobody'], phase))).toBe(moved)
      expect(produce(moved, sameInEveryPhase([], phase))).toBe(moved)
    }
    expect(produce(moved, sameInEveryPhase([REVIEW], NO_PHASE))).toBe(moved)
    const zone = phasesFixtureMoved()
    zone.nodes[REVIEW].kind = 'zone'
    for (const phase of HANDED) expect(produce(zone, sameInEveryPhase([REVIEW], phase))).toBe(zone)
  })

  it.each(HELD)('throws nothing whatever memory holds, and what is held goes: %s', (_name, later) => {
    for (const phase of HANDED) {
      const doc = saying(later)
      let after = doc
      expect(() => (after = produce(doc, sameInEveryPhase([REVIEW], phase)))).not.toThrow()
      expect(after.nodes[REVIEW]).not.toHaveProperty('later')
      expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
    }
  })
})
