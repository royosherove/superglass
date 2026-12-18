import { describe, expect, it } from 'vitest'
import { lookGround, LOOKS } from '../look/palette'
import { contrast, inkFor, isDark, isHexColor, mix, parseHex } from './colors'
import { BACKGROUNDS, PALETTE, swatch } from './defaults'
import { bandSeen, bandStrengthOn, sankeyColours, sankeyColoursOf, themeDealt } from './sankeyColours'
import { SANKEY_HUES, SANKEY_ON_DARK, SANKEY_PUSH, SANKEY_READS, SANKEY_STYLES, SANKEY_THEMES, sankeyStyleOf } from './sankeyStyle'

/** The five canvases and the grounds of the looks. */
const CANVASES: [string, string][] = [...BACKGROUNDS.map((one): [string, string] => [one.name, one.color]), ...LOOKS.map((look): [string, string] => [look, lookGround(look)])]
const WHITE = swatch('white')
const YELLOW = swatch('yellow')

/** Fills that a person may type: short, in capitals, the ends of the scale, a grey, and what is no colour at all. */
const BY_HAND = ['#000000', '#FFFFFF', '#808080', '#abc', '#F0A', '#7f7f00', 'teal', '']

describe('the colours of a Sankey as drawn', () => {
  it('has seven canvases to stand on', () => {
    expect(CANVASES).toHaveLength(7)
  })

  it.each(CANVASES)('holds the three numbers of reading on %s for every theme, style and swatch', (_name, canvas) => {
    const fills = [...PALETTE.map((one) => one.color), ...BY_HAND, canvas, inkFor(canvas)]
    for (const theme of SANKEY_THEMES.keys()) {
      for (const [word, style] of SANKEY_STYLES) {
        for (const fill of fills) {
          const said = `${theme}, ${word}, ${fill || 'nothing'}`
          const drawn = sankeyColoursOf(theme, style, fill, canvas)
          for (const one of Object.values(drawn)) expect(one, said).toMatch(/^#[0-9a-f]{6}$/)
          expect(contrast(drawn.bar, canvas), `the bar of ${said}`).toBeGreaterThanOrEqual(theme === 'pastel' ? SANKEY_READS.wash : SANKEY_READS.bar)
          expect(contrast(drawn.edge, canvas), `the edge of ${said}`).toBeGreaterThanOrEqual(SANKEY_READS.bar)
          expect(contrast(drawn.words, canvas), `the words of ${said}`).toBeGreaterThanOrEqual(SANKEY_READS.words)
          expect(contrast(bandSeen(drawn.band, canvas, bandStrengthOn(style, canvas)), canvas), `the band of ${said}`).toBeGreaterThanOrEqual(SANKEY_READS.wash)
        }
      }
    }
  })

  it('draws yellow on White so that it reads, at the first step that does', () => {
    expect(contrast(YELLOW, WHITE)).toBeLessThan(SANKEY_READS.bar)
    const { bar } = sankeyColours({ fill: YELLOW, canvas: WHITE })
    expect(contrast(bar, WHITE)).toBeGreaterThanOrEqual(SANKEY_READS.bar)
    const steps = Array.from({ length: SANKEY_PUSH.steps + 1 }, (_, n) => mix(YELLOW, inkFor(WHITE), n / SANKEY_PUSH.steps))
    const at = steps.indexOf(bar)
    expect(at).toBeGreaterThan(0)
    for (const before of steps.slice(0, at)) expect(contrast(before, WHITE)).toBeLessThan(SANKEY_READS.bar)
  })

  it('gives back a colour that reads as it is stored', () => {
    const blue = swatch('blue')
    expect(contrast(blue, WHITE)).toBeGreaterThanOrEqual(SANKEY_READS.bar)
    expect(sankeyColours({ fill: blue, canvas: WHITE }).bar).toBe(blue)
  })

  it('draws a theme or a style that it does not know, or none, as the usual one', () => {
    const usual = sankeyColours({ theme: 'drawing', style: 'ribbons', fill: YELLOW, canvas: WHITE })
    for (const word of ['sunset', 'constructor', '__proto__', '', undefined]) {
      expect(sankeyColours({ theme: word, style: word, fill: YELLOW, canvas: WHITE }), String(word)).toEqual(usual)
    }
    expect(sankeyColours({ fill: YELLOW, canvas: WHITE })).toEqual(usual)
  })

  it('draws a fill typed by hand through the same rule', () => {
    expect(sankeyColours({ fill: '#FFD23F', canvas: '#FFF' })).toEqual(sankeyColours({ fill: YELLOW, canvas: WHITE }))
    expect(sankeyColours({ fill: '#fff', canvas: WHITE }).bar).not.toBe(WHITE)
    expect(isHexColor(sankeyColours({ fill: 'no colour', canvas: WHITE }).bar)).toBe(true)
  })

  it('draws the bars of Pastel paler than the drawing colours and their edges as firm', () => {
    for (const [name, canvas] of CANVASES) {
      for (const id of ['red', 'green', 'blue', 'violet']) {
        const plain = sankeyColours({ theme: 'drawing', fill: swatch(id), canvas })
        const pale = sankeyColours({ theme: 'pastel', fill: swatch(id), canvas })
        expect(contrast(pale.bar, canvas), `${id} on ${name}`).toBeLessThan(contrast(plain.bar, canvas))
        expect(pale.edge, `${id} on ${name}`).toBe(plain.edge)
      }
    }
  })

  it('draws the other three themes alike: what a theme deals is written into the bars, not drawn over them', () => {
    for (const [, canvas] of CANVASES) {
      const plain = sankeyColours({ theme: 'drawing', fill: YELLOW, canvas })
      expect(sankeyColours({ theme: 'meaning', fill: YELLOW, canvas })).toEqual(plain)
      expect(sankeyColours({ theme: 'one', fill: YELLOW, canvas })).toEqual(plain)
    }
  })

  it('touches nothing of what it is asked with', () => {
    const asked = Object.freeze({ theme: 'pastel', style: 'ribbons', fill: '#FFD23F', canvas: '#FFF' })
    sankeyColours(asked)
    expect(asked).toEqual({ theme: 'pastel', style: 'ribbons', fill: '#FFD23F', canvas: '#FFF' })
  })

  it('has dark and light canvases to hold a band on', () => {
    expect(CANVASES.filter(([, canvas]) => isDark(canvas)).length).toBeGreaterThanOrEqual(3)
    expect(CANVASES.filter(([, canvas]) => !isDark(canvas)).length).toBeGreaterThanOrEqual(2)
  })

  it('shows a band on a dark canvas as the hue of its bar and nothing of the canvas, for the nine hues', () => {
    const style = sankeyStyleOf('ribbons')
    expect(SANKEY_HUES).toHaveLength(9)
    for (const [name, canvas] of CANVASES.filter(([, one]) => isDark(one))) {
      const strength = bandStrengthOn(style, canvas)
      for (const hue of SANKEY_HUES) {
        const seen = parseHex(bandSeen(sankeyColours({ fill: hue, canvas }).band, canvas, strength))
        const bar = parseHex(hue)
        for (const channel of ['r', 'g', 'b'] as const) expect(Math.abs(seen[channel] - bar[channel] * strength), `${channel} of ${hue} on ${name}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('draws a band on a dark canvas strong enough for its hue, and never weaker than its style', () => {
    for (const [, canvas] of CANVASES.filter(([, one]) => isDark(one))) {
      for (const style of SANKEY_STYLES.values()) {
        const hueless = style.bandFrom === 'ink'
        expect(bandStrengthOn(style, canvas)).toBe(hueless ? style.bandStrength : Math.max(style.bandStrength, SANKEY_ON_DARK.strength))
      }
    }
  })

  it('draws a band on a light canvas as strong as its style says and in its hue as it is', () => {
    const blue = swatch('blue')
    for (const [, canvas] of CANVASES.filter(([, one]) => !isDark(one))) {
      for (const style of SANKEY_STYLES.values()) expect(bandStrengthOn(style, canvas)).toBe(style.bandStrength)
      expect(sankeyColours({ fill: blue, canvas }).band).toBe(blue)
    }
  })

  it('sees a band of full strength as it is and a band of none as the canvas', () => {
    expect(bandSeen(YELLOW, WHITE, 1)).toBe(YELLOW)
    expect(bandSeen(YELLOW, WHITE, 0)).toBe(WHITE)
  })
})

describe('what choosing a colour theme of a Sankey writes', () => {
  const [RED, ORANGE] = SANKEY_HUES
  const SLATE = swatch('slate')
  const TEAL = swatch('teal')
  const GREEN = swatch('green')
  const WORDS = [...SANKEY_THEMES.keys()]

  it('can be chosen in this build: three of the four, Pastel not yet', () => {
    expect([...SANKEY_THEMES].filter(([, theme]) => theme.built).map(([word]) => word)).toEqual(['drawing', 'meaning', 'one'])
  })

  it.each([['drawing', 'pastel'], ['pastel', 'drawing'], ['drawing', 'drawing'], ['meaning', 'meaning'], ['one', 'one'], [undefined, 'pastel'], ['a word of later', 'drawing']])('writes no fill from %s to %s', (from, to) => {
    const fills = [RED, '#ABC', 'no colour', WHITE]
    expect(themeDealt(from, to, fills)).toEqual({ fills, own: 0 })
  })

  it.each(['drawing', 'pastel', 'one', undefined])('gives every bar the neutral grey from %s to By meaning', (from) => {
    expect(themeDealt(from, 'meaning', [RED, ORANGE, TEAL]).fills).toEqual([SLATE, SLATE, SLATE])
  })

  it.each(['drawing', 'pastel', 'meaning'])('gives every bar teal from %s to One colour', (from) => {
    expect(themeDealt(from, 'one', [RED, SLATE, GREEN]).fills).toEqual([TEAL, TEAL, TEAL])
  })

  it.each([['meaning', 'drawing'], ['one', 'pastel']])('deals the hues anew from %s to %s, bar after bar, and round again past the ninth', (from, to) => {
    const { fills } = themeDealt(from, to, Array.from({ length: SANKEY_HUES.length + 2 }, () => TEAL))
    expect(fills).toEqual([...SANKEY_HUES, SANKEY_HUES[0], SANKEY_HUES[1]])
  })

  it('counts as colours of a person the fills that it replaced and that the theme before did not deal', () => {
    // Two dealt hues, a white, a fill in capitals that is no hue, and what is no colour: three of a person.
    expect(themeDealt('drawing', 'meaning', [RED, ORANGE, WHITE, '#ABCDEF', 'no colour']).own).toBe(3)
    // Under By meaning the grey was dealt; Good and Bad were said by a person.
    expect(themeDealt('meaning', 'one', [SLATE, GREEN, RED, SLATE.toUpperCase()]).own).toBe(2)
    // A bar that wears the colour that is dealt to it already has lost nothing.
    expect(themeDealt('meaning', 'one', [TEAL, SLATE]).own).toBe(0)
    expect(themeDealt('one', 'drawing', [TEAL, TEAL, WHITE]).own).toBe(1)
  })

  it('answers for every pair of themes with one fill for each bar, each a swatch of the app', () => {
    const stock = new Set(PALETTE.map((one) => one.color))
    for (const from of WORDS) {
      for (const to of WORDS) {
        const { fills } = themeDealt(from, to, [RED, ORANGE, SLATE])
        expect(fills, `${from} to ${to}`).toHaveLength(3)
        for (const fill of fills) expect(stock.has(fill), `${from} to ${to}: ${fill}`).toBe(true)
      }
    }
  })
})
