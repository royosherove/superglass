import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { EdgeStyle } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** The text of a copy of two shapes and the connector between them, the font of its label written as `font`. */
function copied(font: unknown): string {
  const doc = createDocument('Yard')
  doc.layers = [createLayer('Yard', 0, 'yard')]
  doc.groundLayerId = 'yard'
  doc.nodes.pump = createNode({ id: 'pump', layerId: 'yard', x: 0, z: 0, label: 'Pump' })
  doc.nodes.tank = createNode({ id: 'tank', layerId: 'yard', x: 300, z: 0, label: 'Tank' })
  doc.edges.hose = createEdge({ id: 'hose', source: 'pump', target: 'tank', label: 'fills' })
  const text = JSON.parse(serializeFragment(buildFragment(doc, ['pump', 'tank'], 'yard')!))
  text.edges[0].style.font = font
  return JSON.stringify(text)
}

const pasted = (font: unknown): EdgeStyle => parseFragment(copied(font))!.edges[0].style

describe('the font of a connector\'s text, copied and pasted', () => {
  it('a pasted connector keeps the monospace font', () => {
    expect(pasted('mono').font).toBe('mono')
  })

  it.each([
    ['another case', 'Mono'],
    ['another font', 'serif'],
    ['an empty text', ''],
    ['a number', 7],
    ['true', true],
    ['nothing', null],
    ['a list', ['mono']],
    ['an object', { mono: true }],
    ['the name __proto__', '__proto__'],
    ['the name constructor', 'constructor'],
    ['a text of 100,000 letters', 'm'.repeat(100_000)],
  ])('a pasted connector takes no font from %s', (_what, font) => {
    expect('font' in pasted(font)).toBe(false)
  })
})
