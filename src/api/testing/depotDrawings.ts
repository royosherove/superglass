import type { ArchDocument } from '../../model/types'
import { createFromOps } from '../ops'
import { dealerBySeed } from './pairsCounted'

/**
 * Drawings of a depot, dealt by a seed: the same at every run. Shapes on two to four layers, connectors within a
 * layer and from one layer to those below it, every other connector with words on it. They are made so that
 * connectors run through shapes, lie on each other and drop their words on shapes: what a plan of cures is for.
 */

export interface DepotAsked {
  /** How the shapes are placed: by `layout`, its connectors then set back as they were drawn, or by hand with room (`roomy`) or with little (`tight`). */
  placed: 'laid' | 'roomy' | 'tight'
  /** What the shapes are: icons with their name under them, wide boxes, or icons among zones and shapes of own parts. */
  shapes?: 'icons' | 'boxes' | 'mixed'
  routing?: 'orthogonal' | 'straight' | 'curved'
  /** So many times as many shapes on each layer. */
  times?: number
}

const CONCEPTS = ['service', 'database', 'queue', 'user', 'gateway', 'function', 'storage', 'agent', 'client']
const WORDS = ['weighs', 'loads the van', 'until the lorry is full', 'asks', 'boxes and string', 'by hand', 'every morning', 'counts']

/** A trolley of three parts: a shape of its own, wider than an icon. */
const TROLLEY = {
  superglass: 'shape/1',
  parts: [
    { is: 'box', at: [0, 20, 0], size: [110, 12, 60], colour: '#1f5fbf' },
    { is: 'cylinder', at: [-40, 7, 0], size: [14, 60], turn: [90, 0, 0], colour: '#333333' },
    { is: 'cylinder', at: [40, 7, 0], size: [14, 60], turn: [90, 0, 0], colour: '#333333' },
  ],
}

const STEP = { roomy: { x: 180, z: 140 }, tight: { x: 130, z: 130 } } as const
/** A wide box stands further from the next one along its row. */
const STEP_OF_BOXES = { x: 200, z: 130 }

export function depotOps(seed: number, { placed, shapes = 'icons', routing = 'orthogonal', times = 1 }: DepotAsked): Array<Record<string, unknown>> {
  const deal = dealerBySeed(seed)
  const chance = (percent: number): boolean => deal(100) < percent
  const pick = <T>(among: readonly T[]): T => among[deal(among.length)]
  const ops: Array<Record<string, unknown>> = []
  const rows: string[][] = []
  const count = 2 + deal(3)
  let made = 0
  for (let row = 0; row < count; row++) {
    const layer = `Floor ${row}`
    ops.push({ op: 'addLayer', name: layer, where: 'below' })
    const ids = Array.from({ length: (3 + deal(5)) * times }, () => `s${made++}`)
    rows.push(ids)
    const step = shapes === 'boxes' ? STEP_OF_BOXES : placed === 'laid' ? STEP.roomy : STEP[placed]
    const z = placed === 'roomy' ? () => (row * 2 + deal(2)) * step.z : () => row * step.z
    if (shapes === 'mixed') ops.push({ op: 'addShape', id: `z${row}`, kind: 'zone', label: `Bay ${row}`, layer, ...(placed === 'laid' ? {} : { position: { x: step.x / 2, z: z() }, size: { width: step.x * 2 - 20, depth: step.z - 10 } }) })
    ids.forEach((id, at) => {
      const looks = shapes === 'boxes' ? { kind: 'roundedBox' } : shapes === 'mixed' && at % 3 === 2 ? { parts: TROLLEY } : { concept: pick(CONCEPTS) }
      ops.push({ op: 'addShape', id, ...looks, label: `Part ${id}`, layer, ...(placed === 'laid' ? (shapes === 'mixed' && at < 2 ? { in: `z${row}` } : {}) : { position: { x: at * step.x, z: z() } }) })
    })
  }
  const joined = new Set<string>()
  const asDrawn: Array<Record<string, unknown>> = []
  const join = (from: string, to: string): void => {
    if (from === to || joined.has(`${from} ${to}`)) return
    joined.add(`${from} ${to}`)
    asDrawn.push({ op: 'updateConnector', connector: { from, to }, fromSide: 'auto', toSide: 'auto', waypoints: [], labelAlong: null })
    ops.push({ op: 'connect', from, to, ...(routing === 'orthogonal' ? {} : { routing }), ...(chance(50) ? { label: pick(WORDS) } : {}) })
  }
  rows.forEach((ids, row) =>
    ids.forEach((id, at) => {
      if (at > 0 && chance(60)) join(ids[at - 1], id)
      if (row + 1 < count && chance(placed === 'tight' ? 95 : 70)) join(id, pick(rows[row + 1]))
      if (row + 2 < count && chance(35)) join(id, pick(rows[row + 2]))
      if (chance(30)) join(id, pick(ids))
    }),
  )
  if (placed === 'laid') ops.push({ op: 'layout', force: true }, ...asDrawn)
  return ops
}

export const depot = (seed: number, asked: DepotAsked): ArchDocument => createFromOps('Depot', depotOps(seed, asked)).doc
