import { describe, expect, it } from 'vitest'
import { become, isAlready, writeAs } from './become'
import { conceptById, createDocument, createNode } from './defaults'
import { runsFrom } from './factory'
import { shapeAsOf } from './phases'
import { shapeThemeOf } from './themes'
import type { ArchDocument, LaterShape, NodeItem } from './types'
import { parseDocument, serializeDocument } from './validate'

/** A change of shape from a later phase on, in a drawing that was turned to a notation: the entry says what that shape was, too. */

const theme = shapeThemeOf(createDocument())
const [NOW, NEXT] = ['p_now', 'p_next']

/** A bakery in two phases with one shape. */
function bakery(shape: Partial<NodeItem> & { concept: string }, later: LaterShape[]): ArchDocument {
  const doc = createDocument('Bakery')
  doc.phases = [{ id: NOW, name: 'Now' }, { id: NEXT, name: 'Next' }]
  doc.nodes.n1 = { ...createNode({ id: 'n1', layerId: doc.groundLayerId, concept: shape.concept, theme }), ...shape, later }
  return doc
}
/** The shape of `bakery` as the later phase draws it. */
const next = (doc: ArchDocument): NodeItem => shapeAsOf(doc, doc.nodes.n1, NEXT)
/** The same shape with every word of the notation taken off, for a comparison of what it is drawn from. */
const written = (node: NodeItem, concept: string): NodeItem => {
  const { later: _later, ...one } = structuredClone(node)
  writeAs(theme, one, conceptById(concept)!)
  return one
}

describe('a change of shape that says what the shape was', () => {
  it('draws the later phase as the drawing before the turn did, written in the notation', () => {
    const drawn = bakery({ concept: 'service' }, [{ from: NEXT, concept: 'database' }])
    const turned = bakery({ ...written(drawn.nodes.n1, 'c4-container'), concept: 'c4-container' }, [{ from: NEXT, concept: 'c4-database', was: 'database' }])
    const { later: _later, ...shape } = next(turned)
    expect(shape).toEqual(written(next(drawn), 'c4-database'))
    expect(shape.label).toBe(conceptById('database')!.label)
    expect(runsFrom(shape).concept).toBe('database')
  })

  it('is a change where only what the shape was is another', () => {
    const doc = bakery({ concept: 'c4-container', was: 'service' }, [{ from: NEXT, concept: 'c4-container', was: 'agent-runtime' }])
    expect(runsFrom(next(doc)).concept).toBe('agent-runtime')
    expect(isAlready({ concept: 'c4-container', was: 'service', kind: 'roundedBox' }, { concept: 'c4-container', was: 'service' })).toBe(true)
    expect(isAlready({ concept: 'c4-container', was: 'service', kind: 'roundedBox' }, { concept: 'c4-container', was: 'agent-runtime' })).toBe(false)
    expect(isAlready({ concept: 'c4-container', was: { kind: 'pipe' }, kind: 'roundedBox' }, { concept: 'c4-container', was: { kind: 'pipe' } })).toBe(true)
  })

  it('says a plain outline too', () => {
    const doc = bakery({ concept: 'c4-container', was: 'service' }, [{ from: NEXT, concept: 'c4-database', was: { kind: 'cylinder' } }])
    expect(runsFrom(next(doc))).toEqual({ kind: 'cylinder' })
  })

  it('takes the word off a shape that is given an entry with none', () => {
    const doc = bakery({ concept: 'c4-container', was: 'service' }, [{ from: NEXT, concept: 'decision' }])
    expect(next(doc)).toMatchObject({ concept: 'decision' })
    expect(next(doc)).not.toHaveProperty('was')
  })

  it('lays the notation shape all the same where nobody knows what it was', () => {
    const node = createNode({ concept: 'service', theme, layerId: 'ground' })
    expect(become(theme, node, { concept: 'c4-database', was: 'nobody-knows-this' })).toBe(true)
    expect(node).toMatchObject({ concept: 'c4-database', was: 'nobody-knows-this' })
  })
})

describe('such a change in a file', () => {
  const read = (entry: unknown) => {
    const doc = bakery({ concept: 'c4-container', was: 'service' }, [])
    const raw = JSON.parse(serializeDocument(doc)) as { nodes: Record<string, { later?: unknown }> }
    raw.nodes.n1.later = [entry]
    const { doc: back, warnings } = parseDocument(raw)
    return { later: back.nodes.n1.later, warnings, again: serializeDocument(back) }
  }

  it('is kept as it is written, and written again', () => {
    for (const was of ['database', { kind: 'cylinder' }]) {
      const entry = { from: NEXT, concept: 'c4-database', was }
      const { later, warnings, again } = read(entry)
      expect(later).toEqual([entry])
      expect(warnings).toEqual([])
      expect(JSON.parse(again).nodes.n1.later).toEqual([entry])
    }
  })

  it('is kept where the shape is the same one and was another', () => {
    const entry = { from: NEXT, concept: 'c4-container', was: 'agent-runtime' }
    expect(read(entry)).toMatchObject({ later: [entry], warnings: [] })
  })

  it('loses the word alone, with one sentence, where it cannot stand', () => {
    for (const was of ['no-such-shape', 7, {}, { kind: 'art' }, 'c4-database']) {
      const { later, warnings } = read({ from: NEXT, concept: 'c4-database', was })
      expect(later).toEqual([{ from: NEXT, concept: 'c4-database' }])
      expect(warnings).toHaveLength(1)
    }
    const { later, warnings } = read({ from: NEXT, kind: 'diamond', was: 'database' })
    expect(later).toEqual([{ from: NEXT, kind: 'diamond' }])
    expect(warnings).toHaveLength(1)
  })
})
