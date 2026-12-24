import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import { loadSample } from '../samples'
import { createDocument, createEdge, createNode } from './defaults'
import { flattenToRoot, newSubDiagram } from './diagrams'
import {
  changeExplanation,
  explainedSelection,
  explainItems,
  explainLabel,
  explanationOf,
  keepExplanations,
  sameWords,
  shownBy,
  shownCounts,
  unshownExplanations,
  withoutUnshown,
} from './explanation'
import { hasTagMark, regionFlag, tagLetters } from './testing/tagBlock'
import type { ArchDocument, Explanation, ExplanationBlock } from './types'
import { LIMITS, parseDocument, serializeDocument } from './validate'

const text = (words: string, more: object = {}): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words, ...more }] }]
const WORDS: Explanation = { id: 'x_1', blocks: text('Writes the change.') }

/** A drawing of three shapes (a, b, c), a connector a to b, and a diagram inside a that holds one shape (in). */
function drawing(): ArchDocument {
  const doc = createDocument()
  const layer = doc.layers[0].id
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ layerId: layer, id })
  doc.edges.ab = createEdge({ source: 'a', target: 'b', id: 'ab' })
  const inside = newSubDiagram('Inside a', 'g_a')
  inside.nodes.in = createNode({ layerId: inside.layers[0].id, id: 'in' })
  doc.diagrams = { g_a: inside }
  doc.nodes.a.explodesTo = 'g_a'
  return doc
}

/** The drawing after a change made as the store makes one: a recipe, then what nothing shows taken out. */
const after = (doc: ArchDocument, recipe: (draft: ArchDocument) => void): ArchDocument => withoutUnshown(produce(doc, recipe))

describe('which item shows which explanation', () => {
  it('asks the document’s explanations by an id that may be any word', () => {
    const doc = { explanations: { x_1: WORDS } }
    expect(explanationOf(doc, 'x_1')).toBe(WORDS)
    for (const id of ['constructor', '__proto__', 'toString', 'x_2', undefined]) expect(explanationOf(doc, id), String(id)).toBeUndefined()
    expect(explanationOf({}, 'x_1')).toBeUndefined()
  })

  it('stores an explanation and names it on shapes and connectors; an id names one the document has; null takes the name off', () => {
    let doc = after(drawing(), (d) => explainItems(d, d, ['a', 'b', 'gone'], ['ab'], WORDS))
    expect(doc.explanations).toEqual({ x_1: WORDS })
    expect([doc.nodes.a.explainedBy, doc.nodes.b.explainedBy, doc.nodes.c.explainedBy, doc.edges.ab.explainedBy]).toEqual(['x_1', 'x_1', undefined, 'x_1'])
    expect(shownBy(doc, 'x_1')).toEqual([{ diagram: null, type: 'shape', id: 'a' }, { diagram: null, type: 'shape', id: 'b' }, { diagram: null, type: 'connector', id: 'ab' }])
    doc = after(doc, (d) => explainItems(d, d, ['c'], [], 'x_1'))
    expect(doc.nodes.c.explainedBy).toBe('x_1')
    doc = after(doc, (d) => explainItems(d, d, ['c'], [], 'x_none'))
    expect(doc.nodes.c.explainedBy).toBe('x_1')
    doc = after(doc, (d) => explainItems(d, d, ['a', 'b', 'c'], [], null))
    expect(shownBy(doc, 'x_1')).toEqual([{ diagram: null, type: 'connector', id: 'ab' }])
  })

  it('an explanation with no block is none, and an id that every object has is not stored', () => {
    const named = after(drawing(), (d) => explainItems(d, d, ['a'], [], WORDS))
    expect(after(named, (d) => explainItems(d, d, ['a'], [], { id: 'x_2', blocks: [] })).explanations).toBeUndefined()
    const doc = after(drawing(), (d) => explainItems(d, d, ['a'], [], { id: 'constructor', blocks: WORDS.blocks }))
    expect(doc.explanations).toBeUndefined()
    expect(doc.nodes.a.explainedBy).toBeUndefined()
  })

  it('lives exactly as long as an item shows it: gone with the last name, the same object back when nothing goes', () => {
    const doc = after(drawing(), (d) => explainItems(d, d, ['a', 'b'], [], WORDS))
    expect(withoutUnshown(doc)).toBe(doc)
    const plain = drawing()
    expect(withoutUnshown(plain)).toBe(plain)
    const one = after(doc, (d) => { delete d.nodes.a })
    expect(one.explanations).toEqual({ x_1: WORDS })
    const none = after(one, (d) => { delete d.nodes.b })
    expect('explanations' in none).toBe(false)
    expect(unshownExplanations({ ...plain, explanations: { x_1: WORDS, x_2: { ...WORDS, id: 'x_2' } } })).toEqual(['x_1', 'x_2'])
  })

  it('counts a shape inside another shape, and passes over the out-of-date entry of the diagram that is open', () => {
    const shown = after(drawing(), (d) => explainItems(d, d.diagrams?.g_a ?? d, ['in'], [], WORDS))
    expect(shownBy(shown, 'x_1')).toEqual([{ diagram: 'g_a', type: 'shape', id: 'in' }])
    expect(withoutUnshown(shown)).toBe(shown)
    // The diagram inside a is open: its live shapes are the top level's, and its entry in `diagrams` is stale.
    const inside = shown.diagrams?.g_a
    if (!inside) throw new Error('no diagram inside')
    const { diagrams: _all, ...root } = shown
    const open: ArchDocument = { ...shown, ...inside, nodes: {}, edges: {}, openDiagramId: 'g_a', trail: [{ ...root, diagramId: null, viaNodeId: 'a' }] }
    expect(unshownExplanations(open)).toEqual(['x_1'])
    expect(unshownExplanations({ ...open, nodes: inside.nodes })).toEqual([])
  })

  it('is shown to nobody by a shape of a diagram that no shape opens any more, and lives as long as that diagram is kept', () => {
    const shown = after(drawing(), (d) => explainItems(d, d.diagrams?.g_a ?? d, ['in'], [], WORDS))
    const kept = after(shown, (d) => { delete d.nodes.a })
    expect(kept.diagrams?.g_a.nodes.in.explainedBy).toBe('x_1')
    expect(explanationOf(kept, 'x_1')).toEqual(WORDS)
    expect(shownBy(kept, 'x_1')).toEqual([])
    expect(explainedSelection(after(kept, (d) => explainItems(d, d, ['b'], [], 'x_1')), ['b'], []).others).toBe(0)
  })

  it('counts the items that show each explanation, as `shownBy` lists them', () => {
    const doc = after(drawing(), (d) => {
      explainItems(d, d, ['a', 'b'], ['ab'], WORDS)
      explainItems(d, d, ['c'], [], { id: 'x_2', blocks: text('Other') })
      explainItems(d, d.diagrams?.g_a ?? d, ['in'], [], 'x_2')
    })
    expect(shownCounts(doc)).toEqual(new Map([['x_1', 3], ['x_2', 2]]))
    for (const [id, items] of shownCounts(doc)) expect(shownBy(doc, id), id).toHaveLength(items)
    // The diagram inside a is kept when a goes, and nobody can reach its shape.
    expect(shownCounts(after(doc, (d) => { delete d.nodes.a }))).toEqual(new Map([['x_1', 2], ['x_2', 1]]))
    expect(shownCounts(drawing())).toEqual(new Map())
  })

  it('answers every count in one walk of the document, however many explanations it has', () => {
    const walksFor = (explanations: number): number => {
      const doc = drawing()
      doc.explanations = {}
      for (let n = 0; n < explanations; n++) {
        doc.nodes[`n${n}`] = { ...createNode({ layerId: doc.layers[0].id, id: `n${n}` }), explainedBy: `x${n}` }
        doc.explanations[`x${n}`] = { id: `x${n}`, blocks: text(`Words ${n}`) }
      }
      let walks = 0
      const counted = (key: string | symbol): void => void (key === 'nodes' && (walks += 1))
      const counts = shownCounts(new Proxy(doc, { get: (target, key, receiver) => (counted(key), Reflect.get(target, key, receiver)) }))
      expect(counts.size).toBe(explanations)
      return walks
    }
    expect(walksFor(60)).toBe(walksFor(1))
  })

  it('changes one explanation for every item that shows it, in every diagram; with no block it leaves them all', () => {
    let doc = after(drawing(), (d) => {
      explainItems(d, d, ['a'], ['ab'], WORDS)
      explainItems(d, d.diagrams?.g_a ?? d, ['in'], [], 'x_1')
    })
    doc = after(doc, (d) => changeExplanation(d, { id: 'x_1', blocks: text('New words') }))
    expect(explanationOf(doc, 'x_1')?.blocks).toEqual(text('New words'))
    expect(shownBy(doc, 'x_1')).toHaveLength(3)
    expect(after(doc, (d) => changeExplanation(d, { id: 'x_9', blocks: text('Lost') }))).toBe(doc)
    doc = after(doc, (d) => changeExplanation(d, { id: 'x_1', blocks: [] }))
    expect(doc.explanations).toBeUndefined()
    expect([doc.nodes.a.explainedBy, doc.edges.ab.explainedBy, doc.diagrams?.g_a.nodes.in.explainedBy]).toEqual([undefined, undefined, undefined])
  })

  it('says what a selection shows, and what its door says', () => {
    const doc = after(drawing(), (d) => {
      explainItems(d, d, ['a', 'b'], ['ab'], WORDS)
      explainItems(d, d, ['c'], [], { id: 'x_2', blocks: text('Other') })
    })
    expect(explainedSelection(doc, ['a'], [])).toEqual({ shapes: 1, connectors: 0, shared: WORDS, explained: 1, others: 2 })
    expect(explainedSelection(doc, ['a', 'b'], ['ab'])).toMatchObject({ shapes: 2, connectors: 1, shared: WORDS, others: 0 })
    expect(explainedSelection(doc, ['a', 'c'], [])).toMatchObject({ shared: undefined, explained: 2, others: 0 })
    expect(explainedSelection(drawing(), ['a', 'gone'], [])).toEqual({ shapes: 1, connectors: 0, shared: undefined, explained: 0, others: 0 })
    expect(explainLabel(doc, ['a', 'b'], [])).toBe('Edit the explanation…')
    expect(explainLabel(doc, ['a', 'c'], [])).toBe('Add an explanation…')
    expect(explainLabel(drawing(), ['a'], [])).toBe('Add an explanation…')
  })
})

describe('explanations that arrive with items that show them (a paste)', () => {
  it('are kept in the step that brings an item that shows them, and what nothing shows goes with that step', () => {
    const other: Explanation = { id: 'x_2', blocks: text('Nobody shows this.') }
    const doc = after(drawing(), (d) => {
      keepExplanations(d, [WORDS, other])
      d.nodes.b.explainedBy = 'x_1'
    })
    expect(doc.explanations).toEqual({ x_1: WORDS })
  })

  it('pass over an explanation with no block and one whose id is a name every object has', () => {
    const doc = produce(drawing(), (d) => keepExplanations(d, [{ id: 'x_3', blocks: [] }, { id: 'constructor', blocks: WORDS.blocks }, { id: '__proto__', blocks: WORDS.blocks }]))
    expect(doc.explanations).toBeUndefined()
  })

  it('two explanations say the same words whatever their ids and the order their marks were set in; other words or other marks are other words', () => {
    const marked: Explanation = { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Never', strong: true, link: 'https://a.example/' }] }] }
    const again: Explanation = { id: 'x_9', blocks: [{ block: 'text', runs: [{ link: 'https://a.example/', strong: true, text: 'Never' }] }] }
    expect(sameWords(marked, again)).toBe(true)
    expect(sameWords(marked, { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Never', link: 'https://a.example/' }] }] })).toBe(false)
    expect(sameWords(WORDS, { id: 'x_1', blocks: text('Writes another change.') })).toBe(false)
  })
})

describe('explanations in a file', () => {
  const explainedDrawing = (): ArchDocument =>
    after(drawing(), (d) => {
      explainItems(d, d, ['a'], ['ab'], { id: 'x_1', blocks: [{ block: 'heading', runs: [{ text: 'Gate' }] }, { block: 'list', ordered: false, items: [[{ text: 'reads', em: true }, { text: 'the ticket', link: 'https://wiki.example.com/run' }]] }] })
      explainItems(d, d.diagrams?.g_a ?? d, ['in'], [], 'x_1')
      explainItems(d, d, ['b'], [], { id: 'x_2', blocks: text('Other', { strong: true, code: true }) })
    })

  it('a file whose card holds a word in tag letters is read without them: the flag of a region stays', () => {
    const file = serializeDocument(explainedDrawing()).replace('"Other"', JSON.stringify(`Oth${tagLetters('a hidden word')}er ${regionFlag('gbeng')}`))
    const read = serializeDocument(parseDocument(file).doc)
    expect(read).toContain(`"Other ${regionFlag('gbeng')}"`)
    expect(hasTagMark(read.replaceAll(regionFlag('gbeng'), ''))).toBe(false)
  })

  it('a drawing with shared explanations is written and read back as it was, with no repair', () => {
    const doc = explainedDrawing()
    const written = serializeDocument(doc)
    const back = parseDocument(written)
    expect(back.warnings).toEqual([])
    expect(back.repairs).toBe(0)
    expect(back.doc).toEqual(flattenToRoot(doc))
    expect(serializeDocument(back.doc)).toBe(written)
    expect(Object.keys(JSON.parse(written))).toEqual(['format', 'version', 'id', 'name', 'settings', 'explanations', 'layers', 'groundLayerId', 'views', 'nodes', 'edges', 'diagrams'])
    expect(Object.keys(JSON.parse(written).nodes.a).at(-1)).toBe('explainedBy')
    expect(Object.keys(JSON.parse(written).edges.ab).at(-1)).toBe('explainedBy')
  })

  it('a drawing with no explanation is the file it was: three examples name neither key', () => {
    for (const id of ['ai-software-factory', 'agent-platform-2027', 'dev-workflow']) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`no example ${id}`)
      const written = serializeDocument(doc)
      expect(written.includes('explanations') || written.includes('explainedBy'), id).toBe(false)
      expect(serializeDocument(withoutUnshown(doc)), id).toBe(written)
    }
  })

  it('a name that finds nothing is dropped as "explodesTo" is, and what no item shows is left out with one sentence', () => {
    const raw = JSON.parse(serializeDocument(explainedDrawing()))
    raw.nodes.c.explainedBy = 'x_9'
    raw.nodes.b.explainedBy = true
    raw.explanations.x_3 = { id: 'x_3', blocks: text('Nobody shows me') }
    const { doc, warnings } = parseDocument(raw)
    expect(doc.nodes.c.explainedBy).toBeUndefined()
    expect(Object.keys(doc.explanations ?? {})).toEqual(['x_1'])
    expect(warnings).toEqual([
      'Shape "b": "explainedBy" was true, not the id of an explanation; ignored.',
      'Shape "c": the explanation "x_9" it shows does not exist; removed the link.',
      'Left out 2 explanations that no shape or connector shows.',
    ])
  })

  it('an explanation that is a video and nothing else is something to show; an ill made video goes with a sentence and the rest stays', () => {
    const raw = JSON.parse(serializeDocument(explainedDrawing()))
    const before = raw.explanations.x_1.blocks.length
    raw.explanations.x_1.blocks.push({ block: 'video', id: 'https://youtu.be/k3_Zq-7Lm0p', name: 'A talk' })
    raw.explanations.x_2 = { id: 'x_2', blocks: [{ block: 'video', id: 'k3_Zq-7Lm0p', name: 'A talk' }] }
    const { doc, warnings } = parseDocument(raw)
    expect(doc.explanations?.x_2.blocks).toEqual([{ block: 'video', id: 'k3_Zq-7Lm0p', name: 'A talk' }])
    expect(doc.nodes.b.explainedBy).toBe('x_2')
    expect(doc.explanations?.x_1.blocks).toHaveLength(before)
    expect(warnings).toEqual([`Explanation "x_1": Block ${before + 1} names no video: its "id" is the eleven letters that name a video on YouTube. It was left out.`])
    expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
    expect(serializeDocument(parseDocument(JSON.parse(serializeDocument(doc))).doc)).toBe(serializeDocument(doc))
  })

  it('an explanation with nothing that can be shown is none: it goes with its names and one sentence', () => {
    const raw = JSON.parse(serializeDocument(explainedDrawing()))
    raw.explanations.x_2 = { id: 'x_2', blocks: [{ block: 'film', id: 'k3_Zq-7Lm0p' }] }
    const { doc, warnings } = parseDocument(raw)
    expect(doc.nodes.b.explainedBy).toBeUndefined()
    expect(Object.keys(doc.explanations ?? {})).toEqual(['x_1'])
    expect(warnings).toEqual([
      'Explanation "x_2": Block 1 is of a kind this app does not know: it was left out.',
      'Explanation "x_2" had nothing in it that can be shown; left it out, with every name of it.',
    ])
  })

  it('explanations named "__proto__" and "constructor" open with warnings and reach no prototype', () => {
    const raw = JSON.parse(serializeDocument(explainedDrawing()).replace('"x_2": {', '"__proto__": { "id": "__proto__", "blocks": [{ "block": "text", "runs": ["p"] }] },\n    "constructor": { "id": "constructor", "blocks": [{ "block": "text", "runs": ["c"] }] },\n    "x_2": {'))
    raw.nodes.c.explainedBy = 'constructor'
    const { doc, warnings } = parseDocument(raw)
    expect(Object.keys(doc.explanations ?? {}).sort()).toEqual(['x_1', 'x_2'])
    expect(doc.nodes.c.explainedBy).toBeUndefined()
    expect(warnings.some((warning) => warning.includes('__proto__'))).toBe(true)
    expect(({} as { blocks?: unknown }).blocks).toBeUndefined()
  })

  it('too many explanations never refuse a drawing: the first are kept', () => {
    const raw = JSON.parse(serializeDocument(drawing()))
    raw.explanations = Object.fromEntries(Array.from({ length: LIMITS.explanations + 5 }, (_, i) => [`x_${i}`, { id: `x_${i}`, blocks: text('w') }]))
    raw.nodes.a.explainedBy = 'x_0'
    raw.nodes.b.explainedBy = `x_${LIMITS.explanations + 1}`
    const { doc, warnings } = parseDocument(raw)
    expect(Object.keys(doc.explanations ?? {})).toEqual(['x_0'])
    expect(warnings[0]).toBe('There were 2,005 explanations, more than the 2,000 Superglass keeps; kept the first 2,000.')
  })

  it('no run reads an explanation: the reference’s factory reads the same with five shapes explained', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const five = Object.keys(doc.nodes).slice(0, 5)
    const explainedDoc = after(doc, (d) => explainItems(d, d, five, [], WORDS))
    expect(shownBy(explainedDoc, 'x_1')).toHaveLength(5)
    expect(readFactory(explainedDoc)).toEqual(readFactory(doc))
  })
})
