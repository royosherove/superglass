import JSZip from 'jszip'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { binaryStl, cube } from '../solid/model/testing/figures'
import { readModelsHere } from '../solid/model/testing/readHere'
import { loadedWith } from '../testing/imports'
import { solidPictures } from './flat/solid'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'
import { drawingWithModel, MODEL } from './testing/modelDrawing'

/**
 * A 3D model in the exports that are made where there is no page: the server's and the command line's SVG and
 * slides. Nothing has said where a stage's hold is: no triangle of a model is read, the hold is not asked, and
 * the model is its base and its name.
 */

const asked = vi.hoisted(() => ({ body: vi.fn(), picture: vi.fn(), hold: vi.fn() }))

vi.mock('../solid/model', async (original) => {
  const real = await original<typeof import('../solid/model')>()
  const spied = <F extends (...given: never[]) => unknown>(spy: () => void, read: F): F => ((...given) => (spy(), read(...given))) as F
  return { ...real, bodyOfStored: spied(asked.body, real.bodyOfStored), pictureOfStored: spied(asked.picture, real.pictureOfStored) }
})
vi.mock('../scene/nodes/modelsHeld', async (original) => {
  const real = await original<typeof import('../scene/nodes/modelsHeld')>()
  return { ...real, modelShown: (...given: Parameters<typeof real.modelShown>) => (asked.hold(), real.modelShown(...given)) }
})

let doc: ArchDocument

beforeAll(async () => {
  doc = await drawingWithModel(binaryStl(cube(20)), readModelsHere)
  for (const spy of Object.values(asked)) spy.mockClear()
})

describe('a 3D model in the exports made where there is no page', () => {
  it('the SVG draws its base and its name', async () => {
    const { svg } = renderSvg(doc, { solidPictures: await solidPictures(doc) })
    const cube = svg.slice(svg.indexOf('data-name="Cube"'))
    expect(cube.slice(0, cube.indexOf('</g>'))).toContain('<path')
    expect(cube.slice(0, cube.indexOf('</g>'))).not.toContain('<image')
    expect(svg).toContain('>Cube<')
    expect(svg).not.toContain('arch3d-model:')
  })

  it('the slides draw the figure of parts as a picture and the model as its base', async () => {
    const zip = await JSZip.loadAsync(await (await buildPptx(doc, { perLayerSlides: false })).arrayBuffer())
    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string')
    expect(slide.match(/<p:pic>/g)).toHaveLength(1)
    expect(slide).toContain('name="Cube"')
  })

  it('reads no triangle of the model and does not ask the stage for it', async () => {
    expect(doc.files![MODEL.file].data).toBeDefined()
    renderSvg(doc, { solidPictures: await solidPictures(doc) })
    await buildPptx(doc)
    expect(asked.body).not.toHaveBeenCalled()
    expect(asked.picture).not.toHaveBeenCalled()
    expect(asked.hold).not.toHaveBeenCalled()
  })

  it('what is loaded with the SVG and with the slides holds neither the stage\'s hold nor the reader of models, late imports among it', () => {
    for (const entry of ['src/export/svg.ts', 'src/export/pptx.ts']) {
      const { files } = loadedWith(entry)
      expect(files).toContain('src/export/modelsInHand.ts')
      expect(files.filter((file) => file.startsWith('src/scene/nodes/modelsHeld') || file.startsWith('src/scene/nodes/stageModels') || file.startsWith('src/solid/model/'))).toEqual([])
    }
  })
})
