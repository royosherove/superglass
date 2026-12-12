import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { LinkSpec, Point, ShapeSpec } from '../builder'
import { explain } from '../explain'
import { background } from '../palette'
import { BALANCER, CALLS, CAST, NODES } from './cast'
import type { ContainerKey, NodeKey } from './cast'
import { openContainers } from './containersOpen'
import { goes, nodeBetween, nodeRound, SHEET } from './inside/deployment'
import { ENDS, NODES_INSIDE, openRows } from './insides'

/**
 * "Where a bike share runs": a C4 deployment diagram of the bike share of "A bike share in three levels".
 *
 * Each container of that model stands in the node that runs it, with the very words it has there: the cast of
 * the bike share says both. A node is the pack's deployment node, a zone that holds other shapes, and it is
 * worded as C4 words a node: its name, and under it in square brackets what it is, with its technology after a
 * colon. On the west are the three devices out in the city, one under the other: the rider's phone, the
 * mechanic's laptop and the dock in the street. East of them is the cloud region, a node that holds nodes: the
 * service cluster, the database server, and north of the cluster the payments server, which runs the payments
 * service alone. The load balancer in front of the cluster runs no container, so it is an infrastructure node.
 *
 * It is one sheet that reads from west to east. The three devices reach the load balancer, and from there the
 * calls of the cast run between the containers in the cloud. A line says only how it goes: what goes over it
 * is said in the model.
 *
 * Each container opens the diagram that it opens in the model, and a call between two containers says the same
 * shape inside that it comes out of or goes in at. A machine that the list of the machines' diagrams names opens
 * a diagram of what this sheet leaves out to stay readable, and a call that reaches the load balancer says that
 * it goes in at the web firewall.
 *
 * The drawing is marked as a picture: it shows where the bike share runs, and is no factory to run.
 */

/** West to east (x): the devices, the load balancer, and the gateway, the rentals service and the database in one row. */
const X = { device: -600, balancer: -300, gateway: -20, rentals: 300, database: 600 } as const

/** North to south (z): the three devices' rows, with everything in the cloud region on the middle one but the payments service, which stands north of the rentals service, and the queue, which stands south of it. */
const Z = { north: -220, row: 0, south: 220, queue: 200 } as const

/** Where each container stands. */
const AT: Readonly<Record<ContainerKey, Point>> = {
  riders_app: [X.device, Z.north],
  workshop_page: [X.device, Z.row],
  dock: [X.device, Z.south],
  gateway: [X.gateway, Z.row],
  dock_events: [X.rentals, Z.queue],
  rentals: [X.rentals, Z.row],
  payments: [X.rentals, Z.north],
  database: [X.database, Z.row],
}

/** A machine of the cast round what stands between these edges. */
const node = (key: NodeKey, west: number, east: number, north: number, south: number): ShapeSpec => nodeBetween(NODES[key].name, NODES[key].technology, west, east, north, south)

/** A machine of the cast round the one container that it runs. */
const round = (key: NodeKey, at: Point): ShapeSpec => nodeRound(NODES[key].name, NODES[key].technology, at)

/** Where a call that reaches the load balancer goes in, one level down: its web firewall, the first thing a request meets. */
const THROUGH_FIREWALL: Pick<LinkSpec, 'toInside'> = { toInside: 'web_firewall' }

/** How each call between two containers in the cloud is drawn, by the key of its line: the sides it leaves and arrives by. */
const ROUTES: Readonly<Record<string, LinkSpec>> = {
  gateway_to_rentals: { from: 'e', to: 'w' },
  gateway_to_dock_events: { from: 's', fromOffset: 0.5, to: 'w' },
  dock_events_to_rentals: { from: 'n', to: 's' },
  rentals_to_database: { from: 'e', to: 'w' },
  rentals_to_payments: { from: 'n', to: 's' },
}

export function c4Deployment(theme?: string): ArchDocument {
  const d = startDiagram('Where a bike share runs', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('deployment', SHEET)

  d.shape('deployment', 'phone', round('phone', AT.riders_app))
  d.shape('deployment', 'laptop', round('laptop', AT.workshop_page))
  d.shape('deployment', 'street', round('street', AT.dock))
  d.shape('deployment', 'region', node('region', -460, 740, -380, 300))
  d.shape('deployment', 'cluster', node('cluster', -160, 440, -120, 280))
  d.shape('deployment', 'database_server', node('database_server', 490, 710, -135, 95))
  d.shape('deployment', 'payments_server', round('payments_server', AT.payments))

  for (const key of Object.keys(CAST) as ContainerKey[]) d.shape('deployment', key, { concept: CAST[key].concept, label: CAST[key].label, at: AT[key] })
  d.shape('deployment', 'balancer', { ...BALANCER, at: [X.balancer, Z.row] })

  d.link('riders_app', 'balancer', { ...goes('HTTPS'), from: 'e', to: 'n', via: [[X.balancer, Z.north]], ...THROUGH_FIREWALL })
  d.link('workshop_page', 'balancer', { ...goes('HTTPS'), from: 'e', to: 'w', ...THROUGH_FIREWALL })
  d.link('dock', 'balancer', { ...goes('HTTPS'), from: 'e', to: 's', via: [[X.balancer, Z.south]], ...THROUGH_FIREWALL })
  d.link('balancer', 'gateway', { ...goes('HTTPS'), from: 'e', to: 'w' })
  for (const { from, to, how } of CALLS) {
    const key = `${from}_to_${to}`
    if (ROUTES[key]) d.link(from, to, { ...goes(how), ...ROUTES[key], ...ENDS[key] })
  }

  const inside = openContainers(d)
  openRows(d, NODES_INSIDE)
  return explain(d.build(), inside)
}
