// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { duplicateOf } from '../docTabs/duplicate'
import { entry, factsOf } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { loadSample, SAMPLES } from '../samples'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram, subDiagramsOf } from '../model/diagrams'
import { PICTURE_GONE } from '../model/noteDocPictures'
import { PNG } from '../model/testing/pictures'
import type { ArchDocument, DiagramContent, Explanation, ID, NodeItem } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { copySelection, pasteFromMenu, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * What a pasted shape opens, on every level: its own diagram with its own pictures, whatever has their ids in the
 * drawing it lands in, and the diagram that is there where it is the same one.
 */

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const png = (name: string, ...more: number[]): DocFile => entry(name, factsOf(new Uint8Array([...PNG_HEAD, ...more])))
const rye = png('rye.png', 1)
const churn = png('churn.png', 2)
const glaze = png('glaze.png', 3)

/** A shape on the first layer of a diagram, named by its id unless it says a label. */
function put(content: DiagramContent, id: ID, more: Partial<NodeItem> = {}): NodeItem {
  const at = Object.keys(content.nodes).length * 200
  content.nodes[id] = { ...createNode({ id, layerId: content.layers[0].id, kind: 'box', label: id, x: at, z: 0 }), ...more }
  return content.nodes[id]
}

const words = (id: ID, text: string): Explanation => ({ id, blocks: [{ block: 'text', runs: [{ text }] }] })

/** A bakery of three levels: Oven opens g1, and Dough there opens g2, in which a picture shape shows f1 and a box wears f2. */
function bakery(files: FileTable = { f1: rye, f2: glaze }): ArchDocument {
  const drawing = createDocument('Bakery')
  put(drawing, 'n1', { label: 'Oven', explodesTo: 'g1' })
  const oven = newSubDiagram('In the oven', 'g1')
  put(oven, 'n1', { label: 'Dough', explodesTo: 'g2' })
  put(oven, 'n2', { label: 'Heat' })
  const dough = newSubDiagram('In the dough', 'g2')
  put(dough, 'n1', { label: 'Loaf', kind: 'image', file: 'f1' })
  const tray = put(dough, 'n2', { label: 'Tray' })
  tray.style = { ...tray.style, picture: 'f2', pictureTile: 60 }
  drawing.diagrams = { g1: oven, g2: dough }
  drawing.files = files
  return drawing
}

/** A dairy whose shape Churn opens a diagram of its own under g1. Its f1 is another picture, and it shows it. */
function dairy(): ArchDocument {
  const drawing = createDocument('Dairy')
  put(drawing, 'n1', { label: 'Churn', explodesTo: 'g1' })
  const inside = newSubDiagram('In the churn', 'g1')
  put(inside, 'n1', { label: 'Milk', kind: 'image', file: 'f1' })
  drawing.diagrams = { g1: inside }
  drawing.files = { f1: churn }
  return drawing
}

/** A copy of a drawing as Duplicate tab makes it, with an id of its own, changed. */
function twin(source: ArchDocument, change: (twin: ArchDocument) => void = () => undefined): ArchDocument {
  const made = structuredClone(duplicateOf(source, []))
  change(made)
  return made
}

/** Copies the shape n1 of a drawing, and answers the text of the clipboard. */
function copied(source: ArchDocument): string {
  resetApp(source)
  select(['n1'])
  return copySelection()!
}

/** Opens another drawing in the page as a person does: the copy that the page holds stays. */
function open(landing: ArchDocument): void {
  useDoc.getState().setDocument(landing)
  useUI.setState({ activeLayerId: landing.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
}

const ROADS: Array<[string, (text: string) => unknown]> = [
  ['the text of the clipboard', (text) => pasteText(text)],
  ['the copy that the page holds', () => pasteFromMenu()],
]

/** The shapes of the main diagram that were not there from the start. */
const pasted = (): NodeItem[] => Object.values(doc().nodes).filter((shape) => shape.id !== 'n1')
const inside = (id: ID | undefined) => subDiagramsOf(doc())[id ?? '']
/** The names of the diagrams that a shape leads into, one level after the other, by the first shape of each that opens one. */
function wayIn(shape: NodeItem): string[] {
  const way: string[] = []
  for (let next = inside(shape.explodesTo); next && way.length < 9; next = inside(Object.values(next.nodes).find((one) => one.explodesTo)?.explodesTo)) way.push(next.name)
  return way
}
const diagramNames = (): string[] => Object.values(subDiagramsOf(doc())).map((diagram) => diagram.name).sort()
const nameOfFile = (id: ID | undefined): string | undefined => doc().files?.[id ?? '']?.name
/** What the reader of a file has to repair when the drawing is saved and read again. */
const repairs = (): string[] => parseDocument(JSON.parse(serializeDocument(doc()))).warnings
const CAME = ['1 shape brought the diagram inside it along.']

describe.each(ROADS)('the pictures of the diagrams inside a copied shape, pasted by %s', (_road, paste) => {
  it('come along from two levels down, each under the id that the drawing gives it', async () => {
    const text = copied(bakery())
    const landing = createDocument('Street')
    landing.files = { f1: churn }
    put(landing, 'n1', { label: 'Milk', kind: 'image', file: 'f1' })
    open(landing)
    await paste(text)
    const { n1: loaf, n2: tray } = inside('g2').nodes
    expect([nameOfFile(loaf.file), nameOfFile(tray.style.picture), tray.style.pictureTile]).toEqual(['rye.png', 'glaze.png', 60])
    expect(nameOfFile(doc().nodes.n1.file)).toBe('churn.png')
    expect(repairs()).toEqual([])
  })

  it('are the entries that the drawing has already where it has the same bytes', async () => {
    const text = copied(bakery())
    const landing = createDocument('Street')
    landing.files = { f7: glaze, f8: rye }
    open(landing)
    await paste(text)
    const { n1: loaf, n2: tray } = inside('g2').nodes
    expect([loaf.file, tray.style.picture, Object.keys(doc().files!)]).toEqual(['f8', 'f7', ['f7', 'f8']])
  })

  it('stand as plain shapes where the card of a file did not come, and no other file is shown', async () => {
    const source = bakery({})
    const text = copied(source)
    open(dairy())
    await paste(text)
    const { n1: loaf, n2: tray } = Object.values(subDiagramsOf(doc())).find((diagram) => diagram.name === 'In the dough')!.nodes
    expect([loaf.file, tray.style.picture]).toEqual([undefined, undefined])
  })
})

describe.each(ROADS)('the diagram that a pasted shape opens, by %s', (_road, paste) => {
  it('is its own where the drawing has another one under its id: it lands under a new id, and the other stays as it was', async () => {
    const text = copied(bakery())
    open(dairy())
    const churnBefore = inside('g1')
    await paste(text)
    expect(wayIn(pasted()[0])).toEqual(['In the oven', 'In the dough'])
    expect(inside('g1')).toEqual(churnBefore)
    expect(wayIn(doc().nodes.n1)).toEqual(['In the churn'])
    expect(toasts()).toEqual(CAME)
    expect(repairs()).toEqual([])
  })

  it('leads to its own on every level where only the id of one further in is taken', async () => {
    const text = copied(bakery())
    const landing = dairy()
    const { g1 } = landing.diagrams!
    landing.diagrams = { g2: { ...g1, id: 'g2' } }
    landing.nodes.n1.explodesTo = 'g2'
    open(landing)
    await paste(text)
    expect(pasted()[0].explodesTo).toBe('g1')
    expect(wayIn(pasted()[0])).toEqual(['In the oven', 'In the dough'])
    expect(wayIn(doc().nodes.n1)).toEqual(['In the churn'])
  })

  it('is the one that is there where that has the same content, on every level: none is added', async () => {
    const source = bakery()
    const text = copied(source)
    open(twin(source))
    await paste(text)
    expect(pasted().map((shape) => shape.explodesTo)).toEqual(['g1'])
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
    expect(toasts()).toEqual([])
  })

  it('is the one that is there where that has the same pictures and the same words under other ids', async () => {
    const source = bakery()
    source.diagrams!.g2.nodes.n1.explainedBy = 'x1'
    source.explanations = { x1: words('x1', 'Baked at noon') }
    const text = copied(source)
    open(
      twin(source, (made) => {
        made.files = { f1: churn, f8: rye, f9: glaze }
        made.explanations = { x7: words('x7', 'Baked at noon') }
        const { n1: loaf, n2: tray } = made.diagrams!.g2.nodes
        Object.assign(loaf, { file: 'f8', explainedBy: 'x7' })
        tray.style.picture = 'f9'
      }),
    )
    await paste(text)
    expect(pasted().map((shape) => shape.explodesTo)).toEqual(['g1'])
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
  })

  it('is its own where the one that is there differs only one level further in', async () => {
    const source = bakery()
    const text = copied(source)
    open(twin(source, (made) => void (made.diagrams!.g2.nodes.n1.label = 'Bun')))
    await paste(text)
    expect(diagramNames()).toEqual(['In the dough', 'In the dough', 'In the oven', 'In the oven'])
    expect(inside(inside(pasted()[0].explodesTo).nodes.n1.explodesTo).nodes.n1.label).toBe('Loaf')
    expect(inside(inside('g1').nodes.n1.explodesTo).nodes.n1.label).toBe('Bun')
  })

  it('is its own where the one that is there shows another picture under the same id', async () => {
    const source = bakery()
    const text = copied(source)
    open(twin(source, (made) => void (made.files = { f1: churn, f2: glaze })))
    await paste(text)
    const dough = inside(inside(pasted()[0].explodesTo).nodes.n1.explodesTo)
    expect(nameOfFile(dough.nodes.n1.file)).toBe('rye.png')
    expect(nameOfFile(inside('g2').nodes.n1.file)).toBe('churn.png')
  })

  it('is its own where the one that is there explains a shape in other words', async () => {
    const source = bakery()
    source.diagrams!.g2.nodes.n1.explainedBy = 'x1'
    source.explanations = { x1: words('x1', 'Baked at noon') }
    const text = copied(source)
    open(twin(source, (made) => void (made.explanations = { x1: words('x1', 'Baked at night') })))
    await paste(text)
    const dough = inside(inside(pasted()[0].explodesTo).nodes.n1.explodesTo)
    expect(doc().explanations?.[dough.nodes.n1.explainedBy!].blocks).toEqual(words('x1', 'Baked at noon').blocks)
    expect(doc().explanations?.[inside('g2').nodes.n1.explainedBy!].blocks).toEqual(words('x1', 'Baked at night').blocks)
  })

  it('is compared with no more writings of an explanation where many shapes show it', async () => {
    const source = bakery()
    for (let at = 0; at < 300; at++) put(source.diagrams!.g2, `s${at}`, { explainedBy: 'x1' })
    source.explanations = { x1: words('x1', 'Baked at noon') }
    const copies = vi.spyOn(globalThis, 'structuredClone')
    const text = copied(source)
    expect(copies.mock.calls.filter(([value]) => (value as Partial<Explanation> | undefined)?.blocks !== undefined)).toHaveLength(1)
    copies.mockRestore()

    open(twin(source, () => undefined))
    const written = vi.spyOn(JSON, 'stringify')
    await paste(text)
    const alone = written.mock.calls.filter(([value]) => Array.isArray(value) && (value[0] as { block?: string } | undefined)?.block === 'text')
    written.mockRestore()
    // Once for each side where the diagrams are compared, and once for each where the explanation itself lands.
    expect(alone).toHaveLength(4)
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
  })

  it('is one and the same after a second paste into the same drawing', async () => {
    const text = copied(bakery())
    const landing = createDocument('Street')
    landing.files = { f1: churn }
    put(landing, 'n1', { label: 'Milk', kind: 'image', file: 'f1' })
    open(landing)
    await paste(text)
    await paste(text)
    expect(pasted().map((shape) => shape.explodesTo)).toEqual(['g1', 'g1'])
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
  })

  it('in the drawing that it was copied from is the one that is there, also when that was changed since', async () => {
    const text = copied(bakery())
    useDoc.getState().apply((draft) => {
      draft.diagrams!.g2.nodes.n1.label = 'Bun'
    })
    await paste(text)
    expect(pasted().map((shape) => shape.explodesTo)).toEqual(['g1'])
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
    expect(toasts()).toEqual([])
  })

  it('in the drawing that it was copied from brings no file that the diagram there has not any more', async () => {
    const text = copied(bakery())
    useDoc.getState().apply((draft) => {
      delete draft.diagrams!.g2.nodes.n1
      draft.files = { f2: glaze }
    })
    await paste(text)
    expect(Object.keys(doc().files!)).toEqual(['f2'])
  })

  it('is a ring of its own where two diagrams open each other and both ids are taken', async () => {
    const ring = bakery()
    ring.diagrams!.g2.nodes.n2.explodesTo = 'g1'
    const text = copied(ring)
    const landing = dairy()
    landing.diagrams!.g2 = { ...newSubDiagram('Under the churn', 'g2') }
    landing.diagrams!.g1.nodes.n1.explodesTo = 'g2'
    open(landing)
    await paste(text)
    const oven = inside(pasted()[0].explodesTo)
    const dough = inside(oven.nodes.n1.explodesTo)
    expect([oven.name, dough.name, dough.nodes.n2.explodesTo]).toEqual(['In the oven', 'In the dough', oven.id])
    expect(diagramNames()).toEqual(['In the churn', 'In the dough', 'In the oven', 'Under the churn'])
  })

  it('goes with one Undo, with its pictures, and the drawing is as it was', async () => {
    const text = copied(bakery())
    open(dairy())
    const before = serializeDocument(doc())
    await paste(text)
    useDoc.getState().undo()
    expect(serializeDocument(doc())).toBe(before)
  })
})

describe.each(ROADS)('what a copy says of phases, pasted by %s', (_road, paste) => {
  /** The bakery in three phases: Oven comes in with Pilot, and Heat inside it is gone from Scale, moves with Pilot and is reached by a line of Scale. */
  function phased(): ArchDocument {
    const drawing = bakery()
    drawing.phases = [{ id: 'p1', name: 'Today' }, { id: 'p2', name: 'Pilot' }, { id: 'p3', name: 'Scale' }]
    drawing.nodes.n1.phase = 'p2'
    const oven = drawing.diagrams!.g1
    oven.nodes.n2.until = 'p3'
    oven.nodes.n2.later = [{ from: 'p2', position: { x: 600, z: 0 } }]
    oven.edges.e1 = { ...createEdge({ id: 'e1', source: 'n1', target: 'n2' }), phase: 'p2' }
    return drawing
  }
  const marks = () => {
    const [oven] = pasted().filter((shape) => shape.label === 'Oven')
    const { nodes, edges } = inside(oven.explodesTo)
    return { oven: oven.phase, heat: [nodes.n2.until, nodes.n2.later?.map((entry) => entry.from)], line: edges.e1.phase }
  }
  const landingWith = (phases: ArchDocument['phases']): ArchDocument => {
    const landing: ArchDocument = { ...createDocument('Street'), ...(phases && { phases }) }
    put(landing, 'n1', { label: 'Milk' })
    return landing
  }
  const NONE = { oven: undefined, heat: [undefined, undefined], line: undefined }

  /** Copies Oven, which is no shape of the main diagram's first phase, and opens the landing. */
  async function pasteInto(landing: ArchDocument): Promise<void> {
    const text = copied(phased())
    open(landing)
    await paste(text)
  }

  it('names the phase of the same name here, whatever its id, on every level', async () => {
    await pasteInto(landingWith([{ id: 'p3', name: 'Now' }, { id: 'q', name: 'pilot' }, { id: 'p2', name: 'Scale' }]))
    expect(marks()).toEqual({ oven: 'q', heat: ['p2', ['q']], line: 'q' })
    expect(repairs()).toEqual([])
  })

  it('names no phase that has only its id here: the shapes are there in every phase', async () => {
    await pasteInto(landingWith([{ id: 'p1', name: 'Spring' }, { id: 'p2', name: 'Summer' }, { id: 'p3', name: 'Autumn' }]))
    expect(marks()).toEqual(NONE)
    expect(repairs()).toEqual([])
  })

  it('names none in a drawing without phases, and the saved file has nothing to repair', async () => {
    await pasteInto(landingWith(undefined))
    expect(marks()).toEqual(NONE)
    expect(repairs()).toEqual([])
  })

  it('stays as it was in the drawing that it was copied from, also where a phase was renamed since', async () => {
    const text = copied(phased())
    useDoc.getState().apply((draft) => {
      draft.phases![1].name = 'First oven'
    })
    await paste(text)
    expect(pasted().map((shape) => [shape.phase, shape.explodesTo])).toEqual([['p2', 'g1']])
    expect(inside('g1').nodes.n2.until).toBe('p3')
  })
})

describe.each(ROADS)('what a drawing has no room for, pasted by %s', (_road, paste) => {
  /** A drawing with so many diagrams, of which each is opened by the one before it. */
  function chained(count: number): ArchDocument {
    const landing = createDocument('Street')
    put(landing, 'n1', { label: 'Milk', explodesTo: 'h1' })
    landing.diagrams = Object.fromEntries(
      Array.from({ length: count }, (_, at) => {
        const level = newSubDiagram(`Level ${at + 1}`, `h${at + 1}`)
        if (at + 1 < count) put(level, 'n1', { explodesTo: `h${at + 2}` })
        return [level.id, level]
      }),
    )
    return landing
  }

  it('its diagrams are laid while they are no more than a document keeps', async () => {
    const text = copied(bakery())
    open(chained(LIMITS.diagrams - 2))
    await paste(text)
    expect(Object.keys(subDiagramsOf(doc()))).toHaveLength(LIMITS.diagrams)
    expect(toasts()).toEqual(CAME)
  })

  it('none of its diagrams is laid where they would be one more, the shape lands without them, and the message says why', async () => {
    const text = copied(bakery())
    open(chained(LIMITS.diagrams - 1))
    await paste(text)
    expect(Object.keys(subDiagramsOf(doc()))).toHaveLength(LIMITS.diagrams - 1)
    expect(pasted().map((shape) => [shape.label, shape.explodesTo])).toEqual([['Oven', undefined]])
    expect(doc().files).toBeUndefined()
    expect(toasts()).toEqual(['The diagram inside 1 shape did not come along: that would make 1,001 diagrams inside shapes in the document, and a document keeps 1,000 at the most.'])
  })

  it('nothing is laid where the shapes alone are too many, not even a layer, and the message says why', async () => {
    const source = createDocument('Two floors')
    source.layers = [...source.layers, createLayer('Upstairs', 1, 'up')]
    put(source, 'n1', { label: 'Oven' })
    put(source, 'n2', { label: 'Shelf', layerId: 'up' })
    resetApp(source)
    select(['n1', 'n2'])
    const text = copySelection()!
    const landing = createDocument('Full')
    const { nodes } = landing
    const plain = createNode({ id: 'm0', layerId: landing.groundLayerId, kind: 'box' })
    for (let at = 0; at < LIMITS.nodes - 1; at++) nodes[`m${at}`] = { ...plain, id: `m${at}` }
    open(landing)
    const before = doc()
    await paste(text)
    expect(doc()).toBe(before)
    expect(toasts()).toEqual(['Nothing was pasted: that would make 20,001 shapes in the document, and a document keeps 20,000 at the most.'])
  })

  it('a picture of an explanation, or of a note inside, that finds no room is left out, and the message counts it', async () => {
    const source = bakery()
    const { n1: dough, n2: heat } = source.diagrams!.g1.nodes
    dough.explainedBy = 'x1'
    source.explanations = { x1: { id: 'x1', blocks: [{ block: 'text', runs: [{ text: 'Risen' }] }, { block: 'picture', src: PNG, alt: 'A loaf' }] } }
    source.diagrams!.g1.nodes.n2 = { ...createNode({ id: 'n2', layerId: heat.layerId, kind: 'note', concept: 'sticky-note', label: '![Crumb](picture:1)' }), labelAs: 'markdown', pictures: [PNG] }
    const text = copied(source)
    const landing = createDocument('Street')
    put(landing, 'n1', { label: 'Milk', explainedBy: 'x9' })
    landing.explanations = { x9: { id: 'x9', blocks: [{ block: 'picture', src: PNG.padEnd(LIMITS.explanationPictures, 'A'), alt: 'Full' }] } }
    open(landing)
    await paste(text)
    const oven = inside(pasted()[0].explodesTo)
    expect(doc().explanations?.x1.blocks.map((block) => ('src' in block ? block.src : block.block))).toEqual(['text', 'picture'])
    expect(oven.nodes.n2.pictures).toEqual([PICTURE_GONE])
    expect(toasts().filter((said) => said.includes('left out'))).toEqual([
      expect.stringMatching(/^1 picture of the copied explanations was left out: /),
      expect.stringMatching(/^1 picture of the copied notes was left out: /),
    ])
  })
})

describe('the text of a copy that does not say everything', () => {
  it('a shape whose diagram did not come opens none, also where the drawing has another one under that id', () => {
    const raw = JSON.parse(copied(bakery()))
    delete raw.diagrams
    open(dairy())
    pasteText(JSON.stringify(raw))
    expect(pasted().map((shape) => shape.explodesTo)).toEqual([undefined])
    expect(toasts()).toEqual(['The diagram inside 1 shape did not come along.'])
  })

  it('a copy that does not say its drawing shares a diagram by its content alone', () => {
    const raw = JSON.parse(copied(bakery()))
    delete raw.drawing
    pasteText(JSON.stringify(raw))
    expect(pasted().map((shape) => shape.explodesTo)).toEqual(['g1'])
    expect(diagramNames()).toEqual(['In the dough', 'In the oven'])
  })
})

describe('a copy of every example that has a diagram inside a shape', () => {
  const nested = SAMPLES.map(({ id }) => ({ id, sample: loadSample(id)! })).filter(({ sample }) => Object.keys(subDiagramsOf(sample)).length > 0)

  it.each(nested)('$id: pasted into a copy of its drawing it opens the diagrams that are there', ({ sample }) => {
    resetApp(sample)
    const holders = Object.values(sample.nodes).filter((shape) => shape.explodesTo).map((shape) => shape.id)
    select(holders)
    const text = copySelection()!
    open(duplicateOf(sample, []))
    const before = Object.keys(subDiagramsOf(doc()))
    pasteText(text)
    expect(Object.keys(subDiagramsOf(doc()))).toEqual(before)
  })
})
