import type { ContentBuilder } from '../../builder'
import { componentRow } from './componentRow'

/**
 * The components of the workshop page: the three pages that a mechanic goes through to repair a bike, and east
 * of them the client that carries every request to the gateway. The list gets the broken bikes by a line that
 * goes round the two pages between by the north.
 */
export function addWorkshopPageComponents(d: ContentBuilder): void {
  const row = componentRow(d, 360, [
    ['repair_list', 'Repair list', 'React page'],
    ['bike_history', 'Bike history', 'React page'],
    ['repair_form', 'Repair form', 'React page'],
    ['gateway_client', 'Gateway client', 'module'],
  ])
  row.beside('repair_list', 'bike_history', 'Opens one bike')
  row.beside('bike_history', 'repair_form', 'Starts a repair')
  row.beside('repair_form', 'gateway_client', 'Sends each repair')
  row.round('repair_list', 'gateway_client', 'Gets broken bikes')
}
