import type { ContentBuilder } from '../../builder'
import { addBalancer, addContainer, addNode, addPart, addSheet, goes } from './deployment'

/** West to east (x): the load balancer, the lane where its two lines turn, the gateways, the databases, the backups. */
const X = { balancer: -540, lane: -350, gateway: -120, database: 200, backups: 540 } as const

/** How far north and how far south of the load balancer the two zones' rows stand. */
const ROW = 180

/** An availability zone on its row: its gateway on the west and its copy of the rentals database on the east. */
function addZone(d: ContentBuilder, letter: 'a' | 'b', z: number): void {
  addNode(d, `zone_${letter}`, `Zone ${letter.toUpperCase()}`, 'availability zone', X.gateway - 120, X.database + 120, z - 135, z + 95)
  addContainer(d, 'gateway', [X.gateway, z], `gateway_${letter}`)
  addContainer(d, 'database', [X.database, z], `database_${letter}`)
}

/**
 * The region, zone by zone: the load balancer on the west sends each request to the gateway of one of two
 * availability zones, Zone A on the north row and Zone B on the south row; its two lines leave it side by
 * side and turn in the lane, each with its one written bend on the row of its zone. Each zone holds a copy of
 * the rentals database, one straight over the other: the database of Zone A copies every change to the
 * database of Zone B, and is copied each night to the backups east of it.
 */
export function addRegionByZone(d: ContentBuilder): void {
  addSheet(d)
  addBalancer(d, [X.balancer, 0])
  addZone(d, 'a', -ROW)
  addZone(d, 'b', ROW)
  addPart(d, 'backups', 'Backups', [X.backups, -ROW])

  d.link('balancer', 'gateway_a', { ...goes('HTTPS'), from: 'e', fromOffset: -0.5, to: 'w', via: [[X.lane, -ROW]] })
  d.link('balancer', 'gateway_b', { ...goes('HTTPS'), from: 'e', fromOffset: 0.5, to: 'w', via: [[X.lane, ROW]] })
  d.link('database_a', 'database_b', { ...goes('replication'), from: 's', to: 'n' })
  d.link('database_a', 'backups', { ...goes('nightly copy'), from: 'e', to: 'w' })
}
