import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'
import { pairs, run, TOUCHES_FOOTPRINTS } from './spotDrawings'
import type { Op, SpotDrawing } from './spotDrawings'

/** A size of its own for each number, none wider than a cell of the net. */
export const ownSize = (nth: number): Op => ({ size: { width: 100 + (nth % 100), depth: 60 + Math.floor(nth / 100), height: 40 } })
const zone = (id: string, width: number, depth: number, x: number, z: number): Op => ({ op: 'addShape', id, kind: 'zone', label: id, size: { width, depth, height: 4 }, position: { x, z } })
/** Twenty zones as large as a file holds, down one column. */
const TWENTY_ZONES = Array.from({ length: 20 }, (_, nth) => zone(`yard${nth}`, 100_000, 100_000, 50_000, -950_000 + nth * 100_000))
const on = (ops: Op[]): ArchDocument => applyOps(createDocument('Forms'), ops).doc
const empty = (ops: Op[]): SpotDrawing => ({ doc: createDocument('Forms'), ops })

/** Batches that the search as it stood carries out within seconds. */
export const FORMS: Record<string, () => SpotDrawing> = {
  '2,150 shapes, each of a size of its own, on an empty drawing': () => empty(run('a', 2_150, () => 0, ownSize)),
  '1,750 shapes, each turned after it came': () => empty(pairs('a', 1_750, (shape) => ({ op: 'updateShape', shape, rotation: 30 }))),
  '1,350 shapes, each copied after it came': () => empty(pairs('a', 1_350, (shape) => ({ op: 'copyShapes', shapes: [shape] }))),
  '1,700 shapes on a drawing of 2,000, a shape that stood taken away after each': () => ({ doc: on(run('old', 2_000)), ops: pairs('a', 1_700, TOUCHES_FOOTPRINTS.removal) }),
  '800 shapes on a drawing of 2,000, a zone laid around each and one that stood': () => ({ doc: on(run('old', 2_000)), ops: pairs('a', 800, TOUCHES_FOOTPRINTS['zone around it and another']) }),
  'a zone 3,000 by 2,000, then 2,100 shapes of sizes of their own': () => empty([zone('yard', 3_000, 2_000, 1_500, 1_000), ...run('a', 2_100, () => 0, ownSize)]),
  'a zone 100,000 square, then 1,100 shapes of sizes of their own': () => empty([zone('yard', 100_000, 100_000, 50_000, 50_000), ...run('a', 1_100, () => 0, ownSize)]),
  'twenty zones 100,000 square, then 13 shapes of 13 sizes': () => empty([...TWENTY_ZONES, ...run('a', 13, () => 0, ownSize)]),
  'twenty zones 100,000 square stand, then 20 shapes, each moved after it came': () => ({ doc: on(TWENTY_ZONES), ops: pairs('a', 20, (shape, nth) => ({ op: 'updateShape', shape, position: { x: 500_000 + nth * 230, z: -1_000 } })) }),
}
