import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { group, groupWordByShape, groupsOf } from '../model/group'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { itByTheClock, quickestOf } from '../testing/time'

/**
 * The operations groupShapes and ungroupShapes: what they make, what they answer and what they refuse.
 */

/** Two layers: Lint, Unit tests, Build and Deploy on the low one, Review and Merge on the high one. No group. */
function drawing(): ArchDocument {
  const doc = createDocument('Groups')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  doc.settings.snapToGrid = false
  const lay = (id: ID, layerId: ID, x: number, label: string) => {
    doc.nodes[id] = { ...createNode({ id, layerId, kind: 'box', x, z: 0 }), label }
  }
  lay('a', 'low', 0, 'Lint')
  lay('b', 'low', 300, 'Unit tests')
  lay('c', 'low', 600, 'Build')
  lay('d', 'low', 900, 'Deploy')
  lay('e', 'high', 0, 'Review')
  lay('f', 'high', 300, 'Merge')
  return doc
}

/** The drawing with Lint, Unit tests and Build as the group u1 and Review and Merge as the group u2. */
function grouped(): ArchDocument {
  const doc = drawing()
  group(doc, ['a', 'b', 'c'], 'u1')
  group(doc, ['e', 'f'], 'u2')
  return doc
}

/** The drawing with a diagram inside Deploy, named Inside, that holds Plan (p) and Queue (q). */
const withInside = (doc: ArchDocument): ArchDocument =>
  applyOps(doc, [
    { op: 'createSubDiagram', shape: 'd', name: 'Inside' },
    { op: 'addShape', id: 'p', label: 'Plan', diagram: 'Inside' },
    { op: 'addShape', id: 'q', label: 'Queue', diagram: 'Inside' },
  ]).doc

/** The word of the group of each shape that is in one. */
const words = (doc: ArchDocument): Record<ID, ID> => Object.fromEntries(groupWordByShape(doc))

/** What a batch is refused with; nothing where it is applied. */
function refusal(doc: ArchDocument, ops: unknown[]): string | undefined {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return undefined
}

describe('groupShapes', () => {
  it('makes a group of shapes of one layer and answers its id and its shapes', () => {
    const { doc, results, warnings } = applyOps(drawing(), [{ op: 'groupShapes', shapes: ['a', 'Unit tests', 'c'] }])
    expect(results).toEqual([{ op: 'groupShapes', id: 'u1', ids: ['a', 'b', 'c'] }])
    expect(groupsOf(doc)).toEqual([['a', 'b', 'c']])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: 'u1' })
    expect(warnings).toEqual([])
  })

  it('takes an id of the caller for the group', () => {
    const { doc, results } = applyOps(drawing(), [{ op: 'groupShapes', shapes: ['e', 'f'], id: 'reviewers' }])
    expect(results[0]).toMatchObject({ id: 'reviewers', ids: ['e', 'f'] })
    expect(words(doc)).toEqual({ e: 'reviewers', f: 'reviewers' })
  })

  it('hands a second group the next id, and one that no group of the drawing wears', () => {
    const made = applyOps(grouped(), [{ op: 'groupShapes', shapes: ['d', 'a'] }])
    expect(made.results[0]).toMatchObject({ id: 'u3' })
  })

  it('a named shape of another group brings its whole group: all are one group', () => {
    const { doc, results } = applyOps(grouped(), [{ op: 'groupShapes', shapes: ['d', 'a'] }])
    expect(results[0].ids).toEqual(['d', 'a', 'b', 'c'])
    expect(groupsOf(doc)).toEqual([
      ['a', 'b', 'c', 'd'],
      ['e', 'f'],
    ])
  })

  it('groups a locked shape like any other', () => {
    const given = drawing()
    given.nodes.a.locked = true
    expect(groupsOf(applyOps(given, [{ op: 'groupShapes', shapes: ['a', 'b'] }]).doc)).toEqual([['a', 'b']])
  })

  it('groups the shapes of the diagram inside a shape, named by "diagram"', () => {
    const { doc, results } = applyOps(withInside(drawing()), [{ op: 'groupShapes', shapes: ['Plan', 'Queue'], diagram: 'Inside' }])
    expect(results[0]).toMatchObject({ id: 'u1', ids: ['p', 'q'] })
    expect(Object.values(doc.diagrams ?? {}).map(groupsOf)).toEqual([[['p', 'q']]])
    expect(groupsOf(doc)).toEqual([])
  })

  it('a later operation of the batch names the shapes as before, and the group stands after it', () => {
    const { doc } = applyOps(drawing(), [
      { op: 'groupShapes', shapes: ['a', 'b'], id: 'pair' },
      { op: 'updateShape', shape: 'a', label: 'Lint again' },
      { op: 'moveToLayer', shapes: ['a', 'b'], layer: 'high' },
    ])
    expect(words(doc)).toEqual({ a: 'pair', b: 'pair' })
  })
})

describe('what groupShapes refuses, each in one sentence and with nothing of the batch applied', () => {
  it('one shape', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shape: 'a' }])).toBe('ops[0] (groupShapes): "shapes" must name two or more different shapes of one layer to group, not "Lint" (a) alone.')
  })

  it('one shape named twice, by its id and by its label', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'Lint'] }])).toContain('not "Lint" (a) alone.')
  })

  it('one shape of a group named alone', () => {
    expect(refusal(grouped(), [{ op: 'groupShapes', shapes: ['b'] }])).toContain('not "Unit tests" (b) alone.')
  })

  it('shapes of two layers, with the count of the layers and their names', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b', 'e'] }])).toBe(
      'ops[0] (groupShapes): "shapes" names shapes of 2 layers ("Low" (low), "High" (high)), and a group is shapes of one layer: put them on one layer first with moveToLayer, or name shapes of one layer.',
    )
  })

  it('shapes that are one whole group and nothing else, with the id of that group', () => {
    expect(refusal(grouped(), [{ op: 'groupShapes', shapes: ['c', 'a', 'b'] }])).toBe(
      'ops[0] (groupShapes): these shapes are one group already (u1): name another shape of their layer in "shapes" as well to make the group larger, or leave this operation out.',
    )
  })

  it('"shapes" that is no list, or an empty one', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: 'a, b' }])).toBe('ops[0] (groupShapes): "shapes" must be a list of shape ids or labels, not "a, b".')
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: [] }])).toContain('"shapes" must be a list of shape ids or labels')
    expect(refusal(drawing(), [{ op: 'groupShapes' }])).toContain('give either "shape" (one id or label) or "shapes" (a list of them).')
  })

  it('a shape that is not of the diagram of the operation, and a label that two shapes have', () => {
    const given = applyOps(withInside(drawing()), [{ op: 'updateShape', shape: 'b', label: 'Lint' }]).doc
    expect(refusal(given, [{ op: 'groupShapes', shapes: ['c', 'Plan'] }])).toContain('"shapes[1]" "Plan" is not the id or the label of a shape in the diagram.')
    expect(refusal(given, [{ op: 'groupShapes', shapes: ['c', 'Lint'] }])).toContain('"shapes[1]" "Lint" is ambiguous: 2 shapes in the diagram have that label')
  })

  it('an "id" that is no id', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b'], id: '1st' }])).toContain('"id" "1st" cannot be used: an id starts with a letter')
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b'], id: 7 }])).toContain('"id"')
  })

  it.each([
    ['a shape', 'd'],
    ['a layer', 'high'],
    ['the group of other shapes', 'u2'],
  ])('an "id" that %s of the document has', (_what, id) => {
    expect(refusal(grouped(), [{ op: 'groupShapes', shapes: ['d', 'a'], id }])).toContain(`"id" "${id}" is already in use in this document. Leave "id" out to get a fresh one.`)
  })

  it('an "id" that a group of another diagram of the document wears, or that a group wore which the batch ended', () => {
    const given = withInside(grouped())
    expect(refusal(given, [{ op: 'groupShapes', shapes: ['p', 'q'], diagram: 'Inside', id: 'u1' }])).toContain('"id" "u1" is already in use in this document.')
    expect(refusal(given, [{ op: 'ungroupShapes', shape: 'e' }, { op: 'groupShapes', shapes: ['e', 'f'], id: 'u2' }])).toContain('ops[1] (groupShapes): "id" "u2" is already in use in this document.')
  })

  it('a field that the operation does not read', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b'], name: 'Checks' }])).toContain('"name"')
  })

  it('leaves the drawing as it was', () => {
    const given = drawing()
    const before = structuredClone(given)
    expect(refusal(given, [{ op: 'groupShapes', shapes: ['a', 'b'] }, { op: 'groupShapes', shapes: ['c', 'e'] }])).toContain('ops[1] (groupShapes)')
    expect(given).toEqual(before)
  })
})

describe('the id of a group and the file of the drawing', () => {
  /** A letter by its number: a mark that changes how a line reads is never typed as it is. */
  const mark = (code: number): string => String.fromCodePoint(code)

  /** Ids that a caller may hand: some an id may be, some not, some in use in the drawing that is asked. */
  const HANDED: unknown[] = [
    'my group',
    'x'.repeat(10_000),
    `a${mark(0x0a)}b`,
    '<img src=x onerror=alert(1)>',
    '__proto__',
    'constructor',
    'toString',
    'prototype',
    'hasOwnProperty',
    'valueOf',
    'a',
    'p',
    'low',
    'u1',
    'u2',
    'u3',
    'u4',
    'U1',
    'u01',
    'x'.repeat(64),
    'x'.repeat(65),
    7,
    null,
    {},
    ['u9'],
    true,
    '',
    'a.b:c-d_e',
    'locked',
    'explodes',
    `u${mark(0x202e)}1`,
    `u${mark(0x200b)}1`,
    `u${mark(0x1b)}[31m`,
    'length',
    'size',
    'get',
    'groupId',
    'id',
    'nodes',
  ]

  it('every id that groupShapes takes reads back from the written file as the same group, and every other is refused', () => {
    // The groups u1 (Lint, Unit tests), u2 (Review, Merge) and, in the diagram inside Deploy, u3 (Plan, Queue).
    const given = applyOps(withInside(drawing()), [
      { op: 'groupShapes', shapes: ['a', 'b'] },
      { op: 'groupShapes', shapes: ['e', 'f'] },
      { op: 'groupShapes', shapes: ['p', 'q'], diagram: 'Inside' },
    ]).doc
    const taken: unknown[] = []
    for (const id of HANDED) {
      const op = { op: 'groupShapes', shapes: ['c', 'd'], id }
      const refused = refusal(given, [op])
      if (refused !== undefined) {
        expect(refused).toMatch(/^ops\[0\] \(groupShapes\): "id" /)
        continue
      }
      taken.push(id)
      const made = applyOps(given, [op])
      const word = made.results[0].id
      expect(words(made.doc)).toEqual({ a: 'u1', b: 'u1', c: word, d: word, e: 'u2', f: 'u2' })
      const read = parseDocument(serializeDocument(made.doc))
      expect(read.warnings).toEqual([])
      expect(words(read.doc)).toEqual(words(made.doc))
    }
    // null is no id (the group gets a fresh one), and true is read as the text "true".
    expect(taken).toEqual(['u4', 'U1', 'u01', 'x'.repeat(64), null, true, 'a.b:c-d_e', 'locked', 'explodes', 'length', 'size', 'get', 'groupId', 'id', 'nodes'])
  })

  it('refuses an id that the reader of a file keeps on no shape, in the sentence of every id that cannot be used', () => {
    expect(refusal(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b'], id: 'prototype' }])).toBe(
      'ops[0] (groupShapes): "id" "prototype" cannot be used: an id starts with a letter and holds only letters, digits, "_", "-", "." and ":" (64 at most).',
    )
  })
})

describe('ungroupShapes', () => {
  it('ends the group that the one named shape is in and answers the shapes that are separate again', () => {
    const { doc, results, warnings } = applyOps(grouped(), [{ op: 'ungroupShapes', shape: 'Unit tests' }])
    expect(results).toEqual([{ op: 'ungroupShapes', ids: ['a', 'b', 'c'] }])
    expect(words(doc)).toEqual({ e: 'u2', f: 'u2' })
    expect(warnings).toEqual([])
  })

  it('ends every group that a named shape is in, and passes over a named shape that is in none', () => {
    const { doc, results } = applyOps(grouped(), [{ op: 'ungroupShapes', shapes: ['f', 'd', 'a'] }])
    expect(results[0].ids).toEqual(['e', 'f', 'a', 'b', 'c'])
    expect(groupsOf(doc)).toEqual([])
  })

  it('frees a locked shape like any other', () => {
    const given = grouped()
    given.nodes.e.locked = true
    expect(groupsOf(applyOps(given, [{ op: 'ungroupShapes', shape: 'e' }]).doc)).toEqual([['a', 'b', 'c']])
  })

  it('refuses one shape that is in no group, by its name', () => {
    expect(refusal(grouped(), [{ op: 'ungroupShapes', shape: 'd' }])).toBe('ops[0] (ungroupShapes): "Deploy" (d) is in no group, so there is nothing to ungroup: name a shape whose line in the outline says "in group".')
  })

  it('refuses several shapes of which none is in a group, with three of their names and the count of the rest', () => {
    expect(refusal(drawing(), [{ op: 'ungroupShapes', shapes: ['a', 'b', 'c', 'd', 'e'] }])).toBe(
      'ops[0] (ungroupShapes): none of these 5 shapes is in a group ("Lint" (a), "Unit tests" (b), "Build" (c) and 2 more), so there is nothing to ungroup: name a shape whose line in the outline says "in group".',
    )
  })

  it('refuses the id of a group where a shape is asked: a group is ended by one of its shapes', () => {
    expect(refusal(grouped(), [{ op: 'ungroupShapes', shape: 'u1' }])).toContain('"shape" "u1" is not the id or the label of a shape in the diagram.')
  })
})

describe('a list of shapes in which every place is empty', () => {
  it('is refused by both operations as a list whose first entry is no text', () => {
    // No JSON holds such a list: only a caller in the same program can hand one.
    const empty: unknown[] = []
    empty.length = 5
    expect(0 in empty).toBe(false)
    expect(refusal(grouped(), [{ op: 'groupShapes', shapes: empty }])).toBe('ops[0] (groupShapes): "shapes[0]" must be the id or the label of a shape, not nothing.')
    expect(refusal(grouped(), [{ op: 'ungroupShapes', shapes: empty }])).toBe('ops[0] (ungroupShapes): "shapes[0]" must be the id or the label of a shape, not nothing.')
  })
})

describe('a batch says which shape it left without its group', () => {
  const left = (name: string): string => `${name} is in no group any more: no other shape of its group is on its layer.`

  it('groups three shapes and sends one of them to another layer: one warning, by the shape', () => {
    const { doc, warnings } = applyOps(drawing(), [{ op: 'groupShapes', shapes: ['a', 'b', 'c'] }, { op: 'moveToLayer', shape: 'c', layer: 'high' }])
    expect(warnings).toEqual([left('"Build" (c)')])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1' })
  })

  it('a group of two that ends so: both shapes are said', () => {
    const { doc, warnings } = applyOps(grouped(), [{ op: 'updateShape', shape: 'f', layer: 'low' }])
    expect(warnings).toEqual([left('"Merge" (f)'), left('"Review" (e)')])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: 'u1' })
  })

  it('the shape that stays when the last other shape of its group is removed, in a batch with no groupShapes', () => {
    expect(applyOps(grouped(), [{ op: 'removeShape', shape: 'e' }]).warnings).toEqual([left('"Merge" (f)')])
  })

  it('more shapes than three: three by their names and the rest by their count', () => {
    const pairs = [{ op: 'groupShapes', shapes: ['a', 'b'] }, { op: 'groupShapes', shapes: ['c', 'd'] }, { op: 'moveToLayer', shapes: ['b', 'd'], layer: 'high' }]
    expect(applyOps(drawing(), pairs).warnings).toEqual([left('"Lint" (a)'), left('"Build" (c)'), left('"Unit tests" (b)'), '1 more shape is in no group any more.'])
    const five = applyOps(drawing(), [...pairs, { op: 'groupShapes', shapes: ['e', 'f'] }, { op: 'removeShape', shape: 'e' }]).warnings
    expect(five).toEqual([left('"Lint" (a)'), left('"Build" (c)'), left('"Unit tests" (b)'), '2 more shapes are in no group any more.'])
  })

  it.each([
    ['shapes that ungroupShapes freed', [{ op: 'ungroupShapes', shape: 'a' }]],
    ['a shape that went, where its group stays', [{ op: 'removeShape', shape: 'a' }]],
    ['a group that moved whole', [{ op: 'moveToLayer', shapes: ['a', 'b', 'c'], layer: 'high' }]],
    ['a group that went with its layer', [{ op: 'removeLayer', layer: 'high' }]],
  ])('says nothing of %s', (_what, ops) => {
    expect(applyOps(grouped(), ops).warnings).toEqual([])
  })
})

describe('one operation that names every shape of a large group', () => {
  /** A drawing of this many shapes on the low layer, of which the first `inGroup` are one group, and the ids of all of them in their order. */
  function large(shapes: number, inGroup: number): { doc: ArchDocument; ids: ID[] } {
    const doc = createDocument('Large')
    doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
    doc.groundLayerId = 'low'
    const ids = Array.from({ length: shapes }, (_, i) => `s${i}`)
    for (const id of ids) doc.nodes[id] = createNode({ id, layerId: 'low', kind: 'box' })
    group(doc, ids.slice(0, inGroup), 'u1')
    return { doc, ids }
  }

  /** The shapes that one operation answers, as a batch of its own on this drawing. */
  const answered = (doc: ArchDocument, op: Record<string, unknown>) => applyOps(doc, [op]).results[0].ids

  /** One operation as a batch of its own on this drawing: the milliseconds of the quicker of two turns, so that a pause of the machine is not counted. */
  const quicker = (doc: ArchDocument, op: Record<string, unknown>): number => quickestOf(2, () => void applyOps(doc, [op]))

  /**
   * How many times the time of moveToLayer of the same list an operation on a group may take. Both read the list
   * and settle the drawing once, so they take about the same: measured against each other, on the same machine
   * in the same test, and not against a clock, which a busy machine fails.
   */
  const FEW = 5

  it('ungroupShapes of all 20,000 shapes of one group answers the shapes it was sent, in their order', () => {
    const { doc, ids } = large(20_000, 20_000)
    expect(answered(doc, { op: 'ungroupShapes', shapes: ids })).toEqual(ids)
  })

  itByTheClock('ungroupShapes of all 20,000 shapes of one group takes a few times what moveToLayer of the same list takes, not more', () => {
    const { doc, ids } = large(20_000, 20_000)
    expect(quicker(doc, { op: 'ungroupShapes', shapes: ids })).toBeLessThan(FEW * quicker(doc, { op: 'moveToLayer', shapes: ids, layer: 'high' }))
  })

  it('groupShapes of a whole group of 19,999 shapes and one shape more answers the shapes it was sent, in their order', () => {
    const { doc, ids } = large(20_000, 19_999)
    expect(answered(doc, { op: 'groupShapes', shapes: ids })).toEqual(ids)
  })

  itByTheClock('groupShapes of a whole group of 19,999 shapes and one shape more takes a few times what moveToLayer of the same list takes, not more', () => {
    const { doc, ids } = large(20_000, 19_999)
    expect(quicker(doc, { op: 'groupShapes', shapes: ids })).toBeLessThan(FEW * quicker(doc, { op: 'moveToLayer', shapes: ids, layer: 'high' }))
  })
})
