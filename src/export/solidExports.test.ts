import { Box3, Vector3 } from 'three'
import type { Material } from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { BICYCLE, LEGO_PERSON } from '../solid/testing/figures'
import { partsOf } from '../solid/testing/partsOf'
import { buildFlatDiagram } from './flat/build'
import { collectFadedArtPictures, collectPictures } from './flat/pictures'
import { shownPicture, solidMark, solidPicture, solidPictures } from './flat/solid'
import { buildModel, GLB_SCALE } from './glb'
import { solidMesh } from './glbModel'
import { renderSvg } from './svg'

function drawing(): ArchDocument {
  const doc = createDocument('Custom shapes')
  const layerId = doc.layers[0].id
  doc.nodes.dev = createNode({ id: 'dev', layerId, kind: 'box', label: 'Dev', x: -300 })
  doc.nodes.lego = createNode({ id: 'lego', layerId, parts: partsOf(LEGO_PERSON) })
  doc.nodes.bike = createNode({ id: 'bike', layerId, parts: partsOf(BICYCLE), x: 300 })
  doc.edges.e1 = createEdge({ id: 'e1', source: 'dev', target: 'lego' })
  return doc
}

const shapesOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes)

/** The width and height a PNG says in its head. */
function pngSize(dataUrl: string): [number, number] {
  const bytes = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

describe('a shape of parts in the flat exports', () => {
  it('is marked with the key of its picture on the whole base, and draws no block under it', () => {
    const lego = shapesOf(drawing()).find((shape) => shape.id === 'lego')
    expect(lego).toMatchObject({ kind: 'art', name: 'Lego person', width: 120, height: 147, parts: [], art: null })
    expect(lego?.image).toMatchObject({ x: -60, y: -73.5, width: 120, height: 147, fitted: true })
    expect(lego?.image?.href.startsWith('arch3d-solid:120,147,147|')).toBe(true)
    expect(lego?.label?.text).toBe('Lego person')
  })

  it('ends a connector at the edge of the base, which is the picture\'s edge: none runs across the picture', () => {
    const connector = buildFlatDiagram(drawing()).layers.flatMap((layer) => layer.connectors).find((line) => line.id === 'e1')!
    const end = connector.points[connector.points.length - 1]
    expect(end.x).toBeLessThanOrEqual(-60)
    expect(end.x).toBeGreaterThan(-70)
  })

  it('leaves every other shape as it was', () => {
    const dev = shapesOf(drawing()).find((shape) => shape.id === 'dev')
    expect(dev?.image).toBeNull()
    expect(dev?.parts.length).toBeGreaterThan(0)
    expect(solidMark(createNode({ layerId: 'l', kind: 'box' }))).toBeNull()
  })

  it('makes the picture in the step that is awaited: a PNG of the front, with the proportions of the base', async () => {
    const doc = drawing()
    const lego = await solidPicture(solidMark(doc.nodes.lego)!.href)
    const bike = await solidPicture(solidMark(doc.nodes.bike)!.href)
    expect(pngSize(lego!)).toEqual([210, 257])
    expect(pngSize(bike!)).toEqual([256, 141])
    expect(await solidPicture('data:image/png;base64,AAAA')).toBeNull()
  })

  it('lays the front of a deep solid in the middle of its base, never stretched over it', async () => {
    const slab = createNode({ layerId: 'l', parts: partsOf({ superglass: 'shape/1', parts: [{ is: 'box', at: [0, 5, 0], size: [100, 10, 50] }] }) })
    expect(slab.size).toEqual({ width: 120, depth: 60, height: 12 })
    expect(pngSize((await solidPicture(solidMark(slab)!.href))!)).toEqual([256, 128])
  })

  it('hands the slides and the PDF the picture by that key', async () => {
    const flat = buildFlatDiagram(drawing())
    const key = solidMark(drawing().nodes.lego)!.href
    expect((await collectPictures([flat])).get(key)).toMatch(/^data:image\/png;base64,/)
    expect((await collectFadedArtPictures([flat])).get(key)).toMatch(/^data:image\/png;base64,/)
  })

  it('draws the picture in the SVG inside the group named as the shape, when its caller waited for it', async () => {
    const doc = drawing()
    const { svg } = renderSvg(doc, { solidPictures: await solidPictures(doc) })
    const group = svg.slice(svg.indexOf('data-name="Lego person"'))
    expect(group.slice(0, group.indexOf('</g>'))).toMatch(/<image [^>]*width="120" height="147"[^>]*xlink:href="data:image\/png;base64,/)
    expect(svg).not.toContain('arch3d-solid:')
  })

  it('never writes a key into a file: with no picture in hand the shape is its name alone', () => {
    const { svg } = renderSvg(drawing())
    expect(svg).not.toContain('arch3d-solid:')
    expect(svg).toContain('Lego person')
    expect(shownPicture('data:image/png;base64,AAAA', null)).toBe('data:image/png;base64,AAAA')
  })
})

describe('a shape of parts in the 3D model', () => {
  const material = (colour: string, opacity: number) => ({ name: `${colour}@${opacity}` }) as unknown as Material

  it('is the real solid, one object named as the shape, its triangles sorted by colour into ordinary materials', () => {
    const mesh = solidMesh(drawing().nodes.lego, 'Lego person', material)!
    expect(mesh.name).toBe('Lego person shape')
    expect(mesh.geometry.getAttribute('position').count / 3).toBe(324)
    expect((mesh.material as Material[]).map((made) => made.name)).toEqual(['#1f5fbf@1', '#d01c1f@1', '#f5c518@1'])
    expect(mesh.geometry.groups.map((group) => group.count / 3)).toEqual([24, 204, 96])
  })

  it('stands at the scale the stage draws it on its base', () => {
    const mesh = solidMesh(drawing().nodes.bike, 'Bicycle', material)!
    expect(mesh.geometry.getAttribute('position').count / 3).toBe(1244)
    expect(mesh.scale.x).toBeCloseTo(120 / 164, 2)
    expect(mesh.scale.y).toBe(mesh.scale.x)
  })

  it('is as wide and as tall as its base in the model, whose lengths are metres as those of every other shape are', () => {
    const { root } = buildModel(drawing())
    root.updateMatrixWorld(true)
    const sizeOf = (name: string): Vector3 => new Box3().setFromObject(root.getObjectByName(name)!).getSize(new Vector3()).divideScalar(GLB_SCALE)
    expect(drawing().nodes.lego.size).toMatchObject({ width: 120, height: 147 })
    expect(sizeOf('Lego person shape').x).toBeCloseTo(120, 1)
    expect(sizeOf('Lego person shape').y).toBeCloseTo(146.6, 1)
    expect(sizeOf('Dev shape').x).toBeCloseTo(drawing().nodes.dev.size.width, 1)
  })

  it('has a material a colour and a strength, and what is seen through comes last, the furthest part first', () => {
    const box = (z: number, colour: string, opacity?: number) => ({ is: 'box', at: [0, 10, z], size: [20, 20, 4], colour, ...(opacity && { opacity }) })
    const window = createNode({ layerId: 'l', style: { opacity: 0.5 }, parts: partsOf({ superglass: 'shape/1', parts: [box(10, '#0000ff', 0.4), box(0, '#0000ff'), box(-10, '#ff0000', 0.2)] }) })
    const said: string[] = []
    solidMesh(window, 'Window', (colour, opacity) => {
      said.push(`${colour} ${opacity}`)
      return { name: colour } as Material
    })
    expect(said).toEqual(['#0000ff 0.5', '#ff0000 0.1', '#0000ff 0.2'])
  })

  it('is nothing for a shape that has no parts', () => {
    expect(solidMesh(drawing().nodes.dev, 'Dev', material)).toBeNull()
  })
})
