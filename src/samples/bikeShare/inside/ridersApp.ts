import type { ContentBuilder } from '../../builder'
import { componentRow } from './componentRow'

/**
 * The components of the rider's app: the wallet, the two screens that a rider goes through to take a bike, and
 * at the east end the client that carries every request to the gateway. The map asks for the docks by a line
 * that goes round the ride screen by the north, and the wallet for the receipts by one that goes round both
 * screens north of that.
 */
export function addRidersAppComponents(d: ContentBuilder): void {
  const row = componentRow(d, 360, [
    ['wallet', 'Wallet', 'widget'],
    ['map_screen', 'Map screen', 'widget'],
    ['ride_screen', 'Ride screen', 'widget'],
    ['gateway_client', 'Gateway client', 'Dart class'],
  ])
  row.beside('map_screen', 'ride_screen', 'Opens one dock')
  row.beside('ride_screen', 'gateway_client', 'Asks for a bike')
  row.round('map_screen', 'gateway_client', 'Asks for docks')
  row.roundOutside('wallet', 'gateway_client', 'Asks for receipts')
}
