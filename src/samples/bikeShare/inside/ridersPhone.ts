import type { ContentBuilder } from '../../builder'
import { addDevice } from './deployment'

/** Inside the rider's phone: the app in its sandbox, and the two parts of the phone that it works with: where it keeps its keys and what tells it where the rider is. */
export function addInsidePhone(d: ContentBuilder): void {
  addDevice(d, ['sandbox', 'App sandbox', 'iOS, Android'], 'riders_app', [
    ['key_store', 'Key store', 'keychain'],
    ['location_service', 'Location service', 'GPS'],
  ])
}
