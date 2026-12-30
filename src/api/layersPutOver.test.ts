import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LAY_APART_TYPED } from './layersOver'
import { applyOps } from './ops'

/** What a batch says once where it puts shapes of different layers over one another. The shop is made up. */

const layers = ['Stores', 'Front'].map((name) => ({ op: 'addLayer', name }))
/** So many shelves of the stores, each with a counter of the front right over it. */
const counters = (count: number, first = 0) =>
  Array.from({ length: count }, (_, nth) => nth + first).flatMap((nth) =>
    ['Stores', 'Front'].map((layer) => ({ op: 'addShape', label: `${layer} ${nth}`, layer, position: { x: nth * 400, z: 0 } })),
  )
const said = (warnings: readonly string[]): string[] => warnings.filter((line) => line.includes('over one another in the flat view'))
const apply = (ops: unknown[], doc: ArchDocument = createDocument('Bicycle shop')) => applyOps(doc, ops)

describe('a batch that puts shapes of different layers over one another', () => {
  it('says so once, with how many pairs and the operation that reads both', () => {
    expect(said(apply([...layers, ...counters(12)]).warnings)).toEqual([
      `12 pairs of shapes on different layers lie over one another in the flat view. Right in 3D; to read both: ${LAY_APART_TYPED}.`,
    ])
    expect(said(apply([...layers, ...counters(1)]).warnings)).toEqual([
      `1 pair of shapes on different layers lies over one another in the flat view. Right in 3D; to read both: ${LAY_APART_TYPED}.`,
    ])
  })

  it('names an operation that is taken as it is written', () => {
    const { doc } = apply([...layers, ...counters(2)])
    expect(applyOps(doc, [JSON.parse(LAY_APART_TYPED)]).doc.settings.layersApart).toBe(true)
  })

  it('says nothing where the drawing lays its layers apart, by this batch or before it', () => {
    expect(said(apply([{ op: 'setSettings', layersApart: true }, ...layers, ...counters(3)]).warnings)).toEqual([])
    const { doc } = apply([{ op: 'setSettings', layersApart: true }, ...layers])
    expect(said(apply(counters(3), doc).warnings)).toEqual([])
  })

  it('counts the pairs of this batch alone, and says nothing of those that lay so before', () => {
    const { doc } = apply([...layers, ...counters(3)])
    expect(said(apply([{ op: 'addShape', label: 'Bench', layer: 'Front', position: { x: 0, z: 900 } }], doc).warnings)).toEqual([])
    expect(said(apply(counters(1, 7), doc).warnings)[0]).toMatch(/^1 pair /)
  })

  it('says nothing of shapes beside one another, of one layer, or of a zone', () => {
    expect(said(apply([...layers, { op: 'addShape', label: 'Bench', layer: 'Front', position: { x: 0, z: 0 } }, { op: 'addShape', label: 'Shelf', layer: 'Stores', position: { x: 400, z: 0 } }]).warnings)).toEqual([])
    expect(said(apply([...layers, { op: 'addShape', kind: 'zone', label: 'Yard', layer: 'Stores', position: { x: 0, z: 0 }, size: { width: 600, depth: 400 } }, { op: 'addShape', label: 'Bench', layer: 'Front', position: { x: 0, z: 0 } }]).warnings)).toEqual([])
  })

  it('counts the same in a column of shapes as in a row of them', () => {
    const turned = counters(12).map((op) => ({ ...op, position: { x: op.position.z, z: op.position.x } }))
    expect(said(apply([...layers, ...turned]).warnings)[0]).toMatch(/^12 pairs /)
  })

  it('is no reason for "strict" to refuse a batch', () => {
    const { warnings } = applyOps(createDocument('Bicycle shop'), [...layers, ...counters(2)], { strict: true })
    expect(said(warnings)).toHaveLength(1)
  })
})
