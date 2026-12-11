import type { ContentBuilder, LinkSpec, Point } from '../builder'
import type { Explained } from '../explain'
import { layerTint } from '../palette'
import { boxed, CALLS, CAST } from './cast'
import type { ContainerKey } from './cast'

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
  /** Draws it: its one layer, its shapes and its lines. */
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
 * How each call between two containers is drawn, by the key of its line: the sides it leaves and arrives by,
 * its bends, and the component of the rentals service that it ends at one level down. No line meets the south
 * side of a shape: where the drawing is seen small the app writes a shape's name large under it. Every line of
 * the rentals service that says a component meets the service by its north side: one level down each ends
 * north of its component. The call to the payments service runs straight east and says no component.
 */
const ROUTES: Readonly<Record<string, LinkSpec>> = {
  riders_app_to_gateway: { from: 'e', to: 'w', toOffset: -0.7, ...stepsAside(Z.north) },
  workshop_page_to_gateway: { from: 'e', to: 'w', toOffset: 0.7, ...stepsAside(Z.south) },
  dock_to_gateway: { from: 'e', to: 'w' },
  gateway_to_rentals: { from: 'e', to: 'n', toOffset: -0.8, toInside: 'unlocking' },
  gateway_to_dock_events: { from: 'n', to: 'w', via: [[X.gateway, Z.north]] },
  dock_events_to_rentals: { from: 'e', to: 'n', via: [[X.rentals, Z.north]], toInside: 'dock_reports' },
  rentals_to_database: { from: 'n', fromOffset: 0.6, to: 'w', fromInside: 'rides' },
  rentals_to_payments: { from: 'e', to: 'w' },
}

/**
 * The containers and the calls between them, as the cast has them: what goes over each call, and how on a
 * second line. Three that ask reach the gateway, and the gateway reaches the rentals service at once or by
 * the queue. The rider's app has nothing north of it and the workshop page and the payments service nothing
 * south of them: that is where the lines of the context come in and go out.
 */
function addContainers(d: ContentBuilder): void {
  d.layer('containers', { name: 'Containers', color: layerTint('blue') })
  for (const key of Object.keys(CAST) as ContainerKey[]) d.shape('containers', key, { concept: CAST[key].concept, label: CAST[key].label, at: AT[key] })
  for (const { from, to, what, how } of CALLS) d.link(from, to, { ...uses, label: `${what}\n[${how}]`, ...ROUTES[`${from}_to_${to}`] })
}

/**
 * The components of the rentals service in one row, so that each has nothing north of it: the two that take
 * what comes in, the one that keeps the rides, and the one that prices them. The line from the first goes round
 * the second by the south.
 */
function addComponents(d: ContentBuilder): void {
  d.layer('components', { name: 'Components', color: layerTint('blue') })
  d.shape('components', 'unlocking', { concept: 'c4-component', label: boxed('Unlocking', 'Component'), at: [-540, 0] })
  d.shape('components', 'dock_reports', { concept: 'c4-component', label: boxed('Dock reports', 'Component'), at: [-180, 0] })
  d.shape('components', 'rides', { concept: 'c4-component', label: boxed('Rides', 'Component'), at: [180, 0] })
  d.shape('components', 'fares', { concept: 'c4-component', label: boxed('Fares', 'Component'), at: [540, 0] })

  d.link('unlocking', 'rides', { ...uses, label: 'Starts a ride', from: 's', to: 's', via: [[-540, 150], [180, 150]] })
  d.link('dock_reports', 'rides', { ...uses, label: 'Ends a ride', from: 'e', to: 'w' })
  d.link('rides', 'fares', { ...uses, label: 'Asks for the fare', from: 'e', to: 'w' })
}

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
      { shapes: ['rides'], says: ['Starts a ride when a bike is freed and ends it when the bike is back. It keeps every ride in the database.'] },
      { shapes: ['fares'], says: ['Works out what a ride costs.'] },
    ],
    opensWith: 'Open it to see its components.',
  },
]
