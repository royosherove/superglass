import { createNode } from '../defaults'
import { keepSheetBox } from '../layerSheet'
import type { ArchDocument, ID } from '../types'
import { stackOf } from './storeyStack'

/*
 * What the tests of islands share: a harbour with two piers.
 */

/**
 * Four layers on three floors, 240 apart: "water" at the ground; over it "west" and "east" side by side, each
 * keeping a box 400 wide and 400 deep about x -600 and x 600, with open ground between them; over them "crane"
 * alone, keeping a box of that size about x 0. Each shape is 160 wide and 80 deep. On water stand `underWest`
 * (x -600), `buoy` (x 0) and `underEast` (x 600); on west `shed` (x -600), on east `depot` (x 600) and on crane
 * `hook` (x 0).
 */
export function harbourPiers(): ArchDocument {
  const doc = stackOf(['water', 'west', 'east+', 'crane'])
  const [, west, east, crane] = doc.layers
  keepSheetBox(west, { x: -600, z: 0, width: 400, depth: 400 })
  keepSheetBox(east, { x: 600, z: 0, width: 400, depth: 400 })
  keepSheetBox(crane, { x: 0, z: 0, width: 400, depth: 400 })
  const shapes: Array<[ID, ID, number]> = [
    ['underWest', 'water', -600],
    ['buoy', 'water', 0],
    ['underEast', 'water', 600],
    ['shed', 'west', -600],
    ['depot', 'east', 600],
    ['hook', 'crane', 0],
  ]
  for (const [id, layerId, x] of shapes) doc.nodes[id] = createNode({ id, layerId, kind: 'box', x, z: 0 })
  return doc
}
