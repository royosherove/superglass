import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { CUT_CORNER } from '../model/radiusWord'
import { LATER_WORDS, NO_CORNER_WORDS } from '../model/testing/cornerWords'
import type { ArchDocument, NodeStyle } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

function quay(style: Partial<NodeStyle>): ArchDocument {
  const doc = createDocument('Quay')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.bollard = createNode({ id: 'bollard', layerId: 'base', x: 0, z: 0, label: 'Bollard', kind: 'box', style })
  return doc
}

const SAID = '"corner":"cut"'

/** The text of a copy of a box that says a fill, a radius and cut corners. */
function copied(): string {
  const text = serializeFragment(buildFragment(quay({ fill: '#335577', radius: 12, corner: CUT_CORNER }), ['bollard'], 'base')!)
  expect(text.split(SAID)).toHaveLength(2)
  return text
}

/** The style of the box as a paste reads it from the text of a copy, where the word is written as `written`. */
const pasted = (written: string): NodeStyle => parseFragment(copied().replace(SAID, written))!.nodes[0].style

describe('the word for the corners of a box, copied and pasted', () => {
  it('a box that says cut is pasted with it, behind its radius', () => {
    const style = pasted(SAID)
    expect(style.corner).toBe(CUT_CORNER)
    expect(Object.keys(style).slice(-2)).toEqual(['radius', 'corner'])
  })

  it.each(LATER_WORDS)('the word %s goes with the copy', (word) => {
    expect(pasted(`"corner":${JSON.stringify(word)}`).corner).toBe(word)
  })

  it('a box that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(quay({ radius: 12 }), ['bollard'], 'base')!))!
    expect('corner' in copy.nodes[0].style).toBe(false)
  })

  it.each([...NO_CORNER_WORDS, ['nothing', null] as [string, unknown]])('%s lays no word, throws nothing, and the box is pasted with the rest of its style', (_what, value) => {
    const style = pasted(`"corner":${JSON.stringify(value)}`)
    expect('corner' in style).toBe(false)
    expect(style).toMatchObject({ fill: '#335577', radius: 12 })
  })

  it('a word under a name that no build knows does not go with the copy, where the word for the corners does', () => {
    const style = pasted('"bevel":"cut"')
    expect('bevel' in style).toBe(false)
    expect('corner' in style).toBe(false)
    expect(style.radius).toBe(12)
  })
})
