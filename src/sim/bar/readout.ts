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
  Partial<Pick<SimStats, 'unseen' | 'notShown' | 'atLimit' | 'looped'>>

/** Where packets are that the stage does not draw: said of the one, of all of them, or of so many of them. */
interface Apart {
  one: string
  all: string
  some: string
}

/** The stage does not draw the flow on layers that are out of focus or not revealed yet. */
const OUT_OF_VIEW: Apart = { one: 'on a layer out of view', all: 'all on layers out of view', some: 'of them on layers out of view' }
/**
 * Nor the packets of the other colours while some colours are shown alone (../shownAlone.ts). In few words: a
 * line that breaks in two moves the list of colours above it away from the pointer that pressed a line of it.
 */
const NOT_SHOWN: Apart = { one: 'in a hidden colour', all: 'all in hidden colours', some: 'in hidden colours' }

/** Says how many of `total` packets cannot be seen, so that the readout does not count those as if they were on show. */
function notDrawn(count: number | undefined, total: number, where: Apart): string {
  if (!count || count <= 0 || total <= 0) return ''
  if (count >= total) return `, ${total === 1 ? where.one : where.all}`
  return `, ${whole.format(count)} ${where.some}`
}

/** Both remarks about the packets among `total` that the stage does not draw. */
function unseenOf(stats: ReadoutStats, total: number): string {
  return notDrawn(stats.unseen, total, OUT_OF_VIEW) + notDrawn(stats.notShown, total, NOT_SHOWN)
}

/** Packets that went round and round a loop with no way out, and were stopped. */
function stoppedInLoops(looped: number | undefined): string {
  return looped && looped > 0 ? `, ${whole.format(looped)} stopped in a loop` : ''
}

/**
 * Whether the flow holds packets that were paused on their way: nothing plays, no packet moves by itself (a live
 * event's does), and some are in flight. What the bar says "Paused" of; whoever else says so of the flow asks here.
 */
export function flowHeld(playing: boolean, stats: Pick<SimStats, 'moving' | 'inFlight'>): boolean {
  return !(playing || stats.moving > 0) && stats.inFlight > 0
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
    const unseen = unseenOf(stats, stats.moving)
    // The limit holds traffic back without a trace on the stage, so the readout is where it has to be said.
    const limit = stats.atLimit ? ', at the packet limit' : ''
    return `${moving} moving${unseen}, ${delivered} delivered, ${formatRate(stats.throughput)} per second${limit}${loops}`
  }
  if (flowHeld(playing, stats)) {
    const unseen = unseenOf(stats, stats.inFlight)
    return `Paused with ${whole.format(stats.inFlight)} on the way${unseen}, ${whole.format(stats.delivered)} delivered${loops}`
  }
  if (stats.emitted > 0 || stats.delivered > 0) return `${whole.format(stats.delivered)} delivered${loops}`
  return null
}

/** The speed multiplier as the bar writes it: 0.25×, 1×, 4×. */
export function formatSpeed(speed: number): string {
  return `${Number.isFinite(speed) ? Math.round(speed * 100) / 100 : 1}×`
}
