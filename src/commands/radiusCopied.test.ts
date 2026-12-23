import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { RADIUS_BOUNDS } from '../model/radiusWord'
import type { ArchDocument, NodeStyle } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

function yard(style: Partial<NodeStyle>): ArchDocument {
  const doc = createDocument('Yard')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.crate = createNode({ id: 'crate', layerId: 'base', x: 0, z: 0, label: 'Crate', kind: 'box', style })
  return doc
}

const SAID = '"radius":12'

/** The style of the box as a paste reads it from the text of a copy, where the radius is written as `written`. */
function pasted(written: string): NodeStyle {
  const text = serializeFragment(buildFragment(yard({ radius: 12, fill: '#335577' }), ['crate'], 'base')!)
  expect(text.split(SAID)).toHaveLength(2)
  return parseFragment(text.replace(SAID, `"radius":${written}`))!.nodes[0].style
}

describe('the radius of a box, copied and pasted', () => {
  it.each([12, 0.5, RADIUS_BOUNDS.most])('%s comes back as it went', (radius) => {
    expect(pasted(String(radius)).radius).toBe(radius)
  })

  it('a box that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(yard({}), ['crate'], 'base')!))!
    expect('radius' in copy.nodes[0].style).toBe(false)
  })

  it('a number over the most is limited to the most, as a file limits it', () => {
    expect(pasted('60000').radius).toBe(RADIUS_BOUNDS.most)
  })

  it.each(['0', '-0', '-3', '"12"', '"round"', 'true', 'null', '[12]', '{"corner":12}', '1e999'])('%s lays no word, and the box is pasted with the rest of its style', (written) => {
    const style = pasted(written)
    expect('radius' in style).toBe(false)
    expect(style.fill).toBe('#335577')
  })
})
