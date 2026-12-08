import { describe, expect, it } from 'vitest'
import { describeChanges } from '../api/diff'
import { describeDocument } from '../api/outline'
import { buildFragment, parseFragment, serializeFragment } from '../commands/fragment'
import { changeKind } from '../model/become'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { BICYCLE, LEGO_PERSON } from './testing/figures'
import { partsOf } from './testing/partsOf'

function drawing(parts: unknown = LEGO_PERSON): ArchDocument {
  const doc = createDocument('Custom shapes')
  doc.nodes.lego = createNode({ id: 'lego', layerId: doc.layers[0].id, parts: partsOf(parts), label: 'Lego person' })
  return doc
}

describe('a shape of parts as it is told and carried', () => {
  it('is named in the outline as an art shape with parts of its own, never by the parts\' text', () => {
    const outline = describeDocument(drawing())
    expect(outline).toContain('art, own parts]')
    expect(outline).not.toContain('shape/1')
    expect(outline).not.toContain('#d01c1f')
  })

  it('is said to have changed its parts when they are others, and nothing when they are the same again', () => {
    const before = drawing()
    const after = structuredClone(before)
    expect(describeChanges(before, after)).toEqual([])
    after.nodes.lego.parts = partsOf(BICYCLE)
    expect(describeChanges(before, after).join('\n')).toContain('changed the parts of lego "Lego person"')
  })

  it('is copied and pasted with its parts, standing on the same base', () => {
    const doc = drawing()
    const copied = buildFragment(doc, ['lego'], doc.layers[0].id)
    const pasted = parseFragment(serializeFragment(copied!))!.nodes[0]
    expect(pasted).toMatchObject({ kind: 'art', label: 'Lego person', size: doc.nodes.lego.size, parts: partsOf(LEGO_PERSON) })
  })

  it('gives its parts up when it is turned into another kind of shape: a box keeps no figure', () => {
    const { lego } = drawing().nodes
    changeKind('classic', lego, 'box')
    expect(lego.kind).toBe('box')
    expect(lego).not.toHaveProperty('parts')
  })

  it('stands as tall as a box does once it is turned into a box, never as tall as the figure was', () => {
    const doc = drawing()
    changeKind('classic', doc.nodes.lego, 'box')
    expect(doc.nodes.lego.size.height).toBe(createNode({ kind: 'box', layerId: doc.layers[0].id }).size.height)
    expect(doc.nodes.lego.size.height).toBeLessThan(147)
  })

  it('is pasted as a plain shape where the parts that came cannot be read: nothing from outside is trusted', () => {
    const doc = drawing()
    const text = serializeFragment(buildFragment(doc, ['lego'], doc.layers[0].id)!).replace('"cylinder"', '"gear"')
    const pasted = parseFragment(text)!.nodes[0]
    expect(pasted).not.toHaveProperty('parts')
    expect(pasted.kind).not.toBe('art')
  })
})
