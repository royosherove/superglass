import { describe, expect, it, vi } from 'vitest'
import { opened } from '../geometry/testing/sankeys'
import { createDocument, createLayer } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { withSankeyOf } from '../model/testing/sankeys'
import type { Link } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { barWords } from '../scene/sankey/labelPlace'
import { THIN_DOTS } from '../scene/sankey/thinBands'
import { buildFlatDiagram } from './flat/build'
import { flatten } from './flat/path'
import type { FlatBand } from './flat/types'
import { buildGlb, buildModel, GLB_SCALE } from './glb'
import type { GlbOptions, LabelPainter } from './glb'
import { readGlb, readMesh, withFileReader } from './testing/glbFile'

vi.mock(import('../scene/sankey/labelPlace'), async (real) => {
  const place = await real()
  return { ...place, barWords: vi.fn(place.barWords) }
})

/** A bakery: two things go into the dough, two come out of it, and a little of the loaves goes back. */
const BAKERY: readonly Link[] = [
  ['Flour', 'Dough', 60],
  ['Water', 'Dough', 30],
  ['Dough', 'Loaves', 55],
  ['Dough', 'Rolls', 25],
  ['Loaves', 'Dough', 5],
]

const BENDS = 'e-Dough-Rolls'
const GOES_BACK = 'e-Loaves-Dough'
const BLENDS = 'e-Flour-Dough'

/** The bakery on two layers: what comes out stands on the layer above; one band bends, one goes back, one turns from red. */
function bakery(): ArchDocument {
  const doc = withSankeyOf(createDocument('Bakery'), BAKERY)
  doc.layers.push(createLayer('Shop', 1, 'l_shop'))
  doc.nodes.Loaves.layerId = 'l_shop'
  doc.nodes.Rolls.layerId = 'l_shop'
  doc.edges[BENDS].bow = 40
  doc.edges[GOES_BACK].back = true
  doc.nodes.Flour.style.fill = '#e0533d'
  return opened(doc)
}

/** A long Sankey with a wide band, a band thinner than a line and a band of nought. */
function longOne(): ArchDocument {
  const doc = withSankeyOf(createDocument('Long'), [
    ['In', 'Mid', 4000],
    ['Mid', 'Out', 4000],
    ['In', 'Out', 1],
    ['In', 'Rest', 0],
  ])
  doc.sankeys!.sk1.along = 40_000
  return opened(doc)
}

/** The bands of a drawing as a saved flat file holds them, by their ids. */
const flatBands = (doc: ArchDocument): Map<string, FlatBand> => new Map(buildFlatDiagram(doc, { bands: true }).layers.flatMap((layer) => (layer.bands ?? []).map((band) => [band.id, band] as const)))

/** The name of the two bars of a band in a file. */
const ends = (doc: ArchDocument, id: string): string => `${doc.nodes[doc.edges[id].source.nodeId].label} to ${doc.nodes[doc.edges[id].target.nodeId].label}`

async function fileOf(doc: ArchDocument, options: GlbOptions = {}): Promise<Uint8Array> {
  return new Uint8Array(await (await buildGlb(doc, options)).arrayBuffer())
}

const near = (numbers: number[]): number[] => numbers.map((number) => Number(number.toFixed(4)))

describe('a Sankey in a saved 3D model file', () => {
  withFileReader()

  it('holds one ribbon a band, with the corners of the outline of the saved flat files, and no line', async () => {
    const doc = bakery()
    const bytes = await fileOf(doc)
    const names = readGlb(bytes).json.nodes.map((node) => node.name)
    const flat = flatBands(doc)
    expect([...flat.keys()].toSorted()).toEqual(Object.keys(doc.edges).toSorted())
    for (const [id, band] of flat) {
      const outlines = flatten(band.path)
      const corners = outlines.flat()
      const ribbon = readMesh(bytes, `${ends(doc, id)} band`)
      expect(names.filter((name) => name === `${ends(doc, id)} band`)).toHaveLength(1)
      expect(names).not.toContain(`${ends(doc, id)} line`)
      expect(ribbon.positions.map(([x, , z]) => near([x, z]))).toEqual(corners.map(({ x, y }) => near([x * GLB_SCALE, y * GLB_SCALE])))
      expect(ribbon.triangles).toHaveLength(corners.length - 2 * outlines.length)
      expect(new Set(ribbon.triangles.flat()).size).toBe(corners.length)
    }
    // The band that bends has the bend of the flat file, and the one that goes back runs against the flow.
    expect(flatBands({ ...doc, edges: { ...doc.edges, [BENDS]: { ...doc.edges[BENDS], bow: undefined } } }).get(BENDS)!.path).not.toEqual(flat.get(BENDS)!.path)
    expect(flat.get(GOES_BACK)!.to.x).toBeLessThan(flat.get(GOES_BACK)!.from.x)
  })

  it('a band within one layer lies level at the height of its connector, facing up', async () => {
    const doc = bakery()
    const bytes = await fileOf(doc)
    const ground = Number(((layerElevation(doc, doc.layers[0].id) + SANKEY_PICTURE.bandAbove) * GLB_SCALE).toFixed(5))
    for (const id of [BLENDS, 'e-Water-Dough']) {
      const ribbon = readMesh(bytes, `${ends(doc, id)} band`)
      expect([...new Set(ribbon.positions.map(([, y]) => Number((y + ribbon.translation[1]).toFixed(5))))]).toEqual([ground])
      expect(new Set(ribbon.normals.map((normal) => normal.join(' ')))).toEqual(new Set(['0 1 0']))
    }
  })

  it('a band between two layers leaves its bar at the height of that bar and reaches the other at its height', async () => {
    const doc = bakery()
    const bytes = await fileOf(doc)
    const heightOf = (layer: string): number => Number(((layerElevation(doc, layer) + SANKEY_PICTURE.bandAbove) * GLB_SCALE).toFixed(5))
    const [ground, shop] = [heightOf(doc.layers[0].id), heightOf('l_shop')]
    expect(shop).toBeGreaterThan(ground)
    for (const [id, from, to] of [[BENDS, ground, shop], ['e-Dough-Loaves', ground, shop], [GOES_BACK, shop, ground]] as const) {
      const ribbon = readMesh(bytes, `${ends(doc, id)} band`)
      const heights = ribbon.positions.map(([, y]) => Number((y + ribbon.translation[1]).toFixed(5)))
      const steps = heights.length / 2
      // Both corners of a step lie at one height, and the steps go one way from the height of one bar to the other.
      const along = heights.slice(0, steps)
      expect(heights.slice(steps).toReversed()).toEqual(along)
      expect([along[0], along[steps - 1]]).toEqual([from, to])
      expect(along.toSorted((a, b) => (to > from ? a - b : b - a))).toEqual(along)
      expect(new Set(along).size).toBeGreaterThan(8)
      for (const [, up] of ribbon.normals) expect(up).toBeGreaterThan(0)
    }
  })

  it('a band wears its colour at the strength of the flat files, seen from both sides, and turns where its ends differ', async () => {
    const doc = bakery()
    const bytes = await fileOf(doc)
    const { json } = readGlb(bytes)
    const flat = flatBands(doc)
    const materialOf = (id: string) => json.materials[json.meshes[json.nodes.find((node) => node.name === `${ends(doc, id)} band`)!.mesh!].primitives[0].material!]
    for (const [id, band] of flat) {
      const material = materialOf(id)
      expect(material.doubleSided).toBe(true)
      expect(material.alphaMode).toBe('BLEND')
      expect(material.pbrMetallicRoughness?.baseColorFactor?.[3]).toBeCloseTo(band.opacity, 5)
      expect(readMesh(bytes, `${ends(doc, id)} band`).attributes.includes('COLOR_0')).toBe(band.blend !== undefined)
    }
    expect(flat.get(BLENDS)!.blend).toBeDefined()
    expect(flat.get(BENDS)!.blend).toBeUndefined()
    expect(materialOf(BENDS).name).toContain(flat.get(BENDS)!.colour.from)
  })

  it('a band has 96 triangles at the most and a band of nought 256, however long it is', async () => {
    const doc = longOne()
    const bytes = await fileOf(doc)
    const flat = flatBands(doc)
    const triangles = (id: string): number => readMesh(bytes, `${ends(doc, id)} band`).triangles.length
    expect(flat.get('e-In-Mid')!.kind).toBe('band')
    expect(flat.get('e-In-Out')!.kind).toBe('hairline')
    expect(flat.get('e-In-Rest')!.kind).toBe('nought')
    expect(triangles('e-In-Mid')).toBe(SANKEY_PICTURE.mesh.most * 2)
    expect(triangles('e-In-Out')).toBe(SANKEY_PICTURE.mesh.most * 2)
    expect(triangles('e-In-Rest')).toBe(THIN_DOTS.most * 2)
    expect([SANKEY_PICTURE.mesh.most * 2, THIN_DOTS.most * 2]).toEqual([96, 256])
  })

  it('a band of which a bar is not shown is laid nowhere, as in the flat files', async () => {
    const doc = bakery()
    const shownNodeIds = ['Flour', 'Water', 'Dough', 'Loaves']
    const names = readGlb(await fileOf(doc, { shownNodeIds })).json.nodes.map((node) => node.name)
    expect(names).toContain(`${ends(doc, BLENDS)} band`)
    expect(names.filter((name) => name?.startsWith(ends(doc, BENDS)))).toEqual([])
  })

  it('the text of a band is the label of its connector, where the line of a connector has it', () => {
    const doc = bakery()
    doc.edges[BLENDS].label = 'by the sack'
    const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })
    const { root, dispose } = buildModel(doc, {}, paint)
    const plain = buildModel({ ...doc, sankeys: undefined, edges: { [BLENDS]: { ...doc.edges[BLENDS], sankey: undefined } } }, {}, paint)
    const label = root.getObjectByName(`${ends(doc, BLENDS)} label`)
    expect(label).toBeDefined()
    expect(label!.parent!.children.map((child) => child.name)).toEqual([`${ends(doc, BLENDS)} band`, `${ends(doc, BLENDS)} label`])
    expect(plain.root.getObjectByName(`${ends(doc, BLENDS)} label`)).toBeDefined()
    dispose()
    plain.dispose()
  })

  it('the words beside the bars are measured for no model file: it holds the bands alone', () => {
    const doc = bakery()
    expect(flatBands(doc).size).toBe(BAKERY.length)
    expect(vi.mocked(barWords).mock.calls.length).toBeGreaterThan(0)
    vi.mocked(barWords).mockClear()
    buildModel(doc).dispose()
    expect(vi.mocked(barWords)).not.toHaveBeenCalled()
  })

  it('a drawing with no Sankey is written as before: lines, and no ribbon', async () => {
    const doc = bakery()
    const plain: ArchDocument = { ...doc, sankeys: undefined, edges: Object.fromEntries(Object.entries(doc.edges).map(([id, edge]) => [id, { ...edge, sankey: undefined }])) }
    const names = readGlb(await fileOf(plain)).json.nodes.map((node) => node.name)
    expect(names.filter((name) => name?.endsWith(' band'))).toEqual([])
    expect(names.filter((name) => name?.endsWith(' line'))).toHaveLength(BAKERY.length)
  })
})
