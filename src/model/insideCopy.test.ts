import { produce } from 'immer'
import { describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import { namedTableOf } from '../files/tableTestkit'
import { applyLook } from '../look/palette'
import { loadSample, SAMPLES } from '../samples'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { newSubDiagram, openedDiagrams } from './diagrams'
import { createScenario, DEFAULT_FACTORY_DOC, workKind } from './factory'
import { layInsideCopy } from './insideCopy'
import type { InsideAt, InsideCopied, InsideWays } from './insideCopy'
import { phasesFixture, FIXTURE_PHASES } from './phasesFixture'
import { withManyHomeLoops } from './testing/homeLoops'
import { JPEG, PNG } from './testing/pictures'
import { budget } from './testing/sankeys'
import { applyShapeTheme } from './themes'
import type { ArchDocument, DiagramContent, Explanation, ID, NodeItem, SubDiagram, WorkKind } from './types'
import { FACTORY_LIMITS, LIMITS, parseDocument, serializeDocument } from './validate'

/** A shape on the first layer of a diagram, named by its id unless it says a label. */
function put(content: DiagramContent, id: ID, more: Partial<NodeItem> = {}): NodeItem {
  const at = Object.keys(content.nodes).length * 200
  content.nodes[id] = { ...createNode({ id, layerId: content.layers[0].id, kind: 'box', label: id, x: at, z: 0 }), ...more }
  return content.nodes[id]
}

const join = (content: DiagramContent, id: ID, source: ID, target: ID): void => {
  content.edges[id] = createEdge({ id, source, target })
}

const words = (id: ID, text: string): Explanation => ({ id, blocks: [{ block: 'text', runs: [{ text }] }] })

/** A bakery of three levels: Oven opens g1, and Dough there opens g2. Its ids are those that a street has too. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  put(doc, 'n1', { label: 'Counter' })
  put(doc, 'n2', { label: 'Oven', explodesTo: 'g1' })
  join(doc, 'e1', 'n1', 'n2')
  const oven = newSubDiagram('In the oven', 'g1')
  put(oven, 'n1', { label: 'Dough', explodesTo: 'g2' })
  put(oven, 'n2', { label: 'Heat' })
  join(oven, 'e1', 'n1', 'n2')
  const dough = newSubDiagram('In the dough', 'g2')
  put(dough, 'n1', { label: 'Flour' })
  doc.edges.e1.target.inside = 'n2'
  doc.diagrams = { g1: oven, g2: dough }
  return doc
}

/** A street with a shape Bread that opens nothing, and a shape Milk that opens a diagram of its own under g1. */
function street(): ArchDocument {
  const doc = createDocument('Street')
  put(doc, 'n1', { label: 'Bread' })
  put(doc, 'n2', { label: 'Milk', explodesTo: 'g1' })
  const milk = newSubDiagram('In the dairy', 'g1')
  put(milk, 'n1', { label: 'Churn' })
  doc.diagrams = { g1: milk }
  return doc
}

const BREAD: InsideAt = { diagram: null, shape: 'n1' }

/** New ids in a row, high enough that none of the drawings here has one. */
function inARow(): NonNullable<InsideWays['id']> {
  let next = 50
  return (prefix) => `${prefix}${(next += 1)}`
}

function laid(doc: ArchDocument, original: ArchDocument, ways: InsideWays = {}, at = BREAD): InsideCopied {
  const answer = layInsideCopy(doc, at, original, { id: inARow(), ...ways })
  if (!answer.ok) throw new Error(JSON.stringify(answer))
  return answer
}

const inside = (doc: ArchDocument, id: ID): SubDiagram => doc.diagrams![id]
const labels = (content: DiagramContent): string[] => Object.values(content.nodes).map((node) => node.label)

/** The document as its file is read again, which must find nothing to put right. */
function readBack(doc: ArchDocument): ArchDocument {
  const read = parseDocument(serializeDocument(doc))
  expect(read.warnings).toEqual([])
  return read.doc
}

describe('a drawing laid inside a shape of another', () => {
  it('comes with every level: shapes and connectors keep their ids, each diagram gets a new one, and the shape opens the first', () => {
    const doc = street()
    const answer = laid(doc, bakery())
    expect(answer).toEqual({ ok: true, id: 'g51', inside: [{ from: 'g1', id: 'g52' }, { from: 'g2', id: 'g53' }], shapes: 5, connectors: 2, leftOut: {} })
    expect(doc.nodes.n1.explodesTo).toBe('g51')
    expect(inside(doc, 'g51').name).toBe('Bakery')
    expect(Object.keys(inside(doc, 'g51').nodes)).toEqual(['n1', 'n2'])
    expect(inside(doc, 'g51').nodes.n2.explodesTo).toBe('g52')
    expect(inside(doc, 'g52').nodes.n1.explodesTo).toBe('g53')
    expect(labels(inside(doc, 'g53'))).toEqual(['Flour'])
    expect(inside(doc, 'g51').edges.e1.target.inside).toBe('n2')
    expect(labels(inside(doc, 'g1'))).toEqual(['Churn'])
    readBack(doc)
  })

  it('reads the original alone, and shares nothing with it', () => {
    const original = bakery()
    const before = structuredClone(original)
    const doc = street()
    laid(doc, original)
    inside(doc, 'g51').nodes.n1.position.x = 999
    inside(doc, 'g51').layers[0].name = 'Shop floor'
    inside(doc, 'g52').edges.e1.source.side = 'n'
    expect(original).toEqual(before)
  })

  it('stands three times in one document, each copy with diagrams of its own, and a picture two levels down is one file', () => {
    const original = bakery()
    original.files = { f1: photo('Flour') }
    original.diagrams!.g2.nodes.n1 = { ...original.diagrams!.g2.nodes.n1, kind: 'image', file: 'f1' }
    const doc = street()
    doc.files = { f1: photo('Milk') }
    const shapes = ['s1', 's2', 's3']
    for (const id of shapes) put(doc, id)
    const id = inARow()
    const copies = shapes.map((shape) => laid(doc, original, { id }, { diagram: null, shape }))
    expect(copies.map((copy) => [copy.shapes, copy.connectors, copy.inside.length])).toEqual([[5, 2, 2], [5, 2, 2], [5, 2, 2]])
    expect(Object.keys(doc.diagrams!)).toHaveLength(1 + 9)
    expect(Object.values(doc.files).map((file) => file.name)).toEqual(['Milk.png', 'Flour.png'])
    for (const copy of copies) expect(inside(doc, copy.inside[1].id).nodes.n1.file).toBe('f2')
    readBack(doc)
  })

  it('is called as it is told, and as the original where it is told nothing', () => {
    const doc = street()
    expect(inside(doc, laid(doc, bakery(), { name: '  The corner bakery ' }).id).name).toBe('The corner bakery')
    const long = createDocument('b'.repeat(LIMITS.name + 40))
    expect(inside(doc, laid(doc, long, { id: undefined }, { diagram: 'g1', shape: 'n1' }).id).name).toHaveLength(LIMITS.name)
  })

  it('keeps its name as a file keeps one: on one line, with no control character, so that its file reads back with nothing to say', () => {
    const escape = String.fromCharCode(27)
    const doc = street()
    const { id } = laid(doc, bakery(), { name: `  ${escape}[2JOur\nbakery${String.fromCharCode(7)} ` })
    expect(doc.diagrams?.[id].name).toBe('[2JOur bakery')
    const { doc: read, warnings } = parseDocument(serializeDocument(doc))
    expect(warnings).toEqual([])
    expect(read.diagrams?.[id].name).toBe('[2JOur bakery')
  })

  it('goes into a shape of a diagram further in, of the diagram on the stage and of one under it', () => {
    const further = street()
    laid(further, bakery(), {}, { diagram: 'g1', shape: 'n1' })
    expect(inside(further, 'g1').nodes.n1.explodesTo).toBe('g51')

    const closed = street()
    const milk = inside(closed, 'g1')
    const { layers, groundLayerId, nodes, edges, views } = closed
    const open: ArchDocument = { ...closed, ...milk, id: closed.id, name: closed.name, openDiagramId: 'g1', trail: [{ diagramId: null, viaNodeId: 'n2', layers, groundLayerId, nodes, edges, views }] }
    const id = inARow()
    laid(open, bakery(), { id }, { diagram: 'g1', shape: 'n1' })
    expect(open.nodes.n1.explodesTo).toBe('g51')
    laid(open, bakery(), { id })
    expect(open.trail![0].nodes.n1.explodesTo).toBe('g54')
  })

  it('goes into a draft of a document that is never changed in place, from an original that is frozen', () => {
    const doc = street()
    const original = produce(bakery(), (draft) => {
      draft.name = 'The bakery'
    })
    const next = produce(doc, (draft) => {
      laid(draft as ArchDocument, original, { replace: true }, { diagram: null, shape: 'n2' })
    })
    expect(doc.nodes.n2.explodesTo).toBe('g1')
    expect(inside(next, next.nodes.n2.explodesTo!).name).toBe('The bakery')
    readBack(next)
  })

  it('is taken from the whole original, whichever of its diagrams is open', () => {
    const shut = bakery()
    const oven = shut.diagrams!.g1
    const { layers, groundLayerId, nodes, edges, views } = shut
    const open: ArchDocument = { ...shut, ...oven, id: shut.id, name: shut.name, openDiagramId: 'g1', trail: [{ diagramId: null, viaNodeId: 'n2', layers, groundLayerId, nodes, edges, views }] }
    const doc = street()
    laid(doc, open)
    expect(labels(inside(doc, 'g51'))).toEqual(['Counter', 'Oven'])
  })

  it('has each diagram once: where two shapes open one, where one opens itself further in, and none that no shape opens', () => {
    const original = bakery()
    put(original, 'n3', { label: 'Second oven', explodesTo: 'g1' })
    original.diagrams!.g2.nodes.n1.explodesTo = 'g1'
    original.diagrams!.g9 = newSubDiagram('Left behind', 'g9')
    const doc = street()
    const answer = laid(doc, original)
    expect(answer.inside).toEqual([{ from: 'g1', id: 'g52' }, { from: 'g2', id: 'g53' }])
    expect(inside(doc, 'g51').nodes.n3.explodesTo).toBe('g52')
    expect(inside(doc, 'g53').nodes.n1.explodesTo).toBe('g52')
    readBack(doc)
  })

  it('may be the very drawing that it goes into', () => {
    const doc = street()
    laid(doc, doc)
    expect(labels(inside(doc, 'g51'))).toEqual(['Bread', 'Milk'])
    expect(inside(doc, 'g51').nodes.n1.explodesTo).toBeUndefined()
    readBack(doc)
  })

  it('keeps its loops, its Sankeys, its groups, its layers and its saved views', () => {
    const original = withManyHomeLoops(budget(), 3)
    original.layers.push(createLayer('Upstairs', 1, 'l_up'))
    original.views = [{ id: 'v1', name: 'From above', pose: { projection: 'perspective', position: [0, 9, 9], target: [0, 0, 0], zoom: 1 } as never, start: true }]
    put(original, 'a', { groupId: 'u1' })
    put(original, 'b', { groupId: 'u1' })
    const read = parseDocument(serializeDocument(original)).doc
    const doc = street()
    const copy = inside(doc, laid(doc, read).id)
    expect(copy).toEqual({ id: 'g51', name: 'Budget', layers: read.layers, groundLayerId: read.groundLayerId, nodes: read.nodes, edges: read.edges, loops: read.loops, sankeys: read.sankeys, views: read.views })
    readBack(doc)
  })
})

/** A picture of a name: its bytes are the name's. */
function photo(name: string) {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(name)])
  return entry(`${name}.png`, factsOf(bytes), { data: dataUrl('image/png', bytes) })
}

describe('what a copy of a drawing brings with it', () => {
  it('shares an explanation that says the same words here, and brings one that says others under a new id', () => {
    const original = bakery()
    original.explanations = { x1: words('x1', 'Open at six.'), x2: words('x2', 'Bake twice.'), x51: words('x51', 'Rests an hour.'), x9: words('x9', 'Shown by nothing.') }
    original.nodes.n1.explainedBy = 'x1'
    original.edges.e1.explainedBy = 'x2'
    original.diagrams!.g1.nodes.n1.explainedBy = 'x2'
    original.diagrams!.g2.nodes.n1.explainedBy = 'x51'
    const doc = street()
    doc.explanations = { x1: words('x1', 'Open at six.'), x2: words('x2', 'Milk is cold.') }
    doc.nodes.n2.explainedBy = 'x1'
    inside(doc, 'g1').nodes.n1.explainedBy = 'x2'
    laid(doc, original)
    // x51 is an id of the original: a new one steps over it.
    expect(doc.explanations).toEqual({ x1: words('x1', 'Open at six.'), x2: words('x2', 'Milk is cold.'), x52: words('x52', 'Bake twice.'), x51: words('x51', 'Rests an hour.') })
    expect(inside(doc, 'g53').nodes.n1.explainedBy).toBe('x1')
    expect(inside(doc, 'g53').edges.e1.explainedBy).toBe('x52')
    expect(inside(doc, 'g54').nodes.n1.explainedBy).toBe('x52')
    expect(inside(doc, 'g55').nodes.n1.explainedBy).toBe('x51')
    readBack(doc)
  })

  it('finds its files here by their bytes: the file that a shape shows and the picture that one wears, on every level', () => {
    const original = bakery()
    original.files = { f1: photo('Wheat'), f2: photo('Rye') }
    const { g1, g2 } = original.diagrams!
    g1.nodes.n2.style = { ...g1.nodes.n2.style, picture: 'f1', pictureTile: 40 }
    g2.nodes.n1 = { ...g2.nodes.n1, kind: 'image', file: 'f2' }
    const doc = street()
    doc.files = { f1: photo('Milk'), f2: photo('Wheat') }
    put(doc, 'n3', { kind: 'image', file: 'f1' })
    const answer = laid(doc, original)
    expect(inside(doc, 'g52').nodes.n2.style).toMatchObject({ picture: 'f2', pictureTile: 40 })
    expect(inside(doc, 'g53').nodes.n1.file).toBe('f3')
    expect(doc.files.f3.name).toBe('Rye.png')
    expect('filesLeft' in answer).toBe(false)
    readBack(doc)
  })

  it('has entries of its own for its files, and never copies their text', () => {
    const original = bakery()
    original.files = { f1: photo('W'.repeat(50_000)) }
    original.diagrams!.g1.nodes.n2.style = { ...original.diagrams!.g1.nodes.n2.style, picture: 'f1' }
    const copied = vi.spyOn(globalThis, 'structuredClone')
    const doc = street()
    laid(doc, original)
    const longest = Math.max(...copied.mock.calls.map(([value]) => JSON.stringify(value)?.length ?? 0))
    copied.mockRestore()
    const [landed] = Object.values(doc.files!)
    expect(longest).toBeLessThan(50_000)
    expect(landed).toStrictEqual(original.files.f1)
    expect(landed).not.toBe(original.files.f1)
  })

  it('comes without the files that find no room, says how many, and a shape that stood by a 3D model stands as a plain one', () => {
    const form = new Uint8Array(32 + 18 * 12).fill(7)
    const facts = factsOf(form)
    const original = bakery()
    original.files = { f1: entry('mill.stl.solid', facts, { data: dataUrl(facts.type, form), solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } }), f2: photo('Rye') }
    const { n1 } = original.diagrams!.g1.nodes
    original.diagrams!.g1.nodes.n1 = { ...n1, kind: 'art', file: 'f1' }
    original.nodes.n1 = { ...original.nodes.n1, kind: 'image', file: 'f2' }
    const doc = street()
    laid(doc, original)
    expect(inside(doc, 'g52').nodes.n1).toMatchObject({ kind: 'art', file: 'f2' })

    const full: ArchDocument = { ...street(), ...namedTableOf(FILE_LIMITS.entries) }
    expect(laid(full, original).filesLeft).toBe(2)
    expect(inside(full, 'g52').nodes.n1).toMatchObject({ kind: 'roundedBox', label: 'Dough', explodesTo: 'g53' })
    expect(inside(full, 'g52').nodes.n1.file).toBeUndefined()
    expect(inside(full, 'g51').nodes.n1.file).toBeUndefined()
  })

  it('leaves out the embedded pictures that the pictures of the document leave no room, each in its place, and says how many', () => {
    const large = (characters: number): string => `${PNG}${'A'.repeat(characters - PNG.length)}`
    const original = bakery()
    original.explanations = { x7: { id: 'x7', blocks: [{ block: 'picture', src: large(900), alt: 'A loaf' }, { block: 'picture', src: JPEG, alt: 'A crumb' }] } }
    original.nodes.n1.explainedBy = 'x7'
    put(original.diagrams!.g2, 'n2', { kind: 'note', label: 'Seen', labelAs: 'markdown', pictures: [large(500), JPEG] })
    const doc = street()
    const taken = LIMITS.explanationPictures - 400
    doc.explanations = { x1: { id: 'x1', blocks: [{ block: 'picture', src: large(taken), alt: 'A cow' }] } }
    doc.nodes.n2.explainedBy = 'x1'
    const answer = laid(doc, original)
    expect(answer.picturesLeft).toBe(2)
    expect(doc.explanations!.x7.blocks).toEqual([{ block: 'picture', alt: 'A loaf' }, { block: 'picture', src: JPEG, alt: 'A crumb' }])
    expect(inside(doc, 'g53').nodes.n2.pictures).toEqual(['', JPEG])
    expect(original.explanations.x7.blocks[0]).toHaveProperty('src')
  })

  describe('its own kinds of work', () => {
    const kind = (id: string, name: string): WorkKind => ({ id, name, color: '#ff8800', glyph: 'file' })
    const factory = (...kinds: WorkKind[]) => ({ ...structuredClone(DEFAULT_FACTORY_DOC), kinds })
    function baking(...kinds: WorkKind[]): ArchDocument {
      const original = bakery()
      original.factory = factory(...kinds)
      original.diagrams!.g1.nodes.n1.factory = { makes: kinds[0].id, workers: 3 }
      original.diagrams!.g1.edges.e1.factory = { carries: kinds[0].id, only: kinds[0].id }
      return original
    }
    const says = (doc: ArchDocument) => [inside(doc, 'g52').nodes.n1.factory, inside(doc, 'g52').edges.e1.factory]

    it('come where something names them, into a document that had none', () => {
      const doc = street()
      laid(doc, baking(kind('loaf', 'loaf'), kind('crumb', 'crumb')))
      expect(doc.factory).toEqual(factory(kind('loaf', 'loaf')))
      expect(says(doc)).toEqual([{ makes: 'loaf', workers: 3 }, { carries: 'loaf', only: 'loaf' }])
      readBack(doc)
    })

    it('are the kinds of this document where one has the same name', () => {
      const doc = street()
      doc.factory = factory(kind('k1', 'Loaf'))
      laid(doc, baking(kind('loaf', 'loaf')))
      expect(doc.factory.kinds).toEqual([kind('k1', 'Loaf')])
      expect(says(doc)).toEqual([{ makes: 'k1', workers: 3 }, { carries: 'k1', only: 'k1' }])
    })

    it('come under a new id where theirs is taken, and never change what a kind of this document is called', () => {
      const doc = street()
      doc.factory = factory(kind('loaf', 'milk crate'))
      laid(doc, baking(kind('loaf', 'loaf')))
      expect(doc.factory.kinds).toEqual([kind('loaf', 'milk crate'), kind('kind1', 'loaf')])
      expect(says(doc)[0]).toMatchObject({ makes: 'kind1' })

      const plain = street()
      const task = workKind(plain, 'task').name
      laid(plain, baking(kind('task', 'loaf')))
      expect(workKind(plain, 'task').name).toBe(task)
      expect(workKind(plain, inside(plain, 'g52').nodes.n1.factory!.makes!).name).toBe('loaf')
    })
  })

  it('wears the shape theme and the look of this drawing, on every level', () => {
    const original = createDocument('Bakery')
    original.nodes.n1 = { ...createNode({ id: 'n1', layerId: original.layers[0].id, concept: 'service', theme: original.settings.shapeTheme }), explodesTo: 'g1' }
    const oven = newSubDiagram('In the oven', 'g1')
    oven.nodes.n1 = createNode({ id: 'n1', layerId: oven.layers[0].id, concept: 'service', theme: original.settings.shapeTheme })
    original.diagrams = { g1: oven }
    const other = original.settings.shapeTheme === 'classic' ? 'isometric' : 'classic'
    const turned = applyShapeTheme(original, other)
    const doc = applyShapeTheme(street(), other)
    expect(doc.settings.shapeTheme).toBe(other)
    laid(doc, original)
    for (const [copy, whole] of [[inside(doc, 'g51'), turned], [inside(doc, 'g52'), turned.diagrams!.g1]] as const) {
      expect(copy.nodes.n1).toMatchObject({ kind: whole.nodes.n1.kind, size: whole.nodes.n1.size, style: whole.nodes.n1.style })
    }

    const plain = bakery()
    Object.assign(plain.diagrams!.g2.nodes.n1.style, { fill: '#ffffff', stroke: '#333333', textColor: '#111111' })
    plain.edges.e1.style.color = '#333333'
    const inNeon = (doc: ArchDocument): ArchDocument => {
      const { doc: drawn } = applyLook(doc, 'neon')
      return { ...drawn, settings: { ...drawn.settings, palette: 'neon' } }
    }
    const whole = inNeon(plain)
    const neon = inNeon(street())
    laid(neon, plain)
    expect(whole.diagrams!.g2.nodes.n1.style).not.toEqual(plain.diagrams!.g2.nodes.n1.style)
    expect(inside(neon, 'g53').nodes.n1.style).toEqual(whole.diagrams!.g2.nodes.n1.style)
    expect(inside(neon, 'g51').edges.e1.style).toEqual(whole.edges.e1.style)
  })

  it('counts what stays behind: stories, decisions, movies, kept runs, the cover and today, and names nothing that there was none of', () => {
    const original = bakery()
    original.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), scenarios: [createScenario({ name: 'Morning' }), createScenario({ name: 'Evening' })], movies: [{ id: 'm1' }] as never, kept: [{ id: 'k1' }] as never, today: {} as never }
    original.decisions = { given: 4, records: [{ id: 'd4' }] as never }
    original.cover = { for: 'The street' }
    const doc = street()
    expect(laid(doc, original).leftOut).toEqual({ stories: 2, decisions: 1, movies: 1, runs: 1, cover: 1, today: 1 })
    expect(doc.factory).toBeUndefined()
    expect(doc.decisions).toBeUndefined()
    expect(doc.cover).toBeUndefined()
  })
})

describe('a copy of a drawing that has phases', () => {
  const { today, pilot, scale } = FIXTURE_PHASES
  const planned = (...names: string[]): ArchDocument => ({ ...street(), phases: names.map((name, at) => ({ id: `p${at + 1}`, name })) })

  it('keeps its marks where this drawing has each phase that they name, by its name and in their order', () => {
    const doc = planned('Before', 'Pilot', 'Rest', 'scale')
    const answer = laid(doc, phasesFixture())
    const { nodes } = inside(doc, answer.id)
    expect('phase' in answer).toBe(false)
    expect(nodes.n_reviewer_agent.phase).toBe('p2')
    expect(nodes.n_manual_deploy.until).toBe('p4')
    expect(answer.leftOut).toMatchObject({ stories: 3, phaseChanges: 1 })
    readBack(doc)
  })

  it('carries a change of shape and a change of place from a later phase on to the phase of that name', () => {
    const original = phasesFixture()
    original.nodes.n_review.later = [{ from: pilot, concept: 'database' }, { from: scale, position: { x: 10, z: 20 } }]
    const doc = planned('Today', 'Pilot', 'Scale')
    expect(inside(doc, laid(doc, original).id).nodes.n_review.later).toEqual([{ from: 'p2', concept: 'database' }, { from: 'p3', position: { x: 10, z: 20 } }])
    readBack(doc)
  })

  it.each([
    ['has no phases', []],
    ['lacks one of them', ['Today', 'Pilot']],
    ['has them in another order', ['Today', 'Scale', 'Pilot']],
    ['begins with one of them', ['Pilot', 'Scale']],
  ])('is the original as of its first phase where this drawing %s, and the answer says which', (_, names) => {
    const doc = planned(...names)
    const answer = laid(doc, phasesFixture())
    expect(answer.phase).toEqual({ id: today, name: 'Today' })
    const { nodes, edges } = inside(doc, answer.id)
    expect(Object.keys(nodes)).toContain('n_manual_deploy')
    expect(Object.keys(nodes)).not.toContain('n_reviewer_agent')
    expect(answer.inside).toEqual([])
    for (const item of [...Object.values(nodes), ...Object.values(edges)]) expect(item).not.toMatchObject({ phase: expect.anything() })
    for (const item of [...Object.values(nodes), ...Object.values(edges)]) expect(item).not.toMatchObject({ until: expect.anything() })
    readBack(doc)
  })

  it('is the original as of the phase that is asked for, by id or by name, with the numbers of that phase', () => {
    for (const phase of [scale, 'scale']) {
      const doc = planned('Today', 'Pilot', 'Scale')
      const answer = laid(doc, phasesFixture(), { phase })
      expect(answer.phase).toEqual({ id: scale, name: 'Scale' })
      const { nodes } = inside(doc, answer.id)
      expect(Object.keys(nodes)).not.toContain('n_manual_deploy')
      expect(nodes.n_review.factory?.workers).toBe(6)
      expect(answer.leftOut.phaseChanges).toBeUndefined()
      expect(answer.inside).toHaveLength(1)
      readBack(doc)
    }
  })

  it('says nothing of phases where it is as of one, though this drawing has phases under the very same ids', () => {
    const original = bakery()
    original.phases = [{ id: 'p1', name: 'Now' }, { id: 'p2', name: 'Next' }, { id: 'p3', name: 'Then' }]
    original.nodes.n1.until = 'p3'
    original.nodes.n2.phase = 'p2'
    const doc = planned('Today', 'Pilot', 'Scale')
    const { nodes } = inside(doc, laid(doc, original, { phase: 'Next' }).id)
    expect(Object.keys(nodes)).toEqual(['n1', 'n2'])
    expect(nodes.n1).not.toHaveProperty('until')
    expect(nodes.n2).not.toHaveProperty('phase')
  })

  it('is as of the first phase where the phases change numbers alone', () => {
    const original = bakery()
    original.phases = [{ id: 'p1', name: 'Now', changes: [{ target: { node: 'n1' }, set: { workers: 4 } }] }, { id: 'p2', name: 'Next' }]
    const doc = street()
    expect(laid(doc, original).phase).toEqual({ id: 'p1', name: 'Now' })
    expect(inside(doc, 'g51').nodes.n1.factory).toEqual({ workers: 4 })
  })

  it('lets go of what named a shape that is not there as of the phase: a loop, a group of one, and the way in of a connector', () => {
    const original = bakery()
    original.phases = [{ id: 'p1', name: 'Now' }, { id: 'p2', name: 'Next' }]
    put(original, 'n3', { groupId: 'u1' })
    put(original, 'n4', { groupId: 'u1', phase: 'p2' })
    original.loops = { h1: { id: 'h1', home: 'n1', end: 'n4', color: '#41e0ff' }, h2: { id: 'h2', home: 'n1', end: 'n2', color: '#41e0ff', out: ['n4', 'n3'] } }
    original.diagrams!.g1.nodes.n2.phase = 'p2'
    const doc = street()
    const copy = inside(doc, laid(doc, original).id)
    expect(copy.loops).toEqual({ h2: { id: 'h2', home: 'n1', end: 'n2', color: '#41e0ff', out: ['n3'] } })
    expect(copy.nodes.n3.groupId).toBeUndefined()
    expect(copy.edges.e1.target).not.toHaveProperty('inside')
    readBack(doc)
  })
})

describe('what is refused, with the document as it was', () => {
  /** The answer of a copy that is refused: the document must be as it was, to the letter. */
  function refused(doc: ArchDocument, original: ArchDocument, ways: InsideWays = {}, at = BREAD) {
    const before = structuredClone(doc)
    const answer = layInsideCopy(doc, at, original, ways)
    expect(answer.ok).toBe(false)
    expect(doc).toEqual(before)
    return answer
  }

  it('a shape that is not there, a diagram that is not there, and a name that every object has', () => {
    for (const at of [{ diagram: null, shape: 'n9' }, { diagram: 'g9', shape: 'n1' }, { diagram: null, shape: 'constructor' }, { diagram: 'toString', shape: 'n1' }]) {
      expect(refused(street(), bakery(), {}, at)).toEqual({ ok: false, why: 'noShape' })
    }
  })

  it('a phase that the original has not: the sentence names those it has', () => {
    expect(refused(street(), phasesFixture(), { phase: 'Later' })).toEqual({ ok: false, why: 'noPhase', say: 'No phase “Later”. The phases are “Today”, “Pilot”, “Scale”.' })
  })

  it('a phase that the original has not, said on one line, with no control character and no longer than the name of a phase', () => {
    const escape = String.fromCharCode(27)
    const refused = (phase: string): string => {
      const answer = layInsideCopy(street(), { diagram: null, shape: 'n1' }, bakery(), { phase })
      return !answer.ok && answer.why === 'noPhase' ? answer.say : ''
    }
    expect(refused(`${escape}[2JLa\nter`)).toBe('No phase “[2JLa ter”. This drawing has no phases.')
    expect(refused('m'.repeat(100_000)).length).toBeLessThan(LIMITS.phaseName + 60)
  })

  it('a shape whose diagram holds shapes, until it is told to replace it', () => {
    const doc = street()
    const MILK: InsideAt = { diagram: null, shape: 'n2' }
    expect(refused(doc, bakery(), {}, MILK)).toEqual({ ok: false, why: 'holds', diagram: 'g1', name: 'In the dairy', shapes: 1 })
    expect(laid(doc, bakery(), { replace: true }, MILK).freed).toEqual(['g1'])
    expect(doc.nodes.n2.explodesTo).toBe('g51')

    const empty = street()
    empty.diagrams!.g1.nodes = {}
    expect(laid(empty, bakery(), {}, MILK).freed).toEqual(['g1'])

    const shared = street()
    shared.nodes.n1.explodesTo = 'g1'
    expect('freed' in laid(shared, bakery(), { replace: true }, MILK)).toBe(false)
    expect(openedDiagrams(shared)).toContain('g1')
  })

  const many = <T>(count: number, make: (at: number) => [string, T]): Record<string, T> => Object.fromEntries(Array.from({ length: count }, (_, at) => make(at)))
  const one = put(createDocument('One'), 'n1')
  const line = createEdge({ id: 'e1', source: 'n1', target: 'n1' })
  /** A document of one shape with a diagram inside that holds so much of a thing beside it. */
  const holding = (more: Partial<SubDiagram>, rest: Partial<ArchDocument> = {}): ArchDocument => {
    const doc = street()
    Object.assign(doc.diagrams!.g1, more)
    return Object.assign(doc, rest)
  }
  const explained = (count: number): Partial<ArchDocument> => ({ explanations: many(count, (at) => [`y${at}`, words(`y${at}`, 'Kept.')]) })
  const own = (count: number): ArchDocument['factory'] => ({ ...structuredClone(DEFAULT_FACTORY_DOC), kinds: Array.from({ length: count }, (_, at) => ({ id: `own${at}`, name: `own ${at}`, color: '#ff8800', glyph: 'file' })) })
  function explainedBakery(): ArchDocument {
    const original = bakery()
    original.explanations = { x1: words('x1', 'Open at six.') }
    original.nodes.n1.explainedBy = 'x1'
    original.factory = { ...own(0)!, kinds: [{ id: 'loaf', name: 'loaf', color: '#ff8800', glyph: 'file' }] }
    original.nodes.n1.factory = { makes: 'loaf' }
    return withManyHomeLoops(original, 1)
  }

  it.each([
    ['shapes', LIMITS.nodes, 7, (most: number) => holding({ nodes: many(most - 2, (at) => [`m${at}`, { ...one, id: `m${at}` }]) })],
    ['connectors', LIMITS.edges, 2, (most: number) => holding({ edges: many(most, (at) => [`m${at}`, { ...line, id: `m${at}` }]) })],
    ['diagrams inside shapes', LIMITS.diagrams, 3, (most: number) => holding({}, { diagrams: many(most, (at) => [`g${at}`, newSubDiagram(`g${at}`, `g${at}`)]) })],
    ['explanations', LIMITS.explanations, 1, (most: number) => holding({}, explained(most))],
    ['kinds of work of its own', FACTORY_LIMITS.kinds, 1, (most: number) => holding({}, { factory: own(most) })],
  ])('more %s than a document keeps: the sentence says how many there would be, and as many as it keeps are laid', (of, limit, comes, full) => {
    const answer = refused(full(limit), explainedBakery())
    const say = `that would make ${(limit + comes).toLocaleString('en')} ${of} in the document, and a document keeps ${limit.toLocaleString('en')} at the most.`
    expect(answer).toEqual({ ok: false, why: 'tooMany', of, would: limit + comes, limit, say })
    expect(layInsideCopy(full(limit - comes), BREAD, explainedBakery()).ok).toBe(true)
  })

  it('more loops, Sankeys or characters of artwork than a document keeps', () => {
    const looped = withManyHomeLoops(createDocument('Loops'), LIMITS.loops)
    const doc = street()
    for (let at = 0; at < LIMITS.loopsInAll / LIMITS.loops; at++) laid(doc, looped, { id: undefined }, { diagram: null, shape: put(doc, `s${at}`).id })
    expect(refused(doc, looped)).toMatchObject({ why: 'tooMany', of: 'loops', would: LIMITS.loopsInAll + LIMITS.loops })

    const sankeys = budget()
    const banded = holding({}, { sankeys: many(2_000, (at) => [`k${at}`, { ...sankeys.sankeys!.sk1, id: `k${at}` }]) })
    expect(refused(banded, sankeys)).toMatchObject({ why: 'tooMany', of: 'Sankeys', would: 2_001 })

    const drawn = bakery()
    const text = 'a'.repeat(LIMITS.artwork)
    drawn.nodes.n1.artSvg = text
    const painted = holding({ nodes: many(Math.floor(LIMITS.text / LIMITS.artwork), (at) => [`m${at}`, { ...one, id: `m${at}`, artSvg: text }]) })
    expect(refused(painted, drawn)).toMatchObject({ why: 'tooMany', of: 'characters of artwork' })
  })

  it('counts a drawing that is replaced as gone, unless another shape opens it', () => {
    const full = (): ArchDocument => holding({ nodes: many(LIMITS.nodes - 10, (at) => [`m${at}`, { ...one, id: `m${at}` }]) })
    const original = holding({ nodes: many(100, (at) => [`m${at}`, { ...one, id: `m${at}` }]) })
    const MILK: InsideAt = { diagram: null, shape: 'n2' }
    expect(layInsideCopy(full(), MILK, original, { replace: true }).ok).toBe(true)
    const shared = full()
    shared.nodes.n1.explodesTo = 'g1'
    expect(refused(shared, original, { replace: true }, MILK)).toMatchObject({ why: 'tooMany', of: 'shapes' })
  })
})

describe('a drawing of any size and form', () => {
  it('comes with a thousand diagrams, each inside the one before', () => {
    const original = createDocument('Chain')
    put(original, 'n1', { explodesTo: 'g1' })
    original.diagrams = {}
    for (let at = 1; at < LIMITS.diagrams; at++) {
      const link = newSubDiagram(`Link ${at}`, `g${at}`)
      put(link, 'n1', at + 1 < LIMITS.diagrams ? { explodesTo: `g${at + 1}` } : {})
      original.diagrams[link.id] = link
    }
    const doc = createDocument('Holder')
    put(doc, 'n1')
    const answer = laid(doc, original)
    expect(answer.inside).toHaveLength(LIMITS.diagrams - 1)
    let depth = 0
    for (let id = doc.nodes.n1.explodesTo; id; id = inside(doc, id).nodes.n1.explodesTo) depth += 1
    expect(depth).toBe(LIMITS.diagrams)
  })

  it('comes with as many shapes as a document may have beside its holder', () => {
    const original = createDocument('Large')
    original.nodes = Object.fromEntries(Array.from({ length: LIMITS.nodes - 1 }, (_, at) => [`n${at}`, { ...put(createDocument(), 'n'), id: `n${at}` }]))
    const doc = createDocument('Holder')
    put(doc, 'n1')
    expect(laid(doc, original).shapes).toBe(LIMITS.nodes - 1)
  })

  it.each(SAMPLES.map(({ id }) => id))('the example %s goes in whole, and its file is read back with nothing to put right', (id) => {
    const original = parseDocument(serializeDocument(loadSample(id)!)).doc
    const doc = street()
    doc.settings = structuredClone(original.settings)
    delete doc.settings.backgroundPicture
    delete doc.settings.backgroundPictureTile
    doc.phases = structuredClone(original.phases)?.map(({ id: phase, name }) => ({ id: phase, name }))
    if (!doc.phases) delete doc.phases
    const answer = laid(doc, original)
    const read = readBack(doc)
    expect(inside(read, answer.id).edges).toEqual(original.edges)
    expect(Object.keys(inside(read, answer.id).nodes)).toEqual(Object.keys(original.nodes))
  })
})
