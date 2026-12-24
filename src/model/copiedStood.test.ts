import { afterEach, describe, expect, it } from 'vitest'
import { copiedShapeId } from '../packs/id'
import { conceptById, createDocument, createNode, layCopiedConcepts } from './defaults'
import type { ConceptSpec } from './defaults'
import { layCopiedRuns, nodeFactoryDefaults } from './factory'
import type { FactoryRow } from './factory'

/**
 * Laying the shapes of copied packs, or their run rows, answers what stood before: whoever lays for a while
 * lays that answer again and finds the very same shapes and rows standing.
 */

const LATHE = copiedShapeId('workshop', 'lathe')!
const ANVIL = copiedShapeId('workshop', 'anvil')!
const LOOM = copiedShapeId('weavers', 'loom')!

const made = (id: string, name: string): ConceptSpec => ({ ...conceptById('agent')!, id, name })

/** How long one piece of work takes at a shape of this concept, as a run reads it. */
function takes(concept: string): number {
  const node = createNode({ layerId: 'l', concept })
  const doc = { ...createDocument(), nodes: { [node.id]: node } }
  return nodeFactoryDefaults(doc, node).takes
}

afterEach(() => {
  layCopiedConcepts([])
  layCopiedRuns(new Map())
})

describe('laying the shapes of copied packs', () => {
  it('answers the shapes that stood, in their order, and an empty list where none stood', () => {
    const first = [made(LATHE, 'Lathe'), made(ANVIL, 'Anvil')]
    expect(layCopiedConcepts(first)).toEqual([])
    const stood = layCopiedConcepts([made(LOOM, 'Loom')])
    expect(stood).toHaveLength(2)
    expect(stood[0]).toBe(first[0])
    expect(stood[1]).toBe(first[1])
  })

  it('lays what it answered again as the very same shapes, and nothing of what stood between', () => {
    const first = [made(LATHE, 'Lathe'), made(ANVIL, 'Anvil')]
    layCopiedConcepts(first)
    const stood = layCopiedConcepts([made(LOOM, 'Loom'), made(LATHE, 'Another lathe')])
    layCopiedConcepts(stood)
    expect(conceptById(LATHE)).toBe(first[0])
    expect(conceptById(ANVIL)).toBe(first[1])
    expect(conceptById(LOOM)).toBeUndefined()
    expect(layCopiedConcepts([])).toEqual(first)
  })

  it('answers data and never a function, so that a hook of a test may return the call', () => {
    expect(layCopiedConcepts([])).toBeInstanceOf(Array)
    expect(layCopiedRuns(new Map())).toBeInstanceOf(Map)
  })
})

describe('laying the run rows of copied packs', () => {
  const rows = (takesAt: Record<string, number>): Map<string, FactoryRow> => new Map(Object.entries(takesAt).map(([id, seconds]) => [id, { takes: seconds }]))

  it('answers the very map that stood', () => {
    const first = rows({ [LATHE]: 7 })
    layCopiedRuns(first)
    expect(layCopiedRuns(rows({ [LOOM]: 11 }))).toBe(first)
  })

  it('lays what it answered again: a run reads the rows that stood first, and nothing of what stood between', () => {
    layCopiedConcepts([made(LATHE, 'Lathe'), made(LOOM, 'Loom')])
    const unlaid = takes(LOOM)
    layCopiedRuns(rows({ [LATHE]: 7 }))
    const stood = layCopiedRuns(rows({ [LATHE]: 13, [LOOM]: 11 }))
    expect([takes(LATHE), takes(LOOM)]).toEqual([13, 11])
    layCopiedRuns(stood)
    expect([takes(LATHE), takes(LOOM)]).toEqual([7, unlaid])
  })

  it('still forgets at every call what was worked out of a shape', () => {
    layCopiedConcepts([made(LATHE, 'Lathe')])
    const rowsLaid = new Map<string, FactoryRow>([[LATHE, { takes: 7 }]])
    layCopiedRuns(rowsLaid)
    expect(takes(LATHE)).toBe(7)
    // The map that stands is changed in place: only a call that forgets lets a run read the new row.
    rowsLaid.set(LATHE, { takes: 19 })
    expect(takes(LATHE)).toBe(7)
    layCopiedRuns(layCopiedRuns(new Map()))
    expect(takes(LATHE)).toBe(19)
  })
})
