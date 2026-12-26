import { describe, expect, it } from 'vitest'
import type { ShapeDash } from './types'
import { BRACKETS, withFrame, withFrameSaid, withZoneDash } from './zoneWords'
import type { SaysFrame } from './zoneWords'

/**
 * The style as one writer leaves it who says a dash, the word of the frame, or both in one go. Brackets alone
 * and a dash alone are laid as the row of the dashes lays them; brackets with a dash are both kept as said.
 */

type Style = SaysFrame & { fill: string }

const STYLES: Array<[what: string, style: Style]> = [
  ['a plain style', { fill: '#224466' }],
  ['a dashed style', { fill: '#224466', dash: 'dashed' }],
  ['a style with brackets', { fill: '#224466', frame: BRACKETS }],
  ['a style that says both', { fill: '#224466', dash: 'dotted', frame: BRACKETS }],
  ['a style with a word of a newer build', { fill: '#224466', frame: 'ribbon' }],
]

const DASHES: Array<ShapeDash | undefined> = ['dashed', 'dotted', undefined]

describe('the style as one writer leaves it who says a dash, the frame, or both', () => {
  it.each(STYLES)('%s is itself where the writer says neither', (_what, style) => {
    expect(withFrameSaid(style, {})).toBe(style)
    expect(withFrameSaid(style, { fill: '#000000' } as SaysFrame)).toBe(style)
  })

  it.each(STYLES)('brackets alone on %s are what the hand of the brackets lays: no dash is left', (_what, style) => {
    const laid = withFrameSaid(style, { frame: BRACKETS })
    expect(laid).toEqual(withFrame(style, BRACKETS))
    expect(laid).toEqual({ fill: '#224466', frame: BRACKETS })
  })

  it.each(STYLES)('the off word, nothing under the key and another word on %s take the word off and leave the dash', (_what, style) => {
    for (const frame of ['whole', undefined, 'ribbon']) {
      const laid = withFrameSaid(style, { frame })
      expect(laid).toEqual(withFrame(style, frame))
      expect(['frame' in laid, laid.dash]).toEqual([false, style.dash])
    }
  })

  it.each(STYLES)('a dash alone on %s is what the hand of the dashes lays: no word of the frame is left', (_what, style) => {
    for (const dash of DASHES) {
      const laid = withFrameSaid(style, { dash })
      expect(laid).toEqual(withZoneDash(style, dash))
      expect(laid).toEqual(dash === undefined ? { fill: '#224466' } : { fill: '#224466', dash })
    }
  })

  it.each(STYLES)('brackets with a dash on %s are both kept as said, and brackets with no dash under its key are brackets alone', (_what, style) => {
    expect(withFrameSaid(style, { dash: 'dashed', frame: BRACKETS })).toEqual({ fill: '#224466', dash: 'dashed', frame: BRACKETS })
    expect(withFrameSaid(style, { dash: undefined, frame: BRACKETS })).toEqual({ fill: '#224466', frame: BRACKETS })
  })

  it.each(STYLES)('a dash with the off word on %s is the dash alone', (_what, style) => {
    expect(withFrameSaid(style, { dash: 'dotted', frame: 'whole' })).toEqual({ fill: '#224466', dash: 'dotted' })
    expect(withFrameSaid(style, { dash: undefined, frame: undefined })).toEqual({ fill: '#224466' })
  })

  it('never writes into the style that it was handed', () => {
    for (const [, style] of STYLES) {
      const before = JSON.stringify(style)
      for (const said of [{ frame: BRACKETS }, { dash: 'dashed' as const }, { dash: 'dotted' as const, frame: BRACKETS }, { frame: undefined }]) withFrameSaid(style, said)
      expect(JSON.stringify(style)).toBe(before)
    }
  })
})
