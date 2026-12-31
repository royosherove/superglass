import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkContent, checkDocument, checkReport, describeCheck } from './check'
import type { Finding } from './check'
import { checkSteps } from './checkBound'
import { applyOps } from './ops'

/**
 * The names of a bakery that are written under their shapes, and the shapes that cover them in the flat view: what
 * the check says of each, that the operation it ends in uncovers the name, and what is not said.
 */

type More = Record<string, unknown>
const bakery = (...ops: unknown[]): ArchDocument => applyOps(createDocument('Bakery'), [{ op: 'setSettings', shapeTheme: 'tiles' }, ...ops]).doc
/** A tile 96 wide and 96 deep with its name underneath. */
const tile = (id: ID, x: number, z: number, more: More = {}): unknown => ({ op: 'addShape', id, concept: 'service', label: `The ${id}`, position: { x, z }, size: { width: 96, depth: 96, height: 14 }, ...more })
const covered = (doc: ArchDocument): Finding[] => checkDocument(doc).filter(({ kind }) => kind === 'name-covered')
const operationIn = (message: string): unknown => JSON.parse(message.slice(message.indexOf('{ "op"'), message.lastIndexOf(' }: ') + 2))

describe('a name that is written under its shape', () => {
  it('is found where the next shape of its layer covers it, with the operation that uncovers it', () => {
    const doc = bakery(tile('oven', 0, 0), tile('shelf', 0, 100))
    expect(checkDocument(doc)).toEqual([
      {
        kind: 'name-covered',
        message: '"The shelf" (shelf) covers the name under "The oven" (oven). Send { "op": "updateShape", "shape": "shelf", "position": { "x": 0, "z": 140 } }: the name is then clear.',
        shapes: ['oven', 'shelf'],
        connectors: [],
      },
    ])
    expect(checkDocument(applyOps(doc, [operationIn(checkDocument(doc)[0].message)]).doc)).toEqual([])
    expect(describeCheck(checkReport(doc))).toMatch(/^1 thing to look at: 1 name is covered by a shape\.\n/)
  })

  it('is found where a part of its letters is covered', () => {
    const [{ message }] = covered(bakery(tile('oven', 0, 0), tile('shelf', 0, 116)))
    expect(message).toMatch(/^"The shelf" \(shelf\) covers a part of the name under "The oven" \(oven\)\. /)
    expect(covered(bakery(tile('oven', 0, 0), tile('shelf', 60, 100)))).toHaveLength(1)
  })

  it('is let stand where the next shape only comes near it', () => {
    expect(covered(bakery(tile('oven', 0, 0), tile('shelf', 0, 130), tile('till', 120, 60)))).toEqual([])
  })

  it('is told by the diagram it is in, and the operation names that diagram', () => {
    const start = bakery(tile('shop', 0, 0), { op: 'createSubDiagram', shape: 'shop', name: 'Inside' })
    const doc = applyOps(start, [tile('oven', 0, 0, { diagram: 'g1' }), tile('shelf', 0, 100, { diagram: 'g1' })]).doc
    const [found] = covered(doc)
    expect(found).toMatchObject({ diagram: 'g1', shapes: ['oven', 'shelf'] })
    expect(covered(applyOps(doc, [operationIn(found.message)]).doc)).toEqual([])
  })

  it('counts as a thing that an arrangement leaves', () => {
    const doc = bakery(tile('oven', 0, 0), tile('shelf', 0, 100))
    expect(checkContent(doc, doc, null).map(({ kind }) => kind)).toEqual(['name-covered'])
  })
})

describe('the place that uncovers a name', () => {
  it('covers no other name, lies on no shape and stays in the zone of the shape', () => {
    const doc = bakery(
      { op: 'addShape', id: 'hall', kind: 'zone', label: 'Hall', position: { x: 0, z: 60 }, size: { width: 500, depth: 330 } },
      tile('oven', 0, 0),
      tile('shelf', 0, 100),
      tile('store', 0, 400),
    )
    const [found] = covered(doc)
    const after = applyOps(doc, [operationIn(found.message)]).doc
    expect(checkDocument(after)).toEqual([])
  })

  it('is tried with those of the names before it: all of them sent together leave every name clear', () => {
    const doc = bakery(...[0, 100, 200, 300].map((z, at) => tile(`tray${at}`, 0, z)))
    const found = covered(doc)
    expect(found).toHaveLength(3)
    expect(checkDocument(applyOps(doc, found.map(({ message }) => operationIn(message))).doc)).toEqual([])
  })

  it('is of the shape that is not locked, and with both locked the sentence says what is left to do', () => {
    const lock = (...ids: ID[]): ArchDocument => bakery(tile('oven', 0, 0), tile('shelf', 0, 100), ...ids.map((shape) => ({ op: 'updateShape', shape, locked: true })))
    expect(operationIn(covered(lock('shelf'))[0].message)).toMatchObject({ shape: 'oven' })
    expect(covered(lock('shelf', 'oven'))[0].message).toBe('"The shelf" (shelf) covers the name under "The oven" (oven). Move one of the two, or arrange the shapes with layout.')
  })
})

describe('what is not told as a covered name', () => {
  it.each<[string, unknown[]]>([
    ['two shapes that overlap, which is told as that', [tile('oven', 0, 0), tile('shelf', 0, 60)]],
    ['a zone, which lies under the names in it', [tile('oven', 0, 0), { op: 'addShape', kind: 'zone', label: 'Hall', position: { x: 0, z: 200 }, size: { width: 300, depth: 280 } }]],
    ['a text', [tile('oven', 0, 0), { op: 'addShape', kind: 'text', label: 'Warm', position: { x: 0, z: 62 } }]],
    ['a shape that is seen through', [tile('oven', 0, 0), tile('shelf', 0, 100, { style: { opacity: 0.4 } })]],
    ['a shape of another layer', [{ op: 'addLayer', id: 'upper', name: 'Upper' }, tile('oven', 0, 0), tile('shelf', 0, 100, { layer: 'upper' })]],
    ['a name on the face of its shape', [{ op: 'addShape', id: 'oven', kind: 'box', label: 'Oven', position: { x: 0, z: 0 }, size: { width: 96, depth: 96, height: 14 } }, tile('shelf', 0, 100)]],
  ])('%s', (_, ops) => {
    expect(covered(bakery(...ops))).toEqual([])
  })

  it('what is on a layer that is not shown', () => {
    const doc = bakery(tile('oven', 0, 0), tile('shelf', 0, 100))
    expect(covered({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) })).toEqual([])
  })
})

describe('the steps of the names under shapes', () => {
  const trays = (count: number): ArchDocument => {
    const side = Math.ceil(Math.sqrt(count))
    return bakery(...Array.from({ length: count }, (_, at) => tile(`t${at}`, (at % side) * 160, Math.floor(at / side) * 100)))
  }

  it('grow with the names and not with every two shapes, and only the first names get a place', () => {
    const doc = trays(400)
    const found = covered(doc)
    expect(found).toHaveLength(380)
    expect(found.filter(({ message }) => message.includes('"op"'))).toHaveLength(10)
    const takenBy = (one: ArchDocument): number => {
      const steps = checkSteps()
      checkReport(one, {}, steps)
      return steps.taken
    }
    expect(takenBy(trays(400))).toBeLessThan(6 * takenBy(trays(100)))
  })
})

describe('the examples', () => {
  it.each(SAMPLES.map(({ id }) => id))('%s leaves every name under a shape in sight', (id) => {
    expect(covered(loadSample(id) as ArchDocument).map(({ message }) => message)).toEqual([])
  })
})
