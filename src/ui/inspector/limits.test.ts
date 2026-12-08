import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../../model/validate'
import { clampTo, EXTENT_LIMIT, LABEL_LIMIT, POSITION_LIMIT, withinLabelLimit } from './limits'

/**
 * The panel's limits are the file format's: a shape at a limit comes back from a file untouched, and one just
 * past it is repaired. If the validator ever changes a limit, this fails until the panel follows.
 */

function roundTrip(change: (node: NodeItem) => void): { node: NodeItem; repairs: number } {
  const doc = createDocument('Limits')
  doc.settings.shapeTheme = 'classic'
  const node = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0, label: 'A' })
  change(node)
  doc.nodes.a = node
  const parsed = parseDocument(serializeDocument(doc))
  return { node: parsed.doc.nodes.a, repairs: parsed.repairs }
}

describe('the limits of the properties panel', () => {
  it('lets a shape sit exactly as far out as a file allows, and no further', () => {
    const at = roundTrip((n) => void (n.position = { x: POSITION_LIMIT, z: -POSITION_LIMIT }))
    expect(at.repairs).toBe(0)
    expect(at.node.position).toEqual({ x: POSITION_LIMIT, z: -POSITION_LIMIT })
    expect(roundTrip((n) => void (n.position.x = POSITION_LIMIT + 1)).repairs).toBe(1)
    expect(roundTrip((n) => void (n.position.z = -POSITION_LIMIT - 1)).repairs).toBe(1)
  })

  it('lets a shape be exactly as large, as tall and as far up as a file allows, and no more', () => {
    const at = roundTrip((n) => {
      n.size = { width: EXTENT_LIMIT, depth: EXTENT_LIMIT, height: EXTENT_LIMIT }
      n.lift = EXTENT_LIMIT
    })
    expect(at.repairs).toBe(0)
    expect(at.node.size).toEqual({ width: EXTENT_LIMIT, depth: EXTENT_LIMIT, height: EXTENT_LIMIT })
    expect(at.node.lift).toBe(EXTENT_LIMIT)
    expect(roundTrip((n) => void (n.size.width = EXTENT_LIMIT + 1)).repairs).toBe(1)
    expect(roundTrip((n) => void (n.size.depth = EXTENT_LIMIT + 1)).repairs).toBe(1)
    expect(roundTrip((n) => void (n.size.height = EXTENT_LIMIT + 1)).repairs).toBe(1)
    expect(roundTrip((n) => void (n.lift = EXTENT_LIMIT + 1)).repairs).toBe(1)
  })

  it('lets a text be exactly as long as a file allows', () => {
    expect(LABEL_LIMIT).toBe(LIMITS.label)
    const at = roundTrip((n) => void (n.label = 'x'.repeat(LABEL_LIMIT)))
    expect(at.repairs).toBe(0)
    expect(at.node.label).toHaveLength(LABEL_LIMIT)
    expect(roundTrip((n) => void (n.label = 'x'.repeat(LABEL_LIMIT + 1))).repairs).toBe(1)
  })

  it('cuts a text at the limit without splitting a character in two', () => {
    expect(withinLabelLimit('short')).toBe('short')
    expect(withinLabelLimit('x'.repeat(LABEL_LIMIT + 50))).toHaveLength(LABEL_LIMIT)
    // An emoji is two code units; one that straddles the limit goes entirely.
    const straddling = `${'x'.repeat(LABEL_LIMIT - 1)}😀 and more`
    expect(withinLabelLimit(straddling)).toBe('x'.repeat(LABEL_LIMIT - 1))
  })

  it('clamps', () => {
    expect(clampTo(5, 0, 10)).toBe(5)
    expect(clampTo(-5, 0, 10)).toBe(0)
    expect(clampTo(1e23, 0, 10)).toBe(10)
  })
})
