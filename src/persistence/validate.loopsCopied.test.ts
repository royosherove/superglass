import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { homeLoopsCopied, layCopies } from '../model/copy'
import { createDocument, createNode } from '../model/defaults'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, ID } from '../model/types'
import { serializeDocument } from '../model/validate'
import { expectSound } from './testing/documents'

/** The file of a drawing after shapes were copied with the loop between them, as Paste and Duplicate lay them. */

/** From the tree to the press and back, past the cellar, with everything that a loop can hold. */
const CIDER: HomeLoop = { id: 'j1', home: 'tree', end: 'press', color: '#8fb4ff', out: ['cellar'], wide: 0.35, backBends: [{ at: 0.45, by: 18 }], outLabel: 'pick', backLabel: 'pour', hidden: 'out' }

function orchard(): ArchDocument {
  const doc = createDocument('Orchard')
  ;['tree', 'press', 'cellar'].forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: at * 260, z: 0, label: id })))
  doc.loops = { j1: CIDER }
  return doc
}

/** The drawing with copies of these shapes beside them, laid as a copy within the drawing is. */
function withCopiesOf(ids: readonly ID[]): ArchDocument {
  const doc = orchard()
  const nodes = ids.map((id) => doc.nodes[id])
  let dealt = 0
  layCopies(doc, doc, { nodes, edges: [], homeLoops: homeLoopsCopied(doc, nodes) }, { offset: { x: 0, z: 320 }, fallbackLayerId: doc.layers[0].id, inHand: null, id: (prefix) => `${prefix}_copy${++dealt}` })
  return doc
}

/** What the file of this drawing gives back: read with no repair, and written again as the very file. */
function readsBackTheSame(doc: ArchDocument): ArchDocument {
  const written = serializeDocument(doc)
  const read = expectSound(written)
  expect(read.warnings).toEqual([])
  expect(serializeDocument(read.doc)).toBe(written)
  return read.doc
}

describe('the file of a drawing after a copy that brought a loop', () => {
  it('holds both loops and reads back the same, with no repair', () => {
    const read = readsBackTheSame(withCopiesOf(['tree', 'press', 'cellar']))
    expect(homeLoopsOf(read)).toEqual([CIDER, { ...CIDER, id: 'h_copy4', home: 'n_copy1', end: 'n_copy2', out: ['n_copy3'] }])
  })

  it('reads back the same where the copy no longer passes a shape that was not copied', () => {
    const read = readsBackTheSame(withCopiesOf(['tree', 'press']))
    const { out: _passed, ...plain } = CIDER
    expect(homeLoopsOf(read)).toEqual([CIDER, { ...plain, id: 'h_copy3', home: 'n_copy1', end: 'n_copy2' }])
  })

  it('holds both loops and reads back the same after an operation copied the pair', () => {
    const read = readsBackTheSame(applyOps(orchard(), [{ op: 'copyShapes', shapes: ['tree', 'press'] }]).doc)
    expect(homeLoopsOf(read).map((loop) => [loop.home, loop.end, loop.backLabel])).toEqual([
      ['tree', 'press', 'pour'],
      ['n1', 'n2', 'pour'],
    ])
  })

  it('is the file of before where one shape of the pair was copied alone, but for the copy', () => {
    const read = readsBackTheSame(withCopiesOf(['tree', 'cellar']))
    expect(homeLoopsOf(read)).toEqual([CIDER])
  })
})
