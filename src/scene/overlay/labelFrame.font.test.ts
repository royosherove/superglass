import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeFont } from '../../model/types'
import { nodeLabelFrame } from './labelFrame'

/** The frame of the field one types a shape's words in, by the font the shape's style asks for. */

function drawn(kind: 'text' | 'note', font: ShapeFont | undefined, billboard = false): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument()
  if (billboard) doc.settings.labelMode = 'billboard'
  const node = createNode({ id: 'words', layerId: doc.layers[0].id, kind })
  if (font) node.style.font = font
  doc.nodes.words = node
  return { doc, node }
}

const frameOf = (kind: 'text' | 'note', font: ShapeFont | undefined, in3d = false) => {
  const { doc, node } = drawn(kind, font, in3d)
  const { textAlign, hug, alignX } = nodeLabelFrame(doc, node, { in3d })
  return { textAlign, hug, alignX }
}

describe('the field one types a text\'s or a note\'s words in', () => {
  it.each(['text', 'note'] as const)('a %s in the monospace font is typed from the left, in a field as wide as its words that stays centred', (kind) => {
    expect(frameOf(kind, 'mono')).toEqual({ textAlign: 'left', hug: true, alignX: 0.5 })
  })

  it.each(['text', 'note'] as const)('a %s in the usual font is typed from the middle of its whole room, as before', (kind) => {
    expect(frameOf(kind, undefined)).toEqual({ textAlign: 'center', hug: false, alignX: 0.5 })
  })

  it.each(['text', 'note'] as const)('a %s that stands up and faces the camera is typed from the left in the monospace font too', (kind) => {
    expect(frameOf(kind, 'mono', true)).toEqual({ textAlign: 'left', hug: true, alignX: 0.5 })
    expect(frameOf(kind, undefined, true)).toEqual({ textAlign: 'center', hug: true, alignX: 0.5 })
  })
})
