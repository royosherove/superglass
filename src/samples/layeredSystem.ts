import type { ArchDocument } from '../model/types'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { LinkSpec } from './builder'
import { background, fill, layerTint } from './palette'

/**
 * A classic three-layer system: an online shop with an experience layer (people and the apps they use),
 * a services layer and a data layer.
 *
 * The layers are also three bands from north to south, so nothing sits on top of anything else when the
 * 2D view overlays them: flat, it reads top to bottom like a tiered architecture diagram; in 3D the tiers
 * step down towards the viewer.
 *
 * It is laid out for pictures with their names underneath as much as for lettered boxes (a shape theme may
 * draw a service, a database or a queue as a picture): no connector leaves a shape by its south side, where
 * its name would be. No shape stands straight below the one that feeds it: it is half a column or more to one
 * side, so a connector leaves a shape by its east or west side, turns once, and comes down on the next shape
 * from the north. Where two connectors leave by the same side they look alike and share the line until one
 * of them turns off; the dashed line to the assistant has the gateway's east side to itself.
 */

/**
 * Half the distance between two shapes in a row: a shape is this far, or more, to the side of what feeds it.
 * As small as the widest picture and a connector lane beside it allow, and no smaller: the drawing is ten of
 * these wide, and its width decides how large it opens (at 140 its lettering fell under 9 px in a 1280 x 800
 * window).
 */
const HALF = 120

/** The gateway, which everything hangs from, stands a little west of the middle: the payments boundary takes room on the east. */
const GATEWAY_X = -80

/** Column centres (x), counted in half columns east (+) or west (-) of the gateway. */
const col = (halves: number) => GATEWAY_X + halves * HALF

/** Row centres (z), north → south. Rows are far enough apart for a picture, its name and a connector lane. */
const Z = {
  experience: -380,
  gateway: -180,
  services: 60,
  stores: 320,
} as const

/**
 * The payments boundary, on the services layer and again on the data layer: the same strip of the drawing on
 * both, holding the service at its west end, the ledger at its east end and the connector between them. No
 * wider than that: it starts and ends where the widest picture a theme may draw for either does (200 across),
 * which leaves the event archive, the next store to the west, clear air on the data layer.
 */
const PAYMENTS = { x: col(4) + HALF / 2, size: { width: 320, depth: 200 } } as const

/** A little larger than the default, so packets still read when all three layers are in view. */
const PACKET_SIZE = 8

/** Packet colours, one per kind of traffic, chosen to glow on the blueprint background. */
const TRAFFIC = {
  browse: fill('sky'),
  order: fill('orange'),
  payment: fill('yellow'),
  chat: fill('pink'),
} as const

/** A request on its way in, before the gateway has decided what kind it is: chalk white, like the lines. */
const request: LinkSpec = { flow: { size: PACKET_SIZE } }
const browse: LinkSpec = { flow: { size: PACKET_SIZE, color: TRAFFIC.browse } }
const order: LinkSpec = { flow: { size: PACKET_SIZE, color: TRAFFIC.order } }
const payment: LinkSpec = { flow: { size: PACKET_SIZE, color: TRAFFIC.payment } }
/** Dashed, as agent paths are drawn in the delivery workflow examples. */
const chat: LinkSpec = { style: { dash: 'dashed' }, flow: { size: PACKET_SIZE, color: TRAFFIC.chat } }

export function layeredSystem(theme?: string): ArchDocument {
  const d = startDiagram('Layered system', { background: background('blueprint'), shapeTheme: theme })

  d.layer('data', { name: 'Data', color: layerTint('green') })
  d.layer('services', { name: 'Services', color: layerTint('blue'), ground: true })
  d.layer('experience', { name: 'Experience', color: layerTint('orange') })

  /* --------------------------------------------------------- experience */

  d.shape('experience', 'shopper', { concept: 'user', label: 'Shopper', at: [col(-3), Z.experience], sim: { rate: 1 } })
  d.shape('experience', 'web_app', { concept: 'client', label: 'Web app', at: [col(-1), Z.experience], sim: { delay: 0.15 } })
  d.shape('experience', 'mobile_app', { concept: 'client', label: 'Mobile app', at: [col(1), Z.experience], sim: { delay: 0.15 } })
  d.shape('experience', 'mobile_user', { concept: 'user', label: 'Mobile user', at: [col(3), Z.experience], sim: { rate: 0.7 } })

  /* ----------------------------------------------------------- services */

  d.shape('services', 'api_gateway', { concept: 'gateway', at: [col(0), Z.gateway], sim: { delay: 0.1 } })
  d.shape('services', 'assistant', { concept: 'agent', label: 'Shopping assistant', at: [col(2), Z.gateway], sim: { delay: 0.7 } })
  d.shape('services', 'model', { concept: 'model', label: 'Language model', at: [col(4), Z.gateway], sim: { role: 'sink' } })

  d.shape('services', 'catalog', { concept: 'service', label: 'Catalog', at: [col(-3), Z.services], sim: { delay: 0.25 } })
  // Placing an order writes it down and announces it, so every packet goes both ways.
  d.shape('services', 'orders', { concept: 'service', label: 'Orders', at: [col(-1), Z.services], sim: { delay: 0.3, routing: 'all' } })
  d.shape('services', 'order_events', {
    concept: 'queue',
    label: 'Order events',
    at: [col(1), Z.services],
    sim: { delay: 0.2, routing: 'all' },
  })
  d.shape('services', 'payments_boundary', { concept: 'boundary', label: 'Payments', at: [PAYMENTS.x, Z.services], size: PAYMENTS.size })
  d.shape('services', 'payments', { concept: 'service', label: 'Payments', at: [col(4), Z.services], sim: { delay: 0.5 } })

  /* --------------------------------------------------------------- data */

  d.shape('data', 'product_cache', { concept: 'cache', label: 'Product cache', at: [col(-4), Z.stores], sim: { role: 'sink' } })
  d.shape('data', 'catalog_db', { concept: 'database', label: 'Catalog DB', at: [col(-2), Z.stores], sim: { role: 'sink' } })
  d.shape('data', 'orders_db', { concept: 'database', label: 'Orders DB', at: [col(0), Z.stores], sim: { role: 'sink' } })
  d.shape('data', 'event_archive', { concept: 'storage', label: 'Event archive', at: [col(2), Z.stores], sim: { role: 'sink' } })
  d.shape('data', 'payments_data_boundary', { concept: 'boundary', label: 'Payments', at: [PAYMENTS.x, Z.stores], size: PAYMENTS.size })
  d.shape('data', 'ledger', { concept: 'database', label: 'Ledger', at: [col(5), Z.stores], sim: { role: 'sink' } })

  /* --------------------------------------------------------- connectors */

  /** Out of a side, along the row to the column of the shape below, and down onto it from the north. */
  const down = (from: 'e' | 'w', column: number, row: number): LinkSpec => ({ from, to: 'n', via: [[col(column), row]] })

  // People use the apps; both apps call the gateway on the layer below, down one line between them.
  d.link('shopper', 'web_app', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('mobile_user', 'mobile_app', linkSpec(request, { from: 'w', to: 'e' }))
  d.link('web_app', 'api_gateway', linkSpec(request, down('e', 0, Z.experience)))
  d.link('mobile_app', 'api_gateway', linkSpec(request, down('w', 0, Z.experience)))

  // The gateway sends most requests to the catalog and some to orders, along one line west; a few go east, to the assistant.
  d.link('api_gateway', 'catalog', linkSpec(browse, down('w', -3, Z.gateway), { flow: { weight: 5 } }))
  d.link('api_gateway', 'orders', linkSpec(order, down('w', -1, Z.gateway), { flow: { weight: 3 } }))
  d.link('api_gateway', 'assistant', linkSpec(chat, { label: 'chat', from: 'e', to: 'w', flow: { weight: 2 } }))
  d.link('assistant', 'model', linkSpec(chat, { from: 'e', to: 'w' }))

  // Catalog reads: mostly served from the cache.
  d.link('catalog', 'product_cache', linkSpec(browse, down('w', -4, Z.services), { flow: { weight: 3 } }))
  d.link('catalog', 'catalog_db', linkSpec(browse, down('e', -2, Z.services), { flow: { weight: 2 } }))

  // An order is stored, then published; the event is archived and triggers the payment.
  d.link('orders', 'orders_db', linkSpec(order, down('e', 0, Z.services)))
  d.link('orders', 'order_events', linkSpec(order, { from: 'e', to: 'w' }))
  d.link('order_events', 'event_archive', linkSpec(order, down('e', 2, Z.services)))
  d.link('order_events', 'payments', linkSpec(payment, { from: 'e', to: 'w' }))
  d.link('payments', 'ledger', linkSpec(payment, down('e', 5, Z.services)))

  /* -------------------------------------------------------------- views */

  // All three look down steeply, and for one reason. Every sheet covers the same rectangle, so the south edge
  // of a sheet is seen over the rows of the layers below it, and the stores are the last row before that
  // edge. From 25 to 55 degrees up, the edge of the Services sheet (the bright one: it is the active layer
  // when the diagram opens) or of the Experience sheet lies across all five stores. From 57 the first is
  // well south of them and the second passes at their feet, clear of the names on top of them.
  // Both of these are aimed south-east of the middle, which lifts the payments boundary in the near corner
  // clear of the view bar in a window as small as 1280 x 800.
  d.view('overview', 'Overview', orbitPose([60, 0, 80], 32, 58, 2700))
  // Nearer, and a little more from the front. Everything stays in view: any closer and the stores in front are
  // cut by the edge of the stage or end up under the bars along its bottom.
  d.view('services', 'Services close-up', orbitPose([180, 0, 60], 20, 57, 2200))
  // Steeper still rather than straight down: the tiers read as a plan, with their depth showing, and no
  // sheet's edge touches a shape or a name under one.
  d.view('above', 'From above', orbitPose([0, 0, 0], 0, 66, 2600))

  return d.build()
}
