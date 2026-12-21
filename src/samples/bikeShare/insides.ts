import type { ContentBuilder, DiagramBuilder, LinkSpec, Point } from '../builder'
import type { Explained } from '../explain'
import { layerTint } from '../palette'
import { boxed, CALLS, CAST, RUNS_IN, standingFree } from './cast'
import type { ContainerKey } from './cast'
import { addGatewayComponents } from './inside/gateway'
import { addPaymentsComponents } from './inside/payments'
import { addMessages } from './inside/messages'
import { addTables } from './inside/tables'
import { addRidersAppComponents } from './inside/ridersApp'
import { addWorkshopPageComponents } from './inside/workshopPage'
import { addDockComponents } from './inside/dock'
import { addRiderTakesBike } from './inside/rider'
import { addMechanicRepairsBike } from './inside/mechanic'
import { addMapService } from './inside/mapService'
import { addPaymentProvider } from './inside/paymentProvider'
import { addInsidePhone } from './inside/ridersPhone'
import { addInsideLaptop } from './inside/mechanicsLaptop'
import { addInsideDock } from './inside/dockInStreet'
import { addInsideBalancer } from './inside/loadBalancer'
import { addRegionByZone } from './inside/cloudRegion'
import { addInsideCluster } from './inside/serviceCluster'
import { addInsideDatabaseServer } from './inside/databaseServer'
import { addInsidePaymentsServer } from './inside/paymentsServer'

/**
 * The diagrams inside the boxes of the bike share, one row a diagram. A row names the shapes that open its
 * diagram, draws it and says what a person reads in it. A drawing of the bike share builds the rows and says
 * where the shapes that open them stand, so one more diagram inside is one more row here.
 */

/** One diagram inside. */
export interface Inside {
  /** The key that the diagram is started with: its id is `g_<key>`. */
  key: string
  /** Its name, as the path over the drawing says it. */
  name: string
  /** The shapes that open it, by their keys. */
  opens: readonly string[]
  /** Draws it: its layers, its shapes and its lines. */
  add: (d: ContentBuilder) => void
  /** What each of its shapes does, by the shape's key in it. None says `in`: the drawing lays them in this diagram. */
  explained: readonly Explained[]
  /** The sentence that ends the explanation of every shape that opens it: what a person sees inside. */
  opensWith: string
}

/** A solid line: one thing uses the other. */
export const uses: LinkSpec = { style: { dash: 'solid' } }

/** West to east (x) and north to south (z): where the containers stand. */
const X = { asks: -660, gateway: -200, queue: 100, rentals: 320, east: 740 } as const
const Z = { north: -240, row: 0, south: 240 } as const

/**
 * Where each container stands: the three that ask in a column on the west and the gateway east of them; the
 * queue north-east of the gateway and the rentals service south-east of it; the database east of them all,
 * and the payments service south of the database, on the row of the rentals service.
 */
const AT: Readonly<Record<ContainerKey, Point>> = {
  riders_app: [X.asks, Z.north],
  workshop_page: [X.asks, Z.south],
  dock: [X.asks, Z.row],
  gateway: [X.gateway, Z.row],
  dock_events: [X.queue, Z.north],
  rentals: [X.rentals, Z.south],
  payments: [X.east, Z.south],
  database: [X.east, Z.row],
}

/** A line that steps aside before it meets the west side of the gateway, beside the line that comes straight in: its one written bend, on the row it leaves by. */
const stepsAside = (z: number): Pick<LinkSpec, 'via'> => ({ via: [[X.gateway - 140, z]] })

/**
 * Where a call between two containers comes out one level down and where it goes in, by the key of its line:
 * a shape of the diagram that the container opens. Every drawing of the containers says these ends.
 */
export const ENDS: Readonly<Record<string, Pick<LinkSpec, 'fromInside' | 'toInside'>>> = {
  dock_to_gateway: { fromInside: 'report_sender' },
  gateway_to_rentals: { toInside: 'unlocking' },
  dock_events_to_rentals: { toInside: 'dock_reports' },
  rentals_to_database: { fromInside: 'rides', toInside: 'rides' },
  rentals_to_payments: { fromInside: 'rides', toInside: 'charges' },
}

/**
 * How each call between two containers is drawn, by the key of its line: the sides it leaves and arrives by,
 * its bends, and the component that it ends at or comes out of one level down. No line meets the south
 * side of a shape: where the drawing is seen small the app writes a shape's name large under it. Every line of
 * the rentals service that says a component meets the service by its north side: one level down each ends
 * north of its component. The call to the payments service runs straight east: it comes out of the component
 * that keeps the rides, which has nothing east of it, and goes in at the component that takes a charge.
 */
const ROUTES: Readonly<Record<string, LinkSpec>> = {
  riders_app_to_gateway: { from: 'e', to: 'w', toOffset: -0.7, ...stepsAside(Z.north) },
  workshop_page_to_gateway: { from: 'e', to: 'w', toOffset: 0.7, ...stepsAside(Z.south) },
  dock_to_gateway: { from: 'e', to: 'w', ...ENDS.dock_to_gateway },
  gateway_to_rentals: { from: 'e', to: 'n', toOffset: -0.8, ...ENDS.gateway_to_rentals },
  gateway_to_dock_events: { from: 'n', to: 'w', via: [[X.gateway, Z.north]] },
  dock_events_to_rentals: { from: 'e', to: 'n', via: [[X.rentals, Z.north]], ...ENDS.dock_events_to_rentals },
  rentals_to_database: { from: 'n', fromOffset: 0.6, to: 'w', ...ENDS.rentals_to_database },
  rentals_to_payments: { from: 'e', to: 'w', ...ENDS.rentals_to_payments },
}

/**
 * The containers and the calls between them, as the cast has them: what goes over each call, and how on a
 * second line. Three that ask reach the gateway, and the gateway reaches the rentals service at once or by
 * the queue. The rider's app has nothing north of it and the workshop page and the payments service nothing
 * south of them: that is where the lines of the context come in and go out. They stand on two layers, as the
 * cast says where each runs: on the ground, "In the cloud", the five of the cloud region, and over it, "On
 * devices", the three that run on a device.
 */
function addContainers(d: ContentBuilder): void {
  const layerOf = (key: ContainerKey) => (RUNS_IN[key].includes('region') ? 'cloud' : 'devices')
  d.layer('cloud', { name: 'In the cloud', color: layerTint('blue') })
  d.layer('devices', { name: 'On devices', color: layerTint('green') })
  for (const key of Object.keys(CAST) as ContainerKey[]) d.shape(layerOf(key), key, { ...standingFree(key), at: AT[key] })
  for (const { from, to, what, how } of CALLS) d.link(from, to, { ...uses, label: `${what}\n[${how}]`, ...ROUTES[`${from}_to_${to}`] })
}

/** Where the components of the rentals service stand: two rows, and the columns from west to east. */
const PART = { north: -140, row: 120, fleet: -720, reports: -360, unlocking: 0, rides: 360, fares: 720 } as const

/**
 * The components of the rentals service on two rows, each with nothing north of it. On the south row the one
 * that knows the bikes, the docks and the repairs, the one that reads what the docks report, and at the east
 * end the one that keeps the rides: nothing stands east of it, where the call to the payments service comes
 * out. On the north row, over the gaps of the south row, the one that lets a rider take a bike and the one that
 * prices a ride. A line between the rows turns one corner and meets the north side of the rides beside the call
 * to the database; no line meets a south side.
 */
function addComponents(d: ContentBuilder): void {
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  d.shape('components', 'unlocking', { concept: 'c4-component', label: boxed('Unlocking', 'Component', 'controller'), at: [PART.unlocking, PART.north] })
  d.shape('components', 'dock_reports', { concept: 'c4-component', label: boxed('Dock reports', 'Component', 'listener'), at: [PART.reports, PART.row] })
  d.shape('components', 'rides', { concept: 'c4-component', label: boxed('Rides', 'Component', 'service'), at: [PART.rides, PART.row] })
  d.shape('components', 'fares', { concept: 'c4-component', label: boxed('Fares', 'Component', 'service'), at: [PART.fares, PART.north] })
  d.shape('components', 'fleet', { concept: 'c4-component', label: boxed('Fleet', 'Component', 'service'), at: [PART.fleet, PART.row] })

  d.link('unlocking', 'rides', { ...uses, label: 'Starts a ride', from: 'e', to: 'n', toOffset: -0.6 })
  d.link('dock_reports', 'rides', { ...uses, label: 'Ends a ride', from: 'e', to: 'w' })
  d.link('rides', 'fares', { ...uses, label: 'Asks for the fare', from: 'n', fromOffset: 0.6, to: 'w' })
  d.link('dock_reports', 'fleet', { ...uses, label: 'Updates bikes and docks', from: 'w', to: 'e' })
}

/** The sentence that ends the explanation of an app that opens: what a person sees inside it. */
const ITS_COMPONENTS = 'Open it to see its components.'

/** The sentence that ends the explanation of a system that others build: what a person sees inside it. */
const WHAT_WE_USE = 'Open it to see the parts that the bike share uses.'

/** The diagrams inside, each after the diagram that draws the shapes which open it. */
export const INSIDES: readonly Inside[] = [
  {
    key: 'containers',
    name: 'Containers of the bike share',
    opens: ['bike_share'],
    add: addContainers,
    explained: (Object.keys(CAST) as ContainerKey[]).map((key) => ({ shapes: [key], says: [CAST[key].says] })),
    opensWith: 'Open it to see its containers.',
  },
  {
    key: 'components',
    name: 'Components of Rentals',
    opens: ['rentals'],
    add: addComponents,
    explained: [
      { shapes: ['unlocking'], says: ['Checks that a rider may take a bike before the dock frees it.'] },
      { shapes: ['dock_reports'], says: ['Reads each report of a dock from the queue.'] },
      { shapes: ['rides'], says: ['Starts a ride when a bike is freed and ends it when the bike is back. It keeps every ride and its receipt in the database.'] },
      { shapes: ['fares'], says: ['Works out what a ride costs.'] },
      { shapes: ['fleet'], says: ["Answers what the rider's app and the workshop page ask about bikes, docks and repairs."] },
    ],
    opensWith: 'Open it to see its components.',
  },
  {
    key: 'c_gateway',
    name: 'Components of the gateway',
    opens: ['gateway'],
    add: addGatewayComponents,
    explained: [
      { shapes: ['sign_in_check'], says: ['Checks who is asking: a rider, a mechanic or a dock with its key.'] },
      { shapes: ['request_limit'], says: ['Turns away a caller that asks too often.'] },
      { shapes: ['router'], says: ['Sends each request on to the rentals service and each report of a dock to the report writer.'] },
      { shapes: ['report_writer'], says: ['Puts each report of a dock on the queue.'] },
    ],
    opensWith: 'Open it to see its components.',
  },
  {
    key: 'c_payments',
    name: 'Components of Payments',
    opens: ['payments'],
    add: addPaymentsComponents,
    explained: [
      { shapes: ['charges'], says: ['Takes each request to charge a ride that has ended.'] },
      { shapes: ['refunds'], says: ['Gives the money back for a ride that was charged by mistake.'] },
      { shapes: ['provider_client'], says: ['Speaks to the payment provider and takes what it reports back, at once or later by a callback.'] },
      { shapes: ['receipts'], says: ['Hands the receipt of each charge back to the rentals service, which keeps it with the ride.'] },
    ],
    opensWith: 'Open it to see its components.',
  },
  {
    key: 'm_dock_events',
    name: 'Messages on Dock events',
    opens: ['dock_events'],
    add: addMessages,
    explained: [],
    opensWith: 'Open it to see its messages.',
  },
  {
    key: 't_database',
    name: 'Tables of the rentals database',
    opens: ['database'],
    add: addTables,
    explained: [],
    opensWith: 'Open it to see its tables.',
  },
  // The components of the three apps: what a rider, a mechanic and a dock work with.
  {
    key: 'c_riders_app',
    name: "Components of the rider's app",
    opens: ['riders_app'],
    add: addRidersAppComponents,
    explained: [
      { shapes: ['map_screen'], says: ['Shows the docks near a rider on the street map and how many bikes each has, looks up a street and shows the walk to a dock.'] },
      { shapes: ['ride_screen'], says: ['Asks for a bike, shows the code that frees it and the time and price of the ride, and reports a broken bike.'] },
      { shapes: ['gateway_client'], says: ['Sends every request of the app to the gateway.'] },
      { shapes: ['wallet'], says: ["Shows the card that a rider pays with and each receipt, and opens the payment provider's card form for a new card."] },
    ],
    opensWith: ITS_COMPONENTS,
  },
  {
    key: 'c_workshop_page',
    name: 'Components of the workshop page',
    opens: ['workshop_page'],
    add: addWorkshopPageComponents,
    explained: [
      { shapes: ['repair_list'], says: ['Lists the bikes that riders report as broken.'] },
      { shapes: ['bike_history'], says: ['Shows every ride and every repair of one bike.'] },
      { shapes: ['repair_form'], says: ['Takes what the mechanic did to a bike and marks it as repaired.'] },
      { shapes: ['gateway_client'], says: ['Sends every request of the page to the gateway.'] },
    ],
    opensWith: ITS_COMPONENTS,
  },
  {
    key: 'c_dock',
    name: 'Components of the dock',
    opens: ['dock'],
    add: addDockComponents,
    explained: [
      { shapes: ['code_check'], says: ['Checks the code that a rider types, with a key that only this dock and the rentals service have.'] },
      { shapes: ['bike_reader'], says: ['Reads the tag of a bike that is pushed into a slot.'] },
      { shapes: ['lock_control'], says: ['Opens and closes the lock of each slot.'] },
      { shapes: ['report_sender'], says: ['Sends each report to the gateway, and again later when the network was down.'] },
      { shapes: ['offline_store'], says: ['Keeps each report until it is sent, so that none is lost while the network is down.'] },
    ],
    opensWith: ITS_COMPONENTS,
  },
  // One task of each person of the system context, step by step through the containers.
  {
    key: 'p_rider',
    name: 'A rider takes a bike',
    opens: ['rider'],
    add: addRiderTakesBike,
    explained: [],
    opensWith: 'Open it to see how a rider takes a bike.',
  },
  {
    key: 'p_mechanic',
    name: 'A mechanic finds broken bikes',
    opens: ['mechanic'],
    add: addMechanicRepairsBike,
    explained: [],
    opensWith: 'Open it to see how a mechanic finds broken bikes.',
  },
  // The two systems that others build: what the bike share uses of each.
  {
    key: 'x_payments',
    name: 'The payment provider, seen from outside',
    opens: ['payment_provider'],
    add: addPaymentProvider,
    explained: [],
    opensWith: WHAT_WE_USE,
  },
  {
    key: 'x_maps',
    name: 'The map service, seen from outside',
    opens: ['maps'],
    add: addMapService,
    explained: [],
    opensWith: WHAT_WE_USE,
  },
]

/** A diagram inside a machine: nobody reads a sentence about a shape inside a machine, so its row has none. */
export type NodeInside = Pick<Inside, 'key' | 'name' | 'opens' | 'add' | 'opensWith'>

/**
 * The diagrams inside the machines of the bike share, each by the shape that opens it in "Where a bike share
 * runs" and on the bottom layer of "A bike share in layers": what a drawing of the machines leaves out to stay
 * readable. The sheet explains no machine, so the sentence of what a person sees inside is read by the drawing
 * in layers alone.
 */
export const NODES_INSIDE: readonly NodeInside[] = [
  { key: 'n_phone', name: "Inside the rider's phone", opens: ['phone'], add: addInsidePhone, opensWith: 'Open it to see the app in its sandbox, the key store and the location service.' },
  { key: 'n_laptop', name: "Inside the mechanic's laptop", opens: ['laptop'], add: addInsideLaptop, opensWith: 'Open it to see the browser, the staff network and the hardware key.' },
  { key: 'n_street', name: 'Inside a dock', opens: ['street'], add: addInsideDock, opensWith: 'Open it to see the controller board, the keypad, the tag reader, the lock motors and the modem.' },
  { key: 'n_balancer', name: 'Inside the load balancer', opens: ['balancer'], add: addInsideBalancer, opensWith: 'Open it to see the web firewall, the listener and the health check.' },
  { key: 'n_region', name: 'The region, zone by zone', opens: ['region'], add: addRegionByZone, opensWith: 'Open it to see its two zones, each with a gateway and a database, and the backups.' },
  { key: 'n_cluster', name: 'Inside the service cluster', opens: ['cluster'], add: addInsideCluster, opensWith: 'Open it to see the ingress and how many copies of each service it runs.' },
  { key: 'n_database_server', name: 'Inside the database server', opens: ['database_server'], add: addInsideDatabaseServer, opensWith: 'Open it to see the primary, the standby and the backups.' },
  { key: 'n_payments_server', name: 'Inside the payments server', opens: ['payments_server'], add: addInsidePaymentsServer, opensWith: 'Open it to see the firewall, the locked network and the key vault.' },
]

/** Where a line that reaches the load balancer goes in, one level down: its web firewall, the first thing a request meets. */
export const THROUGH_FIREWALL: Pick<LinkSpec, 'toInside'> = { toInside: 'web_firewall' }

/** Draws the diagram of each row and makes the shapes that the row names open it. */
export function openRows(d: DiagramBuilder, rows: readonly NodeInside[]): void {
  for (const row of rows) {
    row.add(d.diagram(row.key, row.name))
    d.explode(row.opens, row.key)
  }
}
