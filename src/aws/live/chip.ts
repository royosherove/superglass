import type { SourceFrame } from './said'
import { CHIP_NOT_CONNECTED, CHIP_RECORDED, chipConnected, chipStopped } from './words'

/**
 * What the chip says of the connection to AWS (docs/live-aws.md, "Routing"). Pure. A connection speaks every few
 * seconds: one that has said nothing for fifteen has stopped. The account is its last four digits and no more.
 */

/** A frame older than this no longer says that the connection is alive. */
export const FRAME_YOUNG_MS = 15_000

export interface Chip {
  state: 'recorded' | 'connected' | 'stopped' | 'off'
  words: string
}

/** The hour and the minute of a moment, by the clock of this machine. */
const clockOf = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/**
 * The chip at the moment `now`. `held`: for how many seconds the request played last had waited to be whole.
 * `bound`: the drawing has a shape that says what it stands for. Null where there is nothing to say: no frame
 * has come and nothing is bound.
 */
export function chipAt(source: { frame: SourceFrame; at: number } | null, held: number, bound: boolean, now: number): Chip | null {
  if (source === null) return bound ? { state: 'off', words: CHIP_NOT_CONNECTED } : null
  const { frame, at } = source
  if (frame.state === 'recorded') return { state: 'recorded', words: CHIP_RECORDED }
  if (frame.state === 'connected' && now - at < FRAME_YOUNG_MS) return { state: 'connected', words: chipConnected({ ...frame, behind: frame.behind + held }) }
  return { state: 'stopped', words: chipStopped(clockOf(at)) }
}
