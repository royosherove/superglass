import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { changesFrom, sameInEveryPhase, takenBackFrom } from './laterSaid'
import { shapeAsOf } from './phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture } from './phasesFixture'
import type { ArchDocument, LaterShape, NodeItem } from './types'

/*
 * What the options of a shape are told where the shape bears another name from a later phase on, and the two
 * recipes that take it back. The drawing has three phases; the shape is one that the first phase draws.
 */

const [, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = FIXTURE_TURNED.shape
const OTHER_SORT = { concept: FIXTURE_TURNED.later[0].concept }
const OWN = phasesFixture().nodes[SHAPE].label
const NEW = 'Looked over twice'
const NEWER = 'Looked over by four'

/** The fixture in which the shape says this under `later`. */
function saying(later: LaterShape[], over: Partial<NodeItem> = {}): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[SHAPE] = { ...doc.nodes[SHAPE], ...over, later }
  return doc
}

const said = (doc: ArchDocument) => changesFrom(doc, SHAPE).map(({ phase, sort, differs }) => ({ phase: phase.id, sort: sort?.concept, differs }))

describe('what a shape changes from a phase on, where a name is said', () => {
  it('answers a name alone, beside a place, beside a size and beside a change of sort', () => {
    expect(said(saying([{ from: SECOND, label: NEW }]))).toEqual([{ phase: SECOND, sort: undefined, differs: { label: NEW } }])
    expect(said(saying([{ from: SECOND, position: { x: 5, z: 7 }, label: NEW }]))).toEqual([{ phase: SECOND, sort: undefined, differs: { position: { x: 5, z: 7 }, label: NEW } }])
    expect(said(saying([{ from: SECOND, label: NEW, size: { height: 9 } }]))).toEqual([{ phase: SECOND, sort: undefined, differs: { label: NEW, size: { height: 9 } } }])
    expect(said(saying([{ from: SECOND, ...OTHER_SORT, label: NEW }]))).toEqual([{ phase: SECOND, sort: OTHER_SORT.concept, differs: { label: NEW } }])
  })

  it('answers no name for a change of sort alone, also where the new sort gives the shape its own name', () => {
    const shape = phasesFixture().nodes[SHAPE]
    const bySort = createNode({ kind: shape.kind, concept: shape.concept, layerId: shape.layerId }).label
    const doc = saying([{ from: SECOND, ...OTHER_SORT }], { label: bySort })
    expect(shapeAsOf(doc, doc.nodes[SHAPE], SECOND).label).not.toBe(bySort)
    expect(said(doc)).toEqual([{ phase: SECOND, sort: OTHER_SORT.concept, differs: {} }])
  })

  it('answers each phase that says another name, and no phase that only keeps one', () => {
    const doc = saying([{ from: THIRD, label: NEWER }])
    expect(said(doc)).toEqual([{ phase: THIRD, sort: undefined, differs: { label: NEWER } }])
  })
})

describe('the two recipes, on a shape that bears another name from a phase on', () => {
  const both = (): ArchDocument =>
    saying([
      { from: SECOND, label: NEW },
      { from: THIRD, label: NEWER },
    ])

  it('taken back, the shape bears from that phase on the name that the phase before draws, and a later phase keeps its own', () => {
    const doc = produce(both(), takenBackFrom([SHAPE], SECOND))
    expect(doc.nodes[SHAPE].later).toEqual([{ from: THIRD, label: NEWER }])
    expect([SECOND, THIRD].map((phase) => shapeAsOf(doc, doc.nodes[SHAPE], phase).label)).toEqual([OWN, NEWER])
  })

  it('taken back in the later phase too where its name is then the name of the phase before', () => {
    const doc = produce(saying([{ from: SECOND, label: NEW }, { from: THIRD, label: OWN }]), takenBackFrom([SHAPE], SECOND))
    expect(doc.nodes[SHAPE].later).toBeUndefined()
  })

  it('made the same in every phase, the shape of the file bears the name that the phase in hand draws', () => {
    const doc = produce(both(), sameInEveryPhase([SHAPE], SECOND))
    expect(doc.nodes[SHAPE]).toEqual({ ...phasesFixture().nodes[SHAPE], label: NEW })
  })
})
