import type { Color, ID } from '../model/types'

/** How long a pulse takes to fade completely, in seconds. */
export const PULSE_SECONDS = 0.5

/** Whether the dots that carry this colour count for an answer; null: the dots that carry none. */
export type ColourCounts = (colour: Color | null) => boolean

/**
 * The pulses of the shapes: each jumps up when a packet arrives (or leaves) and fades back to nothing.
 * Kept as a level that falls in a straight line and is eased when read, so a pulse lets go gently. A shape
 * has a level for each colour that the packets at it carried, so that its pulse can be asked for some colours alone.
 */
export class Pulses {
  private levels = new Map<ID, Map<Color | null, number>>()

  /** True while any pulse is still fading. */
  get active(): boolean {
    return this.levels.size > 0
  }

  /** Raises a shape's pulse to `level` (0..1) for the colour that the packet carries, unless it is already higher; no colour: a packet that carries none, or no packet at all. */
  bump(id: ID, level: number, colour: Color | null = null): void {
    let byColour = this.levels.get(id)
    if (!byColour) this.levels.set(id, (byColour = new Map()))
    if ((byColour.get(colour) ?? 0) < level) byColour.set(colour, level)
  }

  /** Lets every pulse fade for `seconds`. */
  fade(seconds: number): void {
    if (this.levels.size === 0) return
    const drop = seconds / PULSE_SECONDS
    for (const [id, byColour] of this.levels) {
      for (const [colour, level] of byColour) {
        if (level <= drop) byColour.delete(colour)
        else byColour.set(colour, level - drop)
      }
      if (byColour.size === 0) this.levels.delete(id)
    }
  }

  /** A shape's pulse right now, 0..1: the highest that the colours that count gave it; of every colour where none is asked for. */
  of(id: ID, counts?: ColourCounts): number {
    let level = 0
    for (const [colour, one] of this.levels.get(id) ?? NO_LEVELS) if (one > level && (!counts || counts(colour))) level = one
    return level * level
  }

  /** Ends at once the pulse of every shape `keep` does not vouch for. */
  keep(keep: (id: ID) => boolean): void {
    for (const id of this.levels.keys()) if (!keep(id)) this.levels.delete(id)
  }

  clear(): void {
    this.levels.clear()
  }

  /** The pulses as they stand, for `load`. */
  save(): Map<ID, Map<Color | null, number>> {
    return copied(this.levels)
  }

  load(levels: ReadonlyMap<ID, ReadonlyMap<Color | null, number>>): void {
    this.levels = copied(levels)
  }
}

const NO_LEVELS: ReadonlyMap<Color | null, number> = new Map()

const copied = (levels: ReadonlyMap<ID, ReadonlyMap<Color | null, number>>): Map<ID, Map<Color | null, number>> => new Map([...levels].map(([id, byColour]) => [id, new Map(byColour)]))
