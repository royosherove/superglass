import type { ContentBuilder } from '../../builder'
import { uses } from '../insides'
import { addOurs, addSeenFromOutside, X } from './seenFromOutside'

/**
 * What the bike share uses of the map service: the rider's app west of the frame, on the row of the middle
 * part, and a line from it to each of the three parts. The line to the middle part is straight. Each of the
 * others leaves the app beside it and turns in the lane: its one written bend is on the row of its part.
 */
export function addMapService(d: ContentBuilder): void {
  const [tiles, search, routes] = addSeenFromOutside(d, 'Map service', [
    ['map_tiles', 'Map tiles', 'vector tiles'],
    ['place_search', 'Place search', 'REST API'],
    ['walking_routes', 'Walking routes', 'REST API'],
  ])
  addOurs(d, 'riders_app', search)

  d.link('riders_app', 'map_tiles', { ...uses, label: 'Loads the map', from: 'e', fromOffset: -0.6, to: 'w', via: [[X.lane, tiles]] })
  d.link('riders_app', 'place_search', { ...uses, label: 'Looks up a street', from: 'e', to: 'w' })
  d.link('riders_app', 'walking_routes', { ...uses, label: 'Asks the way', from: 'e', fromOffset: 0.6, to: 'w', via: [[X.lane, routes]] })
}
