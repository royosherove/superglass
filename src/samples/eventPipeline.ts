import type { ArchDocument, Color } from '../model/types'
import { orbitPose, startDiagram } from './builder'
import type { LinkSpec } from './builder'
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

/** Out of the stream: line and packets in the colour of the branch. */
function branch(color: Color): LinkSpec {
  return { routing: 'curved', from: 'e', to: 'w', style: { color }, flow: FLOW }
}

export function eventPipeline(theme?: string): ArchDocument {
  const d = startDiagram('Event pipeline', { background: background('graphite'), shapeTheme: theme })

  d.layer('consumers', { name: 'Consumers', color: layerTint('blue'), ground: true })
  d.layer('producers', { name: 'Producers', color: layerTint('orange') })

  /* ------------------------------------------------ producers and stream */

  const producers = [
    { key: 'checkout', label: 'Checkout', rate: 0.5 },
    { key: 'web_clicks', label: 'Web clicks', rate: 0.9 },
    { key: 'devices', label: 'Devices', rate: 0.7 },
  ]
  producers.forEach(({ key, label, rate }, row) => {
    d.shape('producers', key, {
      concept: 'step',
      label,
      at: [X.producers, ROWS[row]],
      style: { fill: fill('smoke') },
      sim: { role: 'source', rate },
    })
  })

  // 'all': the stream hands a copy of every event to every consumer.
  d.shape('producers', 'event_stream', {
    concept: 'queue',
    label: 'Event stream',
    at: [X.stream, ROWS[1]],
    // The one shape everything passes through: a quarter larger than a queue usually is, in every direction.
    size: { width: 237.5, depth: 80, height: 80 },
    sim: { routing: 'all', delay: 0.15 },
  })
  for (const { key } of producers) d.link(key, 'event_stream', PUBLISH)

  /* ------------------------------------------------- consumers and stores */

  const branches = [
    { key: 'analytics', label: 'Analytics', store: 'warehouse', storeLabel: 'Warehouse', color: fill('sky'), delay: 0.5 },
    { key: 'search_indexer', label: 'Search indexer', store: 'search_index', storeLabel: 'Search index', color: fill('yellow'), delay: 0.3 },
    { key: 'alerts', label: 'Alerts', store: 'alert_history', storeLabel: 'Alert history', color: fill('pink'), delay: 0.2 },
  ]
  branches.forEach(({ key, label, store, storeLabel, color, delay }, row) => {
    d.shape('consumers', key, {
      concept: 'service',
      label,
      at: [X.consumers, ROWS[row]],
      style: { fill: color },
      sim: { delay },
    })
    d.shape('consumers', store, {
      concept: 'database',
      label: storeLabel,
      at: [X.stores, ROWS[row]],
      style: { fill: color },
      sim: { role: 'sink' },
    })
    d.link('event_stream', key, branch(color))
    d.link(key, store, branch(color))
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 100, 0], 32, 32, 2400))
  // From past the stores, looking back up the three branches to the stream they pour out of.
  d.view('downstream', 'Down the stream', orbitPose([140, 90, 10], 62, 24, 2050))

  return d.build()
}
