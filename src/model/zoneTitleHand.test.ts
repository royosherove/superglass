import { describe, expect, it } from 'vitest'
import { TAB, withTitleAs, ZONE_WORDS } from './zoneWords'
import type { SaysTitleAs } from './zoneWords'

/**
 * The hand that lays the title of a zone on a tab and takes it off: the one word that this build draws is laid,
 * anything else takes the word off and leaves no key, and a style that says it already is handed back as it is.
 */

type Style = SaysTitleAs & { fill: string; frame?: string }

const STYLES: Array<[what: string, style: Style]> = [
  ['a plain style', { fill: '#224466' }],
  ['a style with a tab', { fill: '#224466', titleAs: TAB }],
  ['a style with brackets and a tab', { fill: '#224466', frame: 'brackets', titleAs: TAB }],
  ['a style with a word of a newer build', { fill: '#224466', titleAs: 'flag' }],
]

describe('the hand that lays the title of a zone on a tab', () => {
  it.each(STYLES)('the word laid on %s leaves the word and every other key as it was', (_what, style) => {
    const { titleAs: _was, ...rest } = style
    expect(withTitleAs(style, TAB)).toEqual({ ...rest, titleAs: TAB })
  })

  it('a style that says the word already is itself', () => {
    const style: Style = { fill: '#224466', titleAs: TAB }
    expect(withTitleAs(style, TAB)).toBe(style)
  })

  it.each(STYLES)('the off word, nothing and a word that this build does not draw take the word off %s: no key is left', (_what, style) => {
    const { titleAs: _was, ...rest } = style
    for (const word of [ZONE_WORDS.titleAs.off, undefined, 'flag', '']) {
      const taken = withTitleAs(style, word)
      expect(taken).toEqual(rest)
      expect('titleAs' in taken).toBe(false)
    }
  })

  it('a style that says no word is itself where the word is taken off', () => {
    const style: Style = { fill: '#224466' }
    expect(withTitleAs(style, undefined)).toBe(style)
    expect(withTitleAs(style, ZONE_WORDS.titleAs.off)).toBe(style)
  })

  it('the style that is handed in is never written', () => {
    const style: Style = Object.freeze({ fill: '#224466', titleAs: 'flag' })
    expect(withTitleAs(style, TAB)).toEqual({ fill: '#224466', titleAs: TAB })
    expect(withTitleAs(style, undefined)).toEqual({ fill: '#224466' })
    expect(style).toEqual({ fill: '#224466', titleAs: 'flag' })
  })
})
