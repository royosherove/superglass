import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec, Point, ShapeSpec } from '../builder'
import { background, layerTint } from '../palette'
import { cable, fibre, site } from './network'

/**
 * "An office network in layers": the office of the bike share of "Bike stations on the network", drawn twice,
 * one drawing over the other.
 *
 * Below, what is plugged into what: the Wi-Fi, the switch, the firewall and the router of the site Office on
 * their cables, and the internet outside it at the end of the fibre line. Above, who shares a network: the
 * staff laptops and the office server in one network, the guest phones in another, and no line between the
 * two. A dotted line drops from each thing above to the device that it hangs on: the laptops and the phones
 * land on the one Wi-Fi, and the server on the switch that the Wi-Fi hangs on too. So the two networks that
 * never touch above are seen to share one switch and one firewall below.
 *
 * Nothing stands over anything on the plan, so the drawing also reads in the flat view: the row of the
 * networks stands north of the site. A line never meets a shape by its south side, where its name stands: each
 * dotted line leaves its end device sideways, turns once over its device and comes down into its north side.
 * The internet stands west of the site and the Wi-Fi at its east end, so the two lines to the Wi-Fi come down
 * between the two networks, far from the site's name in its north-west corner.
 *
 * The drawing has no phases and says nothing of how work runs: it shows what is kept apart and what fails
 * together.
 */

/**
 * How far north of the row of the site the row of the networks stands. At half of it a network's zone just clears
 * the site on the plan, and in 3D the name of the upper sheet then lies across the site: from here it stands
 * north of the site, between the two sheets.
 */
const NORTH = 400

/** Rows (z), the same distance north and south of the middle: the networks above, the devices of the site below. */
const Z = { networks: -NORTH / 2, site: NORTH / 2 } as const

/** West to east (x) on the lower layer: the internet, then the devices of the site from its way out inwards. The Wi-Fi stands a column and a half from the switch, with room over the cable for the laptops. */
const X = { internet: -840, router: -500, firewall: -220, switch: 60, wifi: 500 } as const

/** West to east (x) on the upper layer: the server west of the switch, the laptops between the switch and the Wi-Fi, the phones east of the Wi-Fi. */
const ABOVE = { server: -200, laptops: 280, phones: 780 } as const

/** How far from the middle of the north side of the Wi-Fi each of its two lines arrives, as a part of half the side. */
const ASIDE = 0.5

/** A dotted line from a thing in a network down to the device that it hangs on: nothing travels along it. */
const hangsOn: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }

/** A network of the pack Network round these places, named for who shares it. */
function network(name: string, holds: readonly Point[]): ShapeSpec {
  return { ...site(name, holds), concept: 'net-vlan' }
}

export function officeInLayers(theme?: string): ArchDocument {
  const d = startDiagram('An office network in layers', { background: background('blueprint'), shapeTheme: theme })

  d.layer('plugged', { name: 'What is plugged into what', color: layerTint('green') })
  d.layer('networks', { name: 'Who shares a network', color: layerTint('violet') })

  // Below: the site is drawn before what it holds, and the internet stands outside it.
  d.shape('plugged', 'internet', { concept: 'net-internet', label: 'Internet', at: [X.internet, Z.site] })
  d.shape('plugged', 'office', site('Office', [[X.router, Z.site], [X.wifi, Z.site]]))
  d.shape('plugged', 'office_router', { concept: 'net-router', label: 'Office router', at: [X.router, Z.site] })
  d.shape('plugged', 'office_firewall', { concept: 'net-firewall', label: 'Office firewall', at: [X.firewall, Z.site] })
  d.shape('plugged', 'office_switch', { concept: 'net-switch', label: 'Office switch', at: [X.switch, Z.site] })
  d.shape('plugged', 'office_wifi', { concept: 'net-access-point', label: 'Office Wi-Fi', at: [X.wifi, Z.site] })
  d.link('office_wifi', 'office_switch', linkSpec(cable, { from: 'w', to: 'e' }))
  d.link('office_switch', 'office_firewall', linkSpec(cable, { from: 'w', to: 'e' }))
  d.link('office_firewall', 'office_router', linkSpec(cable, { from: 'w', to: 'e' }))
  d.link('office_router', 'internet', linkSpec(fibre, { from: 'w', to: 'e' }))

  // Above: two networks that no line joins, each drawn before what it holds.
  d.shape('networks', 'staff', network('Staff network', [[ABOVE.server, Z.networks], [ABOVE.laptops, Z.networks]]))
  d.shape('networks', 'guests', network('Guest network', [[ABOVE.phones, Z.networks]]))
  d.shape('networks', 'office_server', { concept: 'net-server', label: 'Office server', at: [ABOVE.server, Z.networks] })
  d.shape('networks', 'staff_laptops', { concept: 'local-computer', label: 'Staff laptops', at: [ABOVE.laptops, Z.networks] })
  d.shape('networks', 'guest_phones', { concept: 'client', label: 'Guest phones', at: [ABOVE.phones, Z.networks] })

  // Each thing above hangs on one device below. The server's line turns over the switch; the two lines to the
  // Wi-Fi each take a lane of its north side, and the router puts each corner over its end.
  d.link('office_server', 'office_switch', linkSpec(hangsOn, { from: 'e', to: 'n', via: [[X.switch, Z.networks]] }))
  d.link('staff_laptops', 'office_wifi', linkSpec(hangsOn, { from: 'e', to: 'n', toOffset: -ASIDE }))
  d.link('guest_phones', 'office_wifi', linkSpec(hangsOn, { from: 'w', to: 'n', toOffset: ASIDE }))

  // The whole, straight from the south, since the drawing is wide and low and any turn would lay it across the
  // stage, and from high enough that the south edge of the upper sheet lies north of the site. As near as both
  // sheets and their names stay in sight over the bars at the foot of a window of 1280 by 720.
  d.view('overview', 'Overview', orbitPose([0, 80, 0], 0, 60, 2600))

  return d.build()
}
