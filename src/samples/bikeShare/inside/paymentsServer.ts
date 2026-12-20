import type { ContentBuilder } from '../../builder'
import { addPart, addRunning, addSheet, goes } from './deployment'

/** How far west and east of the payments service the firewall and the key vault stand (x). */
const STEP = 340

/**
 * Inside the payments server: a request passes the firewall on its way to the payments service, which runs in
 * a locked network of its own and reads its keys from the key vault. All three stand in one row from west to
 * east.
 */
export function addInsidePaymentsServer(d: ContentBuilder): void {
  addSheet(d)
  addPart(d, 'firewall', 'Firewall', [-STEP, 0])
  addRunning(d, ['network', 'Locked network', 'private subnet'], 'payments', [0, 0])
  addPart(d, 'key_vault', 'Key vault', [STEP, 0])

  d.link('firewall', 'payments', { ...goes('JSON/HTTPS'), from: 'e', to: 'w' })
  d.link('payments', 'key_vault', { ...goes('TLS'), from: 'e', to: 'w' })
}
