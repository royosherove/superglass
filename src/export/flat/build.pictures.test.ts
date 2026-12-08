import { describe, expect, it } from 'vitest'
import { hearingWhatIsLeftOut } from '../../art/drawn'
import type { Hears } from '../../art/drawn'
import { drawingWith } from '../../art/testing/drawingWith'
import { anExportUnderWay } from '../../art/testing/exportUnderWay'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../../art/testing/madePictures'
import { givenUpByARoom } from '../../art/testing/standInRoom'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'

/** What a flat export draws of an image shape: its picture, but for an SVG picture that asks a browser for more than it is handed. */

const shapeOf = (address: string) => buildFlatDiagram(drawingWith(address)).layers[0].shapes[0]

describe.each(Object.entries(OVER_FULL))('an export of an image shape whose picture breaks the bound "%s"', (_, text) => {
  it('draws the slab at the size of the shape, and no picture', () => {
    const shape = shapeOf(svgAddress(text))
    expect(shape.image).toBeNull()
    expect(shape).toMatchObject({ width: 120, height: 80 })
    expect(shape.parts.length).toBeGreaterThan(0)
  })

  it('writes nothing of the picture into an SVG file', () => {
    const { svg } = renderSvg(drawingWith(svgAddress(text)))
    expect(svg).not.toContain('<image')
    expect(svg).not.toContain('data:image/svg+xml')
  })
})

describe('an export of an image shape whose picture a room of this page gave up', () => {
  it('draws the slab at the size of the shape and no picture, and writes nothing of the picture into an SVG file', async () => {
    const slow = svgAddress(`${HONEST}<!-- slow -->`)
    expect(shapeOf(slow).image?.href).toBe(slow)
    await givenUpByARoom(slow)
    const shape = shapeOf(slow)
    expect(shape.image).toBeNull()
    expect(shape).toMatchObject({ width: 120, height: 80 })
    expect(shape.parts.length).toBeGreaterThan(0)
    const { svg } = renderSvg(drawingWith(slow))
    expect(svg).not.toContain('<image')
    expect(svg).not.toContain('data:image/svg+xml')
    expect(shapeOf(svgAddress(HONEST)).image?.href).toBe(svgAddress(HONEST))
  })

  it('tells whoever makes an export now, where its maker names no hearer: the file says the picture once, though two shapes show it and the drawing is built twice', async () => {
    const slow = svgAddress(`${HONEST}<!-- slow, on two shapes -->`)
    await givenUpByARoom(slow)
    const doc = drawingWith(slow, slow)
    const { leftOut } = await hearingWhatIsLeftOut(async () => [renderSvg(doc), renderSvg(doc)])
    expect(leftOut).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
  })

  it('tells the hearer that its maker names, and nobody else: an export that is made meanwhile hears nothing', async () => {
    const slow = svgAddress(`${HONEST}<!-- slow, for a named hearer -->`)
    await givenUpByARoom(slow)
    const file = anExportUnderWay()
    const told: string[] = []
    const tell: Hears = (why, picture) => told.push(`${why}: ${picture}`)
    expect(buildFlatDiagram(drawingWith(slow), { tell }).layers[0].shapes[0].image).toBeNull()
    expect(renderSvg(drawingWith(slow), { tell }).svg).not.toContain('<image')
    expect(told).toEqual([`too-slow: ${slow}`, `too-slow: ${slow}`])
    expect(await file.made()).toBe('')
  })
})

describe('an export of an image shape whose picture is within the bounds', () => {
  it.each([
    ['a PNG', PNG_ADDRESS],
    ['an honest SVG picture', svgAddress(HONEST)],
  ])('draws %s by its address, to the byte', (_, address) => {
    expect(shapeOf(address).image?.href).toBe(address)
    expect(renderSvg(drawingWith(address)).svg).toContain(address)
  })
})
