import { describe, expect, it, vi } from 'vitest'
import { drawingWith } from '../../art/testing/drawingWith'
import { HONEST, PNG_ADDRESS, svgAddress } from '../../art/testing/madePictures'
import { renderFlatSvg } from '../svg'
import { buildFlatDiagram } from './build'
import { escapeAttribute } from './xml'

/*
 * What a flat drawing costs for the address of a picture. Its writer reads an address a letter at a time when it
 * escapes it, and an address is megabytes long: so the work is held here by the count of what is escaped, not by
 * a clock. The writer's own escape stands in for itself and is counted.
 */
vi.mock('./xml', async (original) => {
  const real = await original<typeof import('./xml')>()
  return { ...real, escapeAttribute: vi.fn(real.escapeAttribute) }
})

/** How often this address is escaped while one flat drawing of a shape with it is written. */
function escapesOf(address: string): number {
  vi.mocked(escapeAttribute).mockClear()
  renderFlatSvg(buildFlatDiagram(drawingWith(address)))
  return vi.mocked(escapeAttribute).mock.calls.filter(([text]) => text === address).length
}

describe('the writer of a flat drawing, for the address of a picture', () => {
  it.each([
    ['a photo', PNG_ADDRESS],
    ['an SVG picture', svgAddress(HONEST)],
  ])('escapes an address that is the app’s own once, where it writes it (%s)', (_, address) => {
    expect(escapesOf(address)).toBe(1)
  })

  it('is not asked of an address that is not the app’s own and that no browser draws: one scan tells that it would change it, and no image is written for it', () => {
    const address = `${PNG_ADDRESS.slice(0, -4)}\u0001AAA`
    expect(escapesOf(address)).toBe(0)
    expect(renderFlatSvg(buildFlatDiagram(drawingWith(address))).svg).not.toContain('<image')
  })
})
