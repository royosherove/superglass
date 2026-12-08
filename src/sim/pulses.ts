import type { ID } from '../model/types'

/** How long a pulse takes to fade completely, in seconds. */
export const PULSE_SECONDS = 0.5

/**
 * The pulses of the shapes: each jumps up when a packet arrives (or leaves) and fades back to nothing.
 * Kept as a level that falls in a straight line and is eased when read, so a pulse lets go gently.
 */
export class Pulses {
  private levels = new Map<ID, number>()

  /** True while any pulse is still fading. */
  get active(): boolean {
    return this.levels.size > 0
  }

  /** Raises a shape's pulse to `level` (0..1) unless it is already higher. */
  bump(id: ID, level: number): void {
    if ((this.levels.get(id) ?? 0) < level) this.levels.set(id, level)
  }

  /** Lets every pulse fade for `seconds`. */
  fade(seconds: number): void {
    if (this.levels.size === 0) return
    const drop = seconds / PULSE_SECONDS
    for (const [id, level] of this.levels) {
      if (level <= drop) this.levels.delete(id)
      else this.levels.set(id, level - drop)
    }
  }

  /** A shape's pulse right now, 0..1. */
  of(id: ID): number {
    const level = this.levels.get(id)
    return level === undefined ? 0 : level * level
  }

  /** Ends at once the pulse of every shape `keep` does not vouch for. */
  keep(keep: (id: ID) => boolean): void {
    for (const id of this.levels.keys()) if (!keep(id)) this.levels.delete(id)
  }

  clear(): void {
    this.levels.clear()
  }

  /** The pulses as they stand, for `load`. */
  save(): Map<ID, number> {
    return new Map(this.levels)
  }

  load(levels: ReadonlyMap<ID, number>): void {
    this.levels = new Map(levels)
  }
}
