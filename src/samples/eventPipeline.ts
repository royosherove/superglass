import type { ArchDocument, Color } from '../model/types'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { DiagramBuilder, LinkSpec } from './builder'
import { background, fill, layerTint } from './palette'

/**
 * A small event-driven pipeline, built to show data flow: three producers publish to one stream, the stream
 * fans every event out to three consumers, and each consumer keeps its own store.
 *
 * Producers and the stream sit on the upper layer, consumers and stores on the lower one, so in 3D the
 * fan-out pours down between the sheets. Each branch has its own colour (shapes, connectors and packets),
 * which makes it easy to follow one event through all three.
 *
 * It is laid out for pictures with their names underneath as much as for lettered boxes (a shape theme may
 * draw a step, a queue, a service or a database as a picture): every connector runs from an east side to a
 * west side, so none comes near a name, and the rows are far enough apart for a picture, its name and clear
 * air before the next picture, in 2D and seen at an angle in 3D.
 */

/** Column centres (x), west → east. */
const X = {
  producers: -560,
  stream: -200,
  consumers: 240,
  stores: 580,
} as const

/** Row centres (z), one per producer and per branch: room for a picture, the name under it and air below that. */
const ROWS = [-220, 0, 220] as const

/** Every connector is a curve from an east side to a west side, carrying packets a little larger than the default. */
const FLOW = { speed: 260, size: 8 } as const

/** Into the stream: chalk lines, packets in the colour of the stream. */
const PUBLISH: LinkSpec = { routing: 'curved', from: 'e', to: 'w', flow: { ...FLOW, color: fill('orange') } }

/**
 * Out of the stream: line and packets in the colour of the branch. The packet colour is said, not left to follow
 * the line: a dot then shows the branch it took, whichever producer it came from.
 */
function branch(color: Color): LinkSpec {
  return { routing: 'curved', from: 'e', to: 'w', style: { color }, flow: { ...FLOW, color } }
}

/** Who publishes, top row first, and how many events a second each sends. */
const PRODUCERS = [
  { key: 'checkout', label: 'Checkout', rate: 0.5 },
  { key: 'web_clicks', label: 'Web clicks', rate: 0.9 },
  { key: 'devices', label: 'Devices', rate: 0.7 },
] as const

/** Each consumer with its store and the colour of its branch, top row first. */
const BRANCHES = [
  { key: 'analytics', label: 'Analytics', store: 'warehouse', storeLabel: 'Warehouse', color: fill('sky'), delay: 0.5 },
  { key: 'search_indexer', label: 'Search indexer', store: 'search_index', storeLabel: 'Search index', color: fill('yellow'), delay: 0.3 },
  { key: 'alerts', label: 'Alerts', store: 'alert_history', storeLabel: 'Alert history', color: fill('pink'), delay: 0.2 },
] as const

/** Where a drawing lays the pipeline: the layer of each half, its three rows, and what its lines to the stores add. */
interface Laid {
  producers: string
  consumers: string
  rows: readonly number[]
  toStore?: LinkSpec
}

/** The ten shapes and nine connectors of the pipeline: producers, the stream, and each consumer with its store. */
function layPipeline(d: DiagramBuilder, { producers, consumers, rows, toStore = {} }: Laid): void {
  PRODUCERS.forEach(({ key, label, rate }, row) => {
    d.shape(producers, key, {
      concept: 'step',
      label,
      at: [X.producers, rows[row]],
      style: { fill: fill('smoke') },
      sim: { role: 'source', rate },
    })
  })

  // 'all': the stream hands a copy of every event to every consumer.
  d.shape(producers, 'event_stream', {
    concept: 'queue',
    label: 'Event stream',
    at: [X.stream, rows[1]],
    // The one shape everything passes through: a quarter larger than a queue usually is, in every direction.
    size: { width: 237.5, depth: 80, height: 80 },
    sim: { routing: 'all', delay: 0.15 },
  })
  for (const { key } of PRODUCERS) d.link(key, 'event_stream', PUBLISH)

  BRANCHES.forEach(({ key, label, store, storeLabel, color, delay }, row) => {
    d.shape(consumers, key, {
      concept: 'service',
      label,
      at: [X.consumers, rows[row]],
      style: { fill: color },
      sim: { delay },
    })
    d.shape(consumers, store, {
      concept: 'database',
      label: storeLabel,
      at: [X.stores, rows[row]],
      style: { fill: color },
      sim: { role: 'sink' },
    })
    d.link('event_stream', key, branch(color))
    d.link(key, store, linkSpec(branch(color), toStore))
  })
}

export function eventPipeline(theme?: string): ArchDocument {
  const d = startDiagram('Event pipeline', { background: background('graphite'), shapeTheme: theme })

  d.layer('consumers', { name: 'Consumers', color: layerTint('blue'), ground: true })
  d.layer('producers', { name: 'Producers', color: layerTint('orange') })

  layPipeline(d, { producers: 'producers', consumers: 'consumers', rows: ROWS })

  d.view('overview', 'Overview', orbitPose([0, 100, 0], 32, 32, 2400))
  // From past the stores, looking back up the three branches to the stream they pour out of.
  d.view('downstream', 'Down the stream', orbitPose([140, 90, 10], 62, 24, 2050))

  return d.build()
}

/** How far north of the first example's rows the pipeline stands here, which leaves the row south of it to the lower sheet. */
const NORTH = 160
/** The row of the lower sheet. */
const FAILS_ROW = 340
/** Of ten events that reach a consumer, nine go on to its store and one fails. */
const SHARE = { toStore: 9, fails: 1 } as const
/** What only points: dotted, and nothing travels along it. */
const POINTS: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** Where along its consumer's east side a line "fails" leaves: under the line to the store, beside it and never on it. */
const FAILS_LEAVES = 0.6
/**
 * Where each line "fails" arrives along the north side of "Dead letters", top row first: three lanes between the
 * consumers and the stores, so each colour is seen to its end. The row furthest north takes the lane furthest east.
 */
const FAILS_ARRIVES = [0.3, 0, -0.3] as const

/**
 * The pipeline of "Event pipeline" with what happens to an event that a consumer cannot handle. The path of an
 * event that goes well is the upper sheet, drawn as the first example draws it; the sheet under it holds where a
 * failed event waits, what puts it back on the stream and who is told.
 *
 * Nothing of the lower sheet stands under a shape of the upper one, so the drawing also reads flat: the lower
 * sheet is one row south of the pipeline. A line "fails" drops down a lane of its own, where it crosses the
 * lines to the stores of the rows south of it at a right angle, and no line crosses anything else: "Replay"
 * stands just west of the stream, so that "puts back" rises east of the curve from "Devices" and turns into the
 * stream's west side by one corner.
 *
 * Both saved views look from low enough that the south edge of the upper sheet is seen north of the lower row.
 */
export function whenAnEventFails(theme?: string): ArchDocument {
  const d = startDiagram('When an event fails', { background: background('graphite'), shapeTheme: theme })

  d.layer('fails', { name: 'Failed events', color: layerTint('pink') })
  d.layer('path', { name: 'The path of an event', color: layerTint('blue'), ground: true })

  layPipeline(d, {
    producers: 'path',
    consumers: 'path',
    rows: ROWS.map((z) => z - NORTH),
    toStore: { flow: { weight: SHARE.toStore } },
  })

  d.shape('fails', 'replay', { concept: 'function', label: 'Replay', at: [-340, FAILS_ROW] })
  d.shape('fails', 'dead_letters', { concept: 'queue', label: 'Dead letters', at: [400, FAILS_ROW], sim: { role: 'sink' } })
  d.shape('fails', 'on_call', { concept: 'on-call', label: 'On call', at: [680, FAILS_ROW] })

  BRANCHES.forEach(({ key, color }, row) => {
    d.link(key, 'dead_letters', {
      label: 'fails',
      from: 'e',
      to: 'n',
      fromOffset: FAILS_LEAVES,
      toOffset: FAILS_ARRIVES[row],
      style: { color },
      flow: { ...FLOW, weight: SHARE.fails, color },
    })
  })
  d.link('dead_letters', 'replay', linkSpec(POINTS, { label: 'after a fix', from: 'w', to: 'e' }))
  d.link('dead_letters', 'on_call', linkSpec(POINTS, { label: 'tells', from: 'e', to: 'w' }))
  d.link('replay', 'event_stream', linkSpec(POINTS, { label: 'puts back', from: 'n', to: 'w', toOffset: 0.9 }))

  d.view('overview', 'Overview', orbitPose([0, -120, 0], 12, 30, 2600))
  // From the south-east, close on the three lines that drop to the lower sheet.
  d.view('what_fails', 'What fails', orbitPose([260, -120, 120], 24, 26, 1700))

  return d.build()
}
