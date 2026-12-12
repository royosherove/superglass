import { describe, expect, it } from 'vitest'
import type { NodeItem } from '../../model/types'
import { c4Deployment } from '../../samples/bikeShare/c4Deployment'
import { cornerLabelWidth } from '../nodes/labelLayout'
import { wrapLines } from '../nodes/labelText'
import { fontVariant } from '../nodes/textFit'
import { lineWidth, nameBlock, namePlaces, readableSize } from './nameRules'

/*
 * A zone that opens no diagram wears no mark, and its title is what it was: the width at which it wraps, its
 * lines, and the four places of its readable title, held to the number for the four such zones of the example
 * "Where a bike share runs", each seen from above at one pixel a unit.
 */

const zones = c4Deployment().nodes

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

describe('the title of a zone that opens nothing, in “Where a bike share runs”', () => {
  it('the cloud region: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_region)).toEqual({
      opens: false,
      wrapsAt: 1176,
      lines: ['Cloud region', '[Deployment node]'],
      places: { corner: [-456, -377, 88, 29], above: [-504, -412, 88, 29], 'north-east': [648, -377, 88, 29], 'south-west': [-456, 303, 88, 29] },
    })
  })

  it('the service cluster: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_cluster)).toEqual({
      opens: false,
      wrapsAt: 576,
      lines: ['Service cluster', '[Deployment node: Kubernetes]'],
      places: { corner: [-156, -117, 145, 29], above: [-232, -152, 145, 29], 'north-east': [291, -117, 145, 29], 'south-west': [-156, 283, 145, 29] },
    })
  })

  it('the database server: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_database_server)).toEqual({
      opens: false,
      wrapsAt: 196,
      lines: ['Database server', '[Deployment node: Linux]'],
      places: { corner: [494, -132, 118, 29], above: [431, -167, 118, 29], 'north-east': [588, -132, 118, 29], 'south-west': [494, 98, 118, 29] },
    })
  })

  it('the payments server: wraps where it wrapped, and its readable title has its four places', () => {
    expect(titleOf(zones.n_payments_server)).toEqual({
      opens: false,
      wrapsAt: 216,
      lines: ['Payments server', '[Deployment node: Linux]'],
      places: { corner: [184, -337, 118, 29], above: [121, -372, 118, 29], 'north-east': [298, -337, 118, 29], 'south-west': [184, -137, 118, 29] },
    })
  })
})
