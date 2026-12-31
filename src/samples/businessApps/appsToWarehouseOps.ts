/**
 * The operations that make the example "From business apps to a warehouse": the pack Business apps at work, with no product named.
 *
 * Three apps keep the data of a company, each its own part of it. One data connector copies all three into a data warehouse, which a
 * dashboard and an agent read. The drawing is kept as a diagram file beside this one; appsToWarehouse.test.ts holds the file to what these
 * operations make today. The page that shows the examples loads the kept file and nothing of this list.
 */
export const APPS_TO_WAREHOUSE_NAME = 'From business apps to a warehouse'

type Op = Record<string, unknown>

const LAYER = 'l_apps'

/** The shapes in the order they are drawn: the id after `n_`, the concept, the name and where it stands. */
const SHAPES: readonly (readonly [id: string, concept: string, label: string, x: number, z: number])[] = [
  ['crm', 'business-apps-crm', 'CRM', -560, -200],
  ['help_desk', 'business-apps-help-desk', 'Help desk', -560, 0],
  ['shop', 'business-apps-web-shop', 'Online shop', -560, 200],
  ['connector', 'business-apps-data-connector', 'Data connector', -160, 0],
  ['warehouse', 'data-warehouse', 'Data warehouse', 140, 0],
  ['dashboard', 'dashboard', 'Sales dashboard', 540, -120],
  ['agent', 'always-on-agent', 'AI agent', 540, 120],
]

/** Where the lines from the apps turn, and those to the readers. */
const BEFORE_THE_CONNECTOR = -300
const AFTER_THE_WAREHOUSE = 260

interface Line {
  from: string
  to: string
  label: string
  /** Where the line turns, where its two ends are not level. */
  turn?: number
  labelAlong?: number
}

const LINES: readonly Line[] = [
  { from: 'crm', to: 'connector', label: 'customers and deals', turn: BEFORE_THE_CONNECTOR, labelAlong: 0.22 },
  { from: 'help_desk', to: 'connector', label: 'questions' },
  { from: 'shop', to: 'connector', label: 'orders', turn: BEFORE_THE_CONNECTOR, labelAlong: 0.22 },
  { from: 'connector', to: 'warehouse', label: 'each night' },
  { from: 'warehouse', to: 'dashboard', label: 'sales by week', turn: AFTER_THE_WAREHOUSE, labelAlong: 0.72 },
  { from: 'warehouse', to: 'agent', label: 'what it looks up', turn: AFTER_THE_WAREHOUSE, labelAlong: 0.72 },
]

const standsAt = (id: string): number => SHAPES.find(([shape]) => shape === id)?.[4] ?? 0
const bends = ({ from, to, turn }: Line): { x: number; z: number }[] => (turn === undefined ? [] : [from, to].map((end) => ({ x: turn, z: standsAt(end) })))

export const APPS_TO_WAREHOUSE_OPS: readonly Op[] = [
  { op: 'addLayer', id: LAYER, name: 'From apps to answers' },
  ...SHAPES.map(([id, concept, label, x, z]): Op => ({ op: 'addShape', id: `n_${id}`, concept, label, layer: LAYER, position: { x, z } })),
  ...LINES.map((line): Op => ({
    op: 'connect',
    id: `e_${line.from}_${line.to}`,
    from: `n_${line.from}`,
    to: `n_${line.to}`,
    label: line.label,
    fromSide: 'e',
    toSide: 'w',
    waypoints: bends(line),
    ...(line.labelAlong === undefined ? {} : { labelAlong: line.labelAlong }),
  })),
]
