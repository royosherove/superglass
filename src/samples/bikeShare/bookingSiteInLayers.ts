import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec } from '../builder'
import { background, layerTint } from '../palette'
import { request, round, zone } from './cloud'
import type { Box } from './cloud'

/**
 * "A booking site in layers": the booking site of "From one server to two regions" in its phase "Balanced",
 * with two servers and one database in one region, drawn twice, one drawing over the other. The load balancer
 * of that phase is not drawn: above, the site is one part.
 *
 * Above, what a booking passes through: the riders, the booking site and its bookings, on two request lines.
 * Below, which zone runs each part: the region West with two availability zones, a server of the site in each
 * and the one database in the second. A dotted line drops from each part above to every copy of it below: two
 * from the booking site, one into each zone, and one from the bookings. So the site is seen to stand in both
 * zones and its bookings in one.
 *
 * Nothing stands over anything on the plan, so the drawing also reads in the flat view: the upper row stands
 * north of the region. West to east the columns take turns between the two rows, each machine one column east
 * of its part or west of it, so each dotted line leaves its part sideways, turns once over its machine and comes
 * down into its north side, and no two lines cross. A zone bears its name in its north-west corner: the
 * first machine of a zone stands far enough east of its west wall to clear that name, so every line comes down
 * east of it.
 *
 * The drawing has no phases and says nothing of how work runs: it shows where the site runs.
 */

/**
 * How far north of the row of the machines the upper row stands. At 320 a part above just clears the region on
 * the plan in every theme, and in 3D the south edge of the upper sheet and its name then lie on the north edge
 * of the lower sheet: from here the upper sheet stands clear north of it, with its name between the two.
 */
const NORTH = 520

/**
 * How far east of the west wall of a zone a line comes down at the least. A zone bears its name in its
 * north-west corner, and a name that would lie on a line is not shown. Where the drawing opens, the stage draws
 * the longest name, "Availability zone: West A", up to 325 from that wall: from here a line comes down east of it.
 */
export const EAST_OF_NAME = 370

/** West to east (x), 280 apart: each part above and, a column aside, each machine below. */
const X = { riders: -720, server1: -440, site: -160, server2: 120, bookings: 400, database: 680 } as const

/** Rows (z): the parts above and the machines below, with the whole drawing round the middle. */
const Z = { above: -NORTH / 2 - 40, below: NORTH / 2 - 40 } as const

/** From the last machine of an availability zone to its east wall, and from each machine to its north and south walls. */
const ROOM = { east: 130, deep: 130 } as const

/** How far south of the middle of its side a dotted line leaves the booking site, as a part of half the side: the request line keeps the middle. */
const ASIDE = 0.5

/** A dotted line from a part to a machine that runs a copy of it: nothing travels along it. */
const runsOn: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }

/** The availability zone round the machines of these columns: the first stands clear of the zone's name, east of it. */
function zoneRound(first: number, last: number): Box {
  return { west: first - EAST_OF_NAME, east: last + ROOM.east, north: Z.below - ROOM.deep, south: Z.below + ROOM.deep }
}

export function bookingSiteInLayers(theme?: string): ArchDocument {
  const d = startDiagram('A booking site in layers', { background: background('blueprint'), shapeTheme: theme })

  d.layer('zones', { name: 'Which zone runs each part', color: layerTint('blue') })
  d.layer('way', { name: 'What a booking passes through', color: layerTint('violet') })

  // Above: one row, west to east, and the way of a booking along it.
  d.shape('way', 'riders', { concept: 'user', label: 'Riders', at: [X.riders, Z.above] })
  d.shape('way', 'site', { concept: 'service', label: 'Booking site', at: [X.site, Z.above] })
  d.shape('way', 'bookings', { concept: 'database', label: 'Bookings', at: [X.bookings, Z.above] })
  d.link('riders', 'site', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('site', 'bookings', linkSpec(request, { from: 'e', to: 'w' }))

  // Below: each zone is drawn before what it holds, and no line joins the machines: the way of a booking is said once, above.
  const [a, b] = [zoneRound(X.server1, X.server1), zoneRound(X.server2, X.database)]
  d.shape('zones', 'west_region', zone('cloud-region', 'Region', 'West', round({ ...a, east: b.east })))
  d.shape('zones', 'west_a', zone('cloud-availability-zone', 'Availability zone', 'West A', a))
  d.shape('zones', 'west_b', zone('cloud-availability-zone', 'Availability zone', 'West B', b))
  d.shape('zones', 'west_server_1', { concept: 'service', label: 'West server 1', at: [X.server1, Z.below] })
  d.shape('zones', 'west_server_2', { concept: 'service', label: 'West server 2', at: [X.server2, Z.below] })
  d.shape('zones', 'west_database', { concept: 'database', label: 'West database', at: [X.database, Z.below] })

  // Each part above runs on every copy of it below. Beside a request line, which keeps the middle of the side, a
  // dotted line leaves by the south half, and the router puts its one corner over the machine.
  d.link('site', 'west_server_1', linkSpec(runsOn, { from: 'w', fromOffset: ASIDE, to: 'n' }))
  d.link('site', 'west_server_2', linkSpec(runsOn, { from: 'e', fromOffset: ASIDE, to: 'n' }))
  d.link('bookings', 'west_database', linkSpec(runsOn, { from: 'e', to: 'n', via: [[X.database, Z.above]] }))

  // The whole, straight from the south and from high enough that the south edge of the upper sheet lies north
  // of the lower one. The camera looks a little south of the middle, so that the name of the lower sheet stays
  // in sight over the bars at the foot of a window of 1280 by 720.
  d.view('overview', 'Overview', orbitPose([0, 80, 140], 0, 60, 2400))

  return d.build()
}
