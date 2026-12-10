import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { ContentBuilder, LinkSpec, ShapeSpec } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'

/**
 * "A bike share in three levels": a C4 model of a city's bike share, one level inside the other.
 *
 * The main diagram is the system context: the rider and the mechanic who use the bike share, the bike share as
 * one software system, and the two systems outside it that it leans on. The diagram inside the bike share shows
 * its containers: the rider's app, the workshop page and the dock, the gateway they all reach, the rentals
 * service behind it with its database, and the queue that holds what the docks report. The diagram inside the
 * rentals service shows its components.
 *
 * Every shape is one of the pack "C4 model" and is worded as C4 words a box: its name, and under it its kind in
 * square brackets, with the technology after a colon on a container. A line says what goes over it, and between
 * two containers a second line says how. What a thing does is its explanation, and the explanations of the two
 * shapes that open say what is inside them.
 *
 * Each level is a few shapes on one sheet, and every line has its words on its longest straight stretch. The
 * lines of the context meet the bike share by its north and its south side: one level down the app names each
 * of them on that side of the containers, where the names stand one over the other.
 *
 * The drawing is marked as a picture: it shows how the bike share is built, and is no factory to run.
 */

/** The words on a C4 box: its name, and under it its kind in square brackets, with the technology after a colon where it has one. */
export const boxed = (name: string, kind: string, technology?: string): string => `${name}\n[${technology ? `${kind}: ${technology}` : kind}]`

/** The containers of the bike share by their keys, each as the C4 shape and the words it is drawn with wherever it stands: here and in the deployment diagram. */
export const CONTAINERS = {
  riders_app: { concept: 'c4-container', label: boxed("Rider's app", 'Container', 'Flutter') },
  workshop_page: { concept: 'c4-container', label: boxed('Workshop page', 'Container', 'web page') },
  dock: { concept: 'c4-container', label: boxed('Dock', 'Container', 'firmware') },
  gateway: { concept: 'c4-container', label: boxed('Gateway', 'Container', 'Go') },
  dock_events: { concept: 'c4-queue', label: boxed('Dock events', 'Container', 'queue') },
  rentals: { concept: 'c4-container', label: boxed('Rentals', 'Container', 'Java') },
  database: { concept: 'c4-database', label: boxed('Rentals database', 'Container', 'MySQL') },
} as const satisfies Record<string, Pick<ShapeSpec, 'concept' | 'label'>>

/** Every line is solid: one thing uses the other. */
const uses: LinkSpec = { style: { dash: 'solid' } }

/** Keys of the two diagrams inside (their ids are `g_containers` and `g_components`). */
const CONTAINERS_INSIDE = 'containers'
const COMPONENTS_INSIDE = 'components'

/**
 * The system context: the people west of the bike share, the systems outside it east of it, each on a line that
 * turns once. The rider's line and the map service's meet the north side of the bike share, the mechanic's and
 * the payment provider's its south side: one level down the app draws each of them on that side of the
 * container it ends at, and that side of the container is free.
 */
function addContext(d: ContentBuilder): void {
  d.layer('context', { name: 'System context', color: layerTint('blue') })
  d.shape('context', 'rider', { concept: 'c4-person', label: boxed('Rider', 'Person'), at: [-460, -180] })
  d.shape('context', 'mechanic', { concept: 'c4-person', label: boxed('Mechanic', 'Person'), at: [-460, 180] })
  d.shape('context', 'bike_share', { concept: 'c4-software-system', label: boxed('Bike share', 'Software system'), at: [0, 0] })
  d.shape('context', 'payments', { concept: 'c4-external-system', label: boxed('Payment provider', 'Software system'), at: [440, 180] })
  d.shape('context', 'maps', { concept: 'c4-external-system', label: boxed('Map service', 'Software system'), at: [440, -180] })

  d.link('rider', 'bike_share', { ...uses, label: 'Rents and returns bikes', from: 'e', to: 'n', toOffset: -0.5, toInside: 'riders_app' })
  d.link('mechanic', 'bike_share', { ...uses, label: 'Finds bikes to repair', from: 'e', to: 's', toOffset: -0.5, toInside: 'workshop_page' })
  d.link('bike_share', 'payments', { ...uses, label: 'Charges each ride', from: 's', fromOffset: 0.5, to: 'w', fromInside: 'rentals' })
  d.link('bike_share', 'maps', { ...uses, label: 'Gets the street map', from: 'n', fromOffset: 0.5, to: 'w', fromInside: 'riders_app' })
}

/**
 * Where the containers stand (x, z): the three that ask in a column on the west and the gateway east of them;
 * the queue north-east of the gateway, the rentals service south-east of it, and the database east of them all.
 */
const AT = { asks: -660, gateway: -200, queue: 120, rentals: 340, database: 740, north: -240, row: 0, south: 240 } as const

/** A line that steps aside before it meets the west side of a shape whose middle is at `x`, beside the line that comes straight in: its one written bend, on the row it leaves by. */
const stepsAsideBefore = (x: number, z: number): Pick<LinkSpec, 'via'> => ({ via: [[x - 140, z]] })

/**
 * The containers: three that ask reach the gateway, and the gateway reaches the rentals service at once or by
 * the queue. No line meets the south side of a shape: where the drawing is seen small the app writes a
 * shape's name large under it. The rider's app has nothing north of it and the workshop page and the rentals
 * service nothing south of them: that is where the lines of the context come in and go out. Every line of the
 * rentals service meets it by its north side: one level down each ends north of its component.
 */
function addContainers(d: ContentBuilder): void {
  d.layer('containers', { name: 'Containers', color: layerTint('blue') })
  d.shape('containers', 'riders_app', { ...CONTAINERS.riders_app, at: [AT.asks, AT.north] })
  d.shape('containers', 'workshop_page', { ...CONTAINERS.workshop_page, at: [AT.asks, AT.south] })
  d.shape('containers', 'dock', { ...CONTAINERS.dock, at: [AT.asks, AT.row] })
  d.shape('containers', 'gateway', { ...CONTAINERS.gateway, at: [AT.gateway, AT.row] })
  d.shape('containers', 'dock_events', { ...CONTAINERS.dock_events, at: [AT.queue, AT.north] })
  d.shape('containers', 'rentals', { ...CONTAINERS.rentals, at: [AT.rentals, AT.south] })
  d.shape('containers', 'database', { ...CONTAINERS.database, at: [AT.database, AT.row] })

  d.link('riders_app', 'gateway', { ...uses, label: 'Asks for a bike\n[JSON/HTTPS]', from: 'e', to: 'w', toOffset: -0.7, ...stepsAsideBefore(AT.gateway, AT.north) })
  d.link('workshop_page', 'gateway', { ...uses, label: 'Lists broken bikes\n[JSON/HTTPS]', from: 'e', to: 'w', toOffset: 0.7, ...stepsAsideBefore(AT.gateway, AT.south) })
  d.link('dock', 'gateway', { ...uses, label: 'Reports each bike\n[JSON/HTTPS]', from: 'e', to: 'w' })
  d.link('gateway', 'rentals', { ...uses, label: 'Passes on each request\n[JSON/HTTPS]', from: 'e', to: 'n', toOffset: -0.8, toInside: 'unlocking' })
  d.link('gateway', 'dock_events', { ...uses, label: 'Queues each report\n[AMQP]', from: 'n', to: 'w', via: [[AT.gateway, AT.north]] })
  d.link('dock_events', 'rentals', { ...uses, label: 'Delivers each report\n[AMQP]', from: 'e', to: 'n', via: [[AT.rentals, AT.north]], toInside: 'dock_reports' })
  d.link('rentals', 'database', { ...uses, label: 'Reads and writes\n[SQL]', from: 'n', fromOffset: 0.6, to: 'w', fromInside: 'rides' })
}

/**
 * The components of the rentals service in one row, so that each has nothing north of it: the two that take
 * what comes in, the one that keeps the rides, and the one that charges them. The line from the first goes round
 * the second by the south.
 */
function addComponents(d: ContentBuilder): void {
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  d.shape('components', 'unlocking', { concept: 'c4-component', label: boxed('Unlocking', 'Component'), at: [-540, 0] })
  d.shape('components', 'dock_reports', { concept: 'c4-component', label: boxed('Dock reports', 'Component'), at: [-180, 0] })
  d.shape('components', 'rides', { concept: 'c4-component', label: boxed('Rides', 'Component'), at: [180, 0] })
  d.shape('components', 'payments', { concept: 'c4-component', label: boxed('Payments', 'Component'), at: [540, 0] })

  d.link('unlocking', 'rides', { ...uses, label: 'Starts a ride', from: 's', to: 's', via: [[-540, 150], [180, 150]] })
  d.link('dock_reports', 'rides', { ...uses, label: 'Ends a ride', from: 'e', to: 'w' })
  d.link('rides', 'payments', { ...uses, label: 'Charges the ride', from: 'e', to: 'w' })
}

/** What each shape does: what a person reads who asks about it. The two that open say what is inside them. */
const EXPLAINED: readonly Explained[] = [
  { shapes: ['rider'], says: ['Rents a bike with the app, rides it and leaves it at a dock.'] },
  { shapes: ['mechanic'], says: ['Repairs the bikes that riders report as broken.'] },
  { shapes: ['bike_share'], says: ["Rents out the city's bikes, which stand in docks in the street. Open it to see its containers."] },
  { shapes: ['payments'], says: ["A company outside the bike share that charges a rider's card."] },
  { shapes: ['maps'], says: ['A service outside the bike share that draws the street map in the app.'] },
  { in: CONTAINERS_INSIDE, shapes: ['riders_app'], says: ['Shows where the bikes are and asks for one to be freed.'] },
  { in: CONTAINERS_INSIDE, shapes: ['workshop_page'], says: ['Lists the broken bikes for the mechanic, who marks each as repaired.'] },
  { in: CONTAINERS_INSIDE, shapes: ['dock'], says: ['Holds the bikes at one place in the street. It frees a bike and reports when a bike is taken or back.'] },
  { in: CONTAINERS_INSIDE, shapes: ['gateway'], says: ['The one way in for the app, the workshop page and the docks. It checks who is asking.'] },
  { in: CONTAINERS_INSIDE, shapes: ['dock_events'], says: ['Holds what the docks report until the rentals service has read it.'] },
  { in: CONTAINERS_INSIDE, shapes: ['rentals'], says: ['Keeps every ride, from the bike taken to the bike back, and what it costs. Open it to see its components.'] },
  { in: CONTAINERS_INSIDE, shapes: ['database'], says: ['Keeps the riders, the bikes and every ride.'] },
  { in: COMPONENTS_INSIDE, shapes: ['unlocking'], says: ['Checks that a rider may take a bike before the dock frees it.'] },
  { in: COMPONENTS_INSIDE, shapes: ['dock_reports'], says: ['Reads each report of a dock from the queue.'] },
  { in: COMPONENTS_INSIDE, shapes: ['rides'], says: ['Starts a ride when a bike is taken and ends it when the bike is back. It keeps every ride in the database.'] },
  { in: COMPONENTS_INSIDE, shapes: ['payments'], says: ['Asks the payment provider to charge a ride that has ended.'] },
]

export function c4Model(theme?: string): ArchDocument {
  const d = startDiagram('A bike share in three levels', { background: background('blueprint'), shapeTheme: theme, picture: true })
  addContext(d)
  const containers = d.diagram(CONTAINERS_INSIDE, 'Containers of the bike share')
  addContainers(containers)
  addComponents(d.diagram(COMPONENTS_INSIDE, 'Components of Rentals'))
  // One level inside the other: the bike share opens into its containers, and the rentals service into its components.
  d.explode('bike_share', CONTAINERS_INSIDE)
  containers.explode('rentals', COMPONENTS_INSIDE)
  return explain(d.build(), EXPLAINED)
}
