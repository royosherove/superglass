import type { ContentBuilder } from '../../builder'
import { addDevice } from './deployment'

/** Inside the mechanic's laptop: the workshop page in its browser, and the two things that it needs to reach the bike share: the staff network and the key that signs the mechanic in. */
export function addInsideLaptop(d: ContentBuilder): void {
  addDevice(d, ['browser', 'Browser', 'web browser'], 'workshop_page', [
    ['staff_network', 'Staff network', 'VPN'],
    ['hardware_key', 'Hardware key', 'USB'],
  ])
}
