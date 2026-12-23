import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from './layerSplit'
import { applyLayerMerge, planLayerMerge } from './layers'
import { stackOf } from './testing/storeyStack'
import type { ArchDocument, ID } from './types'
import { serializeDocument } from './validate'

/*
 * The way back of a split in steps, over made drawings: a layer alone on its storey that keeps no box is split,
 * its half is split again, and the two halves are merged back into the layer one after the other, in either
 * order. The fixture is a yard: bales, each 120 wide and 80 deep, on the layer "yard".
 */

/** Whole numbers from 0 up to a bound, the same row of them for the same seed. */
function numbersOf(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

/** The layers "soil", "yard" and "roof", one above the other, with four to nine bales on "yard" at spots drawn by the seed, one drawing in four off the grid. */
function yardOf(pick: (below: number) => number): ArchDocument {
  const doc = stackOf(['soil', 'yard', 'roof'])
  const apart = pick(4) === 0 ? 7.3 : 20
  doc.settings.gridSize = [20, 20, 10, 1, 50][pick(5)]
  for (let at = 0, bales = 4 + pick(6); at < bales; at += 1) {
    doc.nodes[`bale${at}`] = createNode({ id: `bale${at}`, layerId: 'yard', kind: 'box', x: (pick(60) - 30) * apart, z: (pick(30) - 15) * apart, size: { width: 120, depth: 80 } })
  }
  return doc
}

/** The shapes of a layer that go: those past a line along x or along z, or each by the toss of a coin. */
function going(doc: ArchDocument, layer: ID, pick: (below: number) => number): ID[] {
  const all = Object.values(doc.nodes).filter((node) => node.layerId === layer)
  const way = pick(5)
  if (way === 0) return all.filter(() => pick(2) === 0).map((node) => node.id)
  const axis = way < 3 ? 'x' : 'z'
  const line = all[pick(all.length)].position[axis]
  return all.filter((node) => node.position[axis] > line).map((node) => node.id)
}

/** Splits a layer where a split takes some of its shapes and not all: whether it did. */
function split(doc: ArchDocument, layer: ID, goes: readonly ID[], id: ID): boolean {
  const plan = planLayerSplit(doc, layer, goes)
  if ('refusal' in plan || plan.goes.length === 0) return false
  applyLayerSplit(doc, plan, id)
  return true
}

/** Merges a layer into "yard" as the store does it for a person: the way back of a split, then the merge. */
function mergedIntoYard(doc: ArchDocument, id: ID): void {
  const merge = planLayerMerge(doc.layers, ['yard', id], 'yard')!
  letGoOfSplitBox(doc, merge.keep, merge.gone)
  applyLayerMerge(doc, merge)
}

describe('1,200 made drawings, each with a layer split, its half split again, and the two merged back one after the other', () => {
  it('gives the file of before in every one, whichever of the two is merged first', () => {
    const counts = { tried: 0, back: 0, newHalfFirst: 0, halfFirst: 0 }
    for (let seed = 1; seed <= 1200; seed += 1) {
      const pick = numbersOf(seed)
      const doc = yardOf(pick)
      const before = serializeDocument(doc)
      if (!split(doc, 'yard', going(doc, 'yard', pick), 'half')) continue
      if (!split(doc, 'half', going(doc, 'half', pick), 'again')) continue
      const newHalfFirst = pick(2) === 0
      counts.tried += 1
      counts[newHalfFirst ? 'newHalfFirst' : 'halfFirst'] += 1
      for (const id of newHalfFirst ? ['again', 'half'] : ['half', 'again']) mergedIntoYard(doc, id)
      if (serializeDocument(doc) === before) counts.back += 1
    }
    expect(counts.back).toBe(counts.tried)
    expect(counts.tried).toBeGreaterThan(400)
    expect(Math.min(counts.newHalfFirst, counts.halfFirst)).toBeGreaterThan(150)
  })
})
