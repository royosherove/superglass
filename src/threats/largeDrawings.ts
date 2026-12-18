import { createEdge } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { made } from './testing'
import type { Made } from './testing'
import { TREE_ANY, TREE_STEP } from './tree'

/** Drawings of any size for the rows that hold what the reading costs. Each has a flow from every shape to the next. */

/** So many trust boundaries, each inside the one before it, on two layers by turns; with a neighbour, one more that the outermost touches. */
export function nested(boundaries: number, neighbour = false): ArchDocument {
  const d = made(['low', 'ground'])
  if (neighbour) d.zone('beside', 'ground', [3 * boundaries, 0, 4 * boundaries, 4 * boundaries + 1])
  for (let at = 0; at < boundaries; at++) d.zone(`z${at}`, at % 2 ? 'low' : 'ground', [0, 0, 2 * (boundaries - at), 2 * (boundaries - at)])
  for (let at = 1; at < boundaries; at++) d.flow(`z${at - 1}`, `z${at}`)
  return d.doc
}

/** So many trust boundaries of one size in rows of two hundred, none touching another. */
export function sideBySide(boundaries: number): ArchDocument {
  const d = made()
  for (let at = 0; at < boundaries; at++) d.zone(`z${at}`, 'ground', [(at % 200) * 150, Math.floor(at / 200) * 150, 100, 100])
  for (let at = 1; at < boundaries; at++) d.flow(`z${at - 1}`, `z${at}`)
  return d.doc
}

/**
 * So many shapes in a hundred trust boundaries side by side: every flow leaves one boundary and enters the next.
 * With lines of attack trees: one goal over a step for every two lines, and each step attacks a shape.
 */
export function housed(shapes: number, treeLines = 0): ArchDocument {
  const d = made()
  for (let at = 0; at < 100; at++) d.zone(`z${at}`, 'ground', [at * 1500, 0, 1000, 1000])
  for (let at = 0; at < shapes; at++) d.shape(`s${at}`, 'ground', (at % 100) * 1500, 0)
  for (let at = 0; at < shapes; at++) d.flow(`s${at}`, `s${(at + 1) % shapes}`)
  if (treeLines > 0) d.doc.nodes[d.shape('goal', 'ground', 0, 300)].concept = TREE_ANY
  for (let at = 0; at < treeLines / 2; at++) {
    d.doc.nodes[d.shape(`t${at}`, 'ground', (at % 100) * 1500, 200)].concept = TREE_STEP
    d.flow('goal', `t${at}`)
    d.flow(`t${at}`, `s${at % shapes}`)
  }
  return d.doc
}

/**
 * A knot: so many trust boundaries, each inside the one before, and seventeen larger ones that overlap them all
 * and hold none. A hundred shapes stand in the innermost, with so many flows between them: no flow crosses a
 * boundary.
 */
export function knot(boundaries: number, flows = 300): ArchDocument {
  const d = made()
  for (let at = 0; at < 17; at++) d.zone(`t${at}`, 'ground', [50_400 + at * 5, 0, 100_000 + at * 10, 100_000 + at * 10])
  for (let at = 0; at < boundaries; at++) d.zone(`n${at}`, 'ground', [0, 0, 1000 + (boundaries - at) * 2, 1000 + (boundaries - at) * 2])
  for (let at = 0; at < 100; at++) d.shape(`s${at}`, 'ground', (at % 20) * 20 - 200, Math.floor(at / 20) * 20 - 200)
  for (let at = 0; at < flows; at++) d.flow(`s${at % 100}`, `s${((at % 100) + 1 + Math.floor(at / 100)) % 100}`)
  return d.doc
}

/**
 * So many chains of fifty trust boundaries, each inside the one before, `apart` from one chain to the next. So
 * many shapes stand in the innermost boundaries and as many outside them all, and every flow goes from one
 * outside to one inside. Chains that stand apart: a flow crosses fifty boundaries. Chains on one place
 * (`apart` 0): it crosses them all.
 */
export function chains(count: number, apart: number, pairs: number, flows: number): ArchDocument {
  const d = made()
  for (let chain = 0; chain < count; chain++) for (let at = 0; at < 50; at++) d.zone(`z${chain}_${at}`, 'ground', [chain * apart, 0, 200 * (50 - at) + 100, 200 * (50 - at) + 100])
  for (let at = 0; at < pairs; at++) {
    d.shape(`i${at}`, 'ground', (at % count) * apart, 0)
    d.shape(`o${at}`, 'ground', at * 10, 900_000)
  }
  for (let at = 0; at < flows; at++) d.flow(`o${at % pairs}`, `i${((at % pairs) * 7 + Math.floor(at / pairs)) % pairs}`)
  return d.doc
}

/** So many flows among some shapes, each from one to a later one, further on with every round; each has an id of its own, so two shapes may have many. */
function flowsAmong(d: Made, ids: readonly ID[], flows: number): void {
  const before = Object.keys(d.doc.edges).length
  for (let at = 0; at < flows; at++) {
    const id = `f${before + at}`
    d.doc.edges[id] = createEdge({ id, source: ids[at % ids.length], target: ids[((at % ids.length) + 1 + Math.floor(at / ids.length)) % ids.length] })
  }
}

/** How many sizes the longer side of the boundaries of `everySize` has. */
export const SIZES = 17

/** How many grids keep the boundaries of `everySize`: one for each size, and twelve for its lanes, whose squares are of every fourth size across and down. */
export const GRIDS = SIZES + 12

/** A trust boundary of every pair of sizes from 1 to 65,536 by doubling, 289 on one place, far from where the other drawings of this file stand. */
function everySize(d: Made): void {
  for (let wide = 0; wide < SIZES; wide++) for (let deep = 0; deep < SIZES; deep++) d.zone(`g${wide}_${deep}`, 'ground', [-900_000, 900_000, 2 ** wide + 0.5, 2 ** deep + 0.5])
}

/**
 * So many trust boundaries of one outline with so many shapes in them all, and so many flows between the
 * shapes: no flow crosses a boundary. With `sizes`, a boundary of every pair of sizes stands far from them.
 */
export function onePlace(boundaries: number, shapes: number, flows: number, sizes = false): ArchDocument {
  const d = made()
  if (sizes) everySize(d)
  for (let at = 0; at < boundaries; at++) d.zone(`z${at}`, 'ground', [0, 0, 3000, 3000])
  const ids: ID[] = []
  for (let at = 0; at < shapes; at++) ids.push(d.shape(`s${at}`, 'ground', (at % 300) * 9 - 1400, Math.floor(at / 300) * 9 - 1400))
  flowsAmong(d, ids, flows)
  return d.doc
}

/**
 * Two large trust boundaries that overlap and do not nest, and so many of 1 by 1 where they overlap, none
 * touching another, with so many flows between the small ones. With `sizes`, a boundary of every pair of sizes
 * stands far from them.
 */
export function overlapped(small: number, flows: number, sizes = true): ArchDocument {
  const d = made()
  if (sizes) everySize(d)
  d.zone('A', 'ground', [0, 0, 3000, 3000])
  d.zone('B', 'ground', [500, 0, 3000, 3000])
  const ids: ID[] = []
  for (let at = 0; at < small; at++) ids.push(d.zone(`s${at}`, 'ground', [-600 + (at % 140) * 3, -600 + Math.floor(at / 140) * 3, 1, 1]))
  flowsAmong(d, ids, flows)
  return d.doc
}

/**
 * 57 trust boundaries, each inside the one before, and 40,000 flows that cross them all: just under the bound
 * of the reading. Beside them, so many shapes that no flow ends at, in thirty boundaries of one outline.
 */
export function crossedWithIdle(idle: number): ArchDocument {
  const d = made()
  for (let at = 0; at < 57; at++) d.zone(`z${at}`, 'ground', [0, 0, 200 * (57 - at) + 100, 200 * (57 - at) + 100])
  d.shape('in', 'ground', 0, 0)
  d.shape('out', 'ground', 0, 900_000)
  for (let at = 0; at < 40_000; at++) d.doc.edges[`f${at}`] = createEdge({ id: `f${at}`, source: 'out', target: 'in' })
  for (let at = 0; at < 30; at++) d.zone(`r${at}`, 'ground', [500_000, 500_000, 1000, 1000])
  for (let at = 0; at < idle; at++) d.shape(`i${at}`, 'ground', 500_000 - 400 + (at % 80) * 10, 500_000 - 400 + Math.floor(at / 80) * 10)
  return d.doc
}

/** So many trust boundaries side by side, each a lane so long and so wide, `apart` from one to the next, with so many shapes on them in turn and so many flows between the shapes. */
export function lanes(count: number, long: number, wide: number, apart: number, shapes: number, flows: number): ArchDocument {
  const d = made()
  for (let at = 0; at < count; at++) d.zone(`lane${at}`, 'ground', [0, at * apart, long, wide])
  const ids: ID[] = []
  for (let at = 0; at < shapes; at++) ids.push(d.shape(`s${at}`, 'ground', ((at * 37) % long) - long / 2, (at % count) * apart))
  flowsAmong(d, ids, flows)
  return d.doc
}

/** Numbers from 0 to under 1 by chance, the same for the same seed. */
export function chanceFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/**
 * So many trust boundaries of about one size that overlap on one place, by chance, and beside them, where
 * their squares of the grid reach, so many shapes that nearly none of them holds, with so many flows.
 */
export function oneSquare(boundaries: number, shapes: number, flows: number, seed: number): ArchDocument {
  const d = made()
  const chance = chanceFrom(seed)
  for (let at = 0; at < boundaries; at++) d.zone(`b${at}`, 'ground', [400 + chance() * 60, 400 + chance() * 60, 513 + chance() * 500, 513 + chance() * 500])
  const ids: ID[] = []
  for (let at = 0; at < shapes; at++) ids.push(d.shape(`s${at}`, 'ground', 985 + (chance() - 0.5) * 60, 985 + (chance() - 0.5) * 60))
  flowsAmong(d, ids, flows)
  return d.doc
}

/**
 * A drawing by chance on two layers: so many trust boundaries with sides from 1 to 2 to the power `top`, turned
 * or not, thrown over a field with so many shapes, and so many flows between any two of them all.
 */
export function soup(chance: () => number, boundaries: number, shapes: number, flows: number, field: number, turned: boolean, top: number): ArchDocument {
  const d = made(['ground', 'upper'])
  const layer = (): ID => (chance() < 0.8 ? 'ground' : 'upper')
  const place = (): number => (chance() - 0.5) * field
  const ids: ID[] = []
  for (let at = 0; at < boundaries; at++) {
    const id = d.zone(`b${at}`, layer(), [place(), place(), 2 ** (chance() * top), 2 ** (chance() * top)])
    if (turned) d.doc.nodes[id].rotation = chance() * 360
    ids.push(id)
  }
  for (let at = 0; at < shapes; at++) ids.push(d.shape(`s${at}`, layer(), place(), place()))
  for (let at = 0; at < flows; at++) d.doc.edges[`f${at}`] = createEdge({ id: `f${at}`, source: ids[Math.floor(chance() * ids.length)], target: ids[Math.floor(chance() * ids.length)] })
  return d.doc
}
