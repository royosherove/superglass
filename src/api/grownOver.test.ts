import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { applyOps } from './ops'
import type { Op } from './ops'

type Said = Record<string, unknown>

const run = (ops: Said[], doc: ArchDocument = createDocument('Bakery')) => applyOps(doc, ops as unknown as Op[])
const zone = (label: string, x: number, z: number, width = 440, depth = 300): Said => ({ op: 'addShape', kind: 'zone', label, position: { x, z }, size: { width, depth } })
const box = (label: string, more: Said = {}): Said => ({ op: 'addShape', kind: 'box', label, ...more })
/** So many boxes sent into a zone: from the fifth on the zone of the usual size grows to the south. */
const into = (label: string, count: number): Said[] => Array.from({ length: count }, (_, at) => box(`${label} ${at + 1}`, { in: label }))
const called = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label) as NodeItem
const holder = (doc: ArchDocument, label: string): string | undefined => zoneOfNode(doc, called(doc, label))?.label

/** A flour store under the kitchen: six boxes sent into the kitchen make it grow over the store. */
const overOne = [zone('Kitchen', 0, 0), box('Flour store', { position: { x: -120, z: 220 } }), ...into('Kitchen', 6)]
const SAID = '"Flour store" (n2) now stands in the zone "Kitchen" (n1). No operation put it there. To take it out: { "op": "updateShape", "shape": "n2", "in": null }.'

describe('a shape that a zone grew over', () => {
  it('is named once at the end of the batch, with its zone and the operation that takes it out', () => {
    const { doc, warnings } = run(overOne)
    expect(holder(doc, 'Flour store')).toBe('Kitchen')
    expect(warnings).toEqual([SAID])
  })

  it('stands in no zone after that operation, and nothing more is said of it', () => {
    const { doc } = run(overOne)
    const out = run([{ op: 'updateShape', shape: 'n2', in: null }], doc)
    expect(holder(out.doc, 'Flour store')).toBeUndefined()
    expect(out.warnings).toEqual([])
    expect(run([...overOne, { op: 'updateShape', shape: 'Flour store', in: null }]).warnings).toEqual([])
  })

  it('shares one sentence with the others, by their zones, and one operation takes them all out', () => {
    const { doc, warnings } = run([
      zone('Kitchen', 0, 0),
      zone('Shop', 1000, 0),
      box('Flour store', { position: { x: -120, z: 220 } }),
      box('Salt store', { position: { x: 20, z: 220 } }),
      box('Till', { position: { x: 880, z: 220 } }),
      ...into('Kitchen', 6),
      ...into('Shop', 6),
    ])
    expect(warnings).toEqual([
      '"Flour store" (n3), "Salt store" (n4) now stand in the zone "Kitchen" (n1); "Till" (n5) in the zone "Shop" (n2). No operation put them there. ' +
        'To take them out: { "op": "updateShape", "shapes": ["n3", "n4", "n5"], "in": null }.',
    ])
    const out = run([{ op: 'updateShape', shapes: ['n3', 'n4', 'n5'], in: null }], doc)
    expect(['Flour store', 'Salt store', 'Till'].map((label) => holder(out.doc, label))).toEqual([undefined, undefined, undefined])
  })

  it('is one of twelve named at the most, and the others are counted', () => {
    const many = Array.from({ length: 15 }, (_, at) => box(`Sack ${at + 1}`, { position: { x: -200 + at * 20, z: 220 }, size: { width: 10, depth: 10 } }))
    const { warnings } = run([zone('Kitchen', 0, 0), ...many, box('Oven', { in: 'Kitchen', position: { x: 0, z: 400 } })])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"Sack 12" (n13) now stand in the zone "Kitchen" (n1); and 3 more in a zone. No operation put them there. To take the ones named out: ')
    expect(warnings[0]).not.toContain('Sack 13')
    expect(warnings[0].endsWith('"in": null }. The outline says where the other 3 stand.')).toBe(true)
  })

  it('is said with the diagram that it is in', () => {
    const { warnings } = run([box('Bakery'), { op: 'createSubDiagram', shape: 'Bakery', id: 'inside' }, ...overOne.map((op) => ({ ...op, diagram: 'inside' }))])
    expect(warnings.filter((line) => line.includes('No operation put it there'))).toEqual([expect.stringContaining('{ "op": "updateShape", "diagram": "inside", "shape": "')])
  })

  it('is said of a zone that another zone grew over, alone and not with what stands in it, and the operation takes both out', () => {
    const { doc, warnings } = run([zone('Kitchen', 0, 0), zone('Cellar', -120, 240, 200, 140), box('Yeast', { position: { x: -120, z: 240 } }), ...into('Kitchen', 8)])
    expect(holder(doc, 'Cellar')).toBe('Kitchen')
    expect(warnings).toEqual(['"Cellar" (n2) now stands in the zone "Kitchen" (n1). No operation put it there. To take it out: { "op": "updateShape", "shape": "n2", "in": null }.'])
    const out = run([{ op: 'updateShape', shape: 'n2', in: null }], doc).doc
    expect([holder(out, 'Cellar'), holder(out, 'Yeast')]).toEqual([undefined, 'Cellar'])
  })

  it('is said of a zone around the one that grew as well', () => {
    const { warnings } = run([zone('House', 0, 0, 700, 420), zone('Kitchen', 0, 0), box('Garden', { position: { x: -300, z: 260 } }), ...into('Kitchen', 6)])
    expect(warnings).toEqual([expect.stringContaining('"Garden" (n3) now stands in the zone "House" (n1).')])
  })

  it('is refused by a strict batch', () => {
    expect(() => applyOps(createDocument('Bakery'), overOne as unknown as Op[], { strict: true })).toThrow('"Flour store"')
  })
})

describe('nothing is said of a shape that an operation put in its zone', () => {
  it.each<[string, Said[]]>([
    ['by "in"', [zone('Kitchen', 0, 0), ...into('Kitchen', 6)]],
    ['by its position, before the zone grew', [zone('Kitchen', 0, 0), box('Flour store', { position: { x: -120, z: 100 } }), ...into('Kitchen', 6)]],
    ['by its position, where the zone had grown to', [zone('Kitchen', 0, 0), ...into('Kitchen', 6), box('Flour store', { position: { x: -120, z: 200 } })]],
    ['by "in", after the zone grew over it', [...overOne, { op: 'updateShape', shape: 'Flour store', in: 'Kitchen' }]],
    ['by its position, after the zone grew over it', [...overOne, { op: 'updateShape', shape: 'Flour store', position: { x: -120, z: 240 } }]],
  ])('%s', (_, ops) => {
    const { doc, warnings } = run(ops)
    const flour = called(doc, 'Flour store')
    if (flour) expect(holder(doc, 'Flour store')).toBe('Kitchen')
    expect(warnings).toEqual([])
  })

  it('by drawing the zone round it, or by the size that an operation gives the zone', () => {
    expect(run([box('Flour store', { position: { x: 0, z: 0 } }), zone('Kitchen', 0, 0)]).warnings).toEqual([])
    expect(run([zone('Kitchen', 0, 0), box('Flour store', { position: { x: 0, z: 220 } }), { op: 'updateShape', shape: 'Kitchen', size: { width: 440, depth: 600 } }]).warnings).toEqual([])
  })

  it('and nothing of a shape that made way for the zone', () => {
    const { doc, warnings } = run([zone('House', 0, 0, 900, 900), zone('Kitchen', 0, -200), box('Table', { position: { x: 0, z: 20 } }), ...into('Kitchen', 6)])
    expect(holder(doc, 'Table')).toBe('House')
    expect(warnings).toEqual([])
  })
})

describe('a shape of no zone that a layout leaves inside one', () => {
  it('is named with the zone, where it is locked and the zone came to stand over it', () => {
    const { doc, warnings } = run([box('Pillar', { position: { x: 0, z: 0 }, locked: true }), zone('Kitchen', 0, 800), ...into('Kitchen', 3), box('Door', { position: { x: 0, z: -800 } }), { op: 'layout' }])
    expect(holder(doc, 'Pillar')).toBe('Kitchen')
    expect(warnings).toContain('"Pillar" (n1) now stands in the zone "Kitchen" (n2). No operation put it there. To take it out: { "op": "updateShape", "shape": "n1", "in": null }.')
  })
})

describe('a zone that is taken out of a zone', () => {
  it('takes along what stands in it', () => {
    const { doc } = run([zone('House', 0, 0, 1200, 900), zone('Cellar', 300, 200, 300, 200), box('Yeast', { position: { x: 280, z: 210 } }), box('Table', { position: { x: -300, z: 0 } }), { op: 'updateShape', shape: 'Cellar', in: null }])
    const [cellar, yeast] = [called(doc, 'Cellar'), called(doc, 'Yeast')]
    expect(holder(doc, 'Cellar')).toBeUndefined()
    expect({ x: yeast.position.x - cellar.position.x, z: yeast.position.z - cellar.position.z }).toEqual({ x: -20, z: 10 })
    expect(called(doc, 'Table').position).toEqual({ x: -300, z: 0 })
  })
})

describe('a layout of a batch whose zones grew over shapes', () => {
  /** True where the whole frame of a shape lies outside the frame of a zone. */
  const beside = (doc: ArchDocument, label: string, zoneLabel: string): boolean => {
    const [shape, around] = [footprintBounds(called(doc, label)), footprintBounds(called(doc, zoneLabel))]
    return shape.maxX <= around.minX || shape.minX >= around.maxX || shape.maxZ <= around.minZ || shape.minZ >= around.maxZ
  }

  it.each(['flow', 'grid'])('sets such a shape out beside the zone, joined to a shape in it or not, and names nothing: %s', (strategy) => {
    for (const joined of [[], [{ op: 'connect', from: 'Flour store', to: 'Kitchen 1' }]]) {
      const { doc, warnings } = run([...overOne, ...joined, { op: 'layout', strategy }])
      expect(beside(doc, 'Flour store', 'Kitchen')).toBe(true)
      expect(Array.from({ length: 6 }, (_, at) => holder(doc, `Kitchen ${at + 1}`))).toEqual(Array(6).fill('Kitchen'))
      expect(warnings).toEqual([])
    }
  })

  it('keeps it in the zone around both, where it stood', () => {
    const { doc } = run([zone('House', 0, 0, 900, 900), zone('Kitchen', 0, -200), box('Shelf', { position: { x: -270, z: -20 }, size: { width: 160, depth: 60 } }), box('Long table', { in: 'Kitchen', position: { x: -300, z: -40 }, size: { width: 200, depth: 60 } }), { op: 'layout' }])
    expect(holder(doc, 'Shelf')).toBe('House')
    expect(beside(doc, 'Shelf', 'Kitchen')).toBe(true)
  })

  it('sets a zone out beside the one that grew over it, with what stands in it', () => {
    const { doc, warnings } = run([zone('Kitchen', 0, 0), zone('Cellar', -120, 240, 200, 140), box('Yeast', { position: { x: -120, z: 240 } }), ...into('Kitchen', 8), { op: 'layout' }])
    expect([holder(doc, 'Cellar'), holder(doc, 'Yeast')]).toEqual([undefined, 'Cellar'])
    expect(beside(doc, 'Cellar', 'Kitchen')).toBe(true)
    expect(warnings).toEqual([])
  })

  it('keeps in the zone what an operation put there, before the zone grew over it or after', () => {
    const { doc } = run([...overOne, { op: 'updateShape', shape: 'Flour store', in: 'Kitchen' }, { op: 'layout' }])
    expect(holder(doc, 'Flour store')).toBe('Kitchen')
    expect(holder(run([zone('Kitchen', 0, 0), box('Flour store', { position: { x: -120, z: 100 } }), ...into('Kitchen', 6), { op: 'layout' }]).doc, 'Flour store')).toBe('Kitchen')
  })

  it('says nothing of a shape that it took out and that the size of the zone then takes in', () => {
    const { doc, warnings } = run([...overOne, { op: 'layout' }, { op: 'updateShape', shape: 'Kitchen', size: { width: 4000, depth: 4000 } }])
    expect(holder(doc, 'Flour store')).toBe('Kitchen')
    expect(warnings).toEqual([])
  })
})
