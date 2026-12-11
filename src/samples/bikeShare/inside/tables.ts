import type { ContentBuilder } from '../../builder'
import { layerTint } from '../../palette'
import { uses } from '../insides'
import { whiteBox } from './whiteBox'

/** West to east (x): the rides, then the riders and the bikes one over the other, then the repairs and the docks one over the other. */
const X = { rides: -320, middle: 0, east: 320 } as const
/** North to south (z): the riders, the repairs, the row of the three other tables, and the lane south of that row. */
const Z = { riders: -160, repairs: 0, row: 160, lane: 280 } as const

/**
 * The tables of the rentals database: the rides on the west, the riders north-east of them, the bikes east of
 * them on their row and the docks east of the bikes; the repairs north-east of the bikes, a row south of the
 * riders. A line says which table a table names: a ride its rider, its bike and the two docks it began and
 * ended at, a bike the dock it stands in, a repair its bike. The line from the rides to the docks goes round
 * the bikes by the south.
 */
export function addTables(d: ContentBuilder): void {
  d.layer('tables', { name: 'Tables', color: layerTint('blue') })
  d.shape('tables', 'rides', whiteBox('Rides', 'Table', [X.rides, Z.row]))
  d.shape('tables', 'riders', whiteBox('Riders', 'Table', [X.middle, Z.riders]))
  d.shape('tables', 'bikes', whiteBox('Bikes', 'Table', [X.middle, Z.row]))
  d.shape('tables', 'docks', whiteBox('Docks', 'Table', [X.east, Z.row]))
  d.shape('tables', 'repairs', whiteBox('Repairs', 'Table', [X.east, Z.repairs]))

  d.link('rides', 'riders', { ...uses, label: 'Has one rider', from: 'n', to: 'w', via: [[X.rides, Z.riders]] })
  d.link('rides', 'bikes', { ...uses, label: 'Has one bike', from: 'e', to: 'w' })
  d.link('rides', 'docks', { ...uses, label: 'Has two docks', from: 's', to: 's', via: [[X.rides, Z.lane], [X.east, Z.lane]] })
  d.link('bikes', 'docks', { ...uses, label: 'Has one dock', from: 'e', to: 'w' })
  d.link('repairs', 'bikes', { ...uses, label: 'Has one bike', from: 'w', to: 'n', via: [[X.middle, Z.repairs]] })
}
