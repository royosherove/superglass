/**
 * The operations that make the example "From recordings to tables": the pack Data platforms at work.
 *
 * Measurement recordings and their signal catalog are decoded into Parquet files in a data lake. From there two
 * roads lead to tables. On the first the files are read where they lie: by a query engine, and through the
 * lake's catalog by a query service and a platform's lake table. On the second a job loads them each night
 * into tables of two platforms. A notebook and a dashboard read the result.
 *
 * The drawing is kept as a diagram file beside this one, made by sending these operations to a running copy of
 * the app; recordingsToTables.test.ts holds the file to what they make today. The page that shows the examples
 * loads the kept file and nothing of this list.
 *
 * It is made in two batches. The first names the shapes and the lines and lets the app's own layout set the
 * shapes out. The second (`settledOps`) is worked out from where the layout put them: it moves the whole
 * drawing so that its middle is the origin, and says for every line the sides it leaves and arrives by and
 * where it bends, as every example does, so that the file says where each line runs.
 */
export const RECORDINGS_TO_TABLES_NAME = 'From recordings to tables'

type Op = Record<string, unknown>

const LAYER = 'l_roads'
const LAKE = 'n_lake'

/** The shapes in the order they are drawn: the id after `n_`, the concept, the name, and the zone that holds it. */
const SHAPES: readonly (readonly [id: string, concept: string, label: string, zone?: string])[] = [
  ['recordings', 'mdf-recording', 'Raw recordings'],
  ['signals', 'signal-catalog', 'Signal catalog'],
  ['decode', 'ingestion-job', 'Decode job'],
  ['lake', 'data-lake', 'Data lake'],
  ['bucket', 'aws-simple-storage-service', 'Lake bucket', LAKE],
  ['files', 'parquet-files', 'Daily Parquet files', LAKE],
  ['catalog', 'aws-glue', 'Table catalog', LAKE],
  ['queries', 'aws-athena', 'Ad hoc queries'],
  ['engine', 'query-engine', 'Query engine'],
  ['lake_table', 'edelbyte-lake-table', 'Lake table'],
  ['load', 'ingestion-job', 'Load job'],
  ['daily_tables', 'edelbyte-table', 'Daily tables'],
  ['signal_tables', 'clickhouse-table', 'Signal tables'],
  ['edelbyte', 'edelbyte', 'Edelbyte'],
  ['clickhouse', 'clickhouse', 'ClickHouse'],
  ['dashboard', 'dashboard', 'Daily dashboard'],
  ['notebook', 'notebook', "Engineer's notebook"],
]

/**
 * How a line runs once the shapes stand. `ahead`: out of the east side and into the west side, turning twice
 * where the two are not level. `upThenAhead`: out of the north side and into the west side round one corner.
 * `over`: out of the north side, along above what stands between, and into the north side.
 */
type Way = 'ahead' | 'upThenAhead' | 'over'

interface Line {
  from: string
  to: string
  label?: string
  way?: Way
  /** How far east of its shape a line turns, where half way to the next shape would run into something. */
  turnAfter?: number
  /** Where along the east side the line leaves, where a second line leaves the middle (0 is the middle, 1 the south end). */
  fromOffset?: number
  labelAlong?: number
}

/** A label near the end of its line: two lines that leave one shape together say their words apart. */
const NEAR_ITS_END = 0.75
/** Just east of a shape: the two lines that leave the catalog turn together here, and so does the line that leaves the files beside the catalog's. */
const SOON = 60

const LINES: readonly Line[] = [
  // Into the lake.
  { from: 'recordings', to: 'decode', label: 'MF4 files' },
  { from: 'signals', to: 'decode', label: 'signal names' },
  { from: 'decode', to: 'bucket', label: 'writes' },
  { from: 'bucket', to: 'files', label: 'holds' },
  { from: 'files', to: 'catalog', label: 'listed in' },
  // The first road: the files are read where they lie.
  { from: 'catalog', to: 'queries', label: 'read in place', turnAfter: SOON, labelAlong: NEAR_ITS_END },
  { from: 'catalog', to: 'lake_table', label: 'read in place', turnAfter: SOON, labelAlong: NEAR_ITS_END },
  { from: 'files', to: 'engine', label: 'read in place', way: 'upThenAhead' },
  // The second road: the files are loaded into tables. The line leaves beside the one to the catalog, so no line crosses the name under the files.
  { from: 'files', to: 'load', label: 'loaded each night', turnAfter: SOON, fromOffset: 0.6 },
  { from: 'load', to: 'daily_tables' },
  { from: 'load', to: 'signal_tables' },
  // Who reads the tables. The lake table stands west of the daily tables: its line runs above them.
  { from: 'lake_table', to: 'edelbyte', way: 'over' },
  { from: 'daily_tables', to: 'edelbyte' },
  { from: 'signal_tables', to: 'clickhouse' },
  { from: 'edelbyte', to: 'dashboard' },
  { from: 'clickhouse', to: 'dashboard' },
  { from: 'queries', to: 'notebook' },
  { from: 'engine', to: 'notebook' },
]

const shapeId = (id: string): string => `n_${id}`
const lineId = ({ from, to }: Line): string => `e_${from}_${to}`

/** The first batch: a layer, the shapes, the lines, and the app's layout of them. */
export const RECORDINGS_TO_TABLES_OPS: readonly Op[] = [
  { op: 'addLayer', id: LAYER, name: 'Recordings to tables' },
  ...SHAPES.map(([id, concept, label, zone]): Op => ({ op: 'addShape', id: shapeId(id), concept, label, ...(zone === undefined ? { layer: LAYER } : { in: zone }) })),
  ...LINES.map((line): Op => ({ op: 'connect', id: lineId(line), from: shapeId(line.from), to: shapeId(line.to), ...(line.label === undefined ? {} : { label: line.label }), ...(line.labelAlong === undefined ? {} : { labelAlong: line.labelAlong }) })),
  { op: 'layout' },
]

/** A shape where the layout put it: what the second batch reads of the drawing. */
export interface PlacedShape {
  id: string
  position: { x: number; z: number }
  size: { width: number; depth: number }
}

const GRID = 20
const onGrid = (n: number): number => Math.round(n / GRID) * GRID
const middle = (edges: readonly number[]): number => onGrid((Math.min(...edges) + Math.max(...edges)) / 2)

interface Point {
  x: number
  z: number
}

/** A shape as a line sees it: its middle and how far its sides are from it. */
interface Stands extends Point {
  halfWide: number
  halfDeep: number
}

/** The sides a line leaves and arrives by and the points where it bends, between two shapes as they stand. */
function tied(line: Line, from: Stands, to: Stands): Op {
  if (line.way === 'upThenAhead') return { fromSide: 'n', toSide: 'w', waypoints: [{ x: from.x, z: to.z }] }
  if (line.way === 'over') {
    const above = onGrid(from.z - from.halfDeep) - GRID
    return { fromSide: 'n', toSide: 'n', waypoints: [{ x: from.x, z: above }, { x: to.x, z: above }] }
  }
  const east = from.x + from.halfWide
  const turn = onGrid(line.turnAfter === undefined ? (east + to.x - to.halfWide) / 2 : east + line.turnAfter)
  // A line that leaves beside the middle of its side finds its first corner by itself, level with where it leaves.
  if (line.fromOffset !== undefined) return { fromSide: 'e', toSide: 'w', fromOffset: line.fromOffset, waypoints: [{ x: turn, z: to.z }] }
  return { fromSide: 'e', toSide: 'w', waypoints: from.z === to.z ? [] : [{ x: turn, z: from.z }, { x: turn, z: to.z }] }
}

/**
 * The second batch, from the shapes as the layout of the first left them: every shape moved by one step, so
 * that the middle of the drawing is the origin, and every line tied to its sides and its bends.
 */
export function settledOps(placed: readonly PlacedShape[]): Op[] {
  const by = { x: -middle(placed.flatMap(({ position, size }) => [position.x - size.width / 2, position.x + size.width / 2])), z: -middle(placed.flatMap(({ position, size }) => [position.z - size.depth / 2, position.z + size.depth / 2])) }
  const stands = new Map(placed.map(({ id, position, size }): [string, Stands] => [id, { x: position.x + by.x, z: position.z + by.z, halfWide: size.width / 2, halfDeep: size.depth / 2 }]))
  const standing = (id: string): Stands => {
    const found = stands.get(shapeId(id))
    if (found === undefined) throw new Error(`The drawing has no shape ${shapeId(id)}.`)
    return found
  }
  return [
    ...[...stands].map(([id, { x, z }]): Op => ({ op: 'updateShape', shape: id, position: { x, z } })),
    ...LINES.map((line): Op => ({ op: 'updateConnector', connector: lineId(line), ...tied(line, standing(line.from), standing(line.to)) })),
  ]
}
