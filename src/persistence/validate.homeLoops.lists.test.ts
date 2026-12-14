import { beforeEach, describe, expect, it } from 'vitest'
import { changeKind } from '../model/become'
import { subDiagramsOf } from '../model/diagrams'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../model/homeLoop'
import { ringed } from '../model/testing/homeLoops'
import type { ArchDocument, HomeLoop } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { useDoc } from '../store/docStore'
import { expectSound, full, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say of the shapes that a loop passes between its home and its end (`out`, `back`), and what the reader does with the rest. */

const [FIRST] = HOME_LOOP_COLORS
const shape = (label: string, more: Raw = {}): Raw => ({ layerId: 'l_1', kind: 'box', label, position: { x: 0, z: 0 }, ...more })
const LAYERS = ['l_1', 'l_2'].map((id) => ({ id, name: id, visible: true, locked: false, color: '#5b8cff' }))
/** On the first layer `a`, `b`, `p1` to `p8` and the zone `z`; on the second layer `u`. */
const SHAPES: Raw = {
  ...Object.fromEntries(['a', 'b', ...Array.from({ length: 8 }, (_, at) => `p${at + 1}`)].map((id) => [id, shape(id)])),
  z: shape('z', { kind: 'zone' }),
  u: shape('u', { layerId: 'l_2' }),
}
/** A file whose loop `h1` runs from `a` to `b` and says this beside them. */
const file = (says: Raw, extra: Raw = {}): Raw => handwritten({ layers: LAYERS, nodes: SHAPES, loops: { h1: { home: 'a', end: 'b', color: FIRST, ...says } }, ...extra })
const read = (says: Raw, extra: Raw = {}) => expectSound(file(says, extra))
/** The reader's sentences that are about a loop. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))
/** The two lists of the first loop of a diagram. */
const lists = (content: Pick<ArchDocument, 'nodes' | 'loops'>) => (({ out, back }: HomeLoop) => ({ out, back }))(homeLoopsOf(content)[0])
/** Every diagram of a document: the main one and those inside its shapes. */
const diagramsOf = (doc: ArchDocument) => [doc, ...Object.values(subDiagramsOf(doc))]
/** What was written reads with nothing to say and is written the same again. */
function expectSettled(text: string): void {
  const again = parseDocument(JSON.parse(text))
  expect(again.warnings).toEqual([])
  expect(again.repairs).toBe(0)
  expect(serializeDocument(again.doc)).toBe(text)
}

/** The one example whose loops pass a third shape: it is made to hold lists. */
const THROUGH = 'loops-through'

describe('a drawing of today', () => {
  it('no loop of an example or of the whole fixture holds a list, the one example of loops through a third shape apart; its file says none, and the file reads back and writes the same, that example\'s too', () => {
    const drawings = [...SAMPLES.filter(({ id }) => id !== THROUGH).map(({ id }) => loadSample(id) as ArchDocument), parseDocument(full()).doc]
    expect(drawings.length).toBeGreaterThan(20)
    let loops = 0
    for (const doc of drawings) {
      for (const loop of diagramsOf(doc).flatMap(homeLoopsOf)) {
        expect(Object.keys(loop)).toEqual(['id', 'home', 'end', 'color'])
        loops++
      }
      const text = serializeDocument(doc)
      const written = JSON.parse(text) as Raw
      for (const diagram of [written, ...Object.values((written.diagrams ?? {}) as Raw)] as Raw[]) {
        for (const loop of Object.values((diagram.loops ?? {}) as Raw)) expect(Object.keys(loop as Raw)).toEqual(['id', 'home', 'end', 'color'])
      }
      expectSettled(text)
    }
    expect(loops).toBeGreaterThan(10)
    expectSettled(serializeDocument(loadSample(THROUGH) as ArchDocument))
  })

  it('the format stays at version 1 with lists in the file', () => {
    expect(JSON.parse(serializeDocument(read({ out: ['p1'] }).doc)).version).toBe(1)
  })
})

describe('the shapes a loop passes, in a file', () => {
  it('lists that are true read with no sentence, and the file is written the same again', () => {
    const { doc, warnings } = read({ out: ['p1', 'p2'], back: ['p3'] })
    expect(said(warnings)).toEqual([])
    expect(lists(doc)).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
    expectSettled(serializeDocument(doc))
  })

  it('a loop with lists is written a key a line, the lists after its colour, each on one line', () => {
    const { doc } = read({ back: ['p3'], out: ['p1', 'p2'] })
    expect(serializeDocument(doc)).toContain(
      `  "loops": {\n    "h1": {\n      "id": "h1",\n      "home": "a",\n      "end": "b",\n      "color": "${FIRST}",\n      "out": ["p1", "p2"],\n      "back": ["p3"]\n    }\n  }`,
    )
  })

  it.each<[string, unknown]>([['is empty', []], ['is written as nothing', null]])('a list that %s is left out and nothing is said', (_name, written) => {
    const { doc, warnings } = read({ out: written, back: ['p1'] })
    expect(said(warnings)).toEqual([])
    expect(Object.keys(homeLoopsOf(doc)[0])).toEqual(['id', 'home', 'end', 'color', 'back'])
  })

  it.each<[string, unknown, string]>([
    ['a text', 'p1', '"p1"'],
    ['a number', 7, '7'],
    ['an object with the keys 0 and length', { 0: 'p1', length: 1 }, 'an object'],
  ])('a key that is %s and no list is left out with one sentence, and the loop is kept', (_name, written, described) => {
    const { doc, warnings } = read({ out: written, back: ['p2'] })
    expect(said(warnings)).toEqual([`Loop "h1": "out" was ${described}, not a list of shapes; ignored.`])
    expect(lists(doc)).toEqual({ out: undefined, back: ['p2'] })
  })

  it.each<[string, unknown, string]>([
    ['is no shape of the diagram', 'gone', 'it is not a shape in the same diagram'],
    ['is a number', 7, 'it is not a shape in the same diagram'],
    ['is a list', ['p2'], 'it is not a shape in the same diagram'],
    ['is a zone', 'z', 'it is a zone'],
    ['is the home', 'a', "it is the loop's home"],
    ['is the end', 'b', "it is the loop's end"],
    ['is passed already', 'p1', 'the loop passes it already'],
  ])('an entry that %s is left out with one sentence that says its list, its number and why', (_name, entry, why) => {
    const { doc, warnings } = read({ out: ['p1'], back: ['p3', entry] })
    expect(said(warnings)).toEqual([`Loop "h1": shape 2 of "back" was removed: ${why}.`])
    expect(lists(doc)).toEqual({ out: ['p1'], back: ['p3'] })
  })

  it('a shape of another layer in a list is read with no sentence, and its file is written again as the same text', () => {
    const { doc, warnings } = read({ out: ['p1', 'u'], back: ['p3'] })
    expect(said(warnings)).toEqual([])
    expect(lists(doc)).toEqual({ out: ['p1', 'u'], back: ['p3'] })
    expectSettled(serializeDocument(doc))
  })

  it('a sentence names an entry by its number, never by what the file wrote there', () => {
    const { warnings } = read({ out: ['<script>alert(1)</script>', 'p1'] })
    expect(said(warnings)).toEqual(['Loop "h1": shape 1 of "out" was removed: it is not a shape in the same diagram.'])
  })

  it('of a list that is longer than six, the first six as written are read, with one sentence', () => {
    const { doc, warnings } = read({ out: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'gone'] })
    expect(said(warnings)).toEqual(['Loop "h1": "out" had 9 shapes; kept the first 6.'])
    expect(lists(doc)).toEqual({ out: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], back: undefined })
  })

  it('a list that only claims its length is read no further than six entries', () => {
    const claims = Object.assign(['p1'], { length: 4_000_000_000 })
    const { doc, warnings } = read({ out: claims })
    expect(said(warnings)).toEqual([
      'Loop "h1": "out" had 4,000,000,000 shapes; kept the first 6.',
      ...[2, 3, 4, 5, 6].map((at) => `Loop "h1": shape ${at} of "out" was removed: it is not a shape in the same diagram.`),
    ])
    expect(lists(doc)).toEqual({ out: ['p1'], back: undefined })
  })

  it('where the two lists together hold more than six, the first six in the ring\'s order stay, with one sentence', () => {
    const { doc, warnings } = read({ out: ['p1', 'p2', 'p3', 'p4'], back: ['p5', 'p6', 'p7', 'p8'] })
    expect(said(warnings)).toEqual(['Loop "h1": "out" and "back" held more than 6 shapes together; kept the first 6.'])
    expect(lists(doc)).toEqual({ out: ['p1', 'p2', 'p3', 'p4'], back: ['p5', 'p6'] })
  })

  it('the cuts come in one order: the length of a list, each entry, then the six of both lists', () => {
    const { doc, warnings } = read({ out: ['p1', 'a', 'p2', 'p3', 'p4', 'p5', 'p6'], back: ['p6', 'p7', 'p8'] })
    expect(said(warnings)).toEqual([
      'Loop "h1": "out" had 7 shapes; kept the first 6.',
      'Loop "h1": shape 2 of "out" was removed: it is the loop\'s home.',
      'Loop "h1": "out" and "back" held more than 6 shapes together; kept the first 6.',
    ])
    expect(lists(doc)).toEqual({ out: ['p1', 'p2', 'p3', 'p4', 'p5'], back: ['p6'] })
    expectSettled(serializeDocument(doc))
  })

  it('an entry follows a shape whose id the reader changed', () => {
    const { doc, warnings } = read({ out: ['p 9'] }, { nodes: { ...SHAPES, 'p 9': shape('Nine') } })
    const nine = Object.values(doc.nodes).find((node) => node.label === 'Nine')
    expect(nine?.id).not.toBe('p 9')
    expect(said(warnings)).toEqual([])
    expect(lists(doc)).toEqual({ out: [nine?.id], back: undefined })
  })

  it('a loop that is removed says nothing of its lists, and a loop keeps no property that the reader does not know', () => {
    const { doc, warnings } = read({ out: ['p1'], width: 3 }, { loops: { h0: { home: 'a', end: 'a', color: FIRST, out: 7, back: ['gone'] }, h1: { home: 'a', end: 'b', color: FIRST, out: ['p1'], width: 3 } } })
    expect(said(warnings)).toEqual([
      'Loop "h0" was removed: its home and its end are the same shape; a connector from a shape to itself belongs under "edges".',
      'Ignored the unknown property "width" on a loop.',
    ])
    expect(homeLoopsOf(doc)).toEqual([{ id: 'h1', home: 'a', end: 'b', color: FIRST, out: ['p1'] }])
  })

  it('a diagram inside a shape keeps its own lists, and its sentences say which diagram', () => {
    const inside = { id: 'g1', name: 'Inside', layers: LAYERS, groundLayerId: 'l_1', nodes: { ...SHAPES, q: shape('q') }, edges: {}, views: [], loops: { h1: { home: 'a', end: 'b', color: FIRST, out: ['q', 'p1'], back: ['z'] } } }
    const { doc, warnings } = read({ out: ['p2', 'q'] }, { nodes: { ...SHAPES, a: shape('a', { diagramId: 'g1' }) }, diagrams: { g1: inside } })
    // "q" is a shape of the diagram inside and none of the main one.
    expect(said(warnings)).toEqual([
      'Loop "h1": shape 2 of "out" was removed: it is not a shape in the same diagram.',
      'Loop "h1" in diagram "g1": shape 1 of "back" was removed: it is a zone.',
    ])
    expect(lists(doc)).toEqual({ out: ['p2'], back: undefined })
    expect(lists(subDiagramsOf(doc).g1)).toEqual({ out: ['q', 'p1'], back: undefined })
    expectSettled(serializeDocument(doc))
  })

  it(`every sentence is plain and short, and the reader says at most ${LIMITS.warnings} of them`, () => {
    const loops = Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`h${at}`, { home: `p${(at % 8) + 1}`, end: at < 8 ? 'a' : at < 16 ? 'b' : at < 24 ? 'z' : at < 32 ? 'u' : `p${((at + 1) % 8) + 1}`, color: FIRST, out: Array.from({ length: 12 }, () => 'gone'), back: 'x'.repeat(100_000) }]))
    const { warnings, repairs } = expectSound(handwritten({ layers: LAYERS, nodes: SHAPES, loops }))
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(repairs).toBeGreaterThan(LIMITS.warnings)
    for (const warning of said(warnings)) {
      expect(warning.length).toBeLessThan(400)
      expect(warning).not.toMatch(/member|home loop|sheaf|stretch|way out|way back/i)
    }
  })
})

describe('the writer cuts instead of trusting', () => {
  it('no entry that may not stand, no seventh and no empty list is written, whatever memory holds', () => {
    const { doc } = read({ out: ['p1'] })
    const held = (out: unknown, back: unknown): ArchDocument => ({ ...doc, loops: { h1: { ...(doc.loops?.h1 as HomeLoop), out, back } as HomeLoop } })
    const loopOf = (text: string) => (JSON.parse(text) as { loops: Raw }).loops.h1
    const base = { id: 'h1', home: 'a', end: 'b', color: FIRST }
    expect(loopOf(serializeDocument(held(['gone', 'p1', 'p1', 'z', 'u', 'a'], [])))).toEqual({ ...base, out: ['p1', 'u'] })
    expect(loopOf(serializeDocument(held(['p1', 'p2', 'p3', 'p4'], ['p5', 'p6', 'p7'])))).toEqual({ ...base, out: ['p1', 'p2', 'p3', 'p4'], back: ['p5', 'p6'] })
    expect(loopOf(serializeDocument(held('p1', { 0: 'p1', length: 1 })))).toEqual(base)
    expect(loopOf(serializeDocument(held(null, [null, 7, ['p1']])))).toEqual(base)
    for (const text of [serializeDocument(held(['gone', 'p1'], ['b'])), serializeDocument(held(Array.from({ length: 100_000 }, () => 'p1'), undefined))]) expectSettled(text)
  })
})

describe('an edit through the store keeps the lists of a loop true', () => {
  /** A loop of five shapes: from a through p1 and p2 to b, and back through p3. */
  beforeEach(() => useDoc.getState().setDocument(ringed(['p1', 'p2'], ['p3'])))
  const store = () => useDoc.getState()

  it.each<[string, () => void, { out?: string[]; back?: string[] }]>([
    ['a shape of a list is deleted', () => store().removeNodes(['p1']), { out: ['p2'], back: ['p3'] }],
    ['a shape of a list is cut with a connector', () => store().removeItems(['p3'], []), { out: ['p1', 'p2'] }],
    ['two shapes of the lists go into the diagram inside a new shape', () => void store().wrapNodes(['p2', 'p3'], { label: 'Group' }), { out: ['p1'] }],
    ['a shape of a list becomes a zone', () => store().apply((draft) => changeKind('', draft.nodes.p1, 'zone')), { out: ['p2'], back: ['p3'] }],
    ['a shape of a list goes to another layer', () => store().moveNodesToLayer(['p3'], 'l_upper'), { out: ['p1', 'p2'], back: ['p3'] }],
    ['the home goes to another layer', () => store().moveNodesToLayer(['a'], 'l_upper'), { out: ['p1', 'p2'], back: ['p3'] }],
    ['the end goes to another layer', () => store().moveNodesToLayer(['b'], 'l_upper'), { out: ['p1', 'p2'], back: ['p3'] }],
    ['a shape of a list becomes the end', () => void store().updateHomeLoop('h1', { end: 'p3' }), { out: ['p1', 'p2'] }],
    ['the loop is turned round', () => void store().updateHomeLoop('h1', { home: 'b', end: 'a' }), { out: ['p3'], back: ['p1', 'p2'] }],
  ])('%s: the file of what memory holds reads back with no repair, and one Undo gives back the drawing of before', (_name, edit, left) => {
    const before = store().doc
    edit()
    const after = store().doc
    expect(after).not.toBe(before)
    expect(lists(after)).toEqual({ out: left.out, back: left.back })
    expectSettled(serializeDocument(after))
    store().undo()
    expect(store().doc).toEqual(before)
    expect(lists(store().doc)).toEqual({ out: ['p1', 'p2'], back: ['p3'] })
  })
})

describe('a shape of a loop is moved between layers through the store', () => {
  /** A loop of five shapes: from a through p1 and p2 to b, and back through p3. */
  beforeEach(() => useDoc.getState().setDocument(ringed(['p1', 'p2'], ['p3'])))
  const store = () => useDoc.getState()
  const WHOLE = { out: ['p1', 'p2'], back: ['p3'] }

  it.each([
    ['a', 'p1', 'b'],
    ['a', 'b', 'p1'],
    ['p1', 'a', 'b'],
    ['p1', 'b', 'a'],
    ['b', 'a', 'p1'],
    ['b', 'p1', 'a'],
  ])('the home, a shape that the loop passes and the end are carried to another layer one by one, and the loop is the same after each: %s, %s, %s', (...order) => {
    const [loop] = homeLoopsOf(store().doc)
    for (const moved of order) {
      store().moveNodesToLayer([moved], 'l_upper')
      expect(homeLoopsOf(store().doc)).toEqual([loop])
      expectSettled(serializeDocument(store().doc))
    }
  })

  it('a shape that goes to another layer and back inside one gesture leaves the file of the start', () => {
    const start = serializeDocument(store().doc)
    const ground = store().doc.layers[0].id
    store().begin()
    store().moveNodesToLayer(['p1'], 'l_upper')
    expect(lists(store().doc)).toEqual(WHOLE)
    store().moveNodesToLayer(['p1'], ground)
    store().commit()
    expect(serializeDocument(store().doc)).toBe(start)
  })

  it('removing the layer of a shape that the loop passes takes the shape out of the loop as deleting it does, and one Undo brings both back', () => {
    store().moveNodesToLayer(['p1'], 'l_upper')
    const before = serializeDocument(store().doc)
    store().removeLayer('l_upper')
    expect(lists(store().doc)).toEqual({ out: ['p2'], back: ['p3'] })
    expectSettled(serializeDocument(store().doc))
    store().undo()
    expect(serializeDocument(store().doc)).toBe(before)
    expect(lists(store().doc)).toEqual(WHOLE)
  })

  it('two layers are merged: the lists stay', () => {
    store().moveNodesToLayer(['p1', 'b'], 'l_upper')
    expect(store().mergeLayers([store().doc.layers[0].id, 'l_upper'])).not.toBeNull()
    expect(store().doc.layers).toHaveLength(1)
    expect(lists(store().doc)).toEqual(WHOLE)
    expectSettled(serializeDocument(store().doc))
  })
})
