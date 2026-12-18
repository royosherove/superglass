import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { FREEHAND_FULL } from '../../freehand/on'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { headsByHand, linePasses, linePieces } from './byHand'

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** Two boxes and a connector, with as many more connectors between them as asked, under a set. */
function drawing(theme: string, more = 0): ArchDocument {
  const doc = createDocument('Lines')
  doc.settings.shapeTheme = theme
  const layerId = doc.layers[0].id
  for (const id of ['n-a', 'n-b']) doc.nodes[id] = createNode({ id, kind: 'box', layerId, label: '' })
  for (let k = 0; k <= more; k++) doc.edges[`e-${k}`] = createEdge({ id: `e-${k}`, source: 'n-a', target: 'n-b' })
  return doc
}

describe('how often the line of a connector is drawn by hand in a drawing', () => {
  it('is not at all under a set that draws exact lines', () => {
    expect(linePasses(drawing(CLASSIC_THEME))).toBe(0)
  })

  it('is twice under a set that draws lines by hand, up to the whole budget, and once over it', () => {
    expect(linePasses(drawing('quill'))).toBe(2)
    // Two boxes weigh 16 and a connector 8.
    const most = (FREEHAND_FULL - 16) / 8 - 1
    expect(linePasses(drawing('quill', most))).toBe(2)
    expect(linePasses(drawing('quill', most + 1))).toBe(1)
  })
})

describe('whether the arrowheads of a drawing are drawn by hand', () => {
  it('is no under a set that draws exact lines, and yes under one that draws lines by hand, over the whole budget too', () => {
    expect(headsByHand(drawing(CLASSIC_THEME))).toBe(false)
    expect(headsByHand(drawing('quill'))).toBe(true)
    expect(headsByHand(drawing('quill', FREEHAND_FULL / 8))).toBe(true)
  })
})

describe('the most pieces that the pen cuts the line of a connector into', () => {
  it('is what the one place says for that connector by the way between its two shapes, and nought for a connector that is not there', () => {
    const doc = drawing('quill')
    doc.nodes['n-a'] = { ...doc.nodes['n-a'], position: { ...doc.nodes['n-a'].position, x: 0, z: 0 } }
    doc.nodes['n-b'] = { ...doc.nodes['n-b'], position: { ...doc.nodes['n-b'].position, x: 300, z: -400 } }
    // A way of 700 units is 42 pieces, and every line has 16 more.
    expect(linePieces(doc, 'e-0')).toBe(42 + 16)
    expect(linePieces(doc, 'gone')).toBe(0)
    expect(linePieces(doc, 'constructor')).toBe(0)
  })
})
