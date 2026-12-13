import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { FRONT_PIXELS } from '../../solid/front'
import { BICYCLE, LEGO_PERSON } from '../../solid/testing/figures'
import { shapesOfDeck } from '../pptx'
import { shapesOfSvg } from '../svg'
import { encodePng } from './artRaster'
import { picturesCounted, solidMark, solidPicture, solidPictures } from './solid'
import { figure, figuresOnLayers, onBase, shapeOf } from './figures.testkit'

vi.mock('./artRaster', async (original) => {
  const real = await original<typeof import('./artRaster')>()
  return { ...real, encodePng: vi.fn(real.encodePng) }
})

/** More than any drawing of these rows needs: every sheet is weighed. */
const ALL = 1_000

/** How many times the one encoder of PNGs was asked. */
const painted = (): number => vi.mocked(encodePng).mock.calls.length

/** The pixels of a PNG, read from its head. */
function pixelsOf(dataUrl: string | null): { width: number; height: number } {
  const head = Buffer.from((dataUrl as string).slice('data:image/png;base64,'.length, 'data:image/png;base64,'.length + 44), 'base64')
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
}

describe('picturesCounted: what the pictures of shapes made of parts count for, before one is painted', () => {
  it('counts one for each different figure and one for a figure that stands many times', () => {
    const layerId = 'l'
    const different = Array.from({ length: 7 }, (_, at) => shapeOf(`n_${at}`, layerId, figure(at)))
    const same = Array.from({ length: 40 }, (_, at) => shapeOf(`s_${at}`, layerId, figure(0)))
    expect(picturesCounted(different, ALL)).toBe(7)
    expect(picturesCounted(same, ALL)).toBe(1)
    expect(picturesCounted([...different, ...same], ALL)).toBe(7)
  })

  it('counts none for a plain shape, an artwork shape without parts and a 3D model', () => {
    const plain = createNode({ id: 'plain', layerId: 'l', label: 'Plain' })
    const artwork = createNode({ id: 'art', layerId: 'l', artSvg: '<svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>' })
    const model: NodeItem = { ...createNode({ id: 'model', layerId: 'l' }), kind: 'art', file: 'f_model' }
    expect(artwork.kind).toBe('art')
    expect(picturesCounted([plain, artwork, model], ALL)).toBe(0)
  })

  it('counts less for one layer that is asked for and nothing of a hidden layer', () => {
    const doc = figuresOnLayers()
    // The person, the bicycle and the other figure: the person stands twice, and the hidden layer is not drawn.
    expect(picturesCounted(shapesOfSvg(doc), ALL)).toBe(3)
    expect(picturesCounted(shapesOfSvg(doc, { layerIds: ['l_upper'] }), ALL)).toBe(2)
    expect(picturesCounted(shapesOfSvg(doc, { layerIds: ['l_hidden'] }), ALL)).toBe(1)
  })

  it('counts the diagrams inside for a deck, and not for an SVG nor for a deck that leaves them out', () => {
    const doc = figuresOnLayers()
    // One more for the figure inside; the bicycle inside is the picture of the bicycle outside.
    expect(picturesCounted(shapesOfDeck(doc), ALL)).toBe(4)
    expect(picturesCounted(shapesOfDeck(doc, { includeSubDiagrams: false }), ALL)).toBe(3)
    expect(picturesCounted(shapesOfSvg(doc), ALL)).toBe(3)
  })

  it('counts a tall figure on a base a hundred times as wide as deep for about a hundred, and on its own base for one', () => {
    const person = shapeOf('person', 'l', LEGO_PERSON)
    const { depth } = person.size
    expect(picturesCounted([person], ALL)).toBe(1)
    const long = picturesCounted([onBase(person, depth * 100, depth)], ALL)
    expect(long).toBeGreaterThan(50)
    expect(long).toBeLessThan(200)
    // A wide figure fills more of such a base: it counts for less than the tall one.
    const bicycle = shapeOf('bicycle', 'l', BICYCLE)
    const wide = picturesCounted([onBase(bicycle, bicycle.size.depth * 100, bicycle.size.depth)], ALL)
    expect(wide).toBeGreaterThan(1)
    expect(wide).toBeLessThan(long)
  })

  it('counts each sheet for as many usual squares as the PNG of the painter holds', async () => {
    const person = shapeOf('person', 'l', LEGO_PERSON)
    const bicycle = shapeOf('bicycle', 'l', BICYCLE)
    const stood = [person, bicycle, onBase(person, 900, 60), onBase(person, 60, 700), onBase(bicycle, 1_300, 90, 400), onBase(shapeOf('one', 'l', figure(5)), 333, 47)]
    for (const shape of stood) {
      const { width, height } = pixelsOf(await solidPicture((solidMark(shape) as { href: string }).href))
      expect(picturesCounted([shape], ALL)).toBe(Math.max(1, Math.ceil((width * height) / FRONT_PIXELS ** 2)))
    }
  })

  it('counts a sheet that is no number as more than any bound', () => {
    const flat = onBase(shapeOf('person', 'l', LEGO_PERSON), 120, 120, 0)
    expect(picturesCounted([flat], ALL)).toBe(Number.POSITIVE_INFINITY)
  })

  it('weighs no sheet once the different pictures are more than it was told to weigh', () => {
    // Each of these counts for about a hundred when it is weighed.
    const long = Array.from({ length: 6 }, (_, at) => onBase(shapeOf(`n_${at}`, 'l', figure(at)), 3_000, 30))
    expect(picturesCounted(long, 6)).toBeGreaterThan(6 * 50)
    expect(picturesCounted(long, 5)).toBe(6)
  })
})

describe('solidPictures: the pictures that are painted for an SVG', () => {
  beforeEach(() => {
    vi.mocked(encodePng).mockClear()
  })

  it('paints one picture for each of forty different figures, one for a figure that stands forty times, and those of the shapes it is handed alone', async () => {
    const doc = createDocument('Forty')
    const layerId = doc.layers[0].id
    // From 100 on: figures that no other row has painted.
    for (let at = 0; at < 40; at++) doc.nodes[`n_${at}`] = shapeOf(`n_${at}`, layerId, figure(100 + at))
    for (let at = 0; at < 40; at++) doc.nodes[`s_${at}`] = shapeOf(`s_${at}`, layerId, figure(200))
    const different = Object.values(doc.nodes).slice(0, 40)
    const same = Object.values(doc.nodes).slice(40)

    expect((await solidPictures(doc, different)).size).toBe(40)
    expect(painted()).toBe(40)
    expect((await solidPictures(doc, same)).size).toBe(1)
    expect(painted()).toBe(41)
    // Handed nothing, it paints for every shape of the diagram, as the app asks it.
    expect((await solidPictures(doc)).size).toBe(41)
    expect(painted()).toBe(82)
  })

  it('paints for the shapes that an SVG of one layer draws, and for no shape of another layer', async () => {
    const doc = figuresOnLayers()
    const pictures = await solidPictures(doc, shapesOfSvg(doc, { layerIds: ['l_upper'] }))
    expect(painted()).toBe(2)
    expect([...pictures.keys()].sort()).toEqual([solidMark(doc.nodes.again)?.href, solidMark(doc.nodes.other)?.href].sort())
  })
})
