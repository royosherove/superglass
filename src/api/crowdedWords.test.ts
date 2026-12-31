import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { checkAnswer } from './checkCures'
import { checkReport } from './check'
import type { CheckNote } from './check'
import { applyOps } from './ops'

const crowded = (doc: ArchDocument): CheckNote[] => (checkReport(doc).notes ?? []).filter((note) => note.kind === 'labels-crowded' || note.kind === 'name-crossed')
/** The operation that a sentence says. */
const sent = (note: CheckNote): Record<string, unknown> => JSON.parse(/Send (\{.*\}): it/.exec(note.message)![1])

/** A bakery whose two orders run side by side, `apart` from each other, each with its words in the middle. */
function bakery(apart: number, words: [string, string] = ['bread for the morning', 'cakes for the evening'], over: Partial<EdgeItem> = {}): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  const put = (id: string, label: string, x: number, z: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', layerId, label, x, z, size: { width: 120, depth: 16, height: 20 }, style: { fontSize: 11 } }))
  put('oven', 'Oven', 0, 0)
  put('shop', 'Shop', 700, 0)
  put('mixer', 'Mixer', 0, apart)
  put('van', 'Van', 700, apart)
  doc.edges.bread = { ...createEdge({ id: 'bread', source: 'oven', target: 'shop', label: words[0], routing: 'straight' }), ...over }
  doc.edges.cakes = createEdge({ id: 'cakes', source: 'mixer', target: 'van', label: words[1], routing: 'straight' })
  return doc
}

describe('two labels of connectors that read as one', () => {
  it('are named with both connectors, and the operation in the sentence takes them apart', () => {
    const doc = bakery(17)
    const notes = crowded(doc)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ kind: 'labels-crowded', connectors: ['bread', 'cakes'] })
    expect(notes[0].message).toMatch(/^The labels of bread "bread for the morning" .* and cakes "cakes for the evening" .* so close that they read as one\. Send \{/)
    expect(crowded(applyOps(doc, [sent(notes[0])]).doc)).toEqual([])
  })

  it('are left alone with room for a line between them, in both views', () => {
    expect(crowded(bakery(60))).toEqual([])
  })

  it('moves the label that nobody placed', () => {
    expect(sent(crowded(bakery(17, undefined, { labelAlong: 0.5 }))[0])).toMatchObject({ op: 'updateConnector', connector: 'cakes' })
  })

  it('are no finding: the check stays clean, and nothing is said where two connectors to one shape say the same word', () => {
    const doc = bakery(17)
    expect(checkAnswer(doc).findings).toEqual([])
    const same = bakery(17, ['sold', 'sold'])
    same.edges.cakes.target = { ...same.edges.cakes.target, nodeId: 'shop' }
    expect(crowded(same).filter((note) => note.kind === 'labels-crowded')).toEqual([])
  })
})

describe('a line through the name under a shape, in 3D', () => {
  /** A baker, and on a layer over the bakery a line from the west to the east, `z` south of the baker. */
  function under(z: number): ArchDocument {
    const doc = createDocument('Bakery')
    const [ground] = doc.layers
    doc.layers = [ground, { ...ground, id: 'upper', name: 'Orders' }]
    const box = { width: 100, depth: 60, height: 20 }
    doc.nodes.baker = createNode({ id: 'baker', kind: 'person', layerId: ground.id, label: 'Baker of the morning', x: 0, z: 0, style: { fontSize: 22 } })
    doc.nodes.west = createNode({ id: 'west', kind: 'box', layerId: 'upper', label: 'West', x: -400, z, size: box })
    doc.nodes.east = createNode({ id: 'east', kind: 'box', layerId: 'upper', label: 'East', x: 400, z, size: box })
    doc.edges.order = createEdge({ id: 'order', source: 'west', target: 'east', routing: 'straight' })
    return doc
  }
  const lined = (doc: ArchDocument): CheckNote[] => crowded(doc).filter((note) => note.kind === 'name-crossed')

  it('is named with the shape and the connector, and the operation in the sentence stands the name over its shape', () => {
    const at = Array.from({ length: 60 }, (_, i) => i * 10).filter((z) => lined(under(z)).length > 0)
    expect(at.length).toBeGreaterThan(0)
    expect(at.length).toBeLessThan(12)
    const doc = under(at[Math.floor(at.length / 2)])
    const [note] = lined(doc)
    expect(note).toMatchObject({ kind: 'name-crossed', shapes: ['baker'], connectors: ['order'] })
    expect(note.message).toMatch(/^In 3D the line of order .* runs through the name of "Baker of the morning" \(baker\)\. Send \{/)
    expect(sent(note)).toEqual({ op: 'updateShape', shape: 'baker', style: { labelMode: 'billboard' } })
    expect(lined(applyOps(doc, [sent(note)]).doc)).toEqual([])
  })

  it('is no matter where the line is one of the shape itself', () => {
    const doc = under(0)
    doc.edges = { own: createEdge({ id: 'own', source: 'baker', target: 'east', routing: 'straight' }) }
    expect(lined(doc)).toEqual([])
  })
})

describe('the examples', () => {
  it('have no two labels that read as one in the flat view, and every operation that is said about them works', () => {
    const said = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)!
      return crowded(doc).map((note) => {
        const operation = /Send (\{.*\}): it/.exec(note.message)
        const after = operation ? crowded(applyOps(doc, [JSON.parse(operation[1])]).doc) : null
        const stands = after?.some((one) => one.kind === note.kind && one.diagram === note.diagram && String(one.connectors) === String(note.connectors) && String(one.shapes) === String(note.shapes))
        return { id, message: note.message, stands }
      })
    })
    expect(said.filter(({ message }) => message.startsWith('The labels'))).toEqual([])
    expect(said.filter(({ stands }) => stands === true)).toEqual([])
    // The words that go to the data and those that come back: no other place on either line is clear of the shapes and of the other words.
    expect(said.filter(({ stands }) => stands === undefined).map(({ id, message }) => [id, /e_rentals_to_data .* and e_data_to_rentals .*More room between their shapes/.test(message)])).toEqual([['ride-request', true]])
    // Pairs of a request and its reply, whose lines run side by side away from the eye.
    expect(said.map(({ id }) => id)).toEqual(['built-the-fast-lane', 'ride-request', 'ride-request', 'ride-request', 'ride-request'])
  }, 60_000)
})

describe('a large drawing whose labels all read as one', () => {
  it('is told of five, each with what was tried or that it needs room, without a try for every connector', () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    for (let i = 0; i < 300; i++) {
      doc.nodes[`a${i}`] = createNode({ id: `a${i}`, kind: 'box', layerId, x: 0, z: i * 17, size: { width: 60, depth: 14, height: 20 } })
      doc.nodes[`b${i}`] = createNode({ id: `b${i}`, kind: 'box', layerId, x: 600, z: i * 17, size: { width: 60, depth: 14, height: 20 } })
      doc.edges[`e${i}`] = createEdge({ id: `e${i}`, source: `a${i}`, target: `b${i}`, label: `loaf ${i}`, routing: 'straight' })
    }
    const notes = crowded(doc).filter((note) => note.kind === 'labels-crowded')
    expect(notes).toHaveLength(5)
    for (const note of notes) expect(note.message).toMatch(/Send \{|More room between their shapes/)
    const cured = applyOps(doc, notes.flatMap((note) => (/Send \{/.test(note.message) ? [sent(note)] : []))).doc
    const pairs = new Set(crowded(cured).map((note) => String(note.connectors)))
    expect(notes.filter((note) => /Send \{/.test(note.message) && pairs.has(String(note.connectors)))).toEqual([])
  })
})
