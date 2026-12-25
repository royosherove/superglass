import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'

/**
 * Scripts of a film dealt by a seed, for the rows that hold what becomes of a script whose steps hold
 * operations: view steps, and batches that add, change, connect, move and take away the shapes of an orchard.
 * The same seed deals the same script: nothing is left to chance. Every script holds a batch.
 */

/** The drawing that every dealt script begins on: three shapes and a connector, as Basic draws them. */
export const ORCHARD: ArchDocument = applyOps(
  createDocument('Orchard'),
  [
    { op: 'addShape', id: 'press', kind: 'box', label: 'Press' },
    { op: 'addShape', id: 'cellar', kind: 'box', label: 'Cellar' },
    { op: 'addShape', id: 'ladder', kind: 'box', label: 'Ladder' },
    { op: 'connect', from: 'press', to: 'cellar' },
  ],
  { interface: 'basic' },
).doc

/** Counts below a bound, dealt in turn from a seed. */
function dealerOf(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

type Sent = Record<string, unknown>

/** One step in eight of view commands names a shape that does not stand when it is read. */
const NAMES_NOBODY = 8

/**
 * The script of this seed: four to eight steps, a quarter of a second or more apart or of one time. A view step
 * names the shapes that stand by their ids and by their labels, and now and then one that was taken away or is
 * not made yet, which refuses the script there.
 */
export function seededScript(seed: number): Sent[] {
  const deal = dealerOf(seed)
  /** The shapes that stand as the script goes, each with its label. */
  const standing = new Map([
    ['press', 'Press'],
    ['cellar', 'Cellar'],
    ['ladder', 'Ladder'],
  ])
  const gone: string[] = []
  let made = 0
  const one = (): string => [...standing.keys()][deal(standing.size)]
  const named = (): string => {
    const id = one()
    return deal(2) === 0 ? id : standing.get(id)!
  }

  const operations: Array<() => Sent> = [
    () => {
      made += 1
      standing.set(`tree${made}`, `Tree ${made}`)
      return { op: 'addShape', id: `tree${made}`, kind: 'box', label: `Tree ${made}` }
    },
    () => {
      const shape = one()
      made += 1
      standing.set(shape, `Graft ${made}`)
      return { op: 'updateShape', shape, label: `Graft ${made}` }
    },
    () => ({ op: 'connect', from: one(), to: one() }),
    () => ({ op: 'updateShape', shape: one(), position: { x: deal(40) * 20, z: deal(40) * 20 } }),
    () => {
      if (standing.size < 3) return { op: 'connect', from: one(), to: one() }
      const shape = one()
      standing.delete(shape)
      gone.push(shape)
      return { op: 'removeShape', shape }
    },
  ]
  const views: Array<() => Sent> = [
    () => ({ type: 'showAll' }),
    () => ({ type: 'view', mode: deal(2) === 0 ? '2d' : '3d' }),
    () => ({ type: 'showOnly', shapes: [named(), named()] }),
    () => ({ type: 'view', fit: [named()] }),
  ]
  const nobody = (): Sent => ({ type: 'showOnly', shapes: [gone.length > 0 ? gone[deal(gone.length)] : `tree${made + 1}`] })

  const script: Sent[] = []
  let at = 0
  const steps = 4 + deal(5)
  for (let number = 0; number < steps; number += 1) {
    at += deal(4) * 0.25
    if (number === 1 || deal(2) === 0) script.push({ at, ops: Array.from({ length: 1 + deal(3) }, () => operations[deal(operations.length)]()) })
    else script.push({ at, actions: Array.from({ length: 1 + deal(2) }, () => (deal(NAMES_NOBODY) === 0 ? nobody() : views[deal(views.length)]())) })
  }
  return script
}
