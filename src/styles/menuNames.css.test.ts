import { describe, expect, it } from 'vitest'
import { declarations, sheet } from './testing/sheet'

/**
 * A row of a menu says a command's title, and a title is read whole: the owner approved each name, and the look
 * at the second block of names found six of them cut by "…" in a menu that could be 340 px wide at the most.
 * The kit's sheet holds it: a menu may grow wide enough for the longest name on one line, and a name that is
 * longer still takes a second line. What a page paints of it is measured in the running app.
 */
const CSS = sheet('styles/kit.css')

describe('a row’s name in a menu is never cut', () => {
  it('lets a menu grow to 460 px, or to the window less its margins, before a name wraps', () => {
    expect(declarations(CSS, '.k-menu').get('max-width')).toBe('min(460px, calc(100vw - 16px))')
  })

  it('wraps a longer name onto a second line, and cuts only what is longer than two', () => {
    const label = declarations(CSS, '.k-menu__label')
    expect(label.get('white-space')).toBe('normal')
    expect(label.get('-webkit-line-clamp')).toBe('2')
    expect(label.has('text-overflow')).toBe(false)
  })

  it('gives a row the height of its name: one line is 26 px, a second line makes the row taller', () => {
    const row = declarations(CSS, '.k-menu__item')
    expect(row.get('min-height')).toBe('26px')
    expect(row.has('height')).toBe(false)
  })

  it('keeps room for a name’s descenders, and air above and below a plain row’s name of two lines', () => {
    expect(declarations(CSS, '.k-menu__label').get('line-height')).toBe('1.4')
    expect(declarations(CSS, '.k-menu__item > .k-menu__label').get('margin')).toBe('2px 0')
  })
})
