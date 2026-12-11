import type { ContentBuilder } from '../../builder'
import { componentRow } from './componentRow'

/**
 * The components of the dock: the two that notice a rider and a bike, the one that works the locks, the one
 * that reports to the gateway, and east of it the store for what could not be sent. The code check frees a
 * bike by a line that goes round the bike reader by the north.
 */
export function addDockComponents(d: ContentBuilder): void {
  const row = componentRow(d, 320, [
    ['code_check', 'Code check', 'C module'],
    ['bike_reader', 'Bike reader', 'driver'],
    ['lock_control', 'Lock control', 'driver'],
    ['report_sender', 'Report sender', 'client'],
    ['offline_store', 'Offline store', 'file store'],
  ])
  row.round('code_check', 'lock_control', 'Frees the bike')
  row.beside('bike_reader', 'lock_control', 'Locks the bike')
  row.beside('lock_control', 'report_sender', 'Reports each change')
  row.beside('report_sender', 'offline_store', 'Keeps unsent reports')
}
