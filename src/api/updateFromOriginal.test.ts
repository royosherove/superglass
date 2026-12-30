import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { homeLoopsOf } from '../model/homeLoop'
import { sankeysOf } from '../model/sankey'
import type { ArchDocument, SubDiagram } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { itByTheClock } from '../testing/time'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import type { ApplyResult } from './ops'
import type { Originals } from './originals'
import { describeDocument } from './outline'

const drawn = (name: string, ops: unknown[]): ArchDocument => applyOps(createDocument(name), ops).doc

/** A bakery: a counter and an oven, with the dough inside the oven. */
const BAKERY = [
  { op: 'addShape', id: 'counter', kind: 'box', label: 'Counter', position: { x: 0, z: 0 } },
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven', position: { x: 300, z: 0 } },
  { op: 'addShape', id: 'cellar', kind: 'box', label: 'Cellar', position: { x: 600, z: 0 } },
  { op: 'connect', id: 'loaves', from: 'oven', to: 'counter', label: 'loaves' },
  { op: 'createSubDiagram', shape: 'oven', name: 'In the oven' },
  { op: 'addShape', id: 'dough', kind: 'box', label: 'Dough', diagram: 'g1' },
]
const bakery = drawn('Our bakery', BAKERY)
const later = (ops: unknown[], from = bakery): ArchDocument => applyOps(from, ops).doc

const kept = (read: Record<string, ArchDocument>, more: Partial<Originals> = {}): Originals => ({ itself: 'street', read: new Map(Object.entries(read).map(([id, doc]) => [id, { doc }])), there: [], ...more })
const apply = (doc: ArchDocument, ops: unknown[], original: ArchDocument | Record<string, ArchDocument> = bakery): ApplyResult => applyOps(doc, ops, { originals: kept('format' in original ? { bakery: original as ArchDocument } : (original as Record<string, ArchDocument>)) })
const refusal = (run: () => unknown): string => {
  try {
    run()
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}

const street = drawn('Street', [{ op: 'addShape', id: 'bread', kind: 'box', label: 'Bread' }, { op: 'addShape', id: 'milk', kind: 'box', label: 'Milk' }])
const town = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }]).doc
const UPDATE = { op: 'updateFromOriginal' }

const copyIn = (doc: ArchDocument, shape = 'bread'): SubDiagram => (doc.diagrams as Record<string, SubDiagram>)[doc.nodes[shape].explodesTo as string]
const inOven = (doc: ArchDocument): SubDiagram => (doc.diagrams as Record<string, SubDiagram>)[copyIn(doc).nodes.oven.explodesTo as string]
const said = ({ results }: ApplyResult): string => results[0].say ?? ''
const warned = ({ warnings }: ApplyResult): string[] => warnings.map((line) => line.replace(/^.*?updateFromOriginal\)?: /, ''))
const COPY = copyIn(town).id

describe('updateFromOriginal', () => {
  const grown = later([
    { op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf', position: { x: 0, z: 300 } },
    { op: 'connect', id: 'filled', from: 'counter', to: 'shelf' },
    { op: 'removeShape', shape: 'cellar' },
    { op: 'updateShape', shape: 'counter', label: 'Long counter' },
    { op: 'addShape', id: 'yeast', kind: 'box', label: 'Yeast', diagram: 'g1' },
  ])

  it('brings in what came, takes out what went and turns what changed, at every level', () => {
    const done = apply(town, [UPDATE], grown)
    expect(Object.keys(copyIn(done.doc).nodes).sort()).toEqual(['counter', 'oven', 'shelf'])
    expect(copyIn(done.doc).nodes.counter.label).toBe('Long counter')
    expect(copyIn(done.doc).nodes.shelf.position).toEqual(grown.nodes.shelf.position)
    expect(Object.keys(copyIn(done.doc).edges).sort()).toEqual(['filled', 'loaves'])
    expect(Object.keys(inOven(done.doc).nodes).sort()).toEqual(['dough', 'yeast'])
    expect(said(done)).toBe(`Brought the copy of "Our bakery" (bakery) in ${COPY} up to date: 2 shapes and 1 connector new, 1 shape gone, 1 shape changed. The places and the looks given here stay.`)
    expect(warned(done)).toEqual([])
    expect(done.results[0].ids).toEqual([COPY])
    expect(describeDocument(done.doc)).toContain('a copy of bakery\n')
    expect(describeChanges(town, done.doc).join('\n')).toContain(`in sub-diagram ${COPY} "Our bakery": brought up to date with its original`)
  })

  it('brings what of a figure is seen through, with the parts that it is said of', () => {
    const bottle = (opacity: number): unknown[] => [{ is: 'box', at: [0, 30, 0], size: [40, 60, 40] }, { is: 'box', at: [0, 45, 0], size: [60, 90, 60], opacity }]
    const solid = drawn('Our bakery', [...BAKERY, { op: 'addShape', id: 'bottle', label: 'Bottle', parts: bottle(1), position: { x: 0, z: 600 } }])
    const holding = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], solid).doc
    const glass = later([{ op: 'updateShape', shape: 'bottle', parts: bottle(0.4) }], solid)
    const done = apply(holding, [UPDATE], glass)
    expect(glass.nodes.bottle.partsLook).toEqual([{ part: 2, opacity: 0.4 }])
    expect(copyIn(done.doc).nodes.bottle).toMatchObject({ parts: glass.nodes.bottle.parts, partsLook: glass.nodes.bottle.partsLook })
  })

  it('leaves a copy that is as its original to the byte', () => {
    const done = apply(town, [UPDATE])
    expect(serializeDocument(done.doc)).toBe(serializeDocument(town))
    expect(said(done)).toBe(`The copy in ${COPY} is as its original.`)
    const twice = apply(apply(town, [UPDATE], grown).doc, [UPDATE], grown)
    expect(said(twice)).toBe(`The copy in ${COPY} is as its original.`)
  })

  it('keeps the places and the looks given here, and with "looks" takes those of the original', () => {
    const mine = applyOps(town, [
      { op: 'updateShape', shape: 'counter', diagram: COPY, style: { fill: '#aa3344' }, position: { x: -500, z: 700 } },
      { op: 'updateConnector', connector: 'loaves', diagram: COPY, style: { color: '#ff8800' } },
    ]).doc
    const done = apply(mine, [UPDATE], grown)
    const { counter } = copyIn(done.doc).nodes
    expect(counter).toMatchObject({ label: 'Long counter', position: copyIn(mine).nodes.counter.position, style: copyIn(mine).nodes.counter.style })
    expect(copyIn(done.doc).edges.loaves).toEqual(copyIn(mine).edges.loaves)
    const theirs = apply(mine, [{ ...UPDATE, looks: 'original' }], grown)
    expect(copyIn(theirs.doc).nodes.counter).toEqual({ ...grown.nodes.counter, layerId: grown.nodes.counter.layerId })
    expect(copyIn(theirs.doc).edges.loaves).toEqual(grown.edges.loaves)
    expect(said(theirs)).toContain('looking and lying as there')
  })

  describe('where something was changed here too', () => {
    const mine = applyOps(town, [
      { op: 'updateShape', shape: 'counter', diagram: COPY, label: 'Till' },
      { op: 'updateShape', shape: 'cellar', diagram: COPY, label: 'Cold room' },
      { op: 'updateShape', shape: 'dough', diagram: inOven(town).id, label: 'Sourdough' },
      { op: 'addShape', id: 'chair', kind: 'box', label: 'Chair', diagram: COPY },
    ]).doc

    it('stays as it is here, and says why', () => {
      const done = apply(mine, [UPDATE], grown)
      expect(Object.values(copyIn(done.doc).nodes).map(({ label }) => label).sort()).toEqual(['Chair', 'Cold room', 'Oven', 'Shelf', 'Till'])
      expect(warned(done)).toEqual([
        `${COPY}: changed here and in bakery, and left as here: counter "Till". "overwrite": true takes the original and loses what was changed here.`,
        `${COPY}: gone from bakery, and kept because it was changed here: cellar "Cold room". "overwrite": true takes the original and loses what was changed here.`,
      ])
      expect(said(done)).toContain('Changed here and left so: 2 shapes.')
      expect(describeDocument(done.doc)).toContain('a copy of bakery, changed here (4 shapes)')
    })

    it('gives way to the original with "overwrite", and what was added here stays', () => {
      const done = apply(mine, [{ ...UPDATE, overwrite: true }], grown)
      expect(Object.values(copyIn(done.doc).nodes).map(({ label }) => label).sort()).toEqual(['Chair', 'Long counter', 'Oven', 'Shelf'])
      expect(inOven(done.doc).nodes.dough.label).toBe('Dough')
      expect(warned(done)).toEqual([])
    })

    it('does not come back where it was taken out here', () => {
      const without = applyOps(town, [{ op: 'removeShape', shape: 'counter', diagram: COPY }]).doc
      const done = apply(without, [UPDATE], later([{ op: 'updateShape', shape: 'counter', label: 'Long counter' }]))
      expect(Object.keys(copyIn(done.doc).nodes).sort()).toEqual(['cellar', 'oven'])
      expect(warned(done)[0]).toContain('taken out here and changed in bakery, and left out: counter "Long counter"')
      expect(said(apply(without, [UPDATE]))).toContain('nothing new came')
    })
  })

  it('keeps a diagram further in that was changed here when the original takes its shape out', () => {
    const mine = applyOps(town, [{ op: 'updateShape', shape: 'dough', diagram: inOven(town).id, label: 'Sourdough' }]).doc
    const done = apply(mine, [UPDATE], later([{ op: 'removeShape', shape: 'oven' }]))
    expect(inOven(done.doc).nodes.dough.label).toBe('Sourdough')
    expect(warned(done)[0]).toContain('kept because what is inside was changed here')
    const untouched = apply(town, [UPDATE], later([{ op: 'removeShape', shape: 'oven' }]))
    expect(Object.keys(untouched.doc.diagrams ?? {})).toEqual([COPY])
  })

  it('brings a diagram further in with the shape that opens it', () => {
    const done = apply(town, [UPDATE], later([{ op: 'addShape', id: 'van', kind: 'box', label: 'Van' }, { op: 'createSubDiagram', shape: 'van', name: 'In the van' }, { op: 'addShape', id: 'crate', kind: 'box', label: 'Crate', diagram: 'g2' }]))
    const van = (done.doc.diagrams as Record<string, SubDiagram>)[copyIn(done.doc).nodes.van.explodesTo as string]
    expect(van).toMatchObject({ name: 'In the van', copyLevel: 'g2', nodes: { crate: { label: 'Crate' } } })
    expect(said(done)).toContain('2 shapes new, 1 diagram further in new')
    expect(serializeDocument(parseDocument(serializeDocument(done.doc)).doc)).toBe(serializeDocument(done.doc))
  })

  describe('which copies', () => {
    const two = apply(town, [{ op: 'insertDiagram', from: 'bakery', shape: 'milk' }, { op: 'addShape', id: 'park', kind: 'box', label: 'Park' }, { op: 'createSubDiagram', shape: 'park', name: 'In the park' }]).doc

    it.each([
      [{}, ['bread', 'milk']],
      [{ from: 'bakery' }, ['bread', 'milk']],
      [{ shape: 'milk' }, ['milk']],
      [{ shapes: ['bread', 'milk'] }, ['bread', 'milk']],
      [{ diagram: COPY }, ['bread']],
    ])('%j', (fields, shapes) => {
      const done = apply(two, [{ ...UPDATE, ...fields }], grown)
      expect(['bread', 'milk'].filter((shape) => 'shelf' in copyIn(done.doc, shape).nodes)).toEqual(shapes)
      expect(done.results[0].ids).toEqual(shapes.map((shape) => copyIn(two, shape).id))
    })

    it.each([
      [{ shape: 'park' }, 'nothing says that it is a copy'],
      [{ from: 'florist' }, 'this drawing holds no copy of "florist". It holds copies of: "bakery".'],
      [{ from: '../bakery' }, '"from" is the id of the original'],
      [{ from: 'bakery', shape: 'milk' }, 'give the shapes or "from", not both'],
      [{ looks: 'mine' }, '"looks" is "original"'],
      [{ diagram: inOven(two).id }, `Send "diagram": "${COPY}" and no shape.`],
      [{ replace: true }, 'replace'],
    ])('refuses %j', (fields, words) => expect(refusal(() => apply(two, [{ ...UPDATE, ...fields }], grown))).toContain(words))
  })

  it('says so and changes nothing where the original is not there, not readable, or this diagram itself', () => {
    const unchanged = (originals: Originals | undefined, doc = town): string => {
      const done = applyOps(doc, [UPDATE], { originals })
      expect(serializeDocument(done.doc)).toBe(serializeDocument(doc))
      return said(done)
    }
    expect(unchanged(kept({}))).toBe(`The original "bakery" of ${COPY} is not in this workspace. The copy stays as it is.`)
    expect(unchanged({ ...kept({}), read: new Map([['bakery', { unreadable: 'it is no drawing' }]]) })).toContain('could not be read: it is no drawing')
    expect(unchanged({ ...kept({ bakery: grown }), itself: 'bakery' })).toContain('is this diagram itself')
    expect(unchanged(kept({ bakery: applyOps(bakery, [{ op: 'insertDiagram', from: 'street', shape: 'counter' }], { originals: { itself: 'bakery', read: new Map([['street', { doc: street }]]), there: [] } }).doc }))).toContain('would grow at every update')
    expect(unchanged(undefined, street)).toBe('This drawing holds no copy of another diagram: nothing was changed.')
    expect(refusal(() => applyOps(town, [UPDATE]))).toContain('needs a workspace')
  })

  it('names what differs, and leaves it, where the file does not say what was copied', () => {
    const bare = structuredClone(town)
    delete copyIn(bare).copyPrint
    const done = apply(bare, [UPDATE], grown)
    expect(copyIn(done.doc).nodes.counter.label).toBe('Counter')
    expect(warned(done)[0]).toContain('because the file does not say what was copied')
    const over = apply(bare, [{ ...UPDATE, overwrite: true }], grown)
    expect(copyIn(over.doc).nodes.counter.label).toBe('Long counter')
    expect(copyIn(over.doc).nodes.shelf.label).toBe('Shelf')
  })

  it('names a new shape that comes to lie on one that was moved there, and is silent about one in a zone', () => {
    const mine = applyOps(town, [{ op: 'updateShape', shape: 'counter', diagram: COPY, position: { x: 20, z: 300 } }, { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard', diagram: COPY, position: { x: 0, z: 300 }, size: { width: 900, depth: 900 } }]).doc
    expect(warned(apply(mine, [UPDATE], grown))).toEqual([`${COPY}: new and lying on a shape that stands here: shelf "Shelf" on counter "Long counter". Move it, or lay the diagram out with "layout".`])
  })

  it('keeps a connector of this drawing between shapes that stay, and lets one go with its shape', () => {
    const mine = applyOps(town, [{ op: 'connect', id: 'stairs', from: 'cellar', to: 'oven', diagram: COPY }, { op: 'connect', id: 'door', from: 'counter', to: 'oven', diagram: COPY }]).doc
    const done = apply(mine, [UPDATE], grown)
    expect(Object.keys(copyIn(done.doc).edges).sort()).toEqual(['door', 'filled', 'loaves'])
    expect(warned(done)).toEqual([`${COPY}: 1 connector of this drawing went with a shape that it joined: stairs. Undo brings it back.`])
    expect(done.results[0].lost).toEqual(warned(done))
  })

  it('says that a loop of this drawing went with a shape that it joined, and does not count it as left', () => {
    const mine = applyOps(town, [{ op: 'addLoop', id: 'mine', home: 'oven', end: 'cellar', diagram: COPY }]).doc
    const done = apply(mine, [UPDATE], later([{ op: 'removeShape', shape: 'cellar' }]))
    expect(homeLoopsOf(copyIn(done.doc))).toEqual([])
    expect(warned(done)).toEqual([`${COPY}: 1 loop of this drawing went with a shape that it joined: mine. Undo brings it back.`])
    expect(said(done)).not.toContain('left so')
  })

  it('does not say of a connector that was changed here that it was kept, where it went with its shape', () => {
    const joined = later([{ op: 'connect', id: 'stairs', from: 'cellar', to: 'oven', label: 'stairs' }])
    const with_ = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], joined).doc
    const mine = applyOps(with_, [{ op: 'updateConnector', connector: 'stairs', label: 'steep stairs', diagram: copyIn(with_).id }]).doc
    const done = apply(mine, [UPDATE], later([{ op: 'removeShape', shape: 'cellar' }]))
    expect(Object.keys(copyIn(done.doc).edges)).toEqual(['loaves'])
    expect(warned(done)).toEqual([`${copyIn(with_).id}: 1 connector of this drawing went with a shape that it joined: stairs "steep stairs". Undo brings it back.`])
  })

  it('names a diagram that goes before a connector that goes, and both before what stays', () => {
    const mine = applyOps(town, [
      { op: 'createSubDiagram', shape: 'counter', name: 'Mine inside', diagram: COPY },
      { op: 'connect', id: 'stairs', from: 'cellar', to: 'oven', label: 'By hand', diagram: COPY },
      { op: 'updateShape', shape: 'counter', diagram: COPY, position: { x: 20, z: 300 } },
    ]).doc
    const done = apply(mine, [{ ...UPDATE, overwrite: true }], grown)
    expect(warned(done)).toEqual([expect.stringContaining('"Mine inside"'), `${COPY}: 1 connector of this drawing went with a shape that it joined: stairs "By hand". Undo brings it back.`, expect.stringContaining('new and lying on a shape that stands here')])
    expect(done.results[0].lost).toEqual(warned(done).slice(0, 2))
    expect(apply(town, [UPDATE], grown).results[0]).not.toHaveProperty('lost')
  })

  it('names a diagram that was put inside here and goes where the original is taken over it', () => {
    const mine = applyOps(town, [{ op: 'createSubDiagram', shape: 'counter', name: 'Mine inside', diagram: COPY }]).doc
    const inside = copyIn(mine).nodes.counter.explodesTo as string
    const full = applyOps(mine, [{ op: 'addShape', id: 'till', kind: 'box', label: 'Till', diagram: inside }]).doc
    const done = apply(full, [{ ...UPDATE, overwrite: true }])
    expect(Object.keys(done.doc.diagrams ?? {})).not.toContain(inside)
    expect(warned(done)).toEqual([expect.stringContaining(`"Mine inside" (${inside}), with 1 shape. Undo brings it back.`)])
    expect(Object.keys(apply(full, [UPDATE]).doc.diagrams ?? {})).toContain(inside)
    // One that is as it was copied goes with its shape and is not named.
    expect(warned(apply(town, [{ ...UPDATE, overwrite: true }], later([{ op: 'removeShape', shape: 'oven' }])))).toEqual([])
  })

  it('keeps what was added here under an id that the original gave to something else, with "overwrite" too', () => {
    const mine = applyOps(town, [{ op: 'addShape', id: 'n1', kind: 'box', label: 'My own idea', diagram: COPY }]).doc
    const done = apply(mine, [{ ...UPDATE, overwrite: true }], later([{ op: 'addShape', id: 'n1', kind: 'box', label: 'New in the original' }]))
    expect(copyIn(done.doc).nodes.n1.label).toBe('My own idea')
    expect(warned(done)).toEqual([expect.stringContaining('added here and in bakery under one id')])
    expect(warned(done)[0]).not.toContain('"overwrite": true')
    const again = apply(done.doc, [{ ...UPDATE, overwrite: true }], later([{ op: 'addShape', id: 'n1', kind: 'box', label: 'New in the original' }]))
    expect([copyIn(again.doc).nodes.n1.label, warned(again)]).toEqual(['My own idea', warned(done)])
    const freed = applyOps(again.doc, [{ op: 'removeShape', shape: 'n1', diagram: COPY }]).doc
    expect(copyIn(apply(freed, [UPDATE], later([{ op: 'addShape', id: 'n1', kind: 'box', label: 'New in the original' }])).doc).nodes.n1.label).toBe('New in the original')
  })

  it('counts a background that came with "looks"', () => {
    const { g1 } = bakery.diagrams as Record<string, SubDiagram>
    const done = apply(town, [{ ...UPDATE, looks: 'original' }], { ...bakery, diagrams: { g1: { ...g1, background: '#fdf6e3' } } })
    expect(inOven(done.doc).background).toBe('#fdf6e3')
    expect(said(done)).toContain('1 thing looking and lying as there')
  })

  it('brings loops, Sankeys, saved views, explanations and layers, and takes them out again', () => {
    const with_ = later([
      { op: 'addLayer', id: 'roof', name: 'Roof' },
      { op: 'addShape', id: 'chimney', kind: 'box', label: 'Chimney', layer: 'roof', position: { x: 0, z: 600 }, explanation: 'Swept every spring.' },
      { op: 'addLoop', id: 'round', home: 'counter', end: 'oven', outLabel: 'asks' },
      { op: 'saveView', name: 'From the street' },
      { op: 'setSankey', id: 'flour', links: [{ from: 'Mill', to: 'Bakery', value: 5 }] },
    ])
    const done = apply(town, [UPDATE], with_)
    const copy = copyIn(done.doc)
    expect(warned(done)).toEqual([])
    expect(copy.layers.map(({ name }) => name)).toContain('Roof')
    expect(homeLoopsOf(copy)).toMatchObject([{ id: 'round', outLabel: 'asks' }])
    expect(copy.views.map(({ name }) => name)).toEqual(['From the street'])
    expect(sankeysOf(copy)).toHaveLength(1)
    expect(Object.keys(done.doc.explanations ?? {})).toHaveLength(1)
    const written = serializeDocument(done.doc)
    const read = parseDocument(written)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], written])
    expect(said(apply(done.doc, [UPDATE], with_))).toBe(`The copy in ${COPY} is as its original.`)
    const back = apply(done.doc, [UPDATE])
    expect(homeLoopsOf(copyIn(back.doc))).toEqual([])
    expect(sankeysOf(copyIn(back.doc))).toEqual([])
    expect(copyIn(back.doc).views).toEqual([])
    expect(Object.keys(copyIn(back.doc).nodes).sort()).toEqual(['cellar', 'counter', 'oven'])
    expect(back.doc.explanations).toBeUndefined()
  })

  it('brings many up to date in one answer of bounded length', () => {
    const labels = (word: string) => Array.from({ length: 60 }, (_, i) => ({ op: 'updateShape', shape: `s${i}`, label: `${word} ${i}` }))
    const wide = drawn('Our bakery', Array.from({ length: 60 }, (_, i) => ({ op: 'addShape', id: `s${i}`, kind: 'box', label: `Tray ${i}` })))
    const holds = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], wide).doc
    const mine = applyOps(holds, labels('Mine').map((op) => ({ ...op, diagram: copyIn(holds).id }))).doc
    const done = apply(mine, [UPDATE], later(labels('Theirs'), wide))
    expect(warned(done)).toHaveLength(1)
    expect(warned(done)[0].length).toBeLessThan(600)
    expect(said(done)).toBe('Nothing came: what the originals changed was changed here too.')
  })
})

describe('a large original', () => {
  const many = 2_000
  const big = drawn('Our bakery', Array.from({ length: many }, (_, i) => ({ op: 'addShape', id: `s${i}`, kind: 'box', label: `Tray ${i}`, position: { x: (i % 50) * 160, z: Math.floor(i / 50) * 160 } })))
  const holds = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], big).doc
  const grown = later([{ op: 'addShape', id: 'new1', kind: 'box', label: 'New tray' }, { op: 'updateShape', shape: 's7', label: 'Tray seven' }, { op: 'removeShape', shape: 's9' }], big)

  it('of 2,000 shapes comes as three changes', () => {
    const done = apply(holds, [UPDATE], grown)
    expect(said(done)).toContain('1 shape new, 1 shape gone, 1 shape changed')
    expect(Object.keys(copyIn(done.doc).nodes)).toHaveLength(many)
  })

  itByTheClock('is brought up to date within two seconds', () => {
    const begun = performance.now()
    apply(holds, [UPDATE], grown)
    expect(performance.now() - begun).toBeLessThan(2_000)
  })
})
