import type { ArchDocument } from '../../model/types'
import { linkSpec, startDiagram } from '../builder'
import type { ContentBuilder, LinkSpec, PhasedSpec, Point, ShapeSpec } from '../builder'
import { background, layerTint } from '../palette'

/**
 * "Bike stations on the network": the places of a city's bike share and the lines that join them to the
 * internet, in three phases. Each place is a site of the pack Network: the office, the depot and two stations.
 *
 * With "4G only" every site reaches the internet through a 4G modem. With "Fibre" the office and the depot
 * each get a router on a fibre line in place of their modems, and the stations stay on 4G. With "Spare link"
 * a second line joins the depot to the office, so neither is cut off when one line fails.
 *
 * A phase moves nothing and no site grows. A router is a shape of its own, one row south of the modem that it
 * replaces and one column nearer the internet, so with all phases at once both are seen: the 4G line runs
 * straight into the middle of the internet's side, and the fibre line comes up from the south and turns in
 * below it. The spare link runs straight from one router to the other, south of the internet.
 *
 * A connector comes and goes with the shapes that it joins. One says a phase of its own: the spare link joins
 * two routers that are both there from "Fibre", and comes with "Spare link".
 *
 * The drawing says nothing of how work runs: it shows how the places are joined.
 */

/** North to south (z): the row of the stations, the row of the internet with the modems of the office and the depot, and the row of their routers. */
const Z = { stations: -320, modems: 0, routers: 200 } as const

/** From the internet outwards (x), the same to the west for the depot and to the east for the office: the router, the modem, and the two columns behind them. */
const OUT = { router: 340, modem: 560, first: 820, second: 1100, third: 1380 } as const

/** From the internet outwards (x) along the row of the stations: a station's modem and its dock. */
const STATION = { modem: 280, dock: 560 } as const

/** From the middle of a shape to the edge of the site round it: beside it, and north and south of it, where the site's name and its own name stand. The same both ways, so that the middle of every site stays on the grid. */
const ROOM = { beside: 120, deep: 90 } as const

/** How far from the middle of a side of the internet a second line arrives, as a part of half the side. */
const ASIDE = 0.8

/** A line by radio: the 4G of a modem. Its dashes travel toward the internet while the drawing is open. */
const radio: LinkSpec = { label: '4G', style: { dash: 'dashed', animate: 'march' } }
/** A fibre line from a router to the internet. */
export const fibre: LinkSpec = { label: 'Fibre', style: { dash: 'solid' } }
/** A cable between two devices of one site. */
export const cable: LinkSpec = { label: 'Cable', style: { dash: 'solid' } }
/** The second line between the depot and the office. */
const spare: LinkSpec = { label: 'Spare', style: { dash: 'solid' } }

/** What is there until the fibre comes, and what comes with it. */
const untilFibre: PhasedSpec = { until: 'fibre' }
const withFibre: PhasedSpec = { phase: 'fibre' }

/** A site of the pack Network round these places, named for the place it is. */
export function site(name: string, holds: readonly Point[]): ShapeSpec {
  const [xs, zs] = [holds.map(([x]) => x), holds.map(([, z]) => z)]
  const [west, east] = [Math.min(...xs) - ROOM.beside, Math.max(...xs) + ROOM.beside]
  const [north, south] = [Math.min(...zs) - ROOM.deep, Math.max(...zs) + ROOM.deep]
  return { concept: 'net-site', label: name, at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } }
}

/** A station: its dock on a cable to its modem, and the modem's 4G line, which turns one corner into the north side of the internet. `side` is -1 west of the internet and 1 east of it. */
function station(d: ContentBuilder, key: string, name: string, side: -1 | 1): void {
  const [modem, dock]: Point[] = [[side * STATION.modem, Z.stations], [side * STATION.dock, Z.stations]]
  const [towards, away] = side < 0 ? (['e', 'w'] as const) : (['w', 'e'] as const)
  d.shape('network', `${key}_station`, site(`${name} station`, [modem, dock]))
  d.shape('network', `${key}_dock`, { concept: 'net-server', label: `${name} dock`, at: dock })
  d.shape('network', `${key}_modem`, { concept: 'net-modem', label: `${name} modem`, at: modem })
  d.link(`${key}_dock`, `${key}_modem`, linkSpec(cable, { from: towards, to: away }))
  d.link(`${key}_modem`, 'internet', linkSpec(radio, { from: towards, to: 'n', toOffset: side * ASIDE }))
}

/**
 * The two ways out of a site that gets fibre, the same for the depot and the office: the modem in the row of
 * the internet, and the router one row south and one column nearer. `inner` is the device of the site that
 * both are joined to, in the row of the routers, and `innerX` is where it stands: its line to the modem turns its one corner straight north of it.
 */
function waysOut(d: ContentBuilder, key: string, name: string, side: -1 | 1, inner: string, innerX: number): void {
  const [towards, away] = side < 0 ? (['e', 'w'] as const) : (['w', 'e'] as const)
  d.shape('network', `${key}_modem`, { concept: 'net-modem', label: `${name} modem`, at: [side * OUT.modem, Z.modems], ...untilFibre })
  d.shape('network', `${key}_router`, { concept: 'net-router', label: `${name} router`, at: [side * OUT.router, Z.routers], ...withFibre })
  d.link(inner, `${key}_modem`, linkSpec(cable, { from: 'n', to: away, via: [[innerX, Z.modems]] }))
  d.link(`${key}_modem`, 'internet', linkSpec(radio, { from: towards, to: away }))
  d.link(inner, `${key}_router`, linkSpec(cable, { from: towards, to: away }))
  d.link(`${key}_router`, 'internet', linkSpec(fibre, { from: 'n', to: away, toOffset: ASIDE }))
}

export function stationsOnTheNetwork(theme?: string): ArchDocument {
  const d = startDiagram('Bike stations on the network', { background: background('blueprint'), shapeTheme: theme })

  d.phases([
    { key: 'radio', name: '4G only', about: 'Every site reaches the internet through a 4G modem.' },
    { key: 'fibre', name: 'Fibre', about: 'The office and the depot get a router on a fibre line in place of their modems; the stations stay on 4G.' },
    { key: 'spare', name: 'Spare link', about: 'A direct line joins the depot to the office, so each can reach the internet through the other.' },
  ])

  d.layer('network', { name: 'Bike share network', color: layerTint('green') })

  d.shape('network', 'internet', { concept: 'net-internet', label: 'Internet', at: [0, Z.modems] })

  station(d, 'park', 'Park', -1)
  station(d, 'market', 'Market', 1)

  // Each site is drawn before what it holds. The depot, west of the internet: its Wi-Fi and its switch.
  d.shape('network', 'depot', site('Depot', [[-OUT.router, Z.modems], [-OUT.second, Z.routers]]))
  d.shape('network', 'depot_wifi', { concept: 'net-access-point', label: 'Depot Wi-Fi', at: [-OUT.second, Z.routers] })
  d.shape('network', 'depot_switch', { concept: 'net-switch', label: 'Depot switch', at: [-OUT.first, Z.routers] })
  d.link('depot_wifi', 'depot_switch', linkSpec(cable, { from: 'e', to: 'w' }))
  waysOut(d, 'depot', 'Depot', -1, 'depot_switch', -OUT.first)

  // The office, east of it: a firewall behind its ways out, then a switch that joins its server and its Wi-Fi.
  d.shape('network', 'office', site('Office', [[OUT.router, Z.modems], [OUT.third, Z.routers]]))
  d.shape('network', 'office_firewall', { concept: 'net-firewall', label: 'Office firewall', at: [OUT.first, Z.routers] })
  d.shape('network', 'office_switch', { concept: 'net-switch', label: 'Office switch', at: [OUT.second, Z.routers] })
  d.shape('network', 'office_server', { concept: 'net-server', label: 'Office server', at: [OUT.third, Z.routers] })
  d.shape('network', 'office_wifi', { concept: 'net-access-point', label: 'Office Wi-Fi', at: [OUT.third, Z.modems] })
  d.link('office_switch', 'office_firewall', linkSpec(cable, { from: 'w', to: 'e' }))
  d.link('office_switch', 'office_server', linkSpec(cable, { from: 'e', to: 'w' }))
  d.link('office_wifi', 'office_switch', linkSpec(cable, { from: 'w', to: 'n', via: [[OUT.second, Z.modems]] }))
  waysOut(d, 'office', 'Office', 1, 'office_firewall', OUT.first)

  // The one connector that says a phase of its own: both routers are there from "Fibre", and the line between them comes later.
  d.link('depot_router', 'office_router', linkSpec(spare, { from: 'e', to: 'w', phase: 'spare' }))

  return d.build()
}
