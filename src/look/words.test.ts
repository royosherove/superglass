import { describe, expect, it } from 'vitest'
import type { LookCount } from './palette'
import { cameInLookSays, FONT_NOT_ON_A_BAND, FONT_WENT_WITH_THE_BAND, fontNotOnBandsSays, fontOffBandsSays, fontWrapsSays, iconModeNotSetSays, iconModeTakenOffSays, leftToTheme, lookLaidSays, SUITS_A_DARK_CANVAS } from './words'

describe('a font given to a shape that is no text and no note', () => {
  it('is said by no sentence: the font stays on every shape', async () => {
    const said = await import('./words')
    expect(Object.keys(said).filter((name) => /fontNotSet/i.test(name))).toEqual([])
    expect(fontWrapsSays).toBeTypeOf('function')
  })
})

describe('a font said of a band of a Sankey', () => {
  const HEAD = '"font" is for the label of a connector, and a band of a Sankey bears no label'

  it('is refused in one fixed sentence of 146 letters', () => {
    expect(FONT_NOT_ON_A_BAND).toBe(`${HEAD}: nothing was changed. A connector that says no "value" takes "font".`)
    expect(FONT_NOT_ON_A_BAND).toHaveLength(146)
  })

  it('is counted in one sentence where a rule said it of several connectors', () => {
    expect(fontNotOnBandsSays(1)).toBe(`${HEAD}: the font of 1 band was left as it was.`)
    expect(fontNotOnBandsSays(3)).toBe(`${HEAD}: the font of 3 bands was left as it was.`)
  })

  it('is counted in another where "none" took off the font that a band bore', () => {
    expect(fontOffBandsSays(1)).toBe(`${HEAD}: the font was taken off 1 band that bore one.`)
    expect(fontOffBandsSays(3)).toBe(`${HEAD}: the font was taken off 3 bands that bore one.`)
  })

  it('is said in one short sentence where a connector with a font became a band', () => {
    expect(FONT_WENT_WITH_THE_BAND).toBe('The font of its label was taken off: a band bears no label.')
  })
})

describe('a way to draw an icon given to a shape that is not drawn as one', () => {
  const HEAD = '"iconMode" is for a shape that is drawn as an icon (a tile of the shape theme, a maker\'s picture, a picture of its own): it was not set on'

  it('is counted in one sentence, and in another where the shapes had one that went with it', () => {
    expect(iconModeNotSetSays(1)).toBe(`${HEAD} 1 other shape.`)
    expect(iconModeNotSetSays(3)).toBe(`${HEAD} 3 other shapes.`)
    expect(iconModeTakenOffSays(1)).toBe(`${HEAD} 1 other shape, and the icon mode that shape had was taken off.`)
    expect(iconModeTakenOffSays(3)).toBe(`${HEAD} 3 other shapes, and the icon mode those shapes had was taken off.`)
  })
})

describe('words in the font that are wider than their shape', () => {
  it('are said of the first shape with the width that holds them, and the rest are counted', () => {
    expect(fontWrapsSays('"Title" (n1)', 262, 1)).toBe(
      'The monospace words of "Title" (n1) are wider than the shape, so a line wraps and its columns no longer line up: a width of 262 holds them ("size": { "width": 262 }).',
    )
    expect(fontWrapsSays('"Title" (n1)', 262, 2)).toMatch(/\(n1\) are wider .* So are the words of 1 more shape\.$/)
    expect(fontWrapsSays('"Title" (n1)', 262, 4)).toMatch(/ So are the words of 3 more shapes\.$/)
  })
})

describe('what setSettings answers of a look', () => {
  const count = (over: Partial<LookCount>): LookCount => ({ fills: 0, lines: 0, inks: 0, words: 0, washes: 0, ownLines: 0, ownInks: 0, themeDrawn: 0, own: 0, ...over })

  it('lists what turned word by word of the count, each with its figure, and leaves out what did not', () => {
    expect(lookLaidSays('neon', count({ fills: 3, lines: 1, inks: 4, washes: 2 }), true, 0)).toBe('The drawing is in the neon look: the canvas, 3 fills, 1 line, 4 connector colours and 2 zone washes turned.')
    expect(lookLaidSays('neon', count({ washes: 1 }), false, 0)).toBe('The drawing is in the neon look: 1 zone wash turned.')
  })

  it('counts the line, text and connector colours of your own that became automatic', () => {
    expect(lookLaidSays('dark', count({ fills: 3, lines: 2, inks: 1, words: 1, ownLines: 2, ownInks: 1 }), true, 0)).toBe(
      'The drawing is in the dark look: the canvas, 3 fills, 2 lines, 1 connector colour and 1 text colour turned. 4 colours of your own became automatic (2 lines, 1 connector colour and 1 text colour).',
    )
    expect(lookLaidSays('neon', count({ lines: 5, inks: 3, ownLines: 1 }), false, 0)).toBe(
      'The drawing is in the neon look: 5 lines and 3 connector colours turned. 1 colour of your own became automatic (1 line).',
    )
    expect(lookLaidSays('neon', count({ lines: 5, inks: 3 }), false, 0)).not.toContain('of your own')
  })

  it('"none" says what came back, each with its figure, and ends there', () => {
    expect(lookLaidSays('none', count({ fills: 2, washes: 1 }), true, 0)).toBe('The drawing is in no look now: the canvas, 2 fills and 1 zone wash came back.')
    expect(lookLaidSays('none', count({ fills: 2, inks: 1 }), false, 0)).toBe('The drawing is in no look now: 2 fills and 1 connector colour came back.')
    expect(lookLaidSays('none', count({ lines: 3, inks: 2, words: 1, washes: 2 }), false, 0)).toBe('The drawing is in no look now: 3 lines, 2 connector colours, 1 text colour and 2 zone washes came back.')
  })

  it('counts the shapes that are left to their shape theme and names the theme that suits a dark canvas, and the shapes in a fill of their own', () => {
    expect(lookLaidSays('dark', count({ fills: 1, words: 1, themeDrawn: 9, own: 2 }), false, 9)).toBe(
      'The drawing is in the dark look: 1 fill and 1 text colour turned. 1 colour of your own became automatic (1 text colour). 9 shapes are drawn by their shape theme and keep its colours: the shape theme "slate" suits a dark canvas (setSettings "shapeTheme": "slate"). 2 shapes keep a fill that is no stock colour.',
    )
    expect(leftToTheme(count({ themeDrawn: 9 }), 'tiles')).toBe(9)
    expect(leftToTheme(count({ themeDrawn: 9 }), SUITS_A_DARK_CANVAS)).toBe(0)
    expect(lookLaidSays('none', count({ fills: 1, themeDrawn: 9 }), false, 9)).not.toContain('shape theme')
  })

  it('says that nothing turned where the drawing is in the look already, or in no look', () => {
    expect(lookLaidSays('neon', count({}), false, 0)).toBe('The drawing is in the neon look already: nothing turned.')
    expect(lookLaidSays('none', count({}), false, 0)).toBe('The drawing is in no look already: nothing came back.')
  })
})

describe('new shapes that came in the look of their drawing', () => {
  it('are counted in one sentence, with the way back only while the drawing is in that look', () => {
    expect(cameInLookSays('neon', 1, true)).toBe('1 new shape came in the neon look. "palette": "none" gives it back as it was made.')
    expect(cameInLookSays('dark', 3, true)).toBe('3 new shapes came in the dark look. "palette": "none" gives them back as they were made.')
    expect(cameInLookSays('dark', 3, false)).toBe('3 new shapes came in the dark look.')
  })
})
