import type { ContentBuilder } from '../../builder'
import { addContainer, addNode, addPart, addRunning, addSheet, goes } from './deployment'

/** West to east (x): the ingress, the gateway, the queue between the gateway and the rentals service, and the rentals service. */
const X = { ingress: -540, gateway: -200, queue: 160, rentals: 520 } as const

/** North to south (z): the row, and the queue south of it. */
const Z = { row: -100, queue: 140 } as const

/**
 * Inside the service cluster: a request comes in by the ingress and reaches one of three copies of the
 * gateway, which calls one of two copies of the rentals service, all in one row from west to east. The one
 * pod of the queue stands south of the row, between the two: what a dock reports goes down to it and up
 * again, each of the two lines with its one written bend on the row of the queue.
 */
export function addInsideCluster(d: ContentBuilder): void {
  addSheet(d)
  addPart(d, 'ingress', 'Ingress', [X.ingress, Z.row])
  addRunning(d, ['gateway_pods', 'Gateway pods', '3 copies'], 'gateway', [X.gateway, Z.row])
  addNode(d, 'queue_pod', 'Queue pod', '1 copy', X.queue - 130, X.queue + 130, Z.queue - 105, Z.queue + 65)
  addContainer(d, 'dock_events', [X.queue, Z.queue])
  addRunning(d, ['rentals_pods', 'Rentals pods', '2 copies'], 'rentals', [X.rentals, Z.row])

  d.link('ingress', 'gateway', { ...goes('HTTPS'), from: 'e', to: 'w' })
  d.link('gateway', 'rentals', { ...goes('JSON/HTTPS'), from: 'e', to: 'w' })
  d.link('gateway', 'dock_events', { ...goes('AMQP'), from: 's', to: 'w', via: [[X.gateway, Z.queue]] })
  d.link('dock_events', 'rentals', { ...goes('AMQP'), from: 'e', to: 's', via: [[X.rentals, Z.queue]] })
}
