import { CLASSIC_THEME } from '../../art/registry'
import { conceptById, conceptLook } from '../../model/defaults'
import type { ShapeSpec } from '../builder'

/**
 * The cast of the bike share: its containers, the calls between them and the machine that runs each, written
 * once for every drawing of the bike share. A container has the same words wherever it stands and runs on the
 * same machine in every drawing. Where it stands free of a machine it is drawn as the shape of its kind, and in
 * a machine or beside its copy as its C4 shape.
 */

/** The words on a C4 box: its name, and under it its kind in square brackets, with the technology after a colon where it has one. */
export const boxed = (name: string, kind: string, technology?: string): string => `${name}\n[${technology ? `${kind}: ${technology}` : kind}]`

/** A container: the C4 shape and the words it is drawn with, what a person reads who asks about it, and the shape of its kind where the app has one. */
interface Container extends Required<Pick<ShapeSpec, 'concept' | 'label'>> {
  says: string
  /** The shape of the pack "Architecture" that shows what kind of thing the container is, by its id. */
  shapeOfKind?: string
}

/** The eight containers by their keys. */
export const CAST = {
  riders_app: { concept: 'c4-container', shapeOfKind: 'client', label: boxed("Rider's app", 'Container', 'Flutter'), says: 'Shows where the bikes are, asks for one to be freed and reports a broken one.' },
  workshop_page: { concept: 'c4-container', shapeOfKind: 'client', label: boxed('Workshop page', 'Container', 'React'), says: 'Lists the broken bikes for the mechanic, who marks each as repaired.' },
  dock: { concept: 'c4-container', label: boxed('Dock', 'Container', 'C'), says: 'The program in each dock: it checks the code that a rider types, frees the bike and reports when one is taken or back, or when a lock fails.' },
  gateway: { concept: 'c4-container', shapeOfKind: 'gateway', label: boxed('Gateway', 'Container', 'Go'), says: 'The one way in for the app, the workshop page and the docks, where each caller is checked.' },
  dock_events: { concept: 'c4-queue', shapeOfKind: 'queue', label: boxed('Dock events', 'Container', 'RabbitMQ'), says: 'Holds what the docks report until the rentals service has read it.' },
  rentals: { concept: 'c4-container', shapeOfKind: 'service', label: boxed('Rentals', 'Container', 'Java'), says: 'Follows every ride, from the bike taken to the bike back, and works out what it costs.' },
  payments: { concept: 'c4-container', shapeOfKind: 'service', label: boxed('Payments', 'Container', 'Java'), says: 'Asks the payment provider to charge each ride, with keys that no other service holds.' },
  database: { concept: 'c4-database', shapeOfKind: 'database', label: boxed('Rentals database', 'Container', 'MySQL'), says: 'Keeps the riders, the bikes, the docks, every ride and every repair.' },
} as const satisfies Record<string, Container>

export type ContainerKey = keyof typeof CAST

/**
 * By how much the shape of a kind is drawn larger than its own size, in width and depth alike: the pipe of a
 * queue is 64 deep, too shallow for the two lines of a container's words until it is an eighth larger.
 */
const LARGER: Readonly<Record<string, number>> = { queue: 1.125 }

/** The size of a shape of the catalogue as Classic shapes draws it, times a factor in width and depth alike. */
function sizeTimes(shape: string, factor: number): ShapeSpec['size'] {
  const drawn = conceptById(shape)
  if (!drawn) throw new Error(`the cast of the bike share names the shape "${shape}", which the app does not have`)
  const { width, depth } = conceptLook(drawn, CLASSIC_THEME).size
  return { width: width * factor, depth: depth * factor }
}

/** A container where it stands free of a machine: the shape of its kind with its C4 words, or its C4 shape where it names no kind. */
export function standingFree(key: ContainerKey): Pick<ShapeSpec, 'concept' | 'label' | 'size'> {
  const { concept, label, shapeOfKind }: Container = CAST[key]
  if (!shapeOfKind) return { concept, label }
  const larger = LARGER[shapeOfKind]
  return { concept: shapeOfKind, label, ...(larger ? { size: sizeTimes(shapeOfKind, larger) } : {}) }
}

/** A call from one container to another: what goes over it, and how. */
interface Call {
  from: ContainerKey
  to: ContainerKey
  what: string
  how: string
}

/** The eight calls between the containers. */
export const CALLS: readonly Call[] = [
  { from: 'riders_app', to: 'gateway', what: 'Asks for a bike', how: 'JSON/HTTPS' },
  { from: 'workshop_page', to: 'gateway', what: 'Gets broken bikes', how: 'JSON/HTTPS' },
  { from: 'dock', to: 'gateway', what: 'Sends each report', how: 'JSON/HTTPS' },
  { from: 'gateway', to: 'rentals', what: 'Passes on each request', how: 'JSON/HTTPS' },
  { from: 'gateway', to: 'dock_events', what: 'Queues each report', how: 'AMQP' },
  { from: 'dock_events', to: 'rentals', what: 'Delivers each report', how: 'AMQP' },
  { from: 'rentals', to: 'database', what: 'Reads and writes', how: 'SQL' },
  { from: 'rentals', to: 'payments', what: 'Asks for each charge', how: 'JSON/HTTPS' },
]

export type NodeKey = 'phone' | 'laptop' | 'street' | 'region' | 'cluster' | 'database_server' | 'payments_server'

/** The machines by their keys: the name of each, and what it is made of where a drawing says it. */
export const NODES: Readonly<Record<NodeKey, { name: string; technology?: string }>> = {
  phone: { name: "Rider's phone", technology: 'iOS, Android' },
  laptop: { name: "Mechanic's laptop", technology: 'browser' },
  street: { name: 'Dock in the street', technology: 'Linux' },
  region: { name: 'Cloud region' },
  cluster: { name: 'Service cluster', technology: 'Kubernetes' },
  database_server: { name: 'Database server', technology: 'Linux' },
  payments_server: { name: 'Payments server', technology: 'Linux' },
}

/** The load balancer in front of the service cluster: it runs no container, so it is an infrastructure node. */
export const BALANCER = { concept: 'c4-infrastructure-node', label: boxed('Load balancer', 'Infrastructure node') } as const satisfies Pick<ShapeSpec, 'concept' | 'label'>

/** Where each container and the load balancer runs: the machines round it, the innermost first. */
export const RUNS_IN: Readonly<Record<ContainerKey | 'balancer', readonly NodeKey[]>> = {
  riders_app: ['phone'],
  workshop_page: ['laptop'],
  dock: ['street'],
  balancer: ['region'],
  gateway: ['cluster', 'region'],
  dock_events: ['cluster', 'region'],
  rentals: ['cluster', 'region'],
  payments: ['payments_server', 'region'],
  database: ['database_server', 'region'],
}
