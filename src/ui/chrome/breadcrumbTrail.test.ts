import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { MAX_TRAIL_NAMES, sameTrail, trailCrumbs, trailParts } from './breadcrumbTrail'
import type { TrailCrumb, TrailPart } from './breadcrumbTrail'

const store = () => useDoc.getState()

/** Adds a shape to the open diagram, gives it a diagram with that name and opens it. Returns the shape's id. */
function explode(name: string): string {
  const { doc } = store()
  const nodeId = store().addNode({ kind: 'box', layerId: doc.layers[0].id, label: name })
  store().createSubDiagram(nodeId, name)
  expect(store().enterDiagram(nodeId)).toBe(true)
  return nodeId
}

/** A document called `root` with a chain of diagrams inside one another, the last one open. */
function nested(root: string, ...names: string[]): ArchDocument {
  store().setDocument(createDocument(root))
  for (const name of names) explode(name)
  return store().doc
}

function crumbs(count: number): TrailCrumb[] {
  return Array.from({ length: count }, (_, i) => ({
    diagramId: i === 0 ? null : `g${i}`,
    name: i === 0 ? 'Root' : `Level ${i}`,
    levelsUp: count - 1 - i,
  }))
}

/** A trail part as a short string: a name, or the folded names in brackets. */
function sketch(part: TrailPart): string {
  return part.type === 'crumb' ? part.crumb.name : `[${part.crumbs.map((c) => c.name).join(', ')}]`
}

beforeEach(() => {
  store().setDocument(createDocument())
})

describe('trailCrumbs', () => {
  it('is empty while the root diagram is open: there is nowhere to go back to', () => {
    expect(trailCrumbs(nested('Shop'))).toEqual([])
  })

  it('runs from the root diagram to the open one, counting the levels back up', () => {
    const trail = trailCrumbs(nested('Shop', 'Checkout', 'Payment'))
    expect(trail.map((c) => [c.name, c.levelsUp])).toEqual([
      ['Shop', 2],
      ['Checkout', 1],
      ['Payment', 0],
    ])
    // Only the root has no diagram id; the others are the diagrams the shapes explode into.
    expect(trail[0].diagramId).toBeNull()
    expect(trail[2].diagramId).toBe(store().doc.openDiagramId)
  })

  it('follows the trail back up as diagrams close', () => {
    nested('Shop', 'Checkout', 'Payment')
    store().exitDiagram()
    expect(trailCrumbs(store().doc).map((c) => c.name)).toEqual(['Shop', 'Checkout'])
    store().exitDiagram()
    expect(trailCrumbs(store().doc)).toEqual([])
  })

  it('shows a rename of the open diagram and of the document straight away', () => {
    const doc = nested('Shop', 'Checkout')
    store().renameSubDiagram(doc.openDiagramId as string, 'Paying')
    store().renameDocument('Web shop')
    expect(trailCrumbs(store().doc).map((c) => c.name)).toEqual(['Web shop', 'Paying'])
  })

  it('gives a diagram without a name something to read and to click', () => {
    const doc = nested('Shop', 'Checkout')
    const blank: ArchDocument = {
      ...doc,
      name: '  ',
      diagrams: Object.fromEntries(Object.entries(doc.diagrams ?? {}).map(([id, sub]) => [id, { ...sub, name: '' }])),
    }
    expect(trailCrumbs(blank).map((c) => c.name)).toEqual(['Untitled diagram', 'Diagram'])
  })
})

describe('sameTrail', () => {
  it('is true for two readings of the same trail, so the breadcrumb can skip a render', () => {
    const doc = nested('Shop', 'Checkout')
    expect(sameTrail(trailCrumbs(doc), trailCrumbs(doc))).toBe(true)
    // Editing the open diagram does not change where it is.
    store().addNode({ kind: 'box', layerId: store().doc.layers[0].id, label: 'Card' })
    expect(sameTrail(trailCrumbs(doc), trailCrumbs(store().doc))).toBe(true)
  })

  it('is false once a name or the depth changes', () => {
    const before = trailCrumbs(nested('Shop', 'Checkout'))
    store().renameSubDiagram(store().doc.openDiagramId as string, 'Paying')
    expect(sameTrail(before, trailCrumbs(store().doc))).toBe(false)
    explode('Payment')
    expect(sameTrail(before, trailCrumbs(store().doc))).toBe(false)
    expect(sameTrail(before, [])).toBe(false)
  })
})

describe('trailParts', () => {
  it('names every diagram while the trail is short', () => {
    expect(trailParts(crumbs(2)).map(sketch)).toEqual(['Root', 'Level 1'])
    expect(trailParts(crumbs(MAX_TRAIL_NAMES)).map(sketch)).toEqual(['Root', 'Level 1', 'Level 2', 'Level 3'])
  })

  it('folds the middle of a deep trail, keeping the root, the diagram above and the open one', () => {
    expect(trailParts(crumbs(5)).map(sketch)).toEqual(['Root', '[Level 1, Level 2]', 'Level 3', 'Level 4'])
    expect(trailParts(crumbs(8)).map(sketch)).toEqual([
      'Root',
      '[Level 1, Level 2, Level 3, Level 4, Level 5]',
      'Level 6',
      'Level 7',
    ])
  })

  it('never shows more names than the limit, however deep the trail', () => {
    for (let depth = 2; depth <= 12; depth++) {
      const parts = trailParts(crumbs(depth))
      expect(parts.filter((p) => p.type === 'crumb').length).toBeLessThanOrEqual(MAX_TRAIL_NAMES)
      // Nothing is lost in the fold: every diagram is still reachable, in order.
      const all = parts.flatMap((p) => (p.type === 'crumb' ? [p.crumb] : p.crumbs))
      expect(all).toEqual(crumbs(depth))
    }
  })

  it('does not hide a single diagram behind a menu', () => {
    expect(trailParts(crumbs(4), 3).map(sketch)).toEqual(['Root', 'Level 1', 'Level 2', 'Level 3'])
    expect(trailParts(crumbs(5), 3).map(sketch)).toEqual(['Root', '[Level 1, Level 2]', 'Level 3', 'Level 4'])
  })
})
