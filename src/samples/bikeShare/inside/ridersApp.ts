import type { ContentBuilder } from '../../builder'
import { componentRow } from './componentRow'

/**
 * The components of the rider's app: the two screens that a rider goes through to take a bike, the client that
 * carries every request to the gateway, and the wallet east of it. The map asks for the docks by a line that
 * goes round the ride screen by the north.
 */
export function addRidersAppComponents(d: ContentBuilder): void {
  const row = componentRow(d, 360, [
    ['map_screen', 'Map screen', 'widget'],
    ['ride_screen', 'Ride screen', 'widget'],
    ['gateway_client', 'Gateway client', 'Dart class'],
    ['wallet', 'Wallet', 'widget'],
  ])
  row.beside('map_screen', 'ride_screen', 'Opens one dock')
  row.beside('ride_screen', 'gateway_client', 'Asks for a bike')
  row.beside('wallet', 'gateway_client', 'Asks for receipts')
  row.round('map_screen', 'gateway_client', 'Asks for docks')
}
