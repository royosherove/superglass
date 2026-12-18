import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { LinkSpec, ShapeSpec } from '../builder'
import { background, layerTint } from '../palette'

/**
 * "A bike share moves to the cloud": what a city's bike share takes along when it leaves its old data centre.
 * Two zones stand apart, west and east, because the drawing is about what travels between them: the old data
 * centre, a site of the pack Network, and the cloud account, a zone of the pack Cloud. Each holds the booking
 * site and, south of it, the three stores that the site keeps: the rentals database, the dock events and the
 * audit log, each in the row of its like.
 *
 * Each store is copied to its like along a curved line, and the three lines look alike. The drawing says
 * `bundles` in its settings, so the three leave their stores, run side by side as one bundle across the gap and
 * part again before the cloud. The riders move last, on a dashed line from the old booking site to the new
 * one: it looks different, so it stays out of the bundle and runs alone, north of it.
 *
 * The drawing is marked as a picture: it shows what moves where, and is no factory to run.
 */

/** West to east (x): the middle of the old data centre and the middle of the cloud account. The gap between the two zones is wider than the three stores are spread, which a bundle needs to draw together and part again. */
const X = { old: -440, cloud: 440 } as const

/** North to south (z): the row of the booking site, then one row for each store, far enough apart for the name under a shape in every shape theme. */
const Z = { site: -240, rentals: -80, events: 80, audit: 240 } as const

/** From the middle of what a zone holds to the zone's edges: beside it, and north of the first row and south of the last, where the zone's name and the name of the last store stand. */
const ROOM = { beside: 140, deep: 120 } as const

/** The words on a line, in world units: large enough to be read while the whole drawing is in the window. */
const LINE_WORDS = 20

/** A copy of a store to its like: a curved line with one head, at the store in the cloud. The three look alike, which is what lets them run as one bundle. */
const copy: LinkSpec = { routing: 'curved', style: { dash: 'solid' }, from: 'e', to: 'w' }

/** The riders' move from the old booking site to the new one: curved as well, and dashed, so it is no strand of the bundle. */
const switchOver: LinkSpec = { ...copy, style: { dash: 'dashed' }, label: 'riders switch last' }

/** A zone round the four rows at one of the two places. */
function place(concept: string, label: string, x: number): ShapeSpec {
  const [north, south] = [Z.site - ROOM.deep, Z.audit + ROOM.deep]
  return { concept, label, at: [x, (north + south) / 2], size: { width: ROOM.beside * 2, depth: south - north } }
}

/** What stands at both places, north to south: its key, its shape, its name after "Old" and "New", short enough to stand on one line under the shape, and the line that takes it to the cloud. */
const MOVES = [
  { key: 'site', concept: 'service', name: 'booking site', z: Z.site, line: switchOver },
  { key: 'rentals', concept: 'database', name: 'rentals', z: Z.rentals, line: { ...copy, label: 'live copy' } },
  { key: 'events', concept: 'queue', name: 'dock events', z: Z.events, line: { ...copy, label: 'replayed' } },
  { key: 'audit', concept: 'storage', name: 'audit log', z: Z.audit, line: { ...copy, label: 'nightly copy' } },
] as const satisfies readonly { key: string; concept: string; name: string; z: number; line: LinkSpec }[]

export function movingToTheCloud(theme?: string): ArchDocument {
  const d = startDiagram('A bike share moves to the cloud', { background: background('blueprint'), shapeTheme: theme, picture: true, bundles: true, connectorFontSize: LINE_WORDS })

  d.layer('move', { name: 'The move', color: layerTint('blue') })

  // Each zone is drawn before what it holds.
  d.shape('move', 'old', place('net-site', 'Old data centre', X.old))
  d.shape('move', 'cloud', place('cloud-account', 'Cloud account', X.cloud))

  for (const { key, concept, name, z, line } of MOVES) {
    d.shape('move', `old_${key}`, { concept, label: `Old ${name}`, at: [X.old, z] })
    d.shape('move', `new_${key}`, { concept, label: `New ${name}`, at: [X.cloud, z] })
    d.link(`old_${key}`, `new_${key}`, line)
  }

  return d.build()
}
