// @vitest-environment jsdom
import JSZip from 'jszip'
import { Color as Light, SRGBColorSpace } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { binaryStl, cube } from '../solid/model/testing/figures'
import { readModelsHere } from '../solid/model/testing/readHere'
import { buildFlatDiagram } from './flat/build'
import { modelMark, modelPictures, solidPictures } from './flat/solid'
import { buildPdf } from './pdf'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'
import { drawingWithModel, heldFor, MODEL, openOnStage, pixelsOf, standsByModel } from './testing/modelDrawing'

/**
 * A 3D model in the flat exports that a page makes: the drawing is open on the stage, which has read the model
 * and has its flat picture in hand. (Without a page: modelNoPage.test.ts.)
 */

let doc: ArchDocument

beforeAll(async () => {
  doc = await drawingWithModel(binaryStl(cube(20)), readModelsHere)
  standsByModel(doc, 'twin')
  standsByModel(doc, 'red', { position: { x: 600, z: 0 }, style: { ...doc.nodes[MODEL.shape].style, fill: '#ff0000' } })
  await openOnStage(doc, readModelsHere)
})

const keyOf = (id: string): string => modelMark(doc.nodes[id], doc.files)!.href
const groupOf = (svg: string, name: string): string => {
  const group = svg.slice(svg.indexOf(`data-name="${name}"`))
  return group.slice(0, group.indexOf('</g>'))
}

describe('a 3D model in the flat exports of a page', () => {
  it('is known by a key that holds its hash, the fill and the base', () => {
    const { hash } = doc.files![MODEL.file]
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(keyOf(MODEL.shape)).toBe(`arch3d-model:${hash}|${doc.nodes[MODEL.shape].style.fill}|120,120,120`)
    expect(modelMark(doc.nodes[MODEL.shape], doc.files)).toMatchObject({ x: -60, y: -60, width: 120, height: 120, fitted: true })
    expect(modelMark(doc.nodes.lego, doc.files)).toBeNull()
  })

  it('paints two shapes of one model once', async () => {
    expect(keyOf('twin')).toBe(keyOf(MODEL.shape))
    const models = [...(await solidPictures(doc)).keys()].filter((key) => key.startsWith('arch3d-model:'))
    expect(models).toEqual([keyOf(MODEL.shape), keyOf('red')])
  })

  it('lays the picture the page has in hand in the middle of the base, in the fill of the shape', async () => {
    const pictures = await solidPictures(doc)
    const { body, picture } = heldFor(doc, MODEL.shape)!
    expect(body.plain).toBe(true)
    const red = pixelsOf(pictures.get(keyOf('red'))!)
    expect([red.width, red.height]).toEqual([picture!.width, picture!.height])
    const grey = pixelsOf(pictures.get(keyOf(MODEL.shape))!)
    const fill = doc.nodes[MODEL.shape].style.fill
    let painted = 0
    for (let at = 0; at < picture!.rgba.length; at += 4) {
      const [white, alpha] = [picture!.rgba[at], picture!.rgba[at + 3]]
      expect(red.rgba[at + 3]).toBe(alpha)
      if (alpha === 0) continue
      painted++
      // A white picture times pure red keeps its own light in red and none in green and blue.
      expect([...red.rgba.subarray(at, at + 3)]).toEqual([white, 0, 0])
      // As the stage's material multiplies a texture by its colour: in light, not in bytes.
      const lit = new Light().setRGB(white / 255, white / 255, white / 255, SRGBColorSpace).multiply(new Light(fill))
      expect(`#${[...grey.rgba.subarray(at, at + 3)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`).toBe(`#${lit.getHexString(SRGBColorSpace)}`)
    }
    expect(painted).toBeGreaterThan(1000)
  })

  it('the SVG holds one picture on the base of the model shape, and no block under it', async () => {
    const { svg } = renderSvg(doc, { solidPictures: await solidPictures(doc) })
    const cube = groupOf(svg, 'Cube')
    expect(cube.match(/<image /g)).toHaveLength(1)
    expect(cube).toMatch(/<image [^>]*x="-60" y="-60" width="120" height="120"[^>]*xlink:href="data:image\/png;base64,/)
    expect(cube).not.toContain('<path')
    expect(groupOf(svg, 'Lego person')).toMatch(/<image [^>]*xlink:href="data:image\/png;base64,/)
    expect(svg).toContain('>Cube<')
    expect(svg).not.toContain('arch3d-model:')
  })

  it('a model whose picture is not in hand is its base and its name, and its key is never written into a file', async () => {
    const notHere = structuredClone(doc)
    notHere.files![MODEL.file].hash = 'f'.repeat(64)
    const pictures = await solidPictures(notHere)
    expect([...pictures.keys()].filter((key) => key.startsWith('arch3d-model:'))).toEqual([])
    const { svg } = renderSvg(notHere, { solidPictures: pictures })
    expect(groupOf(svg, 'Cube')).not.toContain('<image')
    expect(groupOf(svg, 'Cube')).toContain('<path')
    expect(svg).toContain('>Cube<')
    expect(svg).not.toContain('arch3d-model:')
  })

  it('the slides hold the picture of the model as a picture of their own', async () => {
    const flat = buildFlatDiagram(doc, { modelPictures: await modelPictures(doc) })
    const cube = flat.layers[0].shapes.find((shape) => shape.id === MODEL.shape)!
    expect(cube.parts).toEqual([])
    expect(cube.image?.href).toMatch(/^data:image\/png;base64,/)
    const zip = await JSZip.loadAsync(await (await buildPptx(doc, { perLayerSlides: false })).arrayBuffer())
    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string')
    expect(slide.match(/<p:pic>/g)).toHaveLength(4)
    expect(slide).toContain('descr="Cube"')
  })

  it('the PDF holds the picture of the model', async () => {
    const withModel = await buildPdf(doc, { perLayerPages: false })
    const other = structuredClone(doc)
    other.files![MODEL.file].hash = 'f'.repeat(64)
    const without = await buildPdf(other, { perLayerPages: false })
    const images = async (pdf: Blob): Promise<number> => (Buffer.from(await pdf.arrayBuffer()).toString('latin1').match(/\/Subtype \/Image/g) ?? []).length
    expect(await images(withModel)).toBeGreaterThan(await images(without))
  })
})
