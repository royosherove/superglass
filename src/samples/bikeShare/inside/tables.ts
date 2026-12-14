import type { ContentBuilder, Point, ShapeSpec } from '../../builder'
import { layerTint } from '../../palette'
import { boxed } from '../cast'
import { uses } from '../insides'

/** West to east (x): the rides, where the line to the docks turns south, then the riders and the bikes one over the other, then the repairs and the docks one over the other, and the lane east of the docks. */
const X = { rides: -320, turn: -200, middle: 0, east: 320, far: 440 } as const
/**
 * North to south (z): one row a table, far enough apart for the name that the app writes under a shape: the riders, the repairs, the row of the three
 * other tables, and the lane south of that row: clear of the names under the row, and on the sheet of the layer, which ends 120 beyond its shapes.
 */
const Z = { riders: -240, repairs: 0, row: 240, lane: 380 } as const

/** The shape that a table is drawn as, by its id: "Table" of the pack "Architecture". */
export const TABLE_SHAPE = 'table'

/**
 * A table of the database: the shape of a table as the icon set of the drawing draws it, worded as a C4 box
 * is: its name, and under it "[Table]".
 */
const table = (name: string, at: Point): ShapeSpec => ({ concept: TABLE_SHAPE, label: boxed(name, 'Table'), at })

/**
 * The tables of the rentals database: the rides on the west, the riders north-east of them, the bikes east of
 * them on their row and the docks east of the bikes; the repairs north-east of the bikes, a row south of the
 * riders. A line says which table a table names: a ride its rider, its bike and the two docks it began and
 * ended at, a bike the dock it stands in, a repair its bike. No line leaves or meets a south side, where the
 * app writes a table's name, and none the west side of the rides, where the line from outside the database
 * arrives: the line from the rides to the docks leaves by the east under the line to the bikes and goes round
 * the bikes by the lane south of the row to the east side of the docks.
 */
export function addTables(d: ContentBuilder): void {
  d.layer('tables', { name: 'Tables', color: layerTint('blue') })
  d.shape('tables', 'rides', table('Rides', [X.rides, Z.row]))
  d.shape('tables', 'riders', table('Riders', [X.middle, Z.riders]))
  d.shape('tables', 'bikes', table('Bikes', [X.middle, Z.row]))
  d.shape('tables', 'docks', table('Docks', [X.east, Z.row]))
  d.shape('tables', 'repairs', table('Repairs', [X.east, Z.repairs]))

  d.link('rides', 'riders', { ...uses, label: 'Has one rider', from: 'n', to: 'w', via: [[X.rides, Z.riders]] })
  d.link('rides', 'bikes', { ...uses, label: 'Has one bike', from: 'e', to: 'w' })
  d.link('rides', 'docks', { ...uses, label: 'Has two docks', from: 'e', fromOffset: 0.6, to: 'e', via: [[X.turn, Z.lane], [X.far, Z.lane], [X.far, Z.row]] })
  d.link('bikes', 'docks', { ...uses, label: 'Has one dock', from: 'e', to: 'w' })
  d.link('repairs', 'bikes', { ...uses, label: 'Has one bike', from: 'w', to: 'n', via: [[X.middle, Z.repairs]] })
}
