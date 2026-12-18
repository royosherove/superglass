import { keepSheet } from '../../model/layerSheet'
import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec, ShapeSpec } from '../builder'
import { background, fill, layerTint, lineColor } from '../palette'

/**
 * "A bike share's trust levels, on storeys": a threat model of a city's bike share in which each trust boundary
 * stands on a layer of its own, the least trusted on top. Outside are the rider, their app, the dock in the
 * street and the payment provider; under them the bike share's cloud with its gateway and two services; at the
 * bottom the data tier with the rentals database and the audit log. Behind the gateway stands an access policy,
 * on the way of every request of a rider: nothing reaches the services or the data from the app but through it.
 *
 * A flow inside one level lies flat on its sheet. A flow into more trust falls a storey and a flow out of it
 * climbs one, so from the side the flows between levels are the only lines between the sheets. One flow goes
 * from the dock straight to the rentals database: it falls two storeys past the cloud and past the access
 * policy, and it alone is red.
 *
 * On the plan the levels are three frames in a row, west to east: a boundary holds only shapes of its own layer,
 * so none lies over another, and the flat view reads as three frames with the flows between them. A line
 * between two layers goes round nothing, so the plan keeps every row clear: a line leaves by the east or the
 * north side of a shape and arrives at the west or the north side, and no line passes over a shape or under
 * its name.
 *
 * The three sheets are outline only, so that nothing but the flows stands between them. The drawing is
 * marked as a picture: it shows where the flows go, and is no factory to run.
 */

/** Rows (z), north to south. */
const Z = { north: -320, middle: 0, south: 320 } as const

/**
 * West to east (x): two columns outside, three in the cloud, one in the data tier. A line between two layers
 * falls half way along its length, so the dock and the rentals database stand where the middle between them
 * lies between the gateway and the access policy: from the side the red line falls clear of both.
 */
const X = { outer: -1180, app: -860, gateway: -200, policy: 100, services: 400, data: 1080 } as const

/** How far a boundary reaches past the centres of the shapes at its rim: north of them there is room for its own name, south of them for theirs. */
const RIM = { side: 170, rows: 150 } as const

/** A trust boundary round the columns from `west` to `east` (x) and round all three rows, so that the three frames stand in a row. */
function boundary(west: number, east: number): Pick<ShapeSpec, 'concept' | 'at' | 'size'> {
  return { concept: 'boundary', at: [(west + east) / 2, Z.middle], size: { width: east - west + 2 * RIM.side, depth: Z.south - Z.north + 2 * RIM.rows } }
}

/** What both saved views look at: the middle of the plan, at the height of the middle sheet. */
const LOOKS_AT = [-50, 240, 0] as const

/** A flow inside one level, or one storey down or up. */
const flow: LinkSpec = { style: { dash: 'solid' } }
/** The flow that passes a level without stopping there: red, and twice as wide as the others, so that it is found from the side at once. */
const skips: LinkSpec = linkSpec(flow, { style: { color: lineColor('red'), width: 4 } })

/** The bike share's threat model on three layers, the least trusted on top. */
export function threatsByTrust(theme?: string): ArchDocument {
  const d = startDiagram("A bike share's trust levels, on storeys", { background: background('blueprint'), shapeTheme: theme, picture: true })

  // The first layer laid is the lowest: the most trusted.
  d.layer('data', { name: 'Data tier', color: layerTint('green') })
  d.layer('cloud', { name: 'Bike share cloud', color: layerTint('blue') })
  d.layer('outside', { name: 'Outside', color: layerTint('orange') })

  d.shape('outside', 'outside', { ...boundary(X.outer, X.app), label: 'Trust boundary: outside', style: { fill: fill('orange') } })
  d.shape('outside', 'provider', { concept: 'external', label: 'Payment provider', at: [X.outer, Z.north] })
  d.shape('outside', 'rider', { concept: 'user', label: 'Rider', at: [X.outer, Z.middle] })
  d.shape('outside', 'app', { concept: 'client', label: "Rider's app", at: [X.app, Z.middle] })
  d.shape('outside', 'dock', { concept: 'computer', label: 'Dock', at: [X.outer, Z.south] })

  d.shape('cloud', 'cloud', { ...boundary(X.gateway, X.services), label: 'Trust boundary: the bike share cloud', style: { fill: fill('sky') } })
  d.shape('cloud', 'payments', { concept: 'service', label: 'Payments', at: [X.gateway, Z.north] })
  d.shape('cloud', 'gateway', { concept: 'gateway', label: 'Gateway', at: [X.gateway, Z.middle] })
  // Green, where the Library draws an access policy red: in this drawing red is the flow that nothing checks.
  d.shape('cloud', 'policy', { concept: 'access-policy', label: 'Only my rides', at: [X.policy, Z.middle], style: { fill: fill('green') } })
  d.shape('cloud', 'rentals', { concept: 'service', label: 'Rentals', at: [X.services, Z.middle] })

  d.shape('data', 'data', { ...boundary(X.data, X.data), label: 'Trust boundary: the data tier', style: { fill: fill('green') } })
  d.shape('data', 'audit', { concept: 'audit-log', label: 'Audit log', at: [X.data, Z.north] })
  d.shape('data', 'database', { concept: 'database', label: 'Rentals database', at: [X.data, Z.south] })

  d.link('rider', 'app', linkSpec(flow, { from: 'e', to: 'w' }))
  d.link('app', 'gateway', linkSpec(flow, { label: 'HTTPS', from: 'e', to: 'w' }))
  d.link('gateway', 'policy', linkSpec(flow, { from: 'e', to: 'w' }))
  d.link('policy', 'rentals', linkSpec(flow, { from: 'e', to: 'w' }))
  // The two lines that leave the rentals service northwards part at once: one turns west, the other east.
  d.link('rentals', 'payments', linkSpec(flow, { from: 'n', to: 'e', fromOffset: -0.5 }))
  d.link('payments', 'provider', linkSpec(flow, { label: 'HTTPS', from: 'w', to: 'e' }))
  d.link('rentals', 'database', linkSpec(flow, { label: 'SQL over TLS', from: 'e', to: 'n', via: [[X.data, Z.middle]] }))
  d.link('rentals', 'audit', linkSpec(flow, { label: 'TLS', from: 'n', to: 'w', fromOffset: 0.5 }))
  // Along the south row, which holds nothing but its two ends: under the gateway, the access policy and the services, past the cloud.
  d.link('dock', 'database', linkSpec(skips, { label: 'Plain SQL', from: 'e', to: 'w' }))

  // Far enough that the three sheets stand whole between the bars of a window 1,280 by 720 with the Design tab open.
  d.view('side', 'From the side', orbitPose(LOOKS_AT, 0, 14, 4300))
  d.view('above', 'From above', orbitPose(LOOKS_AT, 0, 58, 4500))

  const drawing = d.build()
  for (const layer of drawing.layers) keepSheet(layer, { outlineOnly: true })
  return drawing
}
