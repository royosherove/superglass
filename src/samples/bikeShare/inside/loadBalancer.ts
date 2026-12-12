import type { ContentBuilder } from '../../builder'
import { addContainer, addPart, addSheet, goes } from './deployment'

/** How far west and east of the listener the firewall and the gateway stand (x), and the two rows (z). */
const STEP = 300
const Z = { row: -80, south: 100 } as const

/**
 * Inside the load balancer: a request passes the web firewall and the HTTPS listener on its way to the
 * gateway, all three in one row from west to east. The health check stands south of the listener and asks the
 * gateway whether it still answers: its line turns one corner under the gateway, at its one written bend.
 */
export function addInsideBalancer(d: ContentBuilder): void {
  addSheet(d)
  addPart(d, 'web_firewall', 'Web firewall', [-STEP, Z.row])
  addPart(d, 'listener', 'HTTPS listener', [0, Z.row])
  addPart(d, 'health_check', 'Health check', [0, Z.south])
  addContainer(d, 'gateway', [STEP, Z.row])

  d.link('web_firewall', 'listener', { ...goes('HTTPS'), from: 'e', to: 'w' })
  d.link('listener', 'gateway', { ...goes('HTTPS'), from: 'e', to: 'w' })
  d.link('health_check', 'gateway', { ...goes('HTTPS'), from: 'e', to: 's', via: [[STEP, Z.south]] })
}
