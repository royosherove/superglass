import type { ContentBuilder } from '../../builder'
import { EAST, PITCH, task } from './task'

/** West to east (x): the row of the steps, centred. */
const X = { rider: -1.5 * PITCH, app: -0.5 * PITCH, gateway: 0.5 * PITCH, rentals: 1.5 * PITCH } as const
/** North to south (z): the dock, and the row of the steps. */
const Z = { dock: -120, row: 120 } as const

/**
 * How a rider takes a bike: the rider at the west end of a row, then the rider's app, the gateway and the
 * rentals service in the order of the steps, and the dock north of the app. The rider gets a code in the app
 * and types the code at the dock: that line leaves the rider by the north side and turns once, on the row of
 * the dock. The report of the dock turns once too, north of the gateway. No line meets the south side of a
 * shape: the name of a person hangs there, and where the drawing is seen small the app writes each name
 * under its box.
 */
export function addRiderTakesBike(d: ContentBuilder): void {
  const steps = task(d, 'rider', 'Rider', [X.rider, Z.row])
  steps.container('riders_app', [X.app, Z.row])
  steps.container('gateway', [X.gateway, Z.row])
  steps.container('rentals', [X.rentals, Z.row])
  steps.container('dock', [X.app, Z.dock])

  steps.does('riders_app', 'Gets a code', EAST)
  steps.call('riders_app', 'gateway', EAST)
  steps.call('gateway', 'rentals', EAST)
  steps.does('dock', 'Types the code', { from: 'n', to: 'w', via: [[X.rider, Z.dock]] })
  steps.call('dock', 'gateway', { from: 'e', to: 'n', via: [[X.gateway, Z.dock]] })
}
