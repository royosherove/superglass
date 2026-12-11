import type { ContentBuilder } from '../../builder'
import { componentRow } from './componentRow'

/**
 * The components of the dock: the two that notice a rider and a bike, the one that works the locks, the store
 * that holds each report until it is sent, and at the east end the one that sends the reports to the gateway.
 * The code check frees a bike by a line that goes round the bike reader by the north.
 */
export function addDockComponents(d: ContentBuilder): void {
  const row = componentRow(d, 320, [
    ['code_check', 'Code check', 'C module'],
    ['bike_reader', 'Bike reader', 'driver'],
    ['lock_control', 'Lock control', 'driver'],
    ['offline_store', 'Offline store', 'file store'],
    ['report_sender', 'Report sender', 'client'],
  ])
  row.round('code_check', 'lock_control', 'Frees the bike')
  row.beside('bike_reader', 'lock_control', 'Locks the bike')
  row.beside('lock_control', 'offline_store', 'Records each change')
  row.beside('report_sender', 'offline_store', 'Takes unsent reports')
}
