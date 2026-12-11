import type { ContentBuilder } from '../../builder'
import { EAST, PITCH, task } from './task'

/** West to east (x): the row of the steps, centred. */
const X = { mechanic: -2 * PITCH, page: -PITCH, gateway: 0, rentals: PITCH, database: 2 * PITCH } as const

/**
 * How a mechanic finds broken bikes: one row from west to east in the order of the steps. The mechanic opens the
 * list on the workshop page, the page gets the broken bikes through the gateway from the rentals service,
 * and the rentals service reads and writes its database. Every line runs straight from an east side to a west
 * side.
 */
export function addMechanicRepairsBike(d: ContentBuilder): void {
  const steps = task(d, 'mechanic', 'Mechanic', [X.mechanic, 0])
  steps.container('workshop_page', [X.page, 0])
  steps.container('gateway', [X.gateway, 0])
  steps.container('rentals', [X.rentals, 0])
  steps.container('database', [X.database, 0])

  steps.does('workshop_page', 'Opens the list', EAST)
  steps.call('workshop_page', 'gateway', EAST)
  steps.call('gateway', 'rentals', EAST)
  steps.call('rentals', 'database', EAST)
}
