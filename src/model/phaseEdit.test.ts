import { freeze, produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { createNode } from './defaults'
import { contentOf } from './diagrams'
import { editFromPhase } from './phaseEdit'
import { docAsOf, phasesOf, shapeAsOf, thereIn, withShapesAsOf } from './phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from './phasesFixture'
import { choiceOf, LATER_LETS_IN, laterWritten } from './shapeDiffers'
import { countingShapes } from './testing/countingShapes'
import { becoming, dragged, PHASE_EDITS, phasesFixtureScaleSays, SCALE_SAYS } from './testing/phaseEdits'
import type { ArchDocument, ID, LaterShape, NodeItem } from './types'
import { serializeDocument, WORLD } from './validate'

/*
 * An edit made while a later phase is in hand. The drawing: "Today", "Pilot" and "Scale"; "Review" is a shape of
 * "Today", the reviewer agent comes in with "Pilot" and the deploy pipeline with "Scale".
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const LATER_PHASES = [PILOT, SCALE] as const
const REVIEW = 'n_review'
const NOTHING_CAUGHT = { shapes: [], bends: [] }

type Recipe = (draft: ArchDocument) => void

/** How often a step of a drag asks each shape of the file: its walks of them all. */
const WALKS = 8
/** What a step asks beside those walks: the shapes at the ends of the three bent connectors are asked five times for where they stand. */
const BESIDE_THE_WALKS = 5

/** The edit as the store hands it, and the drawing that it was handed. */
function under(file: ArchDocument, phase: ID | null, recipe: Recipe) {
  let handed: ArchDocument | undefined
  const answer = editFromPhase(file, phase, (drawn) => produce((handed = drawn), recipe))
  return { ...answer, handed: handed as ArchDocument }
}

const placed =
  (id: ID, x: number, z: number): Recipe =>
  (draft) => {
    Object.assign(draft.nodes[id].position, { x, z })
  }

/** The shapes of a document that are not the same objects as those of another. */
const otherThan = (doc: ArchDocument, file: ArchDocument): ID[] => Object.keys(doc.nodes).filter((id) => doc.nodes[id] !== file.nodes[id])

/** What `later` lets in of whatever is held: of a shape as it is drawn, or of an entry. */
const letIn = (held: object): object => ({ ...laterWritten({ ...held, from: 'any', concept: undefined, kind: undefined }), from: undefined })

/** What the law holds of a shape as a phase draws it: its sort and each thing that `later` lets in. */
const held = (shape: NodeItem): object => ({ ...letIn(shape), kind: shape.kind, concept: shape.concept })

/** What is drawn of a document as of a phase, on the stage and in an export: of every shape that is there what the law holds, and the bends of every connector that is there. */
function drawing(doc: ArchDocument, phase: ID) {
  const there = thereIn(doc, phase, null)
  const of = (drawn: ArchDocument) => ({
    shapes: Object.fromEntries(there.shapes.map((id) => [id, held(drawn.nodes[id])])),
    bends: Object.fromEntries(there.connectors.map((id) => [id, drawn.edges[id].waypoints])),
  })
  return structuredClone({ onStage: of(withShapesAsOf(doc, phase)), exported: of(docAsOf(doc, phase)) })
}

describe('an edit with no later phase in hand', () => {
  it.each([null, TODAY, 'no such phase'])('is what the edit alone answers with %s in hand: it is handed the file itself and nothing is caught', (phase) => {
    const file = phasesFixtureMoved()
    const { doc, caught, handed } = under(file, phase, placed(REVIEW, 360, 480))
    expect(handed).toBe(file)
    expect(doc).toEqual(produce(file, placed(REVIEW, 360, 480)))
    expect(caught).toEqual(NOTHING_CAUGHT)
  })
})

describe('an edit made while a later phase is in hand', () => {
  it.each([phasesFixtureMoved, phasesFixtureTurned])('runs on the drawing as that phase draws it, shape for shape (%o)', (drawing) => {
    const file = drawing()
    for (const phase of LATER_PHASES) {
      const { handed } = under(file, phase, placed('n_build', 0, 480))
      for (const id of Object.keys(file.nodes)) expect(handed.nodes[id]).toBe(withShapesAsOf(file, phase).nodes[id])
    }
  })

  it('keeps a place given to a shape of an earlier phase to the phase in hand: the place of the file stays and the entry says the new one', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, placed(REVIEW, 360, 480))
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ from: PILOT, position: { x: 360, z: 480 } }] })
    expect(caught).toEqual({ shapes: [{ id: REVIEW, things: ['position'], sort: false }], bends: [] })
    expect(otherThan(doc, file)).toEqual([REVIEW])
    expect({ ...doc, nodes: file.nodes }).toEqual(file)
  })

  it.each(LATER_LETS_IN)('says %s among what was caught where the edit changed it', (thing) => {
    const { caught } = under(phasesFixture(), PILOT, (draft) => {
      const shape = draft.nodes[REVIEW]
      Object.assign(shape, { label: 'Checked' }, { position: { x: 360, z: 480 }, size: { ...shape.size, width: 77 }, style: { ...shape.style, fill: '#101010', stroke: '#202020', textColor: '#303030' } })
    })
    expect(caught.shapes).toEqual([{ id: REVIEW, things: expect.arrayContaining([thing]), sort: false }])
    expect(caught.shapes[0].things).toHaveLength(LATER_LETS_IN.length)
  })

  it.each([
    ['stands in another place', phasesFixtureMoved],
    ['is another shape', phasesFixtureTurned],
  ])('writes only what the edit changed where a shape %s from that phase on: every other shape is the same object', (_, drawing) => {
    const file = drawing()
    const beside = under(file, PILOT, placed('n_build', -360, 480))
    expect(otherThan(beside.doc, file)).toEqual(['n_build'])
    const named = under(file, PILOT, (draft) => {
      draft.nodes[REVIEW].label = 'Checked'
    })
    expect(named.doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ ...file.nodes[REVIEW].later?.[0], label: 'Checked' }] })
    expect(named.caught.shapes).toEqual([{ id: REVIEW, things: ['label'], sort: false }])
    expect(otherThan(named.doc, file)).toEqual([REVIEW])
  })

  it('writes one measure of a size alone, from that phase on, where the phase draws the shape in a size of its own', () => {
    const file = phasesFixtureTurned()
    const asOf = shapeAsOf(file, file.nodes[REVIEW], PILOT)
    expect(asOf.size).not.toEqual(file.nodes[REVIEW].size)
    const { doc } = under(file, PILOT, (draft) => {
      draft.nodes[REVIEW].size.width = 77
    })
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ ...file.nodes[REVIEW].later?.[0], size: { width: 77 } }] })
  })

  it('widens the entry of the phase in hand key by key and hands an entry of a later phase on as the same object', () => {
    const file = phasesFixtureTurned()
    const ofScale: LaterShape = { from: SCALE, position: { ...SCALE_SAYS } }
    file.nodes[REVIEW].later = [...(file.nodes[REVIEW].later ?? []), ofScale]
    const { doc } = under(file, PILOT, placed(REVIEW, 360, 480))
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, concept: 'database', position: { x: 360, z: 480 } }, ofScale])
    expect(doc.nodes[REVIEW].later?.[1]).toBe(file.nodes[REVIEW].later?.[1])
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE).position).toEqual(SCALE_SAYS)
  })

  it('takes the entry away where the edit puts the shape back where the phase before has it', () => {
    const file = phasesFixtureMoved()
    const { x, z } = file.nodes[REVIEW].position
    const { doc, caught } = under(file, PILOT, placed(REVIEW, x, z))
    expect(doc.nodes[REVIEW]).not.toHaveProperty('later')
    expect(doc.nodes[REVIEW].position).toEqual({ x, z })
    expect(caught.shapes).toEqual([{ id: REVIEW, things: ['position'], sort: false }])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('keeps a caught place within the room that a drawing has', () => {
    const { doc } = under(phasesFixture(), PILOT, placed(REVIEW, 5 * WORLD, -5 * WORLD))
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, position: { x: WORLD, z: -WORLD } }])
  })

  it('keeps the place that a later phase says through a drag that passes over that very place', () => {
    const file = phasesFixtureScaleSays()
    const ofScale = file.nodes[REVIEW].later?.[0]
    let doc = file
    for (const [x, z] of [[200, 400], [SCALE_SAYS.x, SCALE_SAYS.z], [40, 700]]) {
      doc = under(doc, PILOT, placed(REVIEW, x, z)).doc
      expect(doc.nodes[REVIEW].later?.at(-1)).toBe(ofScale)
    }
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, position: { x: 40, z: 700 } }, ofScale])
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE).position).toEqual(SCALE_SAYS)
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('an edit that changes nothing answers the file itself', () => {
    const file = phasesFixtureMoved()
    const { x, z } = FIXTURE_MOVED.later[0].position
    expect(under(file, PILOT, placed(REVIEW, x, z)).doc).toBe(file)
    expect(under(file, PILOT, () => undefined).doc).toBe(file)
  })
})

describe('the bends of a connector under a later phase', () => {
  /** The drawing with a bend on the connector from the ticket to Build too. */
  const withTwoBent = (): ArchDocument => {
    const doc = phasesFixture()
    doc.edges.e_ticket_build.waypoints = [{ x: -480, z: 0 }]
    return doc
  }

  it('are not written where an earlier phase draws the connector, as a drag shifts them: the connectors are the same objects and are named', () => {
    const file = withTwoBent()
    const { doc, caught } = under(file, PILOT, dragged(['n_ticket', 'n_build', REVIEW], ['e_ticket_build', 'e_build_review'], { x: 24, z: 240 }))
    expect(doc.edges).toBe(file.edges)
    expect(caught.bends).toEqual(['e_ticket_build', 'e_build_review'])
    expect(caught.shapes.map(({ id }) => id)).toEqual(['n_ticket', 'n_build', REVIEW])
  })

  it('stay where an edit takes them away beside a shape that moved alone', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, (draft) => {
      placed(REVIEW, 360, 480)(draft)
      delete draft.edges.e_build_review.waypoints
    })
    expect(doc.edges.e_build_review).toBe(file.edges.e_build_review)
    expect(caught.bends).toEqual(['e_build_review'])
  })

  it('stay where an edit lays new ones, and what else the edit changed of the connector is written', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, (draft) => {
      draft.edges.e_ticket_build.waypoints = [{ x: 1, z: 2 }]
      draft.edges.e_ticket_build.label = 'by hand'
    })
    expect(doc.edges.e_ticket_build).toEqual({ ...file.edges.e_ticket_build, label: 'by hand' })
    expect(Object.keys(doc.edges.e_ticket_build)).toEqual(Object.keys(file.edges.e_ticket_build))
    expect(caught.bends).toEqual(['e_ticket_build'])
  })

  it('are written for a connector that came in with the phase in hand, and not from the phase after it on', () => {
    const file = phasesFixture()
    const bent: Recipe = (draft) => {
      draft.edges.e_build_reviewer_agent.waypoints = [{ x: -240, z: 60 }]
    }
    const withPilot = under(file, PILOT, bent)
    expect(withPilot.doc).toEqual(produce(file, bent))
    expect(withPilot.caught).toEqual(NOTHING_CAUGHT)
    const withScale = under(file, SCALE, bent)
    expect(withScale.doc).toBe(file)
    expect(withScale.caught.bends).toEqual(['e_build_reviewer_agent'])
  })

  /** In `phasesFixtureMoved` "Review" stands elsewhere from "Pilot" on: the phase draws its bent connectors without their bends. */
  const ASIDE = [
    ['that an earlier phase draws', PILOT, 'e_build_review'],
    ['that comes in with the phase in hand', SCALE, 'e_review_deploy_pipeline'],
  ] as const

  it.each(ASIDE)('stay, under the keys of the file in their order, where the edit names a connector %s and of which an end stands elsewhere', (_which, phase, id) => {
    const file = phasesFixtureMoved()
    const { doc, caught, handed } = under(file, phase, (draft) => {
      draft.edges[id].label = 'by hand'
    })
    expect(handed.edges[id].waypoints).toBeUndefined()
    expect(doc.edges[id]).toEqual({ ...file.edges[id], label: 'by hand' })
    expect(Object.keys(doc.edges[id])).toEqual(Object.keys(file.edges[id]))
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it.each(ASIDE)('stay where the edit lays new ones on a connector %s and of which an end stands elsewhere: the file is the same object and the connector is named', (_which, phase, id) => {
    const file = phasesFixtureMoved()
    const { doc, caught } = under(file, phase, (draft) => {
      draft.edges[id].waypoints = [{ x: 1, z: 2 }]
    })
    expect(doc).toBe(file)
    expect(caught).toEqual({ shapes: [], bends: [id] })
  })

  it('stay where the edit changes something else of the drawing: such a connector is the same object of the file', () => {
    const file = phasesFixtureMoved()
    const { doc } = under(file, SCALE, (draft) => {
      draft.edges.e_ticket_build.label = 'by hand'
    })
    expect(doc.edges.e_ticket_build.label).toBe('by hand')
    for (const id of ['e_build_review', 'e_review_deploy_pipeline']) expect(doc.edges[id]).toBe(file.edges[id])
  })
})

describe('what an edit under a later phase writes for every phase', () => {
  it.each([
    ['a turn', { rotation: 90 }],
    ['a lift', { lift: 40 }],
    ['a layer', { layerId: 'l_other' }],
    ['a lock', { locked: true }],
    ['a group', { groupId: 'g_one' }],
  ] as const)('%s: the shape of the file has it, every phase draws it and nothing is caught', (_, patch) => {
    const file = phasesFixtureMoved()
    const { doc, caught } = under(file, PILOT, (draft) => {
      Object.assign(draft.nodes[REVIEW], patch)
    })
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], ...patch })
    for (const { id } of phasesOf(doc)) expect(shapeAsOf(doc, doc.nodes[REVIEW], id)).toMatchObject(patch)
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it('a colour: the shape of the file has it', () => {
    const file = phasesFixtureMoved()
    const { doc, caught } = under(file, PILOT, (draft) => {
      draft.nodes[REVIEW].style.fill = '#123456'
    })
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], style: { ...file.nodes[REVIEW].style, fill: '#123456' } })
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it('an outline given to a ready-made shape that stays one, which no entry can say: the shape of the file has it', () => {
    const file = phasesFixture()
    const turned: Recipe = (draft) => {
      draft.nodes[REVIEW].kind = 'cylinder'
    }
    const { doc, caught } = under(file, PILOT, turned)
    expect(doc).toEqual(produce(file, turned))
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it.each([
    ['a zone', { kind: 'zone' }],
    ['a picture', { kind: 'image' }],
  ] as const)('a change into %s, which no shape is from a later phase on: the shape of the file is that in every phase, where the edit left it, and nothing is caught', (_, choice) => {
    const file = phasesFixtureMoved()
    const recipe: Recipe = (draft) => {
      becoming([REVIEW], choice)(draft)
      draft.nodes[REVIEW].position.x += 24
    }
    const { doc, caught } = under(file, PILOT, recipe)
    const { x, z } = FIXTURE_MOVED.later[0].position
    expect(doc.nodes[REVIEW]).toMatchObject({ kind: choice.kind, position: { x: x + 24, z }, later: file.nodes[REVIEW].later })
    expect(doc.nodes[REVIEW]).not.toHaveProperty('concept')
    expect(caught).toEqual(NOTHING_CAUGHT)
    const plain = phasesFixture()
    expect(under(plain, PILOT, becoming([REVIEW], choice)).doc).toEqual(produce(plain, becoming([REVIEW], choice)))
  })

  it('a zone of an earlier phase is caught in its place as a shape is, and one that the edit makes another shape is not', () => {
    const file = phasesFixture()
    file.nodes.n_zone = createNode({ id: 'n_zone', kind: 'zone', layerId: file.groundLayerId, x: 0, z: 0 })
    const { doc, caught } = under(file, PILOT, placed('n_zone', 360, 480))
    expect(doc.nodes.n_zone).toEqual({ ...file.nodes.n_zone, later: [{ from: PILOT, position: { x: 360, z: 480 } }] })
    expect(caught).toEqual({ shapes: [{ id: 'n_zone', things: ['position'], sort: false }], bends: [] })
    const boxed: Recipe = (draft) => {
      placed('n_zone', 360, 480)(draft)
      draft.nodes.n_zone.kind = 'box'
    }
    const made = under(file, PILOT, boxed)
    expect(made.doc).toEqual(produce(file, boxed))
    expect(made.caught).toEqual(NOTHING_CAUGHT)
  })

  it.each([
    ['a shape that came in with the phase in hand', 'n_reviewer_agent'],
    ['a shape that comes in with a later phase', 'n_deploy_pipeline'],
  ])('%s: the same text as the edit alone writes', (_, id) => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, placed(id, 360, 480))
    expect(serializeDocument(doc)).toBe(serializeDocument(produce(file, placed(id, 360, 480))))
    expect(doc.nodes[id]).not.toHaveProperty('later')
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it('a shape that the edit makes, a shape that it deletes and the marks of a phase are what the edit left', () => {
    const file = phasesFixture()
    const recipe: Recipe = (draft) => {
      draft.nodes.n_new = createNode({ id: 'n_new', kind: 'box', layerId: draft.groundLayerId, x: 600, z: 600 })
      delete draft.nodes.n_production
      delete draft.edges.e_manual_deploy_production
      delete draft.edges.e_deploy_pipeline_production
      draft.nodes[REVIEW].until = SCALE
      draft.name = 'Renamed'
    }
    const { doc, caught } = under(file, PILOT, recipe)
    expect(serializeDocument(doc)).toBe(serializeDocument(produce(file, recipe)))
    expect(caught).toEqual(NOTHING_CAUGHT)
  })

  it('an entry that the edit writes itself is written as the edit left it', () => {
    const file = phasesFixture()
    const recipe: Recipe = (draft) => {
      draft.nodes[REVIEW].later = [{ from: SCALE, concept: 'database' }]
    }
    const { doc, caught } = under(file, PILOT, recipe)
    expect(doc).toEqual(produce(file, recipe))
    expect(caught).toEqual(NOTHING_CAUGHT)
  })
})

describe('a change of sort made while a later phase is in hand', () => {
  /** A shape without what it says of later phases. */
  const drawn = ({ later: _said, ...shape }: NodeItem): Omit<NodeItem, 'later'> => shape

  it('stands in the entry of that phase alone: the shape of the file differs in what it says of later phases and in nothing else', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, becoming([REVIEW], { concept: 'database' }))
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ from: PILOT, concept: 'database' }] })
    expect(caught).toEqual({ shapes: [{ id: REVIEW, things: [], sort: true }], bends: [] })
    expect(otherThan(doc, file)).toEqual([REVIEW])
  })

  it.each([
    ['a ready-made shape', { concept: 'database' }],
    ['an outline', { kind: 'cylinder' }],
  ] as const)('is drawn as of that phase as the shape that the same change makes of the shape of the file: %s', (_, choice) => {
    const file = phasesFixture()
    const { doc } = under(file, PILOT, becoming([REVIEW], choice))
    expect(doc.nodes[REVIEW].later).toEqual([{ from: PILOT, ...choice }])
    expect(drawn(shapeAsOf(doc, doc.nodes[REVIEW], PILOT))).toEqual(produce(file, becoming([REVIEW], choice)).nodes[REVIEW])
    expect(shapeAsOf(doc, doc.nodes[REVIEW], TODAY)).toBe(doc.nodes[REVIEW])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('takes the place of the change that the entry said, on a shape that is already another shape from that phase on', () => {
    const file = phasesFixtureTurned()
    const { doc, caught } = under(file, PILOT, becoming([REVIEW], { concept: 'queue' }))
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ from: PILOT, concept: 'queue' }] })
    expect(caught.shapes).toEqual([{ id: REVIEW, things: [], sort: true }])
  })

  it('goes out of the entry where the shape becomes the sort that the file has again', () => {
    const file = phasesFixtureTurned()
    const { doc, caught } = under(file, PILOT, becoming([REVIEW], { concept: file.nodes[REVIEW].concept as string }))
    expect(doc.nodes[REVIEW]).toEqual(phasesFixture().nodes[REVIEW])
    expect(doc.nodes[REVIEW]).not.toHaveProperty('later')
    expect(caught.shapes).toEqual([{ id: REVIEW, things: [], sort: true }])
  })

  it('stores beside it only a place that the same edit gave: no size, colour or name that the change worked out', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, PILOT, (draft) => {
      becoming([REVIEW], { concept: 'database' })(draft)
      Object.assign(draft.nodes[REVIEW].position, { x: 360, z: 480 })
    })
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ from: PILOT, concept: 'database', position: { x: 360, z: 480 } }] })
    expect(caught.shapes).toEqual([{ id: REVIEW, things: ['position'], sort: true }])
  })

  it('writes a name that the same edit gave into the entry beside the change of sort, and the shape of the file keeps its name', () => {
    const file = phasesFixture()
    const { doc } = under(file, PILOT, (draft) => {
      becoming([REVIEW], { concept: 'database' })(draft)
      draft.nodes[REVIEW].label = 'Checked'
    })
    expect(doc.nodes[REVIEW]).toEqual({ ...file.nodes[REVIEW], later: [{ from: PILOT, concept: 'database', label: 'Checked' }] })
  })
})

describe('the writer of an edit under a later phase is pure and total', () => {
  it('never writes the document that it is handed', () => {
    const file = freeze(phasesFixtureMoved(), true)
    const text = JSON.stringify(file)
    expect(() => under(file, PILOT, dragged(['n_ticket', 'n_build', REVIEW], ['e_build_review'], { x: 24, z: 240 }))).not.toThrow()
    expect(JSON.stringify(file)).toBe(text)
  })

  it.each([
    ['a number', 5],
    ['a word', 'later'],
    ['a list of what is no entry', [null, 7, 'x', { from: 3 }, { position: { x: 1, z: 1 } }]],
    ['an entry of a phase that is gone and a place that is none', [{ from: 'p_gone', position: { x: 1, z: 1 } }, { from: PILOT, position: 'there' }, { from: SCALE, position: { x: 'far', z: 0 } }]],
  ])('throws nothing where memory holds %s under what a shape says of later phases, and still keeps the place to the phase in hand', (_, memory) => {
    const file = phasesFixture()
    ;(file.nodes[REVIEW] as { later?: unknown }).later = memory
    const { doc, caught } = under(file, PILOT, placed(REVIEW, 360, 480))
    expect(caught.shapes).toEqual([{ id: REVIEW, things: ['position'], sort: false }])
    expect(doc.nodes[REVIEW].position).toEqual(file.nodes[REVIEW].position)
    expect(shapeAsOf(doc, doc.nodes[REVIEW], PILOT).position).toEqual({ x: 360, z: 480 })
  })
})

describe('a shape of a diagram that comes in with a later phase', () => {
  const READ = 'n_reviewer_agent_read'
  /** The diagram inside the reviewer agent opened, with what its first shape says of later phases. */
  function inside(later?: LaterShape[]): ArchDocument {
    const doc = phasesFixture()
    const sub = doc.diagrams![FIXTURE_INSIDE]
    if (later) sub.nodes[READ].later = later
    return { ...doc, ...contentOf(sub), openDiagramId: FIXTURE_INSIDE, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'n_reviewer_agent' }] }
  }

  it.each([PILOT, SCALE])('that says something of "Pilot" keeps an edit in the entry of the phase in hand: %s', (phase) => {
    const file = inside([{ from: PILOT, position: { x: 200, z: 0 } }])
    const { doc, caught } = under(file, phase, placed(READ, 360, 480))
    expect(caught.shapes).toEqual([{ id: READ, things: ['position'], sort: false }])
    expect(doc.nodes[READ]).toEqual({ ...file.nodes[READ], later: [...(phase === PILOT ? [] : (file.nodes[READ].later ?? [])), { from: phase, position: { x: 360, z: 480 } }] })
  })

  it('that says nothing up to the phase in hand is written itself, and an entry of a later phase is the same object', () => {
    for (const later of [undefined, [{ from: SCALE, position: { x: 200, z: 0 } }]]) {
      const file = inside(later)
      const { doc, caught } = under(file, PILOT, placed(READ, 360, 480))
      expect(caught).toEqual(NOTHING_CAUGHT)
      expect(doc.nodes[READ]).toEqual({ ...file.nodes[READ], position: { x: 360, z: 480 } })
      expect(doc.nodes[READ].later?.[0]).toBe(file.nodes[READ].later?.[0])
    }
  })
})

describe('what a step of a drag of one shape costs under a later phase', () => {
  /** The drawing with so many more shapes, of which every tenth says a place from "Pilot" on. */
  function crowd(more: number): ArchDocument {
    const doc = phasesFixture()
    for (let n = 0; n < more; n++) {
      const shape = createNode({ id: `n_more_${n}`, kind: 'box', layerId: doc.groundLayerId, x: n * 10, z: 2400 })
      if (n % 10 === 0) shape.later = [{ from: PILOT, position: { x: n * 10, z: 2880 } }]
      doc.nodes[shape.id] = shape
    }
    return doc
  }

  /** Two steps of a drag of "Review" under "Pilot", with every ask of a shape of the file counted at the second. */
  function steps(more: number) {
    const first = under(crowd(more), PILOT, placed(REVIEW, 200, 400))
    let asks = 0
    const file = { ...first.doc, nodes: countingShapes(first.doc.nodes, (shapes) => (asks += shapes)) }
    const second = under(file, PILOT, placed(REVIEW, 210, 400))
    return { first, second, asks, shapes: Object.keys(first.doc.nodes).length }
  }

  it('works out no other shape: each is drawn by the object that the step before drew it by, and is the same object of the file after it', () => {
    const { first, second } = steps(500)
    const others = Object.keys(first.doc.nodes).filter((id) => id !== REVIEW)
    expect(others.filter((id) => first.handed.nodes[id] !== first.doc.nodes[id])).toHaveLength(50)
    for (const id of others) {
      expect(second.handed.nodes[id]).toBe(first.handed.nodes[id])
      expect(second.doc.nodes[id]).toBe(first.doc.nodes[id])
    }
    expect(second.caught).toEqual({ shapes: [{ id: REVIEW, things: ['position'], sort: false }], bends: [] })
  })

  it('asks each shape of the file the same few times however many there are, and nothing beyond those walks', () => {
    const [few, some, many] = [steps(500), steps(1000), steps(5000)]
    const aShape = (some.asks - few.asks) / (some.shapes - few.shapes)
    expect(aShape).toBe(WALKS)
    expect((many.asks - some.asks) / (many.shapes - some.shapes)).toBe(aShape)
    expect(few.asks - few.shapes * aShape).toBe(BESIDE_THE_WALKS)
    expect(many.asks - many.shapes * aShape).toBe(BESIDE_THE_WALKS)
  })
})

describe.each(PHASE_EDITS)('the law of an edit under a later phase: $name', ({ drawing: made, recipe }) => {
  it.each(LATER_PHASES)('with %s in hand every earlier phase is drawn as it was, the phase in hand as the edit left it, and a later phase keeps its own word', (phase) => {
    const file = made()
    const phases = phasesOf(file).map(({ id }) => id)
    const at = phases.indexOf(phase)
    const before = new Map(phases.map((id) => [id, drawing(file, id)]))
    const ownAfter = (id: ID, upTo: number): LaterShape[] => phases.slice(at + 1, upTo + 1).flatMap((from) => (file.nodes[id]?.later ?? []).filter((entry) => entry.from === from))

    const { doc, caught, handed } = under(file, phase, recipe)
    const edited = produce(handed, recipe)

    for (const earlier of phases.slice(0, at)) expect(drawing(doc, earlier)).toEqual(before.get(earlier))

    const inHand = withShapesAsOf(doc, phase)
    expect(Object.keys(inHand.nodes)).toEqual(Object.keys(edited.nodes))
    for (const shape of Object.values(edited.nodes)) expect(held(inHand.nodes[shape.id])).toEqual(held(shape))
    for (const connector of Object.values(edited.edges)) {
      expect(doc.edges[connector.id].waypoints).toEqual(caught.bends.includes(connector.id) || handed.edges[connector.id] !== file.edges[connector.id] ? file.edges[connector.id].waypoints : connector.waypoints)
    }

    phases.slice(at + 1).forEach((later, steps) => {
      const drawn = withShapesAsOf(doc, later)
      for (const shape of Object.values(drawn.nodes)) {
        const own = ownAfter(shape.id, at + 1 + steps)
        for (const entry of own) expect(doc.nodes[shape.id].later).toContain(entry)
        const was = withShapesAsOf(file, later).nodes[shape.id]
        expect(held(shape)).toEqual({ ...held(inHand.nodes[shape.id]), ...Object.assign({}, ...own.map(letIn)), ...(own.some(choiceOf) ? { kind: was.kind, concept: was.concept } : {}) })
      }
    })

    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })
})
