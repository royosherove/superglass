import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, LaterShape } from '../../model/types'

/** The three phases of the market garden, in their order. */
export const SEASONS = { spring: 'p_spring', summer: 'p_summer', autumn: 'p_autumn' } as const

/** What the beds say in `gardenMoved`: elsewhere and larger from summer on, elsewhere again from autumn on. */
export const BEDS_LATER: LaterShape[] = [
  { from: SEASONS.summer, position: { x: 2000, z: 1200 }, size: { width: 1200, depth: 600 } },
  { from: SEASONS.autumn, position: { x: 0, z: 1200 } },
]

/**
 * A market garden in three phases, for the rows of a zone by phase. Grid 20. The zone `n_beds` (600 by 400
 * round 0,0) holds `n_sowing`; `n_packing` stands beside it, at 900,0. No shape says anything of a later phase.
 */
export function garden(): ArchDocument {
  const doc = createDocument('Market garden')
  doc.id = 'd_garden'
  doc.layers[0].id = 'l_ground'
  doc.groundLayerId = 'l_ground'
  doc.phases = [
    { id: SEASONS.spring, name: 'Spring' },
    { id: SEASONS.summer, name: 'Summer' },
    { id: SEASONS.autumn, name: 'Autumn' },
  ]
  doc.nodes.n_beds = createNode({ id: 'n_beds', layerId: 'l_ground', kind: 'zone', x: 0, z: 0, label: 'Beds', size: { width: 600, depth: 400 } })
  doc.nodes.n_sowing = createNode({ id: 'n_sowing', layerId: 'l_ground', x: -140, z: 0, label: 'Sowing' })
  doc.nodes.n_packing = createNode({ id: 'n_packing', layerId: 'l_ground', x: 900, z: 0, label: 'Packing' })
  return doc
}

/** `garden` with what the beds say of later phases: `BEDS_LATER` where nothing else is handed. */
export function gardenMoved(later: unknown = structuredClone(BEDS_LATER)): ArchDocument {
  const doc = garden()
  // Whatever memory may hold there: the rows hand what no reader of a file would let in.
  doc.nodes.n_beds.later = later as LaterShape[]
  return doc
}
