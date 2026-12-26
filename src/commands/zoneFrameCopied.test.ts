import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { NEWER_FRAMES, NO_FRAME_WORDS } from '../model/testing/zoneFrameValues'
import type { ArchDocument, NodeStyle } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

function farm(style: Partial<NodeStyle>): ArchDocument {
  const doc = createDocument('Farm')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.paddock = createNode({ id: 'paddock', layerId: 'base', x: 0, z: 0, label: 'Paddock', kind: 'zone', style })
  return doc
}

const SAID = '"frame":"brackets"'

/** The text of a copy of a zone that says a fill, a radius and brackets. */
function copied(): string {
  const text = serializeFragment(buildFragment(farm({ fill: '#446688', radius: 24, frame: BRACKETS }), ['paddock'], 'base')!)
  expect(text.split(SAID)).toHaveLength(2)
  return text
}

/** The style of the zone as a paste reads it from the text of a copy, where the word is written as `written`. */
const pasted = (written: string): NodeStyle => parseFragment(copied().replace(SAID, written))!.nodes[0].style

describe('the frame of a zone, copied and pasted', () => {
  it('a zone with brackets is pasted with them, as the last word of its style', () => {
    const style = pasted(SAID)
    expect(style.frame).toBe(BRACKETS)
    expect(Object.keys(style).at(-1)).toBe('frame')
  })

  it.each(NEWER_FRAMES)('the word %s goes with the copy', (word) => {
    expect(pasted(`"frame":${JSON.stringify(word)}`).frame).toBe(word)
  })

  it('a zone that says none is pasted with none', () => {
    const copy = parseFragment(serializeFragment(buildFragment(farm({ radius: 24 }), ['paddock'], 'base')!))!
    expect('frame' in copy.nodes[0].style).toBe(false)
  })

  it.each([...NO_FRAME_WORDS, ['nothing', null] as [string, unknown]])('%s lays no word, throws nothing, and the zone is pasted with the rest of its style', (_what, value) => {
    const style = pasted(`"frame":${JSON.stringify(value)}`)
    expect('frame' in style).toBe(false)
    expect(style).toMatchObject({ fill: '#446688', radius: 24 })
  })

  it('a word under a name that no build knows does not go with the copy, where the frame does', () => {
    for (const written of ['"fence":"brackets"', '"titleAs":"tab"']) {
      const style = pasted(written)
      expect(['fence' in style, 'titleAs' in style, 'frame' in style], written).toEqual([false, false, false])
      expect(style.radius, written).toBe(24)
    }
  })
})
