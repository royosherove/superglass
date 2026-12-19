import { describe, expect, it } from 'vitest'
import { READS } from '../look/palette'
import { PALETTE, swatch } from './defaults'
import {
  isSankeyStyle,
  isSankeyTheme,
  nextHue,
  SANKEY_HUES,
  SANKEY_NEW,
  SANKEY_PICTURE,
  SANKEY_READS,
  SANKEY_RUN,
  SANKEY_STYLES,
  SANKEY_THEMES,
  sankeyStyleOf,
  sankeyStyleDrawn,
  sankeyThemeDrawn,
} from './sankeyStyle'

/** Words that an object answers by itself: none of them is a style or a theme. */
const OWN_WORDS = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'prototype']
const NO_WORDS: unknown[] = [undefined, null, '', ' ribbons', 'Ribbons', 'sunset', 42, {}, ['ribbons'], ...OWN_WORDS]

describe('the styles of a Sankey', () => {
  it('has a row for each of the four words, in the order of the menu', () => {
    expect([...SANKEY_STYLES.keys()]).toEqual(['ribbons', 'paper', 'outline', 'labelled'])
  })

  it('has Ribbons and Paper built', () => {
    expect([...SANKEY_STYLES].filter(([, style]) => style.built).map(([word]) => word)).toEqual(['ribbons', 'paper'])
  })

  it('gives every style a bar that has a thickness and a band strength above nought and at most 1', () => {
    for (const [word, style] of SANKEY_STYLES) {
      expect(style.barThickness, word).toBeGreaterThan(0)
      expect(style.bandStrength, word).toBeGreaterThan(0)
      expect(style.bandStrength, word).toBeLessThanOrEqual(1)
    }
  })

  it('draws a built style as itself', () => {
    expect(sankeyStyleDrawn('ribbons')).toBe('ribbons')
  })

  it('draws a style that is not built yet as Ribbons', () => {
    for (const [word, style] of SANKEY_STYLES) expect(sankeyStyleDrawn(word), word).toBe(style.built ? word : 'ribbons')
  })

  it('draws a word that it does not know, or none, as Ribbons', () => {
    for (const word of NO_WORDS) expect(sankeyStyleDrawn(word), String(word)).toBe('ribbons')
  })

  it('gives the knobs of the style that is drawn', () => {
    for (const word of [...SANKEY_STYLES.keys(), ...NO_WORDS]) expect(sankeyStyleOf(word), String(word)).toBe(SANKEY_STYLES.get(sankeyStyleDrawn(word)))
  })

  it('knows the four words and no other', () => {
    for (const word of SANKEY_STYLES.keys()) expect(isSankeyStyle(word), word).toBe(true)
    for (const word of NO_WORDS) expect(isSankeyStyle(word), String(word)).toBe(false)
  })
})

describe('the colour themes of a Sankey', () => {
  it('has a row for each of the four words, in the order of the menu', () => {
    expect([...SANKEY_THEMES.keys()]).toEqual(['drawing', 'pastel', 'meaning', 'one'])
  })

  it('draws each of the four as itself', () => {
    for (const word of SANKEY_THEMES.keys()) expect(sankeyThemeDrawn(word), word).toBe(word)
  })

  it('draws a word that it does not know, or none, as the drawing colours', () => {
    for (const word of NO_WORDS) expect(sankeyThemeDrawn(word), String(word)).toBe('drawing')
  })

  it('knows the four words and no other', () => {
    for (const word of SANKEY_THEMES.keys()) expect(isSankeyTheme(word), word).toBe(true)
    for (const word of NO_WORDS) expect(isSankeyTheme(word), String(word)).toBe(false)
  })

  it('thins the hue under Pastel alone', () => {
    expect([...SANKEY_THEMES].filter(([, theme]) => theme.pale).map(([word]) => word)).toEqual(['pastel'])
  })

  it('deals only swatches of the palette', () => {
    const ids = new Set(PALETTE.map((one) => one.id))
    for (const [word, theme] of SANKEY_THEMES) for (const id of Object.values(theme.deals ?? {})) expect(ids.has(id), `${word}: ${id}`).toBe(true)
  })
})

describe('the numbers of a Sankey', () => {
  it('reads a bar as a line, words as words and a band as a wash of the looks', () => {
    expect(SANKEY_READS).toEqual({ bar: READS.line, words: READS.words, wash: READS.wash })
  })

  it('makes a new Sankey in a style and a theme that are drawn as themselves', () => {
    expect(sankeyStyleDrawn(SANKEY_NEW.style)).toBe(SANKEY_NEW.style)
    expect(sankeyThemeDrawn(SANKEY_NEW.theme)).toBe(SANKEY_NEW.theme)
  })

  it('keeps every bound of a new frame in its order', () => {
    for (const side of [SANKEY_NEW.along, SANKEY_NEW.across]) {
      expect(side.least).toBeLessThan(side.most)
      expect(side.each).toBeGreaterThan(0)
    }
  })

  it('holds only finite numbers above nought', () => {
    const numbers = (table: object): number[] => Object.values(table).flatMap((one) => (typeof one === 'number' ? [one] : typeof one === 'object' && one !== null ? numbers(one) : []))
    for (const one of [...numbers(SANKEY_PICTURE), ...numbers(SANKEY_RUN), ...numbers(SANKEY_NEW)]) {
      expect(Number.isFinite(one)).toBe(true)
      expect(one).toBeGreaterThan(0)
    }
  })
})

describe('the dealer of hues', () => {
  const hues = ['red', 'orange', 'yellow', 'green', 'teal', 'sky', 'blue', 'violet', 'pink'].map(swatch)

  /** The fills of as many bars as asked, each dealt after the ones before it. */
  const dealt = (bars: number): string[] => {
    const worn: string[] = []
    for (let n = 0; n < bars; n++) worn.push(nextHue(worn))
    return worn
  }

  it('deals the nine hues from red to pink and never white, smoke, slate or ink', () => {
    expect(SANKEY_HUES).toEqual(hues)
    for (const id of ['white', 'smoke', 'slate', 'ink']) expect(SANKEY_HUES).not.toContain(swatch(id))
  })

  it('deals red to a Sankey without a bar', () => {
    expect(nextHue([])).toBe(swatch('red'))
  })

  it('deals nine different hues to nine bars, in the order of the palette', () => {
    expect(dealt(9)).toEqual(hues)
  })

  it('deals red again to the tenth bar and orange to the eleventh', () => {
    expect(dealt(11).slice(9)).toEqual([swatch('red'), swatch('orange')])
  })

  it('deals the hue of a bar that was taken away to the next bar and moves no other', () => {
    const five = dealt(5)
    const four = five.filter((_, n) => n !== 1)
    expect(nextHue(four)).toBe(five[1])
    expect(nextHue([...four, five[1]])).toBe(hues[5])
  })

  it('takes a fill for the hue however it is written', () => {
    expect(nextHue(['#FF6B63', ' #ff9a3d '])).toBe(swatch('yellow'))
  })

  it('counts a fill that is no hue for nothing', () => {
    expect(nextHue([swatch('white'), swatch('ink'), '#123456', 'teal', ''])).toBe(swatch('red'))
  })

  it('reads the fills once, from anything that can be walked', () => {
    expect(nextHue(new Set(hues.slice(0, 3)))).toBe(hues[3])
  })
})
