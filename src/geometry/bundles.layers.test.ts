import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { cableRows } from '../testing/cableDrawing'
import { cableOf } from './bundles'
import { getRoutes, laysCable, whyNoCable } from './routing'

const CONNECTORS = ['c0', 'c1', 'c2', 'c3']

/**
 * Four rows of shapes in two zones 600 apart, each row joined by a curved connector that has a text unless
 * `bare`, turned by `change`: with bundling on, or the same drawing with it off. The trunk runs level through
 * (440, 0), between the second row and the third, where no connector runs with bundling off.
 */
function fourRows(bundled: boolean, change?: (doc: ArchDocument) => void, bare = false): ArchDocument {
  return cableRows(4, 600, (doc) => {
    if (!bare) for (const id of CONNECTORS) doc.edges[id].label = `text of ${id}`
    change?.(doc)
    if (!bundled) delete doc.settings.bundles
  })
}

/** Adds a small shape `other` at a place: on a second layer, or on the layer of the rows. */
const otherAt = (place: { x: number; z: number }, layer: 'above' | 'same', hidden = false) => (doc: ArchDocument) => {
  if (layer === 'above') doc.layers.push({ ...createLayer('Above', 1, 'above'), visible: !hidden })
  doc.nodes.other = createNode({ id: 'other', layerId: layer === 'above' ? 'above' : doc.layers[0].id, kind: 'box', x: place.x, z: place.z, label: 'Other', size: { width: 60, depth: 30 } })
}

const strandsOf = (doc: ArchDocument): ID[] => [...getRoutes(doc)].filter(([, route]) => cableOf(route)).map(([id]) => id)

/** Where the text of the first connector stands while it is a strand: on its own stretch, off the trunk. */
const textOfFirstStrand = (): { x: number; z: number } => getRoutes(fourRows(true)).get('c0')!.labelAt

/** What the check says of lines through shapes and of texts on shapes, in short: the kind, the connectors and the shapes of each sentence. */
const said = (doc: ArchDocument): string[] =>
  checkDocument(doc)
    .filter((found) => found.kind === 'through' || found.kind === 'label')
    .map((found) => `${found.kind} of ${found.connectors?.join(' ')} at ${found.shapes.join(' ')}`)

describe('a bundle and the shapes of other layers, which lie under it in the flat view', () => {
  it('lays no strand over a shape of another layer under the trunk: no bundle is drawn, the cause is that a shape stands where it would run, and the check says what it says with bundling off', () => {
    const under = otherAt({ x: 440, z: 0 }, 'above')
    expect(strandsOf(fourRows(true))).toEqual(CONNECTORS)
    const bundled = fourRows(true, under)
    expect(strandsOf(bundled)).toEqual([])
    expect(laysCable(bundled)).toBe(false)
    expect(whyNoCable(bundled)).toBe('blocked')
    expect(checkDocument(bundled)).toEqual(checkDocument(fourRows(false, under)))
    expect(checkDocument(bundled)).toEqual([])
  })

  it('a shape of another layer where one strand would bend to the trunk keeps that connector out, as a shape of its own layer does, and the other three keep their lanes', () => {
    const there = otherAt(textOfFirstStrand(), 'above')
    const bundled = fourRows(true, there)
    expect(strandsOf(bundled)).toEqual(['c1', 'c2', 'c3'])
    expect(strandsOf(fourRows(true, otherAt(textOfFirstStrand(), 'same')))).toEqual(['c1', 'c2', 'c3'])
    for (const id of ['c1', 'c2', 'c3']) expect(getRoutes(bundled).get(id)!.samples).toEqual(getRoutes(fourRows(true)).get(id)!.samples)
    expect(getRoutes(bundled).get('c0')!.samples).toEqual(getRoutes(fourRows(false, there)).get('c0')!.samples)
    expect(checkDocument(bundled)).toEqual([])
    expect(checkDocument(fourRows(false, there))).toEqual([])
  })

  it.each(['above', 'same'] as const)('a shape (%s) that the line of a strand passes by and its text would lie on keeps that connector out; without a text it is a strand', (layer) => {
    const text = textOfFirstStrand()
    // Beside the line, where it has passed: under a corner of the text alone.
    const beside = otherAt({ x: text.x + 45, z: text.z + 20 }, layer)
    expect(strandsOf(fourRows(true, beside, true))).toEqual(CONNECTORS)
    const bundled = fourRows(true, beside)
    expect(strandsOf(bundled)).toEqual(['c1', 'c2', 'c3'])
    expect(said(bundled)).toEqual(said(fourRows(false, beside)))
  })

  it('a shape of another layer that lies on an end shape of a connector and under the bend of its strand keeps that connector out, and the check says what it says with bundling off', () => {
    const bend = getRoutes(fourRows(true, undefined, true)).get('c0')!.samples.find((at) => at.z > -125 && at.z < -95)!
    // From over a corner of the first shape of the west zone to under the bend of its strand: below the level line of the connector alone.
    const onAnEnd = (doc: ArchDocument) => {
      doc.layers.push(createLayer('Above', 1, 'above'))
      doc.nodes.other = createNode({ id: 'other', layerId: 'above', kind: 'box', x: (bend.x + 70) / 2, z: -110, label: '', size: { width: bend.x - 30, depth: 30 } })
    }
    const bundled = fourRows(true, onAnEnd, true)
    expect(said(bundled)).toEqual(said(fourRows(false, onAnEnd, true)))
    expect(said(bundled)).toEqual([])
    expect(strandsOf(bundled)).toEqual(['c1', 'c2', 'c3'])
  })

  it('a shape of a hidden layer counts as one of a shown layer: the bundle is the same whether the layer is shown or not', () => {
    expect(strandsOf(fourRows(true, otherAt({ x: 440, z: 0 }, 'above', true)))).toEqual([])
  })

  it('a shape of another layer that stands clear of the bundle changes nothing', () => {
    const clear = fourRows(true, otherAt({ x: 440, z: 400 }, 'above'))
    expect(strandsOf(clear)).toEqual(CONNECTORS)
    for (const id of CONNECTORS) expect(getRoutes(clear).get(id)!.samples).toEqual(getRoutes(fourRows(true)).get(id)!.samples)
  })

  it('wherever a shape of another layer stands between the two zones, the check finds no line through a shape and no text on a shape with bundling on that it does not find with it off', () => {
    let places = 0
    let kept = 0
    for (let x = 160; x <= 720; x += 70) {
      for (let z = -180; z <= 180; z += 45) {
        const there = otherAt({ x, z }, 'above')
        const on = said(fourRows(true, there))
        const off = said(fourRows(false, there))
        expect(on.filter((sentence) => !off.includes(sentence)), `the shape at ${x}, ${z}`).toEqual([])
        places++
        if (strandsOf(fourRows(true, there)).length < CONNECTORS.length) kept++
      }
    }
    // The walk met places that keep a connector out and places that keep none.
    expect(places).toBe(81)
    expect(kept).toBeGreaterThan(10)
    expect(kept).toBeLessThan(places)
  })
})
