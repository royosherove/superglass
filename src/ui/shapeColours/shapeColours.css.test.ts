import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PALETTE } from '../../model/defaults'
import { declarations, rules, sheet } from '../../styles/testing/sheet'
import { ColorPanel } from '../kit'

/**
 * What the stylesheet says of the chip's box on the bar and of the chooser's one foot line. The chip takes the
 * box the fills' palette had, so the bar over one shape is not a pixel wider: where a bar then stands is measured
 * in the app (ColoursChip.test.tsx holds which chip carries which class).
 */

const css = sheet('ui/shapeColours/shapeColours.css')
const inspector = sheet('ui/inspector/inspector.css')

describe('the chip on the bar', () => {
  it('has one control\'s box and never shrinks', () => {
    const chip = declarations(css, '.shapecol-chip')
    expect([chip.get('width'), chip.get('height'), chip.get('flex')]).toEqual(['var(--control-h)', 'var(--control-h)', 'none'])
  })

  it('stands after the quick fills where their palette\'s button stood, whole bar and compact', () => {
    const wheel = '.seltool .seltool__swatches > .k-colorfield'
    const compactWheel = ".seltool[data-compact='true'] .seltool__swatches > .k-colorfield"
    expect(declarations(css, '.shapecol-chip--fills').get('margin-left')).toBe(declarations(inspector, wheel).get('margin-left'))
    expect(declarations(css, ".seltool[data-compact='true'] .shapecol-chip--fills").get('margin-left')).toBe(declarations(inspector, compactWheel).get('margin-left'))
  })
})

describe('the sample on the chip', () => {
  it('is 20 px across in a ring of 1 px that stands 1 px clear of it', () => {
    const sample = declarations(css, '.shapecol-chip__sample')
    expect([sample.get('width'), sample.get('height')]).toEqual(['20px', '20px'])
    expect(sample.get('box-shadow')?.replace(/\s+/g, ' ')).toBe('0 0 0 1px var(--k-surface, var(--bg-panel)), 0 0 0 2px var(--text-muted)')
  })
})

describe('the chooser', () => {
  it('says the palette\'s keys once, under its last row', () => {
    expect(declarations(css, '.shapecol__row:not(:last-of-type) > .k-colorpop__keys').get('display')).toBe('none')
    expect(declarations(css, '.shapecol__row > .k-colorpop__keys').get('display')).toBeUndefined()
  })
})

describe("the kit's palette in a line", () => {
  // The rows are laid by rules on the kit's own classes: a class the kit renames or drops turns this red, where
  // the layout would only break in the window.
  it("names no part of the kit's palette that the kit does not draw", () => {
    const named = [...new Set(rules(css).flatMap((rule) => rule.head.match(/\.k-[\w-]+/g) ?? []))].toSorted()
    expect(named).toEqual(['.k-colorpop__auto', '.k-colorpop__custom', '.k-colorpop__keys', '.k-colorpop__palette'])
    const drawn = renderToStaticMarkup(createElement(ColorPanel, { value: 'auto', onChange: () => {}, label: 'Text', swatches: PALETTE, allowAuto: true, close: () => {} }))
    for (const part of named) expect(drawn, part).toMatch(new RegExp(`class="[^"]*\\b${part.slice(1)}\\b`))
  })
})
