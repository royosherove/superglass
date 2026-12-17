import { describe, expect, it } from 'vitest'
import { blocks, declarations, sheet } from './testing/sheet'

/**
 * A switch that is asked to wrap (Segmented's `wrap`) lets its options go onto a second row where one row has no
 * room for them. The kit's sheet says so under one class, so a switch that is not asked is what it was. What a
 * page paints is measured in the running app.
 */
const CSS = sheet('styles/kit.css')
const WRAP = '.k-seg--wrap'

describe('the kit’s sheet for a switch that wraps', () => {
  it('lets the options go onto a second row in a frame that may shrink and is as tall as its rows', () => {
    const frame = declarations(CSS, WRAP)
    expect([frame.get('flex-wrap'), frame.get('height'), frame.get('max-width'), frame.get('min-width')]).toEqual(['wrap', 'auto', '100%', '0'])
  })

  it('makes each row as tall as a switch of one row, at both sizes', () => {
    expect(declarations(CSS, `${WRAP} > .k-seg__opt`).get('height')).toBe('calc(var(--control-h) - 1px)')
    expect(declarations(CSS, `.k-seg--sm${WRAP} > .k-seg__opt`).get('height')).toBe('calc(var(--control-h-sm) - 1px)')
  })

  it('leaves a switch that is not asked as it was: what wraps, and what sizes or moves an option, stands under the class of the wrap alone', () => {
    const ofTheSwitch = blocks(CSS).filter(({ head }) => head.includes('.k-seg'))
    const turned = ofTheSwitch.filter(({ body }) => /(^|[\s;])(flex-wrap|margin|border-top|height)\s*:/.test(body) && !/(^|[\s;])height\s*:\s*var\(--control-h(-sm)?\)/.test(body))
    expect(turned.map(({ head }) => head.trim())).toEqual([WRAP, `${WRAP} > .k-seg__opt`, `.k-seg--sm${WRAP} > .k-seg__opt`])
    expect(declarations(CSS, '.k-seg').get('height')).toBe('var(--control-h)')
    expect(declarations(CSS, '.k-seg').has('flex-wrap')).toBe(false)
  })
})
