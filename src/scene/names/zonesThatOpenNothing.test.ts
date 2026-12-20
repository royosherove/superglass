import { describe, expect, it } from 'vitest'
import type { NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { cornerLabelWidth } from '../nodes/labelLayout'
import { wrapLines } from '../nodes/labelText'
import { fontVariant } from '../nodes/textFit'
import { lineWidth, nameBlock, namePlaces, readableSize } from './nameRules'

/*
 * A zone that opens no diagram wears no mark, and its title is what it was: the width at which it wraps, its
 * lines, and the four places of its readable title, held to the number for four such zones of four sizes in
 * the example "One server to two regions", each seen from above at one pixel a unit.
 */

const zones = loadSample('one-server-to-two-regions')!.nodes

/** What the title of a zone is laid out by: its wrapping width, its lines, and the box of each place of its readable title. */
function titleOf(node: NodeItem) {
  const { fontSize, bold, italic } = node.style
  const variant = fontVariant(bold === true, italic === true)
  const wrapsAt = cornerLabelWidth(node.size, fontSize)
  const lines = wrapLines(node.label, wrapsAt, (text) => lineWidth(text, fontSize, variant))
  const size = readableSize(fontSize)
  const west = node.position.x - node.size.width / 2
  const north = node.position.z - node.size.depth / 2
  const places = namePlaces({
    id: node.id,
    ...nameBlock(
      lines.map((line) => lineWidth(line, size, variant)),
      size,
    ),
    lies: 'corner',
    shape: { x: west, y: north, width: node.size.width, height: node.size.depth },
    corners: [
      { x: west, y: north },
      { x: west + node.size.width, y: north },
      { x: west + node.size.width, y: north + node.size.depth },
      { x: west, y: north + node.size.depth },
    ],
  })
  return { opens: node.explodesTo !== undefined, wrapsAt, lines, places: Object.fromEntries(places.map(({ place, box }) => [place, [box.x, box.y, box.width, box.height]])) }
}

describe('the title of a zone that opens nothing, in “One server to two regions”', () => {
  it('the cloud account: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_account)).toEqual({
      opens: false,
      wrapsAt: 2416,
      lines: ['Cloud account: Bike share'],
      places: { corner: [-1096, -517, 118, 16], above: [-1159, -539, 118, 16], 'north-east': [1218, -517, 118, 16], 'south-west': [-1096, 523, 118, 16] },
    })
  })

  it('the region in the west: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_west_region)).toEqual({
      opens: false,
      wrapsAt: 956,
      lines: ['Region: West'],
      places: { corner: [-726, -447, 61, 16], above: [-760, -469, 61, 16], 'north-east': [185, -447, 61, 16], 'south-west': [-726, 293, 61, 16] },
    })
  })

  it('its public subnet: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_west_public)).toEqual({
      opens: false,
      wrapsAt: 236,
      lines: ['Public subnet: West'],
      places: { corner: [-666, -307, 91, 16], above: [-715, -329, 91, 16], 'north-east': [-505, -307, 91, 16], 'south-west': [-666, 233, 91, 16] },
    })
  })

  it('its private subnet: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_west_private)).toEqual({
      opens: false,
      wrapsAt: 556,
      lines: ['Private subnet: West'],
      places: { corner: [-386, -307, 96, 16], above: [-438, -329, 96, 16], 'north-east': [90, -307, 96, 16], 'south-west': [-386, 233, 96, 16] },
    })
  })
})
