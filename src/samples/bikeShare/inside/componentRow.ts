import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { boxed } from '../cast'
import { uses } from '../insides'

/** A component: its key, its name, and what kind of part it is in one or two short words. */
export type Component = readonly [key: string, name: string, kind: string]

/** The lines between the components of one row. */
export interface ComponentRow {
  /** A straight line from one component to the next one, east or west of it. */
  beside: (from: string, to: string, label: string) => void
  /** A line that leaves and arrives by the north side, round the components that stand between its two ends. */
  round: (from: string, to: string, label: string) => void
  /** A second such line to a component that one reaches already: it turns further north and arrives beside the first. */
  roundOutside: (from: string, to: string, label: string) => void
}

/** How far north of the row a line turns that goes round a component: clear of the words of the row's own lines. */
const NORTH_OF_ROW = 150

/** A second line round to the same component: how far north of the row it turns, and how far along the north side of that component it arrives, on the half away from where it came. */
const OUTSIDE = { north: 230, along: 0.6 } as const

/**
 * The components of one container on a sheet of their own, in one row from west to east, `pitch` apart and
 * centred: each has nothing north or south of it, and the room between two holds the words of their line. No
 * line meets the south side of a component: where the drawing is seen small the app writes a shape's name
 * large under it.
 * Every line is solid: one component uses the other. The list of the diagrams inside imports the files that
 * call this, so the line's look is read from that list only while a diagram is drawn, never when a file loads.
 */
export function componentRow(d: ContentBuilder, pitch: number, parts: readonly Component[]): ComponentRow {
  const x = (key: string): number => (parts.findIndex(([part]) => part === key) - (parts.length - 1) / 2) * pitch
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  for (const [key, name, kind] of parts) d.shape('components', key, { concept: 'c4-component', label: boxed(name, 'Component', kind), at: [x(key), 0] })
  return {
    beside: (from, to, label) => d.link(from, to, { ...uses, label, ...(x(from) < x(to) ? { from: 'e', to: 'w' } : { from: 'w', to: 'e' }) }),
    round: (from, to, label) => d.link(from, to, { ...uses, label, from: 'n', to: 'n', via: [[x(from), -NORTH_OF_ROW], [x(to), -NORTH_OF_ROW]] }),
    // One written bend: the router puts the second corner over the place where the line arrives.
    roundOutside: (from, to, label) => d.link(from, to, { ...uses, label, from: 'n', to: 'n', toOffset: Math.sign(x(to) - x(from)) * OUTSIDE.along, via: [[x(from), -OUTSIDE.north]] }),
  }
}
