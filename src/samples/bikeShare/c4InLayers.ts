import type { ArchDocument } from '../../model/types'
import { orbitPose, startDiagram } from '../builder'
import type { ContentBuilder, LinkSpec, Point, ShapeSpec } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { BALANCER, boxed, CALLS, CAST, NODES } from './cast'
import type { ContainerKey, NodeKey } from './cast'
import { openInsides, SEEN_INSIDE } from './containersOpen'
import { ENDS, NODES_INSIDE, openRows, THROUGH_FIREWALL } from './insides'

/**
 * "A bike share in layers": a C4 model of a city's bike share on three layers, one over the other.
 *
 * Each container on one sheet and its copy in the machine that runs it on the sheet below, joined by a line:
 * flat, they are two cards that nothing joins.
 *
 * The top layer holds the people who use the bike share and the systems of others that it leans on. The middle
 * layer holds its eight containers and the calls between them. The bottom layer holds the machines, each a
 * deployment node round a copy of every container that it runs. A solid line with words says that one thing
 * uses another, between two layers as on one. A dotted line without words runs from a container to its copy
 * and says where the container runs: nothing travels over it.
 *
 * Each container of the middle layer, each person and each system of others opens the diagram that it opens in
 * "A bike share in three levels", and a call between two containers says the same shape inside that it comes
 * out of or goes in at. Each machine and the load balancer opens the diagram that it opens in "Where a bike
 * share runs", and a line that reaches the load balancer says that it goes in at the web firewall. A copy opens
 * nothing: it is the container one sheet up, which opens.
 *
 * Nothing stands over anything, so the drawing reads in the flat view too. The containers stand in the middle,
 * the people and the systems of others north and west of them. A device's copy stands west of its container,
 * and the copy of a container in the cloud stands south of it, in a column that holds nothing else: each
 * dotted line is one straight stretch.
 *
 * The drawing says nothing of how work runs: it shows how the bike share is built.
 */

/** West to east (x): the copies in the devices, the three containers that ask, and a column for each container in the cloud. */
const X = { device: -1100, asks: -760, gateway: -300, queue: 60, rentals: 300, database: 700, payments: 1080 } as const

/** North to south (z): the three rows of the containers, and the row of their copies in the cloud. */
const Z = { north: -360, row: -120, south: 120, cloud: 560 } as const

/** Where each container stands on the middle layer. */
const AT: Readonly<Record<ContainerKey, Point>> = {
  riders_app: [X.asks, Z.north],
  dock: [X.asks, Z.row],
  workshop_page: [X.asks, Z.south],
  gateway: [X.gateway, Z.row],
  dock_events: [X.queue, Z.south],
  rentals: [X.rentals, Z.row],
  database: [X.database, Z.row],
  payments: [X.payments, Z.north],
}

/** The three containers that run on a device out in the city, and the five that run in the cloud. */
const ON_DEVICES = ['riders_app', 'dock', 'workshop_page'] as const satisfies readonly ContainerKey[]
const IN_CLOUD = ['gateway', 'dock_events', 'rentals', 'database', 'payments'] as const satisfies readonly ContainerKey[]

/** Where the copy of each container stands on the bottom layer: west of a container on a device, south of one in the cloud. */
const copyAt = (key: ContainerKey): Point => ((ON_DEVICES as readonly ContainerKey[]).includes(key) ? [X.device, AT[key][1]] : [AT[key][0], Z.cloud])

/** The key of a container's copy on the bottom layer. */
const copyOf = (key: ContainerKey): string => `${key}_runs`

/** A solid line: one thing uses the other. */
const uses: LinkSpec = { style: { dash: 'solid' } }

/** A dotted line from a container to its copy: it says where the container runs, and nothing travels over it. */
const runsHere: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }

/** A line between two machines says only how it goes. */
const overHttps: LinkSpec = { ...uses, label: '[HTTPS]' }

/** A deployment node round what stands between these edges, with its two lines of name inside its north edge. */
function node(key: NodeKey, west: number, east: number, north: number, south: number): ShapeSpec {
  const { name, technology } = NODES[key]
  return { concept: 'c4-deployment-node', label: boxed(name, 'Deployment node', technology), at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } }
}

/** A device out in the city: a node round the one copy that stands at `z`. */
const device = (key: NodeKey, z: number): ShapeSpec => node(key, X.device - 120, X.device + 120, z - 120, z + 80)

/** The people and the systems of others, north and west of the containers, and the lines that go down to the container each one meets. The rider's line goes in at the screen of the app where a rider finds a dock, and the line of the charge at the part of the payment provider that takes it. */
function addOutside(d: ContentBuilder): void {
  d.shape('outside', 'rider', { concept: 'c4-person', label: boxed('Rider', 'Person'), at: [-1000, -640] })
  d.shape('outside', 'mechanic', { concept: 'c4-person', label: boxed('Mechanic', 'Person'), at: [-1000, 300] })
  d.shape('outside', 'maps', { concept: 'c4-external-system', label: boxed('Map service', 'Software system'), at: [-420, -600] })
  d.shape('outside', 'payment_provider', { concept: 'c4-external-system', label: boxed('Payment provider', 'Software system'), at: [X.payments, -600] })

  d.link('rider', 'riders_app', { ...uses, label: 'Finds and rents bikes', from: 'e', to: 'n', toOffset: -0.5, toInside: 'map_screen' })
  d.link('mechanic', 'workshop_page', { ...uses, label: 'Finds bikes to repair', from: 'e', to: 's', via: [[X.asks, 300]] })
  d.link('payments', 'payment_provider', { ...uses, label: 'Orders each charge', from: 'n', to: 's', toInside: 'payments' })
  d.link('riders_app', 'maps', { ...uses, label: 'Gets the street map', from: 'n', fromOffset: 0.5, to: 'w' })
}

/** How each call between two containers is drawn, by the key of its line: the sides it leaves and arrives by, and its bends. */
const ROUTES: Readonly<Record<string, LinkSpec>> = {
  riders_app_to_gateway: { from: 'e', to: 'w', toOffset: -0.7, via: [[X.gateway - 140, Z.north]] },
  workshop_page_to_gateway: { from: 'e', to: 'w', toOffset: 0.7, via: [[X.gateway - 140, Z.south]] },
  dock_to_gateway: { from: 'e', to: 'w' },
  gateway_to_rentals: { from: 'e', to: 'w' },
  gateway_to_dock_events: { from: 's', fromOffset: 0.6, to: 'w' },
  dock_events_to_rentals: { from: 'e', to: 's', toOffset: -0.8 },
  rentals_to_database: { from: 'e', to: 'w' },
  rentals_to_payments: { from: 'n', to: 'w', via: [[X.rentals, Z.north]] },
}

/** The eight containers and the calls between them: what goes over each, and how on a second line; and one level down, the shape that a call comes out of or goes in at. */
function addContainers(d: ContentBuilder): void {
  for (const key of Object.keys(CAST) as ContainerKey[]) d.shape('containers', key, { concept: CAST[key].concept, label: CAST[key].label, at: AT[key] })
  for (const { from, to, what, how } of CALLS) d.link(from, to, { ...uses, label: `${what}\n[${how}]`, ...ROUTES[`${from}_to_${to}`], ...ENDS[`${from}_to_${to}`] })
}

/** The lane west of the devices that their three lines share on the way down to the load balancer. */
const LANE = X.device - 160

/**
 * The machines, each round the copies of what it runs: the three devices in a column on the west, and the cloud
 * region along the south with the load balancer, the service cluster, the database server and the payments
 * server. A dotted line joins each container to its copy. The devices reach the load balancer, where each line
 * goes in at the web firewall, and the load balancer the gateway.
 */
function addMachines(d: ContentBuilder): void {
  d.shape('runs', 'phone', device('phone', Z.north))
  d.shape('runs', 'street', device('street', Z.row))
  d.shape('runs', 'laptop', device('laptop', Z.south))
  d.shape('runs', 'region', node('region', -860, 1260, 360, 720))
  d.shape('runs', 'cluster', node('cluster', -580, 420, 440, 640))
  d.shape('runs', 'database_server', node('database_server', 460, 820, 420, 660))
  d.shape('runs', 'payments_server', node('payments_server', 860, 1220, 440, 640))
  d.shape('runs', 'balancer', { ...BALANCER, at: [-700, Z.cloud] })

  for (const key of Object.keys(CAST) as ContainerKey[]) d.shape('runs', copyOf(key), { concept: CAST[key].concept, label: CAST[key].label, at: copyAt(key) })
  for (const key of ON_DEVICES) d.link(key, copyOf(key), { ...runsHere, from: 'w', to: 'e' })
  for (const key of IN_CLOUD) d.link(key, copyOf(key), { ...runsHere, from: 's', to: 'n' })

  for (const key of ON_DEVICES) d.link(copyOf(key), 'balancer', { ...overHttps, from: 'w', to: 'w', via: [[LANE, AT[key][1]], [LANE, Z.cloud]], ...THROUGH_FIREWALL })
  d.link('balancer', copyOf('gateway'), { ...overHttps, from: 'e', to: 'w' })
}

/** Where each container runs, in a sentence: what a person reads who asks about its copy or about the dotted line to it. */
const RUNS: Readonly<Record<ContainerKey, string>> = {
  riders_app: "The rider's app runs on a rider's phone.",
  dock: "The dock's program runs on the computer of a dock.",
  workshop_page: "The workshop page runs in the browser of a mechanic's laptop.",
  gateway: 'The gateway runs in the service cluster.',
  dock_events: 'The queue of dock events runs in the service cluster.',
  rentals: 'The rentals service runs in the service cluster.',
  database: 'The rentals database runs on the database server.',
  payments: 'The payments service runs on the payments server.',
}

/** What a shape that opens a diagram is or does, and after it what a person sees inside. */
const opening = (shape: string, says: string): Explained => ({ shapes: [shape], says: [`${says} ${SEEN_INSIDE[shape]}`] })

/** What each shape is or does, a shape that opens a diagram last with what it opens, and what each dotted line says. */
const EXPLAINED: readonly Explained[] = [
  opening('rider', 'Rents a bike with the app, rides it and leaves it at a dock.'),
  opening('mechanic', 'Repairs the bikes that riders report as broken.'),
  opening('maps', 'A service outside the bike share that draws the street map in the app.'),
  opening('payment_provider', "A service outside the bike share that charges a rider's card."),
  ...(Object.keys(CAST) as ContainerKey[]).map((key) => opening(key, CAST[key].says)),
  opening('phone', "A rider's own phone, which runs the app."),
  opening('street', 'The computer of one dock, the stand in the street that holds the bikes.'),
  opening('laptop', "The laptop on a mechanic's bench, which shows the workshop page in its browser."),
  opening('region', "The part of a cloud provider's data centres that the bike share rents."),
  opening('cluster', 'A group of machines that runs the gateway, the queue and the rentals service, and starts a new copy when one stops.'),
  opening('database_server', 'A machine that runs the database and nothing else.'),
  opening('payments_server', 'A machine apart from the cluster, because the payments service holds the keys to the payment provider.'),
  opening('balancer', 'Takes every request from the phones, the laptops and the docks and hands it to the gateway.'),
  ...(Object.keys(CAST) as ContainerKey[]).map((key): Explained => ({ shapes: [copyOf(key)], links: [`${key}_to_${copyOf(key)}`], says: [RUNS[key]] })),
]

export function c4InLayers(theme?: string): ArchDocument {
  const d = startDiagram('A bike share in layers', { background: background('blueprint'), shapeTheme: theme, layerSpacing: 300 })

  d.layer('runs', { name: 'Where it runs', color: layerTint('green') })
  d.layer('containers', { name: 'What it is made of', color: layerTint('blue'), ground: true })
  d.layer('outside', { name: 'What is around it', color: layerTint('orange') })

  addContainers(d)
  addOutside(d)
  addMachines(d)

  // The whole, looked down on from 60 degrees and a little from the west: as near as every shape, the three
  // sheets and their name tabs stay in sight above the bars along the bottom of a window of 1280 by 720, so
  // that the names of the shapes are as large as the whole allows. From much lower the name tabs of the two
  // upper sheets lie on each other, and from nearer the bars cover the bottom sheet.
  d.view('overview', 'Overview', orbitPose([20, 0, 160], -15, 60, 3900))
  // From the south-west and lower: the two people, the line from each down to its app, and each app's copy in its device beside it.
  d.view('who', 'Who uses it', orbitPose([-760, 0, -160], -20, 55, 2700))
  // As steep as the whole, for the same reason: Rentals, its dotted line, its copy in the cluster, and the database and its server.
  d.view('rentals', 'Where Rentals runs', orbitPose([440, 0, 300], 8, 70, 2500))

  // Every shape of the three sheets is explained, so the explanations name them all: each that a row of the list names opens its diagram.
  const inside = openInsides(d, EXPLAINED.flatMap((one) => one.shapes ?? []))
  // Each machine opens the diagram of its row, the one that it opens on the sheet of the machines.
  openRows(d, NODES_INSIDE)
  return explain(d.build(), [...EXPLAINED, ...inside])
}
