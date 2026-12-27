import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, NodeStyle } from '../model/types'
import { ZONE_STRENGTH_WORDS } from '../model/zoneStrengths'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

function farm(style: Partial<NodeStyle>): ArchDocument {
  const doc = createDocument('Farm')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.paddock = createNode({ id: 'paddock', layerId: 'base', x: 0, z: 0, label: 'Paddock', kind: 'zone', style })
  return doc
}

const ALL = { fillOpacity: 0.6, labelOpacity: 0.8, strokeOpacity: 0.3 }
const SAID = '"fillOpacity":0.6,"labelOpacity":0.8,"strokeOpacity":0.3'

/** The text of a copy of a zone that says a fill, a title on a tab and the three strengths. */
function copied(): string {
  const text = serializeFragment(buildFragment(farm({ fill: '#557799', titleAs: 'tab', ...ALL }), ['paddock'], 'base')!)
  expect(text.split(SAID)).toHaveLength(2)
  return text
}

/** The style of the zone as a paste reads it from the text of a copy, where each of the three words says `written`. */
const pasted = (written: unknown): NodeStyle => parseFragment(copied().replace(SAID, ZONE_STRENGTH_WORDS.map((word) => `"${word}":${JSON.stringify(written)}`).join(',')))!.nodes[0].style

/** The three words as a style says them. */
const three = (style: NodeStyle): Record<string, unknown> => Object.fromEntries(ZONE_STRENGTH_WORDS.filter((word) => word in style).map((word) => [word, style[word]]))

describe('the three strengths of a zone, copied and pasted', () => {
  it('a zone that says the three is pasted with the three, the last words of its style in the order of their names', () => {
    const style = parseFragment(copied())!.nodes[0].style
    expect(three(style)).toEqual(ALL)
    expect(Object.keys(style).slice(-4)).toEqual(['titleAs', ...ZONE_STRENGTH_WORDS])
  })

  it('a nought goes with the copy as a nought', () => {
    expect(three(pasted(0))).toEqual({ fillOpacity: 0, labelOpacity: 0, strokeOpacity: 0 })
  })

  it.each([
    [7, 1],
    [-0.5, 0],
    [1e308, 1],
  ])('a copy that says %s is pasted within the bounds of a file: %s', (written, held) => {
    expect(Object.values(three(pasted(written)))).toEqual([held, held, held])
  })

  it.each([['a text', '0.4'], ['a made-up word', 'quarter'], ['a flag', true], ['nothing', null], ['a list', [0.5]], ['an object', { share: 0.5 }]])('%s lays no word, throws nothing, and the zone is pasted with the rest of its style', (_what, written) => {
    const style = pasted(written)
    expect(three(style)).toEqual({})
    expect(style).toMatchObject({ fill: '#557799', titleAs: 'tab' })
  })

  it('a zone that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(farm({ titleAs: 'tab' }), ['paddock'], 'base')!))!
    expect(three(copy.nodes[0].style)).toEqual({})
  })
})
