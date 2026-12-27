import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, NodeStyle } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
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

/** The style of the zone as a file gives it, where each of the three words says `written` in the file. */
function opened(written: unknown): NodeStyle {
  const file = JSON.parse(serializeDocument(farm({ fill: '#557799', titleAs: 'tab' }))) as { nodes: Record<string, { style: Record<string, unknown> }> }
  for (const word of ZONE_STRENGTH_WORDS) file.nodes.paddock.style[word] = written
  return parseDocument(JSON.stringify(file)).doc.nodes.paddock.style
}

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

  it.each([
    ['0.4', 0.4],
    [' 0.5 ', 0.5],
    ['1e-5', 0.00001],
    ['7', 1],
    ['-2', 0],
    ['0x10', 1],
  ])('a copy that says the text %j is pasted as a file reads that text: %s', (written, held) => {
    expect(Object.values(three(pasted(written)))).toEqual([held, held, held])
  })

  it.each<[what: string, written: unknown]>([
    ['a number', 0.25],
    ['a nought', 0],
    ['a minus nought', -0],
    ['a number over the most', 40],
    ['a number under the least', -40],
    ['a text that says a number', '0.4'],
    ['a text that says a number between blanks', ' 0.5 '],
    ['a text that says a number in sixteens', '0x10'],
    ['a text that says a number past every number', '1e999'],
    ['a text that says no number', 'quarter'],
    ['an empty text', ''],
    ['blanks', '   '],
    ['a flag', false],
    ['nothing', null],
    ['a list', [0.5]],
    ['an object', { share: 0.5 }],
  ])('one rule: %s is pasted as a file that says it is opened', (_what, written) => {
    expect(three(pasted(written))).toEqual(three(opened(written)))
  })

  it.each([['a made-up word', 'quarter'], ['a flag', true], ['nothing', null], ['a list', [0.5]], ['an object', { share: 0.5 }]])('%s lays no word, throws nothing, and the zone is pasted with the rest of its style', (_what, written) => {
    const style = pasted(written)
    expect(three(style)).toEqual({})
    expect(style).toMatchObject({ fill: '#557799', titleAs: 'tab' })
  })

  it('a zone that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(farm({ titleAs: 'tab' }), ['paddock'], 'base')!))!
    expect(three(copy.nodes[0].style)).toEqual({})
  })
})
