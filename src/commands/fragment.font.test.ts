import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** Copy and paste keep the font of a shape's words: what goes onto the clipboard comes back as it went. */

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.title = createNode({ id: 'title', layerId: 'base', x: 0, z: 0, label: 'Title' })
  doc.nodes.title.style.font = 'mono'
  doc.nodes.plain = createNode({ id: 'plain', layerId: 'base', x: 300, z: 0, label: 'Plain' })
  return doc
}

const fontsByLabel = (text: string) => Object.fromEntries(parseFragment(text)!.nodes.map((node) => [node.label, node.style.font]))

describe('the font of a shape\'s words, copied and pasted', () => {
  it('goes onto the clipboard and comes back from it, and a shape that has none comes back with none', () => {
    const text = serializeFragment(buildFragment(sample(), ['title', 'plain'], 'base')!)
    expect(fontsByLabel(text)).toEqual({ Title: 'mono', Plain: undefined })
  })

  it('leaves out a font that is no font of the app', () => {
    const copied = JSON.parse(serializeFragment(buildFragment(sample(), ['title'], 'base')!)) as { nodes: { style: { font: string } }[] }
    expect(copied.nodes[0].style.font).toBe('mono')
    copied.nodes[0].style.font = 'pixel'
    expect(fontsByLabel(JSON.stringify(copied))).toEqual({ Title: undefined })
  })
})
