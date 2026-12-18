import type { ArchDocument } from '../model/types'
import { made } from './testing'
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
