import { describe, expect, it } from 'vitest'
import { fontSaid, typeSaid } from '../../look/testing/fontsMadeUp'
import { createEdge, createNode } from '../../model/defaults'
import { LABEL_FONT_FAMILY, labelFontFamily } from '../fonts'
import { typedFont } from './typedFont'

const hose = (font?: 'mono') => createEdge({ id: 'hose', source: 'pump', target: 'tank', label: 'fills', style: font ? { font } : {} })
const family = (...asked: Parameters<typeof typedFont>): string => labelFontFamily(typedFont(...asked))

describe('the font of the field in which a text is typed', () => {
  it('is the monospace family for the label of a connector that says that font', () => {
    expect(family(undefined, hose('mono'), false)).toContain('DejaVu Sans Mono')
  })

  it('is the usual family for the amount of a band of a Sankey on the same connector', () => {
    expect(family(undefined, hose('mono'), true)).toBe(LABEL_FONT_FAMILY)
  })

  it('is the usual family for the label of a connector that says no font', () => {
    expect(family(undefined, hose(), false)).toBe(LABEL_FONT_FAMILY)
  })

  it('is the font of the shape for the words of a shape', () => {
    const tank = createNode({ id: 'tank', layerId: 'yard', x: 0, z: 0, label: 'Tank' })
    expect(typedFont(tank, undefined, false)).toBeUndefined()
    expect(typedFont({ style: { ...tank.style, font: 'mono' } }, undefined, false)).toBe('mono')
  })

  it('is the font of the brand for words that say none, with the usual family behind it, and not for one that says a font or for an amount', () => {
    const type = typeSaid(fontSaid(420))
    const tank = createNode({ id: 'tank', layerId: 'yard', x: 0, z: 0, label: 'Tank' })
    expect(typedFont(tank, undefined, false, type)).toBe(type)
    expect(family(undefined, hose(), false, type)).toBe(`'${type.id}', ${LABEL_FONT_FAMILY}`)
    expect(typedFont(undefined, hose('mono'), false, type)).toBe('mono')
    expect(typedFont(undefined, hose(), true, type)).toBeUndefined()
  })
})
