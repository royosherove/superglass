import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { readSankeys } from '../../model/sankey'
import { budget } from '../../model/testing/sankeys'
import { barTopSeen } from './barTop'

/** The top of a wall as a tilted camera sees it: four corners, none square to the page. */
const TOP = [
  { x: 310, y: 190 },
  { x: 322, y: 184 },
  { x: 430, y: 262 },
  { x: 418, y: 268 },
]

describe('the box that the readable name of a bar of a Sankey is placed by', () => {
  it('is the box round the four corners of its top, however tall the bar stands under it', () => {
    expect(barTopSeen(readSankeys(budget()), 'Salary', TOP)).toEqual({ x: 310, y: 184, width: 120, height: 84 })
  })

  it('is none for a shape that is no bar: its name is placed by its whole body', () => {
    const doc = budget()
    doc.nodes.plain = createNode({ id: 'plain', kind: 'box', x: 900, z: 0, layerId: doc.layers[0].id })
    expect(barTopSeen(readSankeys(doc), 'plain', TOP)).toBeNull()
  })

  it('is none for a bar once its bands are plain connectors', () => {
    const doc = budget()
    for (const edge of Object.values(doc.edges)) delete edge.sankey
    expect(barTopSeen(readSankeys(doc), 'Salary', TOP)).toBeNull()
  })

  it('is none while a corner of the top is out of sight', () => {
    expect(barTopSeen(readSankeys(budget()), 'Salary', TOP.slice(0, 3))).toBeNull()
  })
})
