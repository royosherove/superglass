// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { LABEL_MODES } from '../model/choices'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { duplicateSelection } from './clipboard'
import { doc, resetApp, select, ui } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** A copy of a whole shape is the same shape again: it keeps what its style says of its own name, pasted or duplicated. */

function harbour(): ArchDocument {
  const drawing = createDocument('Harbour')
  drawing.layers = [createLayer('Base', 0, 'base')]
  drawing.groundLayerId = 'base'
  drawing.nodes.ferry = createNode({ id: 'ferry', layerId: 'base', x: 0, z: 0, label: 'Ferry', style: { labelMode: 'billboard' } })
  drawing.nodes.barge = createNode({ id: 'barge', layerId: 'base', x: 300, z: 0, label: 'Barge', style: { labelMode: 'flat' } })
  drawing.nodes.quay = createNode({ id: 'quay', layerId: 'base', x: 600, z: 0, label: 'Quay' })
  return drawing
}

const wordsByLabel = (text: string) => Object.fromEntries(parseFragment(text)!.nodes.map((node) => [node.label, node.style.labelMode]))

describe('the word of a shape for its own name, copied and pasted', () => {
  it('goes onto the clipboard and comes back from it, each of the two, and a shape that says none comes back with none', () => {
    const text = serializeFragment(buildFragment(harbour(), ['ferry', 'barge', 'quay'], 'base')!)
    expect(wordsByLabel(text)).toEqual({ Ferry: 'billboard', Barge: 'flat', Quay: undefined })
  })

  it.each(['none', 'FLAT', '__proto__', 7, ['flat'], { flat: true }, null])('leaves out a word that is neither of the two: %j', (third) => {
    const copied = JSON.parse(serializeFragment(buildFragment(harbour(), ['ferry'], 'base')!)) as { nodes: { style: { labelMode: unknown } }[] }
    expect(copied.nodes[0].style.labelMode).toBe('billboard')
    copied.nodes[0].style.labelMode = third
    const pasted = parseFragment(JSON.stringify(copied))!.nodes[0]
    expect(pasted.label).toBe('Ferry')
    expect(Object.hasOwn(pasted.style, 'labelMode')).toBe(false)
  })
})

describe('the word of a shape for its own name, duplicated', () => {
  beforeEach(() => {
    resetApp()
  })

  it.each(LABEL_MODES)('stays on the duplicate of a shape that says "%s", and the shape keeps it', (own) => {
    const [first] = Object.keys(doc().nodes)
    useDoc.getState().updateNode(first, { style: { ...doc().nodes[first].style, labelMode: own } })
    select([first])
    expect(duplicateSelection()).toBe(true)
    const [copy] = ui().selection.nodeIds
    expect(copy).not.toBe(first)
    expect([doc().nodes[first].style.labelMode, doc().nodes[copy].style.labelMode]).toEqual([own, own])
  })

  it('gives the duplicate of a shape that says none no word', () => {
    const [first] = Object.keys(doc().nodes)
    select([first])
    duplicateSelection()
    expect(Object.hasOwn(doc().nodes[ui().selection.nodeIds[0]].style, 'labelMode')).toBe(false)
  })
})
