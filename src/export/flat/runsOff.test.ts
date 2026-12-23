import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut } from '../../art/drawn'
import type { Hears } from '../../art/drawn'
import { runInBox } from '../../art/run'
import { freehandSet } from '../../freehand/on'
import { inMode } from '../../look/iconMode'
import { FILL_RUN_WORDS, shapeFillRun } from '../../model/fillRun'
import { floorOpacity } from '../../model/floorOpacity'
import type { NodeItem, NodeStyle } from '../../model/types'
import { PLUM, runs, SAND, vat, vats, withEach } from '../testing/boxesThatRun'
import { buildFlatDiagram } from './build'
import { drawingOfPicture, MIDDLE, tileThatRuns } from './runByHand.testkit'
import { fillRunForAFile, pictureInOneColour, picturesInOneColour } from './runsOff'
import { TILE_ART } from './testDiagrams'

/*
 * A writer that cannot draw a fill that runs from one colour to the next (a gradient) is handed each picture
 * without its runs, and whoever makes the file hears of each shape on which a run would have been drawn.
 */

/** A hearer that keeps what it was told. */
function hearer(): { tell: Hears; told: Parameters<Hears>[] } {
  const told: Parameters<Hears>[] = []
  return { tell: (...heard) => void told.push(heard), told }
}

const saysARun = (element: object): boolean => 'run' in element

describe('a picture for a writer that draws no gradient', () => {
  it('keeps the flat colour of an element whose fill runs, says no run of it, and tells of the shape', () => {
    const { art } = tileThatRuns(9, 'body')
    const { tell, told } = hearer()
    const plain = pictureInOneColour(art, MIDDLE, 'n1', tell)
    expect(plain.elements.some(saysARun)).toBe(false)
    expect(plain.elements.map((element) => element.fill)).toEqual([MIDDLE, MIDDLE])
    expect(told).toEqual([['run-one-colour', 'n1']])
    // The picture that was handed in still says its run: every other painter reads it there.
    expect(art.elements.some(saysARun)).toBe(true)
  })

  it('tells of a run wherever the colour is written, in capitals too', () => {
    const { tell, told } = hearer()
    pictureInOneColour(tileThatRuns(10, 'body').art, MIDDLE.toUpperCase(), 'n1', tell)
    expect(told).toHaveLength(1)
  })

  it('hands the same picture back for the same picture', () => {
    const { art } = tileThatRuns(11, 'body')
    expect(pictureInOneColour(art, MIDDLE, 'n1', () => {})).toBe(pictureInOneColour(art, '#123456', 'n2', () => {}))
  })

  it('tells nothing of a body in a colour of the person’s, and still takes its run off', () => {
    const { tell, told } = hearer()
    const plain = pictureInOneColour(tileThatRuns(12, 'body').art, '#22aa55', 'n1', tell)
    expect(told).toEqual([])
    expect(plain.elements.some(saysARun)).toBe(false)
  })

  it.each([
    ['mono', 'body', 13],
    ['mono', 'detail', 16],
    ['outline', 'body', 17],
    ['outline', 'detail', 18],
  ] as const)('tells nothing of a picture in "%s" whose %s runs: the mode paints one colour', (mode, on, disc) => {
    const { tell, told } = hearer()
    const inInk = inMode(tileThatRuns(disc, on).art, null, mode, MIDDLE, '#101010')
    expect(pictureInOneColour(inInk, MIDDLE, 'n1', tell)).toBe(inInk)
    expect(told).toEqual([])
  })
})

describe('a flat drawing for a writer that draws no gradient', () => {
  it('is the very drawing that came where no picture runs, and nothing is told', () => {
    const flat = buildFlatDiagram(drawingOfPicture(TILE_ART, 2))
    const { tell, told } = hearer()
    expect(picturesInOneColour(flat, tell)).toBe(flat)
    expect(told).toEqual([])
  })

  it('holds each picture without its runs, and the file says so once however many shapes wear one', async () => {
    const flat = buildFlatDiagram(drawingOfPicture(tileThatRuns(14, 'body').text, 3))
    const { made, leftOut } = await hearingWhatADocumentLeavesOut(async (hear) => picturesInOneColour(flat, hear))
    const pictures = made.layers.flatMap((layer) => layer.shapes.map((shape) => shape.art))
    expect(pictures).toHaveLength(3)
    expect(pictures.some((art) => art === null || art.elements.some(saysARun))).toBe(false)
    expect(leftOut).toBe('Each gradient is one colour in this file: the colour at its middle.')
  })

  it('tells of the shapes that wear the picture’s own colour and not of one in a colour of the person’s', () => {
    const doc = drawingOfPicture(tileThatRuns(15, 'body').text, 3)
    doc.nodes.n2.style.fill = '#22aa55'
    const { tell, told } = hearer()
    picturesInOneColour(buildFlatDiagram(doc), tell)
    expect(told).toEqual([
      ['run-one-colour', 'n1'],
      ['run-one-colour', 'n3'],
    ])
  })
})

/** The parts of the shapes of a flat drawing, each list by the id of its shape. */
const partsOf = (flat: ReturnType<typeof buildFlatDiagram>): Record<string, ReturnType<typeof buildFlatDiagram>['layers'][number]['shapes'][number]['parts']> =>
  Object.fromEntries(flat.layers.flatMap((layer) => layer.shapes.map((shape) => [shape.id, shape.parts])))

describe('the run of a fill for a file', () => {
  /** A style as code may build it in memory: both ends of a run, and a fill that no file would hold. */
  const styleWith = (fill: unknown): NodeStyle => ({ ...vat(vats(0), 1).style, [FILL_RUN_WORDS.from]: PLUM, [FILL_RUN_WORDS.to]: SAND, fill }) as NodeStyle

  it.each([
    ['no fill', undefined],
    ['a fill that is a number', 0x7a2e63],
  ])('is nothing, and nothing is thrown, on a style with %s', (_, fill) => {
    expect(fillRunForAFile({ kind: 'box', style: styleWith(fill) })).toBeUndefined()
  })

  it('is the run that the shape draws', () => {
    const box = runs(vat(vats(0), 1))
    expect(fillRunForAFile(box)).toEqual(shapeFillRun(box))
    expect(fillRunForAFile(box)?.stops.map((stop) => stop.color)).toEqual([PLUM, SAND])
  })

  it('is nothing where both ends are one colour: the stage shows one colour there', () => {
    const box = vat(vats(0), 1)
    const alike: NodeItem = { ...box, style: { ...box.style, fill: PLUM, [FILL_RUN_WORDS.from]: PLUM, [FILL_RUN_WORDS.to]: PLUM.toUpperCase() } }
    expect(shapeFillRun(alike)).toBeDefined()
    expect(fillRunForAFile(alike)).toBeUndefined()
  })
})

describe('the flat drawing of a box whose fill runs', () => {
  it('bears on its body the run that the shape draws, in the units of the shape, and on no other part', () => {
    const doc = vats(2, runs)
    const { v1 } = partsOf(buildFlatDiagram(doc))
    const { width, depth } = doc.nodes.v1.size
    const asked = shapeFillRun(doc.nodes.v1)
    if (!asked) throw new Error('The vat draws no run.')
    expect(v1.map((part) => [part.role, part.run])).toEqual([['body', runInBox(asked, { x: -width / 2, y: -depth / 2, width, height: depth })]])
    expect(v1[0].run).toMatchObject({ kind: 'linear', x1: -width / 2, y1: 0, x2: width / 2, y2: 0 })
  })

  it('keeps the run on the body under a set that draws lines by hand, and lays none on the line of the pen', () => {
    const doc = vats(1, runs)
    doc.settings.shapeTheme = freehandSet() ?? doc.settings.shapeTheme
    const { v1 } = partsOf(buildFlatDiagram(doc))
    expect(v1.length).toBeGreaterThan(1)
    expect(v1.filter((part) => part.run !== undefined).map((part) => part.role)).toEqual(['body'])
  })

  it('has every part of a box that does not run as it was, with not one key more', () => {
    const parts = Object.values(partsOf(buildFlatDiagram(vats(2)))).flat()
    expect(parts).toHaveLength(2)
    for (const part of parts) expect(Object.keys(part)).toEqual(['role', 'path', 'fill', 'stroke', 'strokeWidth', 'dash'])
  })

  it('bears the run on the body of a zone whose fill runs, as on the body of a box, and on no other part', () => {
    const doc = vats(2, runs, 'zone')
    const { v1 } = partsOf(buildFlatDiagram(doc))
    const { width, depth } = doc.nodes.v1.size
    const asked = shapeFillRun(doc.nodes.v1)
    if (!asked) throw new Error('The zone draws no run.')
    expect(v1.filter((part) => part.run !== undefined).map((part) => [part.role, part.run])).toEqual([['body', runInBox(asked, { x: -width / 2, y: -depth / 2, width, height: depth })]])
  })

  it('says with the run on the floor of a zone how strong the stage draws that floor, and no strength with the run on a box', () => {
    const doc = vats(1, runs, 'zone')
    const floor = partsOf(buildFlatDiagram(doc)).v1.find((part) => part.run !== undefined)
    expect(floor?.fillOpacity).toBe(floorOpacity(doc.nodes.v1, true))
    expect(floor?.fillOpacity).toBeGreaterThan(doc.nodes.v1.style.opacity)
    expect(partsOf(buildFlatDiagram(vats(1, runs))).v1.map((part) => part.fillOpacity)).toEqual([undefined])
  })

  it('hands a writer that draws no gradient the floor of a zone without its run and without that strength: the drawing of the zone in one colour', () => {
    const { tell, told } = hearer()
    const inOneColour = vats(2, undefined, 'zone')
    expect(picturesInOneColour(buildFlatDiagram(withEach(inOneColour, runs)), tell)).toEqual(buildFlatDiagram(inOneColour))
    expect(told).toHaveLength(2)
  })

  it.each(['cylinder', 'note', 'image'] as const)('lays no run on a part of a shape of the kind "%s" that wears the words', (kind) => {
    const parts = Object.values(partsOf(buildFlatDiagram(vats(2, runs, kind)))).flat()
    expect(parts.length).toBeGreaterThan(0)
    expect(parts.some((part) => 'run' in part)).toBe(false)
  })
})

describe('a flat drawing of fills that run, for a writer that draws no gradient', () => {
  it('bears no run on any part, and tells once of each shape whose fill runs, by its id', () => {
    const doc = vats(3, runs)
    doc.nodes.v2 = vat(doc, 2)
    const { tell, told } = hearer()
    const plain = picturesInOneColour(buildFlatDiagram(doc), tell)
    const parts = Object.values(partsOf(plain)).flat()
    expect(parts).toHaveLength(3)
    expect(parts.some((part) => 'run' in part)).toBe(false)
    expect(told).toEqual([
      ['run-one-colour', 'v1'],
      ['run-one-colour', 'v3'],
    ])
  })

  it('hands back the shapes that do not run as they came, beside one that runs', () => {
    const doc = vats(3)
    doc.nodes.v3 = runs(doc.nodes.v3)
    const flat = buildFlatDiagram(doc)
    const plain = picturesInOneColour(flat, hearer().tell)
    const [before, after] = [flat, plain].map((drawing) => drawing.layers.flatMap((layer) => layer.shapes))
    expect(after.map((shape, at) => shape === before[at])).toEqual([true, true, false])
  })

  it('hands a drawing in which no fill runs back as it came, and tells nothing', () => {
    const flat = buildFlatDiagram(vats(3))
    const { tell, told } = hearer()
    expect(picturesInOneColour(flat, tell)).toBe(flat)
    expect(told).toEqual([])
  })
})
