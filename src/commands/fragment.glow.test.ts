import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** Copy and paste keep the glow of a shape and of a connector: what goes onto the clipboard comes back as it went. */

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.lit = createNode({ id: 'lit', layerId: 'base', x: 0, z: 0, concept: 'database', label: 'Lit' })
  doc.nodes.lit.style.glow = 0.4
  doc.nodes.plain = createNode({ id: 'plain', layerId: 'base', x: 300, z: 0, concept: 'database', label: 'Plain' })
  doc.nodes.far = createNode({ id: 'far', layerId: 'base', x: 600, z: 0, concept: 'database', label: 'Far' })
  doc.edges.litLine = createEdge({ id: 'litLine', source: 'lit', target: 'plain', label: 'Lit line' })
  doc.edges.litLine.style.glow = 1
  doc.edges.plainLine = createEdge({ id: 'plainLine', source: 'plain', target: 'far', label: 'Plain line' })
  return doc
}

interface Copied {
  nodes: { style: { glow: unknown } }[]
  edges: { style: { glow: unknown } }[]
}
const copied = (): string => serializeFragment(buildFragment(sample(), ['lit', 'plain', 'far'], 'base')!)
const NONE = 'no key'
const glowsByLabel = (text: string) => {
  const fragment = parseFragment(text)!
  return Object.fromEntries([...fragment.nodes, ...fragment.edges].map((item) => [item.label, 'glow' in item.style ? item.style.glow : NONE]))
}
/** What comes back where the first shape and the first connector on the clipboard say `shape` and `line` as their glow. */
function pasted(shape: unknown, line: unknown) {
  const fragment = JSON.parse(copied()) as Copied
  fragment.nodes[0].style.glow = shape
  fragment.edges[0].style.glow = line
  const glows = glowsByLabel(JSON.stringify(fragment))
  return [glows.Lit, glows['Lit line']]
}

describe('the glow of a shape and of a connector, copied and pasted', () => {
  it('goes onto the clipboard and comes back from it, and what has none comes back with none', () => {
    expect(glowsByLabel(copied())).toEqual({ Lit: 0.4, Plain: NONE, Far: NONE, 'Lit line': 1, 'Plain line': NONE })
  })

  it('is held to its bounds, and 0 is no glow', () => {
    expect(pasted(3, 0.2)).toEqual([1, 0.2])
    expect(pasted(-1, 0)).toEqual([NONE, NONE])
  })

  it('leaves out a glow that is no number', () => {
    expect(pasted('strong', [0.4])).toEqual([NONE, NONE])
    expect(pasted('0.5', true)).toEqual([NONE, NONE])
    expect(pasted(null, { strength: 1 })).toEqual([NONE, NONE])
  })
})
