import { createNode } from '../defaults'
import { goneBy } from '../goneByPhase'
import { phasesOf, ranksOf, shapeAsOf, thereAsOf } from '../phases'
import { FIXTURE_PHASES, phasesFixture } from '../phasesFixture'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../types'

/*
 * A zone under a later phase, for the tests of every door that moves or sizes one. The drawing: "Today", "Pilot"
 * and "Scale" of the fixture of phases, and south of its line a yard (a zone): a crate, a drum and a skip of
 * "Today" stand in it, the skip is gone by "Scale", a pallet comes in with "Pilot" and a crane with "Scale".
 */

export const YARD = 'n_yard'
export const [CRATE, DRUM, SKIP, PALLET, CRANE] = ['n_crate', 'n_drum', 'n_skip', 'n_pallet', 'n_crane']
/** The yard and all that stands in it. */
export const IN_THE_YARD: readonly ID[] = [YARD, CRATE, DRUM, SKIP, PALLET, CRANE]
/** What "Today" draws of it. */
export const YARD_TODAY: readonly ID[] = [YARD, CRATE, DRUM, SKIP]
export const YARD_AT: Vec2 = { x: 0, z: 1200 }

export function yardFixture(): ArchDocument {
  const doc = phasesFixture()
  const layerId = doc.nodes.n_review.layerId
  const box = (id: ID, x: number, z: number, marks: Partial<NodeItem> = {}): void => {
    doc.nodes[id] = { ...createNode({ id, kind: 'box', layerId, x, z }), ...marks }
  }
  doc.nodes[YARD] = { ...createNode({ id: YARD, kind: 'zone', layerId, ...YARD_AT }), size: { width: 900, depth: 500, height: 4 } }
  box(CRATE, -300, 1100)
  box(DRUM, -100, 1300)
  box(SKIP, 300, 1100, { until: FIXTURE_PHASES.scale })
  box(PALLET, 100, 1100, { phase: FIXTURE_PHASES.pilot })
  box(CRANE, 300, 1300, { phase: FIXTURE_PHASES.scale })
  return doc
}

const said = (value: unknown): string => JSON.stringify(value)

/**
 * What does not hold of a move of the yard by a distance that was made with a later phase in hand, each in a
 * sentence; none where all holds: every earlier phase draws the yard and what it draws in it where and as large
 * as it did; the phase in hand draws the yard and each shape that it has not gone that distance further; a
 * shape that the phase has gone, and every shape outside the yard, is written as it was.
 */
export function yardCarriedBreaks(was: ArchDocument, now: ArchDocument, phase: ID, by: Vec2): string[] {
  const breaks: string[] = []
  const phases = phasesOf(was).map(({ id }) => id)
  const drawn = (doc: ArchDocument, id: ID, as: ID): Pick<NodeItem, 'position' | 'size'> => {
    const { position, size } = shapeAsOf(doc, doc.nodes[id], as)
    return { position, size }
  }
  const ranks = ranksOf(phasesOf(was))
  for (const earlier of phases.slice(0, phases.indexOf(phase))) {
    const there = IN_THE_YARD.filter((id) => thereAsOf(was.nodes[id], ranks.get(earlier) ?? 0, ranks))
    for (const id of there) if (said(drawn(now, id, earlier)) !== said(drawn(was, id, earlier))) breaks.push(`${earlier} draws ${id} otherwise`)
  }
  const gone = goneBy(was, phase)
  for (const id of Object.keys(was.nodes)) {
    if (!IN_THE_YARD.includes(id) || gone.has(id)) {
      if (said(now.nodes[id]) !== said(was.nodes[id])) breaks.push(`${id} is written otherwise`)
      continue
    }
    const from = drawn(was, id, phase)
    const to = { position: { x: from.position.x + by.x, z: from.position.z + by.z }, size: from.size }
    if (said(drawn(now, id, phase)) !== said(to)) breaks.push(`${phase} draws ${id} at ${said(drawn(now, id, phase).position)}`)
  }
  return breaks
}
