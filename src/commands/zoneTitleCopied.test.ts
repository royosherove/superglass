import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { NO_FRAME_WORDS } from '../model/testing/zoneFrameValues'
import { NEWER_TITLES } from '../model/testing/zoneTitleValues'
import type { ArchDocument, NodeStyle } from '../model/types'
import { knownNodeStyle } from '../model/validate'
import { BRACKETS, TAB } from '../model/zoneWords'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

function grove(style: Partial<NodeStyle>): ArchDocument {
  const doc = createDocument('Grove')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.orchard = createNode({ id: 'orchard', layerId: 'base', x: 0, z: 0, label: 'Orchard', kind: 'zone', style })
  return doc
}

const SAID = '"titleAs":"tab"'

/** The text of a copy of a zone that says a fill, brackets and a title on a tab. */
function copied(): string {
  const text = serializeFragment(buildFragment(grove({ fill: '#446688', frame: BRACKETS, titleAs: TAB }), ['orchard'], 'base')!)
  expect(text.split(SAID)).toHaveLength(2)
  return text
}

/** The style of the zone as a paste reads it from the text of a copy, where the word is written as `written`. */
const pasted = (written: string): NodeStyle => parseFragment(copied().replace(SAID, written))!.nodes[0].style

describe('the title of a zone on a tab, copied and pasted', () => {
  it('a zone with its title on a tab is pasted with it, as the last word of its style, behind the frame', () => {
    const style = pasted(SAID)
    expect(style.titleAs).toBe(TAB)
    expect(Object.keys(style).slice(-2)).toEqual(['frame', 'titleAs'])
  })

  it.each(NEWER_TITLES)('the word %s goes with the copy', (word) => {
    expect(pasted(`"titleAs":${JSON.stringify(word)}`).titleAs).toBe(word)
  })

  it('a zone that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(grove({ frame: BRACKETS }), ['orchard'], 'base')!))!
    expect('titleAs' in copy.nodes[0].style).toBe(false)
  })

  it.each([...NO_FRAME_WORDS, ['nothing', null] as [string, unknown]])('%s lays no word, throws nothing, and the zone is pasted with the rest of its style', (_what, value) => {
    const style = pasted(`"titleAs":${JSON.stringify(value)}`)
    expect('titleAs' in style).toBe(false)
    expect(style).toMatchObject({ fill: '#446688', frame: BRACKETS })
  })

  it('the word travels with a copied look, and leaves a zone that the look of a zone without it is laid on', () => {
    const tabbed = grove({ titleAs: TAB }).nodes.orchard.style
    const plain = grove({}).nodes.orchard.style
    expect(knownNodeStyle(tabbed, plain).titleAs).toBe(TAB)
    expect('titleAs' in knownNodeStyle(plain, tabbed)).toBe(false)
  })
})
