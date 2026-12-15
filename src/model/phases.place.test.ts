import { describe, expect, it } from 'vitest'
import { renderSvg } from '../export/svg'
import { layCopies } from './copy'
import { anotherSortFrom, docAsOf, placeSaidFrom, saysLaterPlace, shapeAsOf } from './phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from './phasesFixture'
import type { ArchDocument, LaterShape, NodeItem, Vec2 } from './types'

/*
 * A shape that stands in another place from a later phase on, as of each phase. The drawing: "Review", a shape
 * of "Today", stands one step south of its row from "Pilot" on (`phasesFixtureMoved`).
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_MOVED.shape
const SOUTH: Vec2 = FIXTURE_MOVED.later[0].position
const EAST: Vec2 = { x: SOUTH.x + 240, z: SOUTH.z }

/** The drawing with these entries on "Review". */
function reviewSaying(...later: LaterShape[]): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[REVIEW].later = later.map((entry) => ({ ...entry }))
  return doc
}
const asOf = (doc: ArchDocument, phase: string): NodeItem => shapeAsOf(doc, doc.nodes[REVIEW], phase)

describe('a shape that stands in another place from a later phase on, as of a phase', () => {
  it('is the shape itself before that phase, and from that phase on a copy that stands at the place of the entry and is the same in all else', () => {
    const doc = phasesFixtureMoved()
    const review = doc.nodes[REVIEW]
    expect(asOf(doc, TODAY)).toBe(review)
    expect(shapeAsOf(doc, review, null)).toBe(review)
    expect(asOf(doc, PILOT)).toEqual({ ...review, position: SOUTH })
    expect(asOf(doc, PILOT)).not.toBe(review)
  })

  it('is the same object asked again, and in a phase after it that says no place of its own', () => {
    const doc = phasesFixtureMoved()
    expect(asOf(doc, PILOT)).toBe(asOf(doc, PILOT))
    expect(asOf(doc, SCALE)).toBe(asOf(doc, PILOT))
  })

  it('stands in each phase where the last entry up to it says: two phases that say two places answer two shapes', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, position: EAST })
    expect(asOf(doc, PILOT).position).toEqual(SOUTH)
    expect(asOf(doc, SCALE).position).toEqual(EAST)
    expect(asOf(doc, PILOT)).toBe(asOf(doc, PILOT))
    expect(asOf(doc, SCALE)).not.toBe(asOf(doc, PILOT))
  })

  it('is another shape at another place where one entry says both, and the shape itself where the entry says the place it has', () => {
    const both = reviewSaying({ from: PILOT, concept: 'database', position: SOUTH })
    const sort = reviewSaying({ from: PILOT, concept: 'database' })
    expect(asOf(both, PILOT)).toEqual({ ...asOf(sort, PILOT), later: both.nodes[REVIEW].later, position: SOUTH })
    const here = phasesFixture()
    here.nodes[REVIEW].later = [{ from: PILOT, position: { ...here.nodes[REVIEW].position } }]
    expect(asOf(here, PILOT)).toBe(here.nodes[REVIEW])
  })

  it('never writes the shape it is handed', () => {
    const doc = phasesFixtureMoved()
    const review = doc.nodes[REVIEW]
    const frozen: NodeItem = Object.freeze({ ...review, position: Object.freeze({ ...review.position }), later: Object.freeze(review.later!.map((entry) => Object.freeze(entry))) as unknown as LaterShape[] })
    expect(shapeAsOf(doc, frozen, PILOT).position).toEqual(SOUTH)
    expect(frozen.position).toEqual(review.position)
  })

  it('answers a whole shape and throws nothing whatever memory holds under later', () => {
    const inherited = Object.create({ from: PILOT, position: SOUTH }) as LaterShape
    const held: unknown[] = [
      'a text',
      [[PILOT]],
      null,
      [null, 7, 'a text', [], inherited],
      [{ from: PILOT, position: { x: 'one', z: 'two' } }],
      [{ from: PILOT, position: { x: Number.NaN, z: 0 } }],
      [{ from: PILOT, position: { x: Number.POSITIVE_INFINITY, z: 0 } }],
      [{ from: PILOT, position: 'south' }],
      [{ from: PILOT, position: Object.create(SOUTH) }],
      [{ from: 7, position: SOUTH }],
      [{ from: 'p_none', position: SOUTH }],
      [{ from: PILOT, position: { x: 1e300, z: -1e300 } }],
      [{ from: PILOT, concept: 'no-such-shape', kind: 7, position: SOUTH }],
    ]
    for (const later of held) {
      const doc = phasesFixture()
      const review = doc.nodes[REVIEW]
      ;(review as { later?: unknown }).later = later
      for (const phase of [TODAY, PILOT, SCALE]) {
        const drawn = shapeAsOf(doc, review, phase)
        expect(Number.isFinite(drawn.position.x) && Number.isFinite(drawn.position.z), JSON.stringify(later)).toBe(true)
        expect({ ...drawn, position: review.position }).toEqual(review)
        expect(docAsOf(doc, phase).nodes[REVIEW].position).toEqual(drawn.position)
      }
    }
  })

  it('is drawn so in the document as of the phase, and in its SVG with the ends of its connectors: as of Today one text, as of Pilot the text of the drawing in which it stands there', () => {
    const [plain, moved] = [phasesFixture(), phasesFixtureMoved()]
    const svg = (doc: ArchDocument, phase: string): string => renderSvg(docAsOf(doc, phase)).svg
    expect(docAsOf(moved, PILOT).nodes[REVIEW].position).toEqual(SOUTH)
    expect(svg(moved, TODAY)).toBe(svg(plain, TODAY))
    expect(svg(moved, PILOT)).not.toBe(svg(plain, PILOT))
    const standsThere = phasesFixture()
    standsThere.nodes[REVIEW].position = { ...SOUTH }
    expect(svg(moved, PILOT)).toBe(svg(standsThere, PILOT))
    // Its bent connector that comes in with Scale is drawn on the route that is worked out from where it stands.
    delete standsThere.edges.e_review_deploy_pipeline.waypoints
    expect(svg(moved, SCALE)).toBe(svg(standsThere, SCALE))
  })
})

describe('a shape in memory of which two entries of one phase say different things', () => {
  it('is settled with the two as one entry, key by key, and what the first says stands', () => {
    const doc = reviewSaying({ from: SCALE, position: SOUTH }, { from: SCALE, concept: 'database', position: EAST })
    const { nodeIds } = layCopies(doc, doc, { nodes: [doc.nodes[REVIEW]], edges: [] }, { fallbackLayerId: doc.groundLayerId, inHand: null, id: (prefix) => `${prefix}_copy` })
    expect(doc.nodes[nodeIds[0]].later).toEqual([{ from: SCALE, concept: 'database', position: SOUTH }])
  })
})

describe('from which phase on a shape is drawn otherwise than the file has it', () => {
  it('is drawn at a place that an entry says from the first phase whose entry says one, up to the phase shown: not before it, and not with no phase', () => {
    const doc = phasesFixtureMoved()
    const review = doc.nodes[REVIEW]
    expect(placeSaidFrom(doc, review, null)).toBeUndefined()
    expect(placeSaidFrom(doc, review, TODAY)).toBeUndefined()
    expect(placeSaidFrom(doc, review, 'p_none')).toBeUndefined()
    expect(placeSaidFrom(doc, review, PILOT)?.id).toBe(PILOT)
    expect(placeSaidFrom(doc, review, SCALE)?.id).toBe(PILOT)
    expect(placeSaidFrom(doc, doc.nodes.n_build, SCALE)).toBeUndefined()
  })

  it('is drawn at a place that an entry says where a later entry says the very place of the file', () => {
    const doc = reviewSaying({ from: PILOT, position: SOUTH })
    doc.nodes[REVIEW].later!.push({ from: SCALE, position: { ...doc.nodes[REVIEW].position } })
    expect(asOf(doc, SCALE).position).toEqual(doc.nodes[REVIEW].position)
    expect(placeSaidFrom(doc, doc.nodes[REVIEW], SCALE)?.id).toBe(PILOT)
  })

  it('is another sort from the first phase that makes it another outline or ready-made shape, and never for a place alone', () => {
    const moved = phasesFixtureMoved()
    for (const phase of [null, TODAY, PILOT, SCALE]) expect(anotherSortFrom(moved, moved.nodes[REVIEW], phase)).toBeUndefined()
    const both = reviewSaying({ from: PILOT, position: SOUTH }, { from: SCALE, concept: 'database' })
    expect(anotherSortFrom(both, both.nodes[REVIEW], PILOT)).toBeUndefined()
    expect(anotherSortFrom(both, both.nodes[REVIEW], SCALE)?.id).toBe(SCALE)
    expect(placeSaidFrom(both, both.nodes[REVIEW], SCALE)?.id).toBe(PILOT)
  })

  it('says a place from a later phase on whichever phase is shown, and none where its entries say a change of shape alone', () => {
    const moved = phasesFixtureMoved()
    expect(saysLaterPlace(moved.nodes[REVIEW])).toBe(true)
    expect(saysLaterPlace(moved.nodes.n_build)).toBe(false)
    expect(saysLaterPlace(reviewSaying({ from: PILOT, concept: 'database' }).nodes[REVIEW])).toBe(false)
    expect(saysLaterPlace({ ...moved.nodes[REVIEW], later: 'a text' as unknown as LaterShape[] })).toBe(false)
  })
})
