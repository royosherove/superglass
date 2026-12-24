import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { background, layerTint } from '../palette'
import { PITCH, request, watched } from './release'

/**
 * "A watched service in layers": the rentals service of "A release, rolled out in steps" with one server, on
 * two layers: the service below, and above it the two checks and the engineer on call.
 *
 * Below, what answers a rider: the riders, the load balancer, the rentals server and the rentals database in
 * one row, on three request lines. Above, who is paged: two checks and the engineer on call, with one line from
 * each check to the engineer. A dotted line drops from each check to every part below that it reads: two land
 * on the load balancer, one on the rentals server and none on the rentals database. So no check watches the
 * rentals database: no dotted line reaches it.
 *
 * A dotted line here runs from the check down to the part that it reads. On the flat card the one such line
 * runs the other way, from the load balancer to the monitor.
 *
 * Nothing stands over anything on the plan, so the drawing also reads in the flat view: the upper row stands
 * north of the lower row, and west to east the columns take turns between the two rows. Each dotted line leaves
 * its check sideways, turns once over its part and comes down into its north side, and no two lines cross.
 *
 * The drawing has no phases and says nothing of how work runs: it shows what is watched.
 */

/**
 * How far north of the row of the service the row of the checks stands. At half of it the south edge of the upper
 * sheet and its name lie on the lower sheet in 3D: from here the upper sheet stands clear north of the lower
 * one, with its name between the two.
 */
const NORTH = 400

/** Column centres (x), west to east: seven columns round the middle. */
const col = (n: number) => (n - 3) * PITCH

/** West to east (x): the parts below on every second column, and between them the checks and the engineer above. */
const X = { riders: col(0), uptime: col(1), balancer: col(2), monitor: col(3), server: col(4), onCall: col(5), database: col(6) } as const

/** Rows (z), north to south: the lane of the one line that passes north of the monitor, the upper row, the lower row. */
const Z = { lane: -NORTH / 2 - 140, above: -NORTH / 2, below: NORTH / 2 } as const

/** How far from the middle of a side a dotted line stands where the side has a second line, as a part of half the side. */
const ASIDE = 0.5

export function watchedServiceInLayers(theme?: string): ArchDocument {
  const d = startDiagram('A watched service in layers', { background: background('blueprint'), shapeTheme: theme })

  d.layer('service', { name: 'What answers a rider', color: layerTint('blue') })
  d.layer('watch', { name: 'Who is paged', color: layerTint('orange') })

  // Below: one row, west to east, and the way of a request along it.
  d.shape('service', 'riders', { concept: 'user', label: 'Riders', at: [X.riders, Z.below] })
  d.shape('service', 'balancer', { concept: 'net-load-balancer', label: 'Load balancer', at: [X.balancer, Z.below] })
  d.shape('service', 'server', { concept: 'service', label: 'Rentals server', at: [X.server, Z.below] })
  d.shape('service', 'database', { concept: 'database', label: 'Rentals database', at: [X.database, Z.below] })
  d.link('riders', 'balancer', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('balancer', 'server', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('server', 'database', linkSpec(request, { from: 'e', to: 'w' }))

  // Above: each check pages the engineer. The monitor stands between the uptime check and the engineer, so the
  // line of the uptime check passes north of it.
  d.shape('watch', 'uptime', { concept: 'monitoring', label: 'Uptime check', at: [X.uptime, Z.above] })
  d.shape('watch', 'monitor', { concept: 'monitoring', label: 'Monitor', at: [X.monitor, Z.above] })
  d.shape('watch', 'on_call', { concept: 'on-call', label: 'On call', at: [X.onCall, Z.above] })
  d.link('uptime', 'on_call', linkSpec(request, { from: 'n', to: 'n', via: [[X.uptime, Z.lane], [X.onCall, Z.lane]] }))
  d.link('monitor', 'on_call', linkSpec(request, { from: 'e', to: 'w' }))

  // Each check reads the parts that its dotted lines land on. The two lines to the load balancer each take a
  // lane of its north side. Beside the line to the engineer, which keeps the middle of the side, the dotted line
  // leaves by the south half. The router puts each corner over the part.
  d.link('uptime', 'balancer', linkSpec(watched, { from: 'e', to: 'n', toOffset: -ASIDE }))
  d.link('monitor', 'balancer', linkSpec(watched, { from: 'w', to: 'n', toOffset: ASIDE }))
  d.link('monitor', 'server', linkSpec(watched, { from: 'e', fromOffset: ASIDE, to: 'n' }))

  // The whole, straight from the south, since the drawing is wide and low and any turn would lay it across the
  // stage. Both sheets and their names stand in sight over the bars at the foot of a window of 1280 by 720.
  d.view('overview', 'Overview', orbitPose([0, 80, 0], 0, 60, 2700))

  return d.build()
}
