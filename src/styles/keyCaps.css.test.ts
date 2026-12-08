import { describe, expect, it } from 'vitest'
import { declarations, sheet } from './testing/sheet'

/**
 * An arrow key's cap shows a drawn arrow, not a font's (src/ui/kit/Kbd.tsx; its test says why): the kit's sheet
 * gives the drawing the size of the cap's letters and more, in the cap's own ink, and keeps the key's character
 * in the cap for whoever reads the text, where it takes no room. What a page paints is measured in the running
 * app.
 */
const CSS = sheet('styles/kit.css')

describe('the kit’s sheet for a drawn arrow on a key cap', () => {
  it('draws it ten px across, as tall as the cap’s letters and more, in the cap’s own ink', () => {
    const arrow = declarations(CSS, '.k-kbd__arrow')
    expect(arrow.get('width')).toBe('10px')
    expect(arrow.get('height')).toBe('10px')
    expect(arrow.get('stroke')).toBe('currentColor')
    expect(arrow.get('fill')).toBe('none')
  })

  it('keeps the character in the cap for a reader of text, where it takes no room and shows nothing', () => {
    const char = declarations(CSS, '.k-kbd__char')
    expect(char.get('position')).toBe('absolute')
    expect(char.get('width')).toBe('1px')
    expect(char.get('clip-path')).toBe('inset(50%)')
    expect(char.has('display')).toBe(false)
    expect(declarations(CSS, '.k-kbd__key').get('position')).toBe('relative')
  })

  it('lays several arrows of one cap side by side, 3 px apart', () => {
    const cap = declarations(CSS, '.k-kbd__key')
    expect(cap.get('grid-auto-flow')).toBe('column')
    expect(cap.get('column-gap')).toBe('3px')
  })
})
