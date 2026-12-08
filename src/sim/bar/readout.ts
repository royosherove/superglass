import type { SimStats } from '../simStore'

/** The words the flow bar shows about the flow so far. Pure, so the wording can be tested. */

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** A delivery rate for display: one decimal while it matters, none once the number is large. */
export function formatRate(perSecond: number): string {
  const rate = Number.isFinite(perSecond) ? Math.max(0, perSecond) : 0
  if (rate >= 99.95) return whole.format(Math.round(rate))
  return (Math.round(rate * 10) / 10).toFixed(1)
}

type ReadoutStats = Pick<SimStats, 'moving' | 'inFlight' | 'delivered' | 'emitted' | 'throughput'> &
  Partial<Pick<SimStats, 'unseen' | 'atLimit' | 'looped'>>

/**
 * Says how many of `total` packets cannot be seen: the stage does not draw the flow on layers that are out of
 * focus or not revealed yet, and the readout must not count those as if they were on show.
 */
function outOfView(unseen: number | undefined, total: number): string {
  if (!unseen || unseen <= 0 || total <= 0) return ''
  if (unseen >= total) return total === 1 ? ', on a layer out of view' : ', all on layers out of view'
  return `, ${whole.format(unseen)} of them on layers out of view`
}

/** Packets that went round and round a loop with no way out, and were stopped. */
function stoppedInLoops(looped: number | undefined): string {
  return looped && looped > 0 ? `, ${whole.format(looped)} stopped in a loop` : ''
}

/**
 * One line about the flow, or null when nothing has happened yet (the bar stays quiet until there is news).
 * "Moving" rather than "in flight" while things move, because a paused diagram also has packets in flight.
 */
export function flowReadout(playing: boolean, stats: ReadoutStats): string | null {
  const loops = stoppedInLoops(stats.looped)
  if (playing || stats.moving > 0) {
    const moving = whole.format(stats.moving)
    const delivered = whole.format(stats.delivered)
    const unseen = outOfView(stats.unseen, stats.moving)
    // The limit holds traffic back without a trace on the stage, so the readout is where it has to be said.
    const limit = stats.atLimit ? ', at the packet limit' : ''
    return `${moving} moving${unseen}, ${delivered} delivered, ${formatRate(stats.throughput)} per second${limit}${loops}`
  }
  if (stats.inFlight > 0) {
    const unseen = outOfView(stats.unseen, stats.inFlight)
    return `Paused with ${whole.format(stats.inFlight)} on the way${unseen}, ${whole.format(stats.delivered)} delivered${loops}`
  }
  if (stats.emitted > 0 || stats.delivered > 0) return `${whole.format(stats.delivered)} delivered${loops}`
  return null
}

/** The speed multiplier as the bar writes it: 0.25×, 1×, 4×. */
export function formatSpeed(speed: number): string {
  return `${Number.isFinite(speed) ? Math.round(speed * 100) / 100 : 1}×`
}
