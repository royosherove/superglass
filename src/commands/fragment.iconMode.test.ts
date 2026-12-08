import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** Copy and paste keep the way a shape's icon is drawn: what goes onto the clipboard comes back as it went. */

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.tile = createNode({ id: 'tile', layerId: 'base', x: 0, z: 0, concept: 'database', theme: 'tiles', label: 'Tile' })
  doc.nodes.tile.style.iconMode = 'mono'
  doc.nodes.plain = createNode({ id: 'plain', layerId: 'base', x: 300, z: 0, concept: 'database', theme: 'tiles', label: 'Plain' })
  return doc
}

const modesByLabel = (text: string) => Object.fromEntries(parseFragment(text)!.nodes.map((node) => [node.label, node.style.iconMode]))

describe('the way a shape\'s icon is drawn, copied and pasted', () => {
  it('goes onto the clipboard and comes back from it, and a shape that has none comes back with none', () => {
    const text = serializeFragment(buildFragment(sample(), ['tile', 'plain'], 'base')!)
    expect(modesByLabel(text)).toEqual({ Tile: 'mono', Plain: undefined })
  })

  it('leaves out a way that is not one of the app\'s', () => {
    const copied = JSON.parse(serializeFragment(buildFragment(sample(), ['tile'], 'base')!)) as { nodes: { style: { iconMode: string } }[] }
    expect(copied.nodes[0].style.iconMode).toBe('mono')
    copied.nodes[0].style.iconMode = 'neon'
    expect(modesByLabel(JSON.stringify(copied))).toEqual({ Tile: undefined })
  })
})
