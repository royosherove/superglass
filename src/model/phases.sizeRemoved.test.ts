import { describe, expect, it } from 'vitest'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { docAsOf, layRemoval, newsOf, planRemovePhase } from './phases'
import type { MergeInto } from './phases'
import { FIXTURE_PHASES, phasesFixture } from './phasesFixture'
import type { ArchDocument, ID, LaterShape, Size3 } from './types'

/*
 * A shape that has another size from a later phase on: what the news of each phase says of it, and what the
 * plan of a removal says becomes of that size, held against what the removal then draws. "Build" starts 160
 * wide and 110 deep in the drawing in three phases.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const BUILD = 'n_build'
const REVIEW = 'n_review'
const [WIDE, WIDER, DEEP] = [222, 300, 190]
const BUILD_SAID = { id: BUILD, diagram: null, name: 'Build' }

/** The drawing with these entries on a shape, "Build" where none is named. */
function saying(later: LaterShape[], shape: ID = BUILD): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[shape].later = later.map((entry) => ({ ...entry }))
  return doc
}

const sizeOf = (doc: ArchDocument, phase: ID): Size3 => docAsOf(doc, phase).nodes[BUILD].size
const resizedIn = (doc: ArchDocument): unknown => [TODAY, PILOT, SCALE].map((phase) => newsOf(doc, phase).resized)

describe('the news of a phase, of a shape that has another size from it on', () => {
  it('lists the shape in the phase from which on the size counts, and in no other', () => {
    expect(resizedIn(saying([{ from: PILOT, size: { width: WIDE } }]))).toEqual([[], [BUILD_SAID], []])
    expect(resizedIn(saying([{ from: SCALE, size: { depth: DEEP } }]))).toEqual([[], [], [BUILD_SAID]])
  })

  it('lists it in every phase that draws it in another size than the phase before, a size that goes back too', () => {
    expect(resizedIn(saying([{ from: PILOT, size: { width: WIDE } }, { from: SCALE, size: { width: 160 } }]))).toEqual([[], [BUILD_SAID], [BUILD_SAID]])
  })

  it('lists no shape that only stands elsewhere and none of a plain drawing', () => {
    expect(resizedIn(saying([{ from: PILOT, position: { x: 0, z: 480 } }]))).toEqual([[], [], []])
    expect(resizedIn(phasesFixture())).toEqual([[], [], []])
  })

  it('says of a shape that changes shape whether it has a size that its new sort does not make, and lists it once', () => {
    const plain = newsOf(saying([{ from: PILOT, concept: 'database' }], REVIEW), PILOT)
    expect(plain.reshaped.map(({ name, resized }) => [name, resized])).toEqual([['Review', undefined]])
    expect(plain.reshaped[0]).not.toHaveProperty('resized')
    const sized = newsOf(saying([{ from: PILOT, concept: 'database', size: { width: WIDE } }], REVIEW), PILOT)
    expect(sized.reshaped.map(({ name, resized }) => [name, resized])).toEqual([['Review', true]])
    expect([plain.resized, sized.resized]).toEqual([[], []])
  })
})

/** What the plan says of the sizes, then the removal done: the names of the shapes that lose one, and of those whose size follows. */
function removed(doc: ArchDocument, id: ID, into?: MergeInto): { gone: string[]; follow: string[] } {
  const plan = planRemovePhase(doc, id, into)
  if (!plan.ok) throw new Error(plan.why)
  layRemoval(doc, plan)
  return { gone: plan.sizesGone.map((shape) => shape.name), follow: plan.sizesFollow.map((shape) => shape.name) }
}
const FOLLOWS = { gone: [], follow: ['Build'] }
const GONE = { gone: ['Build'], follow: [] }

describe('a phase that is removed, where a shape has another size from a later phase on', () => {
  it.each([undefined, 'after'] as const)('a phase in the middle (way: %s): its size counts from the phase after, which is drawn as it was, and none is lost', (into) => {
    const doc = saying([{ from: PILOT, size: { width: WIDE } }])
    expect(removed(doc, PILOT, into)).toEqual(FOLLOWS)
    expect(doc.nodes[BUILD].later).toEqual([{ from: SCALE, size: { width: WIDE } }])
    expect([sizeOf(doc, TODAY).width, sizeOf(doc, SCALE).width]).toEqual([160, WIDE])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('merged into the phase before: the size counts from that phase on, here the first, so the shape starts with it', () => {
    const doc = saying([{ from: PILOT, size: { width: WIDE } }])
    expect(removed(doc, PILOT, 'before')).toEqual(FOLLOWS)
    expect(doc.nodes[BUILD].later).toBeUndefined()
    expect([sizeOf(doc, TODAY).width, sizeOf(doc, SCALE).width]).toEqual([WIDE, WIDE])
  })

  it('the last phase merged into the one before: its size counts from that phase on', () => {
    const doc = saying([{ from: SCALE, size: { width: WIDE } }])
    expect(removed(doc, SCALE, 'before')).toEqual(FOLLOWS)
    expect([sizeOf(doc, TODAY).width, sizeOf(doc, PILOT).width]).toEqual([160, WIDE])
  })

  it('where the phase that takes it says another measure: both stay in one entry and none is lost', () => {
    const doc = saying([{ from: PILOT, size: { width: WIDE } }, { from: SCALE, size: { depth: DEEP } }])
    expect(removed(doc, PILOT, 'after')).toEqual(FOLLOWS)
    expect(doc.nodes[BUILD].later).toEqual([{ from: SCALE, size: { width: WIDE, depth: DEEP } }])
  })

  it.each([
    ['merged into the phase after, which says the same measure: that one stands', PILOT, 'after', SCALE, WIDER],
    ['merged into the phase before, which says the same measure: the removed one stands', SCALE, 'before', PILOT, WIDER],
  ] as const)('%s, and the other is counted as lost, the shape once', (_name, id, into, stays, width) => {
    const doc = saying([{ from: PILOT, size: { width: id === PILOT ? WIDE : WIDER - 50 } }, { from: SCALE, size: { width: WIDER } }])
    expect(removed(doc, id, into)).toEqual(GONE)
    expect(doc.nodes[BUILD].later).toEqual([{ from: stays, size: { width } }])
  })

  it('without a way: the size of the last phase is drawn in no phase and is counted as lost', () => {
    const doc = saying([{ from: SCALE, size: { width: WIDE } }])
    expect(removed(doc, SCALE)).toEqual(GONE)
    expect(doc.nodes[BUILD].later).toBeUndefined()
    expect([sizeOf(doc, TODAY).width, sizeOf(doc, PILOT).width]).toEqual([160, 160])
  })

  it('says nothing of a size where no shape says one, and nothing of a size of another phase that stays', () => {
    for (const [id, into] of [[SCALE, undefined], [PILOT, 'before'], [TODAY, 'after']] as const) expect(removed(phasesFixture(), id, into)).toEqual({ gone: [], follow: [] })
    expect(removed(saying([{ from: SCALE, size: { width: WIDE } }]), PILOT, 'before')).toEqual({ gone: [], follow: [] })
  })
})
