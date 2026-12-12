import { conceptById } from '../../../model/defaults'
import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { boxed, CAST } from '../cast'
import type { ContainerKey } from '../cast'

/**
 * A system that others build, seen from outside: the parts of it that the bike share uses, in a column inside
 * a frame that is worded as the system itself. A part is a container, grey as the system is one level up. The
 * containers of the bike share that use the parts stand west of the frame, as the cast has them.
 */

/** The one layer of such a diagram, by its key. */
const LAYER = 'outside'

/** West to east (x): the containers of the bike share, the lane where a line turns, the parts of the other system. */
export const X = { ours: -340, lane: -160, theirs: 320 } as const

/** How far apart the parts stand in their column. */
const STEP = 160

/** A part of the other system: its key, its name and what kind of thing it is. */
type Part = readonly [key: string, name: string, kind: string]

/**
 * Draws the layer, the frame and the parts in it, and gives the row (z) of each part, north to south. The
 * column stands 20 south of the middle: the frame has its two lines of name inside its north edge.
 */
export function addSeenFromOutside(d: ContentBuilder, system: string, parts: readonly Part[]): number[] {
  const rows = parts.map((_, row) => (row - (parts.length - 1) / 2) * STEP + 20)
  d.layer(LAYER, { name: 'Seen from outside', color: layerTint('blue') })
  d.shape(LAYER, 'frame', { concept: 'c4-boundary', label: boxed(system, 'Software system'), at: [X.theirs, 0], size: { width: 240, depth: (parts.length - 1) * STEP + 200 } })
  parts.forEach(([key, name, kind], row) => d.shape(LAYER, key, { concept: 'c4-container', label: boxed(name, 'Container', kind), style: { fill: conceptById('c4-external-system')?.style?.fill }, at: [X.theirs, rows[row]] }))
  return rows
}

/** Draws a container of the bike share west of the frame, on the row `z`. */
export function addOurs(d: ContentBuilder, key: ContainerKey, z: number): void {
  d.shape(LAYER, key, { concept: CAST[key].concept, label: CAST[key].label, at: [X.ours, z] })
}
