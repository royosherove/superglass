import type { ArchDocument } from '../../model/types'
import { linkSpec, startDiagram } from '../builder'
import type { ContentBuilder, LinkSpec, PhasedSpec, Point, ShapeSpec } from '../builder'
import { background, layerTint } from '../palette'

/**
 * "From one server to two regions": the booking site of a city's bike share in the cloud, as it grows in three
 * phases. Everything stands inside the zones of the pack Cloud, one inside the other: a cloud account holds a
 * region, the region a virtual network, and the network a public subnet and a private one.
 *
 * With "One server" the riders reach one server in the public subnet, and it keeps its bookings in a database
 * in the private subnet. With "Balanced" the server moves into the private subnet, behind a load balancer that
 * comes in where it stood and shares the riders between it and a second server. With "Two regions" a second
 * region runs the same site with a database of its own, and a router in the account sends each rider to the
 * nearer region.
 *
 * One shape moves and no zone grows: the first server of the western region is one shape in every phase and
 * says where it stands from "Balanced" on. The western region is as large in the first phase as the last one
 * needs it, and the load balancer comes in straight south of where the server stood. With all phases at once
 * every shape is drawn where it starts, so the western server stands in the public subnet, north of its load
 * balancer, and the drawing still reads as one picture, west to east: the riders, then the two regions side by
 * side, and the router south-west of them, where its line to the eastern region runs under the western one.
 *
 * A connector comes and goes with the shapes that it joins. Two say a phase of their own: the line from the
 * riders straight to the server is gone from "Balanced", where the load balancer stands between them, and the
 * line from the riders straight to the western load balancer is gone from "Two regions", where the router
 * stands between the two and both of them stay. A bend made by hand is drawn only while both ends of its
 * connector stand where they start: the bends of the lines at the western server are those of its first place,
 * and from "Balanced" on the app works those two routes out, each with one corner.
 *
 * The drawing says nothing of how work runs: it shows where the site runs.
 */

/** West to east (x): the riders, the router, the lane in which the router's lines turn north to the western region, and the load balancer of each region. */
const X = { riders: -1240, router: -920, lane: -780, west: -540, east: 520 } as const

/** From a region's load balancer east to its servers and to its database, and to the lanes in which a line to each turns. */
const EAST = { servers: 300, database: 580, toServers: 140, toDatabase: 440 } as const

/**
 * North to south (z): the row of the western server in the first phase, the first server of two, the riders with
 * each load balancer and database, the second server; and south of the regions the row of the router.
 */
const Z = { first: -200, upper: -100, middle: 0, lower: 100, router: 380 } as const

/**
 * Round the south-west corner of the western server where it starts: the row between its name and the load
 * balancer south of it, and how far west of both the line turns north, inside the public subnet.
 */
const ROUND = { row: -70, west: 110 } as const

/** From a zone's edge to what it holds, and the taller room inside its north edge, where its name stands: 40 apart, so that the middle of every zone stays on the grid. */
const ROOM = { beside: 30, name: 70 } as const

/** A rectangle on the sheet, by its four edges. */
export interface Box {
  west: number
  east: number
  north: number
  south: number
}

/** The zone round a zone, with room for its own name. */
export const round = (inner: Box): Box => ({ west: inner.west - ROOM.beside, east: inner.east + ROOM.beside, north: inner.north - ROOM.name, south: inner.south + ROOM.beside })

/** A zone of the pack Cloud between these edges, named so that its kind is read first. */
export function zone(concept: string, kind: string, name: string, { west, east, north, south }: Box): ShapeSpec {
  return { concept, label: `${kind}: ${name}`, at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } }
}

type RegionKey = 'west' | 'east'

/** The four zones of a region: the public subnet, the private one, the virtual network round both and the region round that. */
interface Frames {
  open: Box
  closed: Box
  network: Box
  whole: Box
}

/** The zones of a region, the same for both: each subnet reaches from above the first server's row to below the second server of two. */
function framesOf(key: RegionKey): Frames {
  const [front, north, south] = [X[key], Z.first - 110, Z.lower + 130]
  const open: Box = { west: front - 130, east: front + 130, north, south }
  const closed: Box = { west: front + EAST.servers - 150, east: front + EAST.database + 150, north, south }
  const network = round({ ...open, east: closed.east })
  return { open, closed, network, whole: round(network) }
}

const FRAMES: Readonly<Record<RegionKey, Frames>> = { west: framesOf('west'), east: framesOf('east') }

/** The lane between the two regions, in which the line from the router to the eastern one turns north. */
const BETWEEN = (FRAMES.west.whole.east + FRAMES.east.whole.west) / 2

/** The key of the phase with which the western region gains its load balancer and its first server moves behind it. */
const BALANCED = 'balanced'

/** A request on its way from a rider to a database: every connector of "From one server to two regions" is one. */
export const request: LinkSpec = { style: { dash: 'solid' } }

/**
 * One region with everything in it: the region, its virtual network and the two subnets, the load balancer in
 * the public subnet, and the two servers and the database in the private one. `when` is the phase that the
 * region comes in with: absent, its zones, its database and its first server are there from the first, the
 * server in the public subnet until "Balanced", and the rest comes in with "Balanced".
 */
function region(d: ContentBuilder, key: RegionKey, name: string, when?: PhasedSpec): void {
  const front = X[key]
  const { open, closed, network, whole } = FRAMES[key]
  const later = when ?? { phase: BALANCED }

  d.shape('site', `${key}_region`, { ...zone('cloud-region', 'Region', name, whole), ...when })
  d.shape('site', `${key}_network`, { ...zone('cloud-virtual-network', 'Virtual network', name, network), ...when })
  d.shape('site', `${key}_public`, { ...zone('cloud-public-subnet', 'Public subnet', name, open), ...when })
  d.shape('site', `${key}_private`, { ...zone('cloud-private-subnet', 'Private subnet', name, closed), ...when })

  d.shape('site', `${key}_balancer`, { concept: 'net-load-balancer', label: `${name} load balancer`, at: [front, Z.middle], ...later })
  d.shape('site', `${key}_database`, { concept: 'database', label: `${name} database`, at: [front + EAST.database, Z.middle], ...when })

  // The first server: where the region is there from the first, it stands in the public subnet until the load balancer comes.
  const [stood, upper]: [Point, Point] = [[front, Z.first], [front + EAST.servers, Z.upper]]
  const first: ShapeSpec = { concept: 'service', label: `${name} server 1`, at: upper, ...when }
  d.shape('site', `${key}_server_1`, when ? first : { ...first, at: stood, moves: [{ from: BALANCED, to: upper }] })
  // North out of the load balancer, then east into the server: one corner where the server stands in the private subnet. Where the
  // western one starts, straight north of its load balancer, the line goes round its south-west corner instead.
  const row = when ? Z.upper : Z.first
  const bends: Point[] = when ? [[front, row]] : [[front, ROUND.row], [front - ROUND.west, ROUND.row], [front - ROUND.west, row]]
  d.link(`${key}_balancer`, `${key}_server_1`, linkSpec(request, { from: 'n', to: 'w', via: bends }))
  d.link(`${key}_server_1`, `${key}_database`, linkSpec(request, { from: 'e', to: 'n', via: [[front + EAST.database, row]] }))

  const [toServers, toDatabase] = [front + EAST.toServers, front + EAST.toDatabase]
  d.shape('site', `${key}_server_2`, { concept: 'service', label: `${name} server 2`, at: [front + EAST.servers, Z.lower], ...later })
  d.link(`${key}_balancer`, `${key}_server_2`, linkSpec(request, { from: 'e', to: 'w', via: [[toServers, Z.middle], [toServers, Z.lower]] }))
  d.link(`${key}_server_2`, `${key}_database`, linkSpec(request, { from: 'e', to: 'w', via: [[toDatabase, Z.lower], [toDatabase, Z.middle]] }))
}

export function oneServerToTwoRegions(theme?: string): ArchDocument {
  const d = startDiagram('From one server to two regions', { background: background('blueprint'), shapeTheme: theme })

  d.phases([
    { key: 'one', name: 'One server', about: 'Riders reach one server in the public subnet, which keeps its bookings in a database in the private subnet.' },
    { key: BALANCED, name: 'Balanced', about: 'The server moves into the private subnet, behind a new load balancer that shares the riders between it and a second server.' },
    { key: 'regions', name: 'Two regions', about: 'A second region runs the same site with its own database, and a router sends each rider to the nearer region.' },
  ])

  d.layer('site', { name: 'Booking site', color: layerTint('blue') })

  // Each zone is drawn before what it holds: the account round the router and both regions first.
  const [west, east] = [FRAMES.west.whole, FRAMES.east.whole]
  d.shape('site', 'account', zone('cloud-account', 'Cloud account', 'Bike share', round({ west: X.router - 150, east: east.east, north: west.north, south: Z.router + 110 })))

  d.shape('site', 'riders', { concept: 'user', label: 'Riders', at: [X.riders, Z.middle] })
  region(d, 'west', 'West')
  region(d, 'east', 'East', { phase: 'regions' })

  d.shape('site', 'router', { concept: 'gateway', label: 'Region router', at: [X.router, Z.router], phase: 'regions' })

  // The first phase: the riders reach the server straight. From "Balanced" the load balancer stands between them: this line says the phase itself.
  d.link('riders', 'west_server_1', linkSpec(request, { from: 'n', to: 'w', via: [[X.riders, Z.first]], until: 'balanced' }))
  // From "Two regions" the router stands between the riders and the load balancer, and both of them stay: this line says the phase itself.
  d.link('riders', 'west_balancer', linkSpec(request, { from: 'e', to: 'w', until: 'regions' }))
  // Beside that line, which leaves by the middle of the same side: one corner, found by the router of lines.
  d.link('riders', 'router', linkSpec(request, { from: 'e', fromOffset: 0.5, to: 'n' }))
  // The name of a shape stands under it, so no line leaves by a south side: both leave the router east, one turns north in the lane and the other runs on under the western region.
  d.link('router', 'west_balancer', linkSpec(request, { from: 'e', to: 'w', via: [[X.lane, Z.router], [X.lane, Z.middle]] }))
  d.link('router', 'east_balancer', linkSpec(request, { from: 'e', to: 'w', via: [[BETWEEN, Z.router], [BETWEEN, Z.middle]] }))

  return d.build()
}
