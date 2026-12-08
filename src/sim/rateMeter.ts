/** Time constant, in seconds, of each of the two smoothing stages. */
const SMOOTHING = 1.5
/** Below this the rate reads as zero: nothing has arrived for a good while. */
const SILENCE = 0.005

/**
 * A smoothed "events per second", for a readout that should neither flicker nor lag.
 *
 * Two smoothing stages in a row: one alone still ripples with every single event, which makes a number on
 * screen jitter; the second irons that out, and the pair still settles within a few seconds.
 */
export class RateMeter {
  private first = 0
  private second = 0

  /** Events per second. */
  get value(): number {
    return this.second < SILENCE ? 0 : this.second
  }

  /** Records that `count` events happened during the last `seconds`. */
  add(count: number, seconds: number): void {
    if (!(seconds > 0)) return
    const k = 1 - Math.exp(-seconds / SMOOTHING)
    this.first += (count / seconds - this.first) * k
    this.second += (this.first - this.second) * k
  }

  clear(): void {
    this.first = 0
    this.second = 0
  }

  /** The two smoothing stages as they stand, for `load`. */
  save(): [number, number] {
    return [this.first, this.second]
  }

  load(first: number, second: number): void {
    this.first = first
    this.second = second
  }
}
