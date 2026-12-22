import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { changesFrom, takenBackFrom } from './laterSaid'
import { shapeAsOf } from './phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from './phasesFixture'
import type { ArchDocument, LaterShape } from './types'

/*
 * What the options of a shape are told where its file says a size from a later phase on. The drawing is the
 * fixture of three phases; the shape is one that the first phase draws.
 */

const [, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = FIXTURE_TURNED.shape
const OTHER_SORT = { concept: FIXTURE_TURNED.later[0].concept }
const OWN = phasesFixture().nodes[SHAPE].size
const WIDE = OWN.width + 40

/** The fixture in which the shape says this under `later`. */
function saying(later: LaterShape[]): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[SHAPE] = { ...doc.nodes[SHAPE], later }
  return doc
}

describe('what a shape changes from a phase on, where a size is said', () => {
  const said = (doc: ArchDocument) => changesFrom(doc, SHAPE).map(({ phase, sort, differs }) => ({ phase: phase.id, sort: sort?.concept, differs }))

  it('answers a size alone, beside a place and beside a change of sort', () => {
    expect(said(saying([{ from: SECOND, size: { width: WIDE } }]))).toEqual([{ phase: SECOND, sort: undefined, differs: { size: { width: WIDE } } }])
    expect(said(saying([{ from: SECOND, position: { x: 5, z: 7 }, size: { height: 9 } }]))).toEqual([{ phase: SECOND, sort: undefined, differs: { position: { x: 5, z: 7 }, size: { height: 9 } } }])
    expect(said(saying([{ from: SECOND, ...OTHER_SORT, size: { width: WIDE } }]))).toEqual([{ phase: SECOND, sort: OTHER_SORT.concept, differs: { size: { width: WIDE } } }])
  })

  it('answers no size for a change of sort alone into a sort of another size', () => {
    expect(said(phasesFixtureTurned())).toEqual([{ phase: SECOND, sort: OTHER_SORT.concept, differs: {} }])
  })

  it('taken back, the shape is drawn from that phase on as the phase before draws it, and a later phase keeps its own', () => {
    const doc = produce(
      saying([
        { from: SECOND, size: { width: WIDE } },
        { from: THIRD, size: { height: 9 } },
      ]),
      takenBackFrom([SHAPE], SECOND),
    )
    expect(doc.nodes[SHAPE].later).toEqual([{ from: THIRD, size: { height: 9 } }])
    expect(shapeAsOf(doc, doc.nodes[SHAPE], SECOND).size).toEqual(OWN)
    expect(said(doc).map(({ phase }) => phase)).toEqual([THIRD])
  })
})

