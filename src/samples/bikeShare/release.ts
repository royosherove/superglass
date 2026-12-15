import type { ArchDocument } from '../../model/types'
import { linkSpec, startDiagram } from '../builder'
import type { LinkSpec, Point, ShapeSpec } from '../builder'
import { background, fill, layerTint, lineColor } from '../palette'

/**
 * "A release, rolled out in steps": a city's bike share brings a new version of its rentals service into use
 * in four phases. Riders reach four servers through a load balancer, the servers keep the rentals in one
 * database, and a monitor watches the load balancer.
 *
 * Before, all four servers run the old version. With "Canary" the first server of the new version takes the
 * place of an old one, with "Midway" a second, and with "After" the last two: one request in four meets the
 * new version first, then half of them, then all.
 *
 * A phase moves nothing, so a new server is a shape of its own, straight below the old one it replaces. With
 * all phases at once the drawing still reads as one picture: the old servers are the row north of the middle
 * line, the new ones the row south of it, green like the requests to and from them. Only the servers say a
 * phase: a connector comes and goes with the shapes it joins.
 *
 * Requests go out on the outside and end in the middle: the old servers are reached along a line north of their
 * row, the new ones along a line south of theirs, and every server reaches the database along the middle line.
 * So two connectors run along one line only where they leave or reach the same shape, and each can be followed.
 *
 * The drawing is marked as a picture: it shows what is in use, and is no factory to run.
 */

/** From one column to the next: room for the widest picture a theme draws, and for a lane beside it. */
const PITCH = 280

/** Column centres (x), west to east: the riders, the load balancer, the four servers, the database. */
const col = (n: number) => (n - 3) * PITCH

/** Rows (z), north to south. The riders, the load balancer and the database stand on the middle line; `above` and `below` are the lines out to the servers. */
const Z = { above: -240, old: -100, line: 60, fresh: 220, below: 360 } as const

/** The lane between the load balancer and the first servers: every request to a new server starts down it. */
const FIRST_LANE = col(1) + PITCH / 2

/**
 * The way from the load balancer to a new server, which it reaches from the lane west of it: down the first
 * lane, and for every server but the first along the line south of the row and up that lane.
 */
function toNewServer(lane: number): Point[] {
  const down: Point[] = [[FIRST_LANE, Z.line]]
  return lane === FIRST_LANE ? [...down, [lane, Z.fresh]] : [...down, [FIRST_LANE, Z.below], [lane, Z.below], [lane, Z.fresh]]
}

/** The phase in which each server is replaced, from the first server to the fourth. */
const REPLACED_IN = ['canary', 'midway', 'after', 'after'] as const

/** A request on its way from a rider to the database. */
const request: LinkSpec = { style: { dash: 'solid' } }
/** What the monitor reads: dotted, and nothing travels along it. */
const watched: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** A server of the new version is green; a server of the old one keeps the colour the Library gives it. */
const newVersion: Pick<ShapeSpec, 'style'> = { style: { fill: fill('green') } }
/** A request to or from a server of the new version is green as well. */
const toOrFromNew: LinkSpec = linkSpec(request, { style: { color: lineColor('green') } })

export function releaseInSteps(theme?: string): ArchDocument {
  const d = startDiagram('A release, rolled out in steps', { background: background('blueprint'), shapeTheme: theme, picture: true })

  d.phases([
    { key: 'before', name: 'Before', about: 'Four servers of the old version answer every rider.' },
    { key: 'canary', name: 'Canary', about: 'The first server of the new version replaces an old one: one request in four meets the new version.' },
    { key: 'midway', name: 'Midway', about: 'Two servers run each version: half of the requests meet the new one.' },
    { key: 'after', name: 'After', about: 'All four servers run the new version, and the old ones are gone.' },
  ])

  d.layer('rentals', { name: 'Rentals', color: layerTint('blue') })

  d.shape('rentals', 'riders', { concept: 'user', label: 'Riders', at: [col(0), Z.line] })
  d.shape('rentals', 'balancer', { concept: 'net-load-balancer', label: 'Load balancer', at: [col(1), Z.line] })
  d.shape('rentals', 'monitor', { concept: 'monitoring', label: 'Monitor', at: [col(0), Z.above] })
  d.shape('rentals', 'database', { concept: 'database', label: 'Rentals database', at: [col(6), Z.line] })

  d.link('riders', 'balancer', linkSpec(request, { from: 'e', to: 'w' }))
  // Beside the line to the old servers, which leaves by the middle of the same side: one corner, found by the router.
  d.link('balancer', 'monitor', linkSpec(watched, { from: 'n', fromOffset: -0.5, to: 'e' }))

  REPLACED_IN.forEach((phase, index) => {
    const n = index + 1
    const x = col(index + 2)
    /** The lanes west and east of this pair of servers. */
    const [west, east] = [x - PITCH / 2, x + PITCH / 2]
    d.shape('rentals', `old_${n}`, { concept: 'service', label: `Old server ${n}`, at: [x, Z.old], until: phase })
    d.shape('rentals', `new_${n}`, { ...newVersion, concept: 'service', label: `New server ${n}`, at: [x, Z.fresh], phase })
    d.link('balancer', `old_${n}`, linkSpec(request, { from: 'n', to: 'n', via: [[col(1), Z.above], [x, Z.above]] }))
    d.link('balancer', `new_${n}`, linkSpec(toOrFromNew, { from: 'e', to: 'w', via: toNewServer(west) }))
    // On to the database: from an old server down the lane east of it, from a new server straight up, both onto the middle line.
    d.link(`old_${n}`, 'database', linkSpec(request, { from: 'e', to: 'w', via: [[east, Z.old], [east, Z.line]] }))
    d.link(`new_${n}`, 'database', linkSpec(toOrFromNew, { from: 'n', to: 'w', via: [[x, Z.line]] }))
  })

  return d.build()
}
