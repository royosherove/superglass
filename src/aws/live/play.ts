import { liveStir } from '../../factory/stage'
import type { ArchDocument, ID } from '../../model/types'
import { emitFlowEvent, useLiveFeed } from '../../sim/liveFeed'
import { syncFlowTopology } from '../../sim/runtime'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { hopOn } from '../hop'
import { boundMap, route } from '../route'
import type { BoundMap } from '../route'
import type { Seen } from '../seen'
import { wornBy } from '../shown'
import type { TabView } from '../shown'
import type { Batch } from './hold'
import { clearMarks, countOne, noteNoShape, showPlate, showRing, showUndrawn, useAwsLive } from './store'
import { failedAt, plateWords, thingName } from './words'

/**
 * A REQUEST IS PLAYED HOP BY HOP (docs/live-aws.md, "Routing"): each thing of a batch is routed by THE ONE RULE
 * against the document this tab has, at the moment it is played, and shown in today's way plus a plate.
 *
 * A hop on a connector is the plain live event `{ from, to }` with the two ids, emitted by the page's own hand: so
 * Basic sends a packet that stops where the hop ends, AI factory glows as for every live event, and THE LIVE
 * FEED'S COUNTERS MOVE ONCE FOR A HOP, WHEN IT IS PLAYED. In AI factory the plate stands on that connector. A
 * thing at a shape alone is never `{ node }` (in Basic that would send packets down the shape's connectors): in
 * AI factory the shape stirs, in Basic nothing is drawn; it is counted here.
 */

/** Between two hops of one request. */
const GAP_MS = 300
/** Between two requests, so that a room reads the plates of one before the next lays its own on the same connectors. */
const BETWEEN_MS = 2_000
/** More than this waits to be played: the oldest are passed over and counted. */
const WAITING_MOST = 200

/** One thing to play: a span, or the call that is still open. */
interface Step {
  seen: Seen
  open: boolean
  /** The first span, come after its call was played as still open: the connector is lit already, the plate gets the whole time. */
  late: boolean
  /** The first of its batch. */
  leads: boolean
}

function stepsOf({ spans, open, late }: Batch): Step[] {
  const steps = [...(open === null ? [] : [{ seen: open, open: true, late: false }]), ...spans.map((seen) => ({ seen, open: false, late: late && seen.parent === '' }))]
  return steps.map((step, index) => ({ ...step, leads: index === 0 }))
}

const waiting: Step[] = []
let timer: ReturnType<typeof setTimeout> | null = null

/** Plays a batch after what waits already: its hops 0.3 seconds apart, in the order they began. */
export function playBatch(batch: Batch): void {
  waiting.push(...stepsOf(batch))
  for (; waiting.length > WAITING_MOST; waiting.shift()) countOne('passedOver')
  useAwsLive.setState({ held: batch.held / 1000 })
  if (timer === null) playNext()
}

function playNext(): void {
  timer = null
  const step = waiting.shift()
  if (step === undefined) return
  // A person who stopped live events stops these too: what was held is passed over and counted.
  if (useLiveFeed.getState().stopped) countOne('passedOver')
  else playStep(step)
  if (waiting.length > 0) timer = setTimeout(playNext, waiting[0].leads ? BETWEEN_MS : GAP_MS)
}

/** Whether hops of a request still wait to be played. */
export const stillPlaying = (): boolean => waiting.length > 0

/** Nothing waits to be played any more. */
export function forgetWaiting(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  waiting.length = 0
}

/** STOP: the play ends at once and its marks leave the stage. A play writes nothing to the drawing, so nothing is taken back. */
export function stopPlaying(): void {
  forgetWaiting()
  clearMarks()
}

/** The bound map, made once for a revision of the document. */
let mapped: { doc: ArchDocument; map: BoundMap } | null = null
function mapOf(doc: ArchDocument): BoundMap {
  if (mapped?.doc !== doc) mapped = { doc, map: boundMap(doc) }
  return mapped.map
}

/** Whether a shape of the drawing stands for any of these things: whether playing them would show anything on it. */
export const anyOnDrawing = (doc: ArchDocument, seen: readonly Seen[]): boolean => seen.some((one) => route(one, mapOf(doc)).to !== 'off')

/** What this tab shows: the diagram it has open and the layers it hides. */
const viewOf = (doc: ArchDocument): TabView => ({ diagram: doc.openDiagramId ?? null, hiddenLayers: doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id) })

const inFactory = (): boolean => useUI.getState().appMode === 'factory'

function playStep(step: Step): void {
  const doc = useDoc.getState().doc
  const routed = route(step.seen, mapOf(doc))
  if (routed.to === 'off') {
    // Called by a shape of the drawing: a hop that has nowhere to go on it.
    if (routed.lit !== undefined) noteNoShape(thingName(step.seen))
    return countOne('off')
  }
  const view = viewOf(doc)
  if (routed.to === 'shape') {
    if (routed.how === 'part') noteNoShape(thingName(step.seen))
    return playAtShape(doc, wornBy(doc, routed.shape, view), step.seen)
  }
  // A bound shape that is not shown is changed for the shape that wears it; a hop inside one shown shape is at that shape.
  const from = wornBy(doc, routed.from, view)
  const target = wornBy(doc, routed.target, view)
  if (from === null || target === null || from === target) return playAtShape(doc, target ?? from, step.seen)
  playHop(doc, from, target, step)
}

function playAtShape(doc: ArchDocument, shape: ID | null, seen: Seen): void {
  if (shape === null) return countOne('unseen')
  countOne('shapes')
  if (inFactory()) liveStir({ node: shape })
  if (seen.failed) sayFailed(doc, shape, seen)
}

function playHop(doc: ArchDocument, from: ID, target: ID, { seen, open, late }: Step): void {
  const on = hopOn(doc, syncFlowTopology(), from, target)
  if ('undrawn' in on) {
    countOne('undrawn')
    if (inFactory()) {
      liveStir({ node: from })
      liveStir({ node: target })
      showUndrawn(from, target, seen.failed)
    }
  } else {
    // The live feed counts the event shown, or ignored with the reader's own sentence. A late first span replays nothing.
    if (!late && !emitFlowEvent({ from, to: target })) return
    if (!late) countOne('hops')
    if (inFactory()) showPlate(on.connector, plateWords({ seconds: seen.seconds, failed: seen.failed, open }), seen.failed, seen.failed ? seen.why : '')
  }
  if (seen.failed) sayFailed(doc, target, seen)
}

/** A failure: the stream's own words are kept, and in AI factory the shape wears the red ring. */
function sayFailed(doc: ArchDocument, shape: ID, seen: Seen): void {
  useAwsLive.setState({ failure: failedAt(doc.nodes[shape]?.label ?? shape, seen.why) })
  if (inFactory()) showRing(shape)
}
