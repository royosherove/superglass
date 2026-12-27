import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, EdgeStyle, NodeStyle } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/**
 * A copy brings every word of a style. Each style below says every word that its type has: the type check fails
 * where a style gains a word that is not said here, and the row fails where the reader of a copy does not bring it.
 */
const SHAPE_SAYS: Required<NodeStyle> = {
  fill: '#2a6f4e',
  stroke: '#113322',
  strokeWidth: 3,
  dash: 'dotted',
  textColor: '#fafafa',
  markColor: '#ffcc00',
  fontSize: 21,
  bold: true,
  italic: true,
  opacity: 0.6,
  font: 'mono',
  iconMode: 'outline',
  glow: 0.4,
  fillDrawn: '#445566',
  markColorDrawn: 'none',
  opacityDrawn: 0.9,
  strokeDrawn: 'auto',
  textColorDrawn: '#101010',
  picture: 'crate-picture',
  pictureTile: 75,
  fillFrom: '#2a6f4e',
  fillTo: '#d9f2e4',
  fillDirection: 'up',
  labelMode: 'billboard',
  radius: 18,
  corner: 'cut',
  frame: 'brackets',
  titleAs: 'tab',
  prompt: '$',
  inks: 'shell',
  fillOpacity: 0.35,
  labelOpacity: 0.85,
  strokeOpacity: 0.15,
}

const CONNECTOR_SAYS: Required<EdgeStyle> = {
  color: '#aa3355',
  width: 4,
  dash: 'dashed',
  arrowStart: 'dot',
  arrowEnd: 'bar',
  opacity: 0.7,
  fontSize: 15,
  textColor: '#222222',
  textBackground: '#eeeeee',
  glow: 0.3,
  colorDrawn: '#0055aa',
  font: 'mono',
  animate: 'march',
  textPlate: 'none',
}

function drawing(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.crate = { ...createNode({ id: 'crate', layerId: 'base', x: 0, z: 0, label: 'Crate' }), style: SHAPE_SAYS }
  doc.nodes.shelf = createNode({ id: 'shelf', layerId: 'base', x: 300, z: 0, label: 'Shelf' })
  doc.edges.rope = { ...createEdge({ id: 'rope', source: 'crate', target: 'shelf' }), style: CONNECTOR_SAYS }
  return doc
}

describe('every word of a style, copied and pasted', () => {
  const copy = parseFragment(serializeFragment(buildFragment(drawing(), ['crate', 'shelf'], 'base')!))!

  it('comes back as it went on a shape', () => {
    expect(copy.nodes.find((shape) => shape.id === 'crate')!.style).toStrictEqual(SHAPE_SAYS)
  })

  it('comes back as it went on a connector', () => {
    expect(copy.edges[0].style).toStrictEqual(CONNECTOR_SAYS)
  })

  it.each<[string, unknown]>([
    ['true', true],
    ['a number', 3],
    ['a text of 41 letters', 'm'.repeat(41)],
    ['a text with a line break', `mar${String.fromCodePoint(10)}ch`],
  ])('a pasted text whose word for a moving line is %s brings the connector without the word', (_kind, value) => {
    const text = JSON.parse(serializeFragment(buildFragment(drawing(), ['crate', 'shelf'], 'base')!))
    text.edges[0].style.animate = value
    const others: Partial<EdgeStyle> = { ...CONNECTOR_SAYS }
    delete others.animate
    expect(parseFragment(JSON.stringify(text))!.edges[0].style).toStrictEqual(others)
  })

  it.each(['none', 'NULL', 'undefined'])('a pasted text whose word for the inks of a label is %j brings the shape without the word', (word) => {
    const text = JSON.parse(serializeFragment(buildFragment(drawing(), ['crate', 'shelf'], 'base')!))
    text.nodes.find((shape: { id: string }) => shape.id === 'crate').style.inks = word
    const others: Partial<NodeStyle> = { ...SHAPE_SAYS }
    delete others.inks
    expect(parseFragment(JSON.stringify(text))!.nodes.find((shape) => shape.id === 'crate')!.style).toStrictEqual(others)
  })
})
