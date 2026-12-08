import { describe, expect, it } from 'vitest'
import { fontNotSetSays, fontWrapsSays, iconModeNotSetSays, iconModeTakenOffSays } from './words'

describe('a font given to a shape that is no text and no note', () => {
  it('is counted in one sentence', () => {
    expect(fontNotSetSays(1)).toBe('"font" is drawn on a text shape and a note: it was not set on 1 other shape.')
    expect(fontNotSetSays(3)).toContain('3 other shapes')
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
