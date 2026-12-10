import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { LinkSpec, ShapeSpec } from '../builder'
import { background, layerTint } from '../palette'
import { boxed, CONTAINERS } from './c4Model'

/**
 * "Where a bike share runs": a C4 deployment diagram of the bike share of "A bike share in three levels".
 *
 * Each container of that model stands in the node that runs it, with the very words it has there. A node is the
 * pack's deployment node, a zone that holds other shapes, and it is worded as C4 words a node: its name, and
 * under it in square brackets what it is, with its technology after a colon. On the west are the three devices
 * out in the city, one under the other: the rider's phone, the mechanic's laptop and the dock in the street.
 * East of them is the cloud region, a node that holds nodes: the service cluster and the database server. The
 * load balancer in front of the cluster runs no container, so it is an infrastructure node.
 *
 * It is one sheet that reads from west to east. The three devices reach the load balancer, and from there the
 * lines run as they do between the containers of the model. A line says only how it goes: what goes over it is
 * said in the model.
 *
 * The drawing is marked as a picture: it shows where the bike share runs, and is no factory to run.
 */

/** West to east (x): the devices, the load balancer, and the gateway, the rentals service and the database in one row. */
const X = { device: -600, balancer: -300, gateway: -20, rentals: 300, database: 600 } as const

/** North to south (z): the three devices' rows, with everything in the cloud region on the middle one but the queue, which stands south of the rentals service. */
const Z = { north: -220, row: 0, south: 220, queue: 200 } as const

/** A deployment node round what stands between these edges, with its two lines of name inside its north edge. */
function node(name: string, technology: string | undefined, west: number, east: number, north: number, south: number): Pick<ShapeSpec, 'concept' | 'label' | 'at' | 'size'> {
  return { concept: 'c4-deployment-node', label: boxed(name, 'Deployment node', technology), at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } }
}

/** A device out in the city: a node round the one container that stands at `z`. */
const device = (name: string, technology: string, z: number) => node(name, technology, X.device - 120, X.device + 120, z - 120, z + 80)

/** Every line is solid and says how it goes. */
const goes = (how: string): LinkSpec => ({ style: { dash: 'solid' }, label: `[${how}]` })

export function c4Deployment(theme?: string): ArchDocument {
  const d = startDiagram('Where a bike share runs', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('deployment', { name: 'Deployment', color: layerTint('blue') })

  d.shape('deployment', 'phone', device("Rider's phone", 'iOS, Android', Z.north))
  d.shape('deployment', 'laptop', device("Mechanic's laptop", 'browser', Z.row))
  d.shape('deployment', 'street', device('Dock in the street', 'Linux', Z.south))
  d.shape('deployment', 'region', node('Cloud region', undefined, -460, 740, -340, 300))
  d.shape('deployment', 'cluster', node('Service cluster', 'Kubernetes', -160, 440, -120, 280))
  d.shape('deployment', 'database_server', node('Database server', 'Linux', 490, 710, -135, 95))

  d.shape('deployment', 'riders_app', { ...CONTAINERS.riders_app, at: [X.device, Z.north] })
  d.shape('deployment', 'workshop_page', { ...CONTAINERS.workshop_page, at: [X.device, Z.row] })
  d.shape('deployment', 'dock', { ...CONTAINERS.dock, at: [X.device, Z.south] })
  d.shape('deployment', 'balancer', { concept: 'c4-infrastructure-node', label: boxed('Load balancer', 'Infrastructure node'), at: [X.balancer, Z.row] })
  d.shape('deployment', 'gateway', { ...CONTAINERS.gateway, at: [X.gateway, Z.row] })
  d.shape('deployment', 'dock_events', { ...CONTAINERS.dock_events, at: [X.rentals, Z.queue] })
  d.shape('deployment', 'rentals', { ...CONTAINERS.rentals, at: [X.rentals, Z.row] })
  d.shape('deployment', 'database', { ...CONTAINERS.database, at: [X.database, Z.row] })

  d.link('riders_app', 'balancer', { ...goes('HTTPS'), from: 'e', to: 'n', via: [[X.balancer, Z.north]] })
  d.link('workshop_page', 'balancer', { ...goes('HTTPS'), from: 'e', to: 'w' })
  d.link('dock', 'balancer', { ...goes('HTTPS'), from: 'e', to: 's', via: [[X.balancer, Z.south]] })
  d.link('balancer', 'gateway', { ...goes('HTTPS'), from: 'e', to: 'w' })
  d.link('gateway', 'rentals', { ...goes('JSON/HTTPS'), from: 'e', to: 'w' })
  d.link('gateway', 'dock_events', { ...goes('AMQP'), from: 's', fromOffset: 0.5, to: 'w' })
  d.link('dock_events', 'rentals', { ...goes('AMQP'), from: 'n', to: 's' })
  d.link('rentals', 'database', { ...goes('SQL'), from: 'e', to: 'w' })

  return d.build()
}
