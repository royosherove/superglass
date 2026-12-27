import { describe, expect, it } from 'vitest'
import { declarations, declared, rules, sheet } from '../../styles/testing/sheet'
import { INKED, INKS_LAYER } from './typedInks'

/**
 * The layer that shows the words of the field in their inks stands on the letters of the field because one rule
 * lays the field, its unseen copy and the layer; it never sizes the box and takes no press; and the letters of
 * the field are clear by one rule alone, the one that names what the box says while the layer holds the words.
 */
describe('the style sheet of the layer of the inks in the field', () => {
  const overlay = sheet('scene/overlay/overlay.css')
  const layer = declarations(overlay, `.${INKS_LAYER}`)
  const field = declarations(overlay, '.so-editor__input')
  const copy = declarations(overlay, '.so-editor::after')
  const names = (head: string, selector: string): boolean => head.split(',').some((one) => one.trim() === selector)

  it('lays the layer by the one rule of the copy and the field: the cell, the paddings, the font, the white space and the break', () => {
    const LAID = ['grid-area', 'margin', 'padding', 'padding-inline-end', 'border', 'font', 'letter-spacing', 'text-align', 'white-space', 'overflow-wrap']
    const one = rules(overlay).filter(({ head }) => names(head, '.so-editor::after') && names(head, '.so-editor__input') && names(head, `.${INKS_LAYER}`))
    expect(one).toHaveLength(1)
    expect(declared(one[0].body).map(([property]) => property)).toEqual(LAID)
    for (const property of LAID) expect([property, layer.get(property), field.get(property)]).toEqual([property, copy.get(property), copy.get(property)])
  })

  it('gives the layer no size of its own, as the field has none: the copy alone sizes the box', () => {
    for (const [property, value] of [['width', '0'], ['min-width', '100%'], ['height', '0'], ['min-height', '100%'], ['overflow', 'hidden']]) {
      expect([property, layer.get(property), field.get(property)]).toEqual([property, value, value])
    }
  })

  it('lets no press and no selection of the page reach the layer, and gives it no colour and no ground of its own', () => {
    expect([layer.get('pointer-events'), layer.get('user-select')]).toEqual(['none', 'none'])
    expect(['color', 'background', 'background-color', 'visibility', 'opacity'].filter((property) => layer.has(property))).toEqual([])
  })

  it('makes the letters of the field clear by the one rule that names what the box says, for its selected letters too', () => {
    const clear = rules(overlay).filter(({ body }) => declared(body).some(([property, value]) => property === '-webkit-text-fill-color' || (property === 'color' && value === 'transparent')))
    expect(clear.map(({ head }) => head.split(',').map((one) => one.trim()))).toEqual([[`.so-editor[${INKED}] .so-editor__input`, `.so-editor[${INKED}] .so-editor__input::selection`]])
    expect([...declared(clear[0].body)]).toEqual([['-webkit-text-fill-color', 'transparent']])
    expect(rules(overlay).filter(({ head }) => head.includes(INKED))).toEqual(clear)
  })

  it('needs no line of the sheet of the monospace font', () => {
    const mono = sheet('assets/fonts/dejavu-sans-mono/mono.css')
    expect(rules(mono).filter(({ head }) => head.includes(INKS_LAYER) || head.includes(INKED))).toEqual([])
  })
})
