import { describe, expect, it } from 'vitest'
import { labelBox } from '../geometry/connectorText'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import type { CheckNote } from './check'
import { applyOps } from './ops'

/** What the check says of a label that nearly touches something in the flat view. The bakery is made up. */

const notesOf = (doc: ArchDocument, ...kinds: Array<CheckNote['kind']>): CheckNote[] => (checkReport(doc).notes ?? []).filter((note) => kinds.includes(note.kind))
const near = (doc: ArchDocument): CheckNote[] => notesOf(doc, 'label-near')
/** The operation that a sentence says. */
const sent = (note: CheckNote): Record<string, unknown> => JSON.parse(/Send (\{.*\}): it/.exec(note.message)![1])

/** An oven and a shop with a line between them that says what it brings, and the same `apart` south of them where that is given. */
function bakery(apart?: number): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  const put = (id: string, label: string, x: number, z: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', layerId, label, x, z, size: { width: 120, depth: 16, height: 20 }, style: { fontSize: 11 } }))
  put('oven', 'Oven', 0, 0)
  put('shop', 'Shop', 700, 0)
  doc.edges.bread = createEdge({ id: 'bread', source: 'oven', target: 'shop', label: 'bread', routing: 'straight' })
  if (apart === undefined) return doc
  put('mixer', 'Mixer', 0, apart)
  put('van', 'Van', 700, apart)
  doc.edges.cakes = createEdge({ id: 'cakes', source: 'mixer', target: 'van', label: 'cakes', routing: 'straight' })
  return doc
}

/** The rectangle that the label of the bread takes up from above. */
function breadIn(doc: ArchDocument) {
  return labelBox('bread', exactRoutes(doc).get('bread')!.labelAt, connectorTextSize(doc.edges.bread, doc.settings))!
}

/** The bakery with a stall, a shape or a zone, whose north side is `gap` south of the label. `width`: from west to east. */
function stall(gap: number, kind: 'box' | 'zone' = 'box', width = 60): ArchDocument {
  const doc = bakery()
  const { minX, maxX, maxZ } = breadIn(doc)
  doc.nodes.stall = createNode({ id: 'stall', kind, layerId: doc.layers[0].id, label: 'Stall', x: (minX + maxX) / 2, z: maxZ + gap + 50, size: { width, depth: 100, height: 4 } })
  return doc
}

describe('a label that nearly touches something', () => {
  it('is named with the shape, and the operation in the sentence takes the two apart', () => {
    const doc = stall(2)
    const notes = near(doc)
    expect(notes).toEqual([expect.objectContaining({ kind: 'label-near', shapes: ['stall'], connectors: ['bread'] })])
    expect(notes[0].message).toMatch(/^The label of bread "bread" .* nearly touches "Stall" \(stall\)\. Send \{.*\}: it takes the two apart\.$/)
    const after = applyOps(doc, [sent(notes[0])]).doc
    expect([checkReport(after).findings, near(after)]).toEqual([[], []])
  })

  it('is no finding, and is left alone with room between the two', () => {
    expect(checkReport(stall(2)).findings).toEqual([])
    expect(near(stall(5))).toEqual([])
  })

  it('is named where the edge of a zone runs along it, inside the zone and outside, and not where that edge runs through it', () => {
    for (const gap of [2, -2]) {
      const notes = near(stall(gap, 'zone'))
      expect(notes).toHaveLength(1)
      expect(notes[0].message).toMatch(/nearly touches the edge of "Stall" \(stall\)\. Send/)
    }
    const { minZ, maxZ } = breadIn(bakery())
    expect(near(stall((minZ - maxZ) / 2, 'zone'))).toEqual([])
  })

  it('is told to make room where the other runs along the whole line', () => {
    expect(near(stall(2, 'zone', 900)).map(({ message }) => message.replace(/^.*\. /, ''))).toEqual(['More room between their shapes, or fewer words.'])
  })

  it('is named with another label that it nearly touches and does not read as one with', () => {
    const { minZ, maxZ } = breadIn(bakery())
    const doc = bakery(maxZ - minZ + 3)
    // Seen from the usual view the two read as one, and that is what is said.
    expect(notesOf(doc, 'labels-crowded', 'label-near').map(({ kind }) => kind)).toEqual(['labels-crowded'])
    doc.views = [{ id: 'above', name: 'Above', start: true, pose: { position: [350, 1200, 1], target: [350, 0, 0], projection: 'perspective', zoom: 1 } }]
    const notes = near(doc)
    expect(notes).toEqual([expect.objectContaining({ kind: 'label-near', shapes: [], connectors: ['bread', 'cakes'] })])
    expect(notes[0].message).toMatch(/^The labels of bread .* and cakes .* nearly touch\. Send \{.*\}: it takes them apart\.$/)
    expect(near(applyOps(doc, [sent(notes[0])]).doc)).toEqual([])
  })

  it('has places that hold together where several labels are named', () => {
    const doc = bakery(300)
    const { minX, maxX, maxZ } = breadIn(doc)
    for (const [id, z] of [['stall', 0], ['bench', 300]] as const) doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id, label: id, x: (minX + maxX) / 2, z: z + maxZ + 2 + 50, size: { width: 60, depth: 100, height: 4 } })
    const said = near(doc)
    expect(said.map(({ shapes }) => shapes)).toEqual([['stall'], ['bench']])
    const after = applyOps(doc, said.map(sent)).doc
    expect([checkReport(after).findings, near(after)]).toEqual([[], []])
  })

  it('has a place that holds after those said for the labels that read as one', () => {
    const doc = bakery(17)
    const { minX, maxX, minZ } = breadIn(doc)
    doc.nodes.stall = createNode({ id: 'stall', kind: 'box', layerId: doc.layers[0].id, label: 'Stall', x: (minX + maxX) / 2, z: minZ - 2 - 50, size: { width: 60, depth: 100, height: 4 } })
    const said = notesOf(doc, 'labels-crowded', 'label-near')
    expect(said.map(({ kind }) => kind)).toEqual(['labels-crowded', 'label-near'])
    const after = applyOps(doc, said.map(sent)).doc
    expect([checkReport(after).findings, notesOf(after, 'labels-crowded', 'label-near')]).toEqual([[], []])
  })
})
