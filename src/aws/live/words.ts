import { formatSpan } from '../../factory/words/format'

/**
 * Every sentence of the live map, in one place (docs/live-aws.md, "Routing"): what a plate on a connector says,
 * what the chip says of the connection, and why an event from AWS could not be read.
 */

/** An event that has the key `aws` or `awsSource` and is not in their form. */
export const MALFORMED = 'An event from AWS could not be read: it needs "v": 1, a "source" and its names as lists of text.'

/** Who the recorded request says it is at the one door of live events. */
export const RECORDED_FROM = 'a recorded request'

/** On the connector from the client while the first span of a request has not come. */
export const CALL_STILL_OPEN = 'the call is still open'

/** What a plate says of a hop: how long it really took, and that it failed. */
export function plateWords(hop: { seconds: number | null; failed: boolean; open: boolean }): string {
  if (hop.open) return CALL_STILL_OPEN
  const took = hop.seconds === null ? '' : formatSpan(hop.seconds)
  if (!hop.failed) return took
  return took === '' ? 'failed' : `failed · ${took}`
}

/** A failure as the bar says it: where, and the stream's own words. */
export const failedAt = (shape: string, why: string): string => (why === '' ? `Failed at ${shape}.` : `Failed at ${shape}: ${why}`)

/** The chip while a recorded request plays: no account is behind it. */
export const CHIP_RECORDED = 'AWS: a recorded request (no account)'

/** The chip on a drawing with a bound shape while no connection has said anything. */
export const CHIP_NOT_CONNECTED = 'AWS: not connected'

/** The chip while a connection speaks: the account by its last four digits, and how far behind the drawing is. */
export function chipConnected(source: { account: string; region: string; sources: number; behind: number }): string {
  const sources = `${source.sources} ${source.sources === 1 ? 'source' : 'sources'}`
  return `AWS …${source.account}, ${source.region}, ${sources} · about ${Math.round(source.behind)} s behind`
}

/** The chip once a connection has said nothing for a while: when it last spoke, by the clock of this machine. */
export const chipStopped = (clock: string): string => `The connection to AWS stopped at ${clock}.`

/** What the chip is, for whoever points at it. */
export const CHIP_HELP = 'Where live events from AWS come from. Each hop of a request lights its connector in the order it happened, with the time it took.'

/** The button of Observe's bar, and its two rows. */
export const AWS_BUTTON = 'AWS'
export const PLAY_RECORDED = 'Play the recorded request'
export const OPEN_RECORDED = 'Open the recorded request'

/** What the two rows do, under their names. */
export const PLAY_RECORDED_ABOUT = 'Lights each hop of two recorded requests on this drawing, in order. No AWS account is used.'
export const OPEN_RECORDED_ABOUT = 'Opens the same recording as a recorded run, with every time.'

/** The row "Play the recorded request" while a person has stopped live events. */
export const PLAY_STOPPED = 'Live events are stopped: start them in the panel "Live events" to play.'

/** The same row while the hops of a request are being played: it ends the play, so a second press plays nothing twice. */
export const STOP_PLAYING = 'Stop'
export const STOP_PLAYING_ABOUT = 'Ends the play at once and takes its plates and rings off the drawing. Nothing was written to it.'

/** The command's row in the list of commands while a play runs, and what it says once it has stopped one. */
export const PLAYING_HINT = 'Playing now: Enter stops it'
export const STOPPED_PLAYING = 'Stopped the recorded request. Run the command again to play it from its start.'

/** The same row on a drawing none of whose shapes stands for anything the recording calls: where it does play. */
export const playNothingBound = (example: string): string => `No shape of this drawing stands for what the recording calls. Open the example "${example}" to see it play.`

/** The row's name in the list of commands, where no button AWS stands over it; and what it does, as short as a row of that list has room for. */
export const PLAY_RECORDED_COMMAND = `${PLAY_RECORDED} (AWS)`
export const PLAY_RECORDED_HINT = 'Lights each hop of two recorded requests, with no account'

const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

/** A failure's own words are one line of a plate: no longer than this. */
const WHY_LONGEST = 40

/** A failure's own words as a plate says them under its time: cut to one line. */
export const whyLine = (why: string): string => (why.length <= WHY_LONGEST ? why : `${why.slice(0, WHY_LONGEST - 1).trimEnd()}…`)

/** A thing AWS speaks of, as the stream names it: a gateway's tool by its name, anything else by its own. */
export const thingName = (seen: { tool: string; name: string }): string => (seen.tool === '' ? seen.name : `the tool ${seen.tool}`)

/** How many things the sentence of hops with no shape names before it counts the rest. */
const NAMED_MOST = 2

/** The hops whose thing no shape of the drawing stands for, in one sentence beside the chip. Null where every hop has a shape. */
export function noShapeWords(things: readonly string[]): string | null {
  if (things.length === 0) return null
  const names = [...new Set(things)]
  const more = names.length - NAMED_MOST
  const named = more > 0 ? `${names.slice(0, NAMED_MOST).join(', ')} and ${more} more` : names.join(', ')
  return `${counted(things.length, 'hop has', 'hops have')} no shape on this drawing: ${named}`
}

/** Said beside the chip while a plate stands on the stage smaller than a room reads. */
export const ZOOM_IN = 'Zoom in to read the times'

/** The chip's words with what a play says beside them while its marks stand. */
export const chipWith = (words: string, asides: readonly (string | null)[]): string => [words, ...asides.filter((aside) => aside !== null)].join(' · ')

/** What the play in hand lit (a recorded request counts anew each time it is played), in one line of the button's menu. Null before anything came. */
export function playedSoFar(counts: { hops: number; undrawn: number; shapes: number; off: number; unseen: number; passedOver: number }): string | null {
  const parts = [
    counts.hops > 0 ? `${counted(counts.hops, 'hop', 'hops')} lit` : '',
    counts.undrawn > 0 ? `${counted(counts.undrawn, 'hop', 'hops')} with no connector` : '',
    counts.shapes > 0 ? `${counted(counts.shapes, 'event', 'events')} at a shape` : '',
    counts.off > 0 ? `${counted(counts.off, 'event', 'events')} not on the drawing` : '',
    counts.unseen > 0 ? `${counted(counts.unseen, 'event', 'events')} on shapes that are not shown` : '',
    counts.passedOver > 0 ? `${counted(counts.passedOver, 'event', 'events')} passed over` : '',
  ].filter((part) => part !== '')
  return parts.length === 0 ? null : `From AWS: ${parts.join(', ')}.`
}
