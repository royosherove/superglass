import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut } from '../../art/drawn'
import type { Hears } from '../../art/drawn'
import { inMode } from '../../look/iconMode'
import { buildFlatDiagram } from './build'
import { drawingOfPicture, MIDDLE, tileThatRuns } from './runByHand.testkit'
import { pictureInOneColour, picturesInOneColour } from './runsOff'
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
    expect(leftOut).toBe('Each gradient of a picture is one colour in this file: the colour at its middle.')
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
