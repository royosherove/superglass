import { describe, expect, it } from 'vitest'
import { SHAPE_KINDS } from './shapeFilter'
import { NEWER_FRAMES, NO_FRAME_WORDS } from './testing/zoneFrameValues'
import { NEWER_TITLES } from './testing/zoneTitleValues'
import type { ShapeDash, ShapeKind } from './types'
import { BRACKETS, TAB, titleOnTab, withFrame, withoutFrame, withZoneDash, ZONE_WORDS, zoneFrame } from './zoneWords'
import type { SaysFrame } from './zoneWords'

type Style = SaysFrame & { fill?: string }

/** A style as memory may hold it, whatever it says under `frame`. */
const saying = (frame: unknown, dash?: ShapeDash): Style => ({ fill: '#557799', ...(dash === undefined ? {} : { dash }), ...(frame === undefined ? {} : { frame }) }) as Style

/** A style that counts how often its two words are read. */
function counted(frame: unknown, dash?: ShapeDash): { style: Style; reads: { frame: number; dash: number } } {
  const reads = { frame: 0, dash: 0 }
  const style = Object.defineProperties(
    {},
    {
      frame: { enumerable: true, get: () => (reads.frame++, frame) },
      dash: { enumerable: true, get: () => (reads.dash++, dash) },
    },
  ) as Style
  return { style, reads }
}

const DASHES: Array<ShapeDash | undefined> = ['dashed', 'dotted', undefined]

describe('the frame that a zone draws', () => {
  it('the one word that this build draws is brackets, and the word that takes it off is whole', () => {
    expect(ZONE_WORDS.frame).toEqual({ drawn: 'brackets', off: 'whole' })
    expect(BRACKETS).toBe('brackets')
  })

  it('is brackets where the style says the word to the letter, whatever its dash; else its dash; else nothing', () => {
    for (const dash of DASHES) {
      expect(zoneFrame('zone', saying(BRACKETS, dash)), String(dash)).toBe(BRACKETS)
      expect(zoneFrame('zone', saying(undefined, dash)), String(dash)).toBe(dash)
      for (const word of [...NEWER_FRAMES, ZONE_WORDS.frame.off]) expect(zoneFrame('zone', saying(word, dash)), `${word} ${dash}`).toBe(dash)
    }
    expect(zoneFrame('zone', undefined)).toBeUndefined()
  })

  it('every kind but a zone answers nothing, and its style is not read', () => {
    let kinds = 0
    for (const kind of SHAPE_KINDS.filter((kind) => kind !== 'zone')) {
      const { style, reads } = counted(BRACKETS, 'dashed')
      expect(zoneFrame(kind, style), kind).toBeUndefined()
      expect(reads, kind).toEqual({ frame: 0, dash: 0 })
      kinds++
    }
    expect(kinds).toBe(SHAPE_KINDS.length - 1)
    for (const kind of ['box', 'note', 'ellipse'] satisfies ShapeKind[]) expect(SHAPE_KINDS).toContain(kind)
  })

  it('a zone reads the word once, and its dash only where the word is not brackets', () => {
    const brackets = counted(BRACKETS, 'dashed')
    expect(zoneFrame('zone', brackets.style)).toBe(BRACKETS)
    expect(brackets.reads).toEqual({ frame: 1, dash: 0 })
    const dashed = counted(undefined, 'dashed')
    expect(zoneFrame('zone', dashed.style)).toBe('dashed')
    expect(dashed.reads).toEqual({ frame: 1, dash: 1 })
  })

  it.each([...NO_FRAME_WORDS, ['nothing', null] as [string, unknown]])('%s in memory draws no brackets and throws nothing: the zone draws its dash', (_what, value) => {
    const { style, reads } = counted(value, 'dotted')
    expect(zoneFrame('zone', style)).toBe('dotted')
    expect(reads.frame).toBe(1)
    expect(zoneFrame('zone', Object.freeze(saying(value)))).toBeUndefined()
  })
})

describe('the hands that lay the frame of a zone and take it off', () => {
  it('brackets laid and taken off again leave the style as it was, to the byte', () => {
    const style = saying(undefined)
    const text = JSON.stringify(style)
    const laid = withFrame(style, BRACKETS)
    expect(JSON.stringify(laid)).toBe('{"fill":"#557799","frame":"brackets"}')
    expect(JSON.stringify(withoutFrame(laid))).toBe(text)
    expect(JSON.stringify(withFrame(laid, ZONE_WORDS.frame.off))).toBe(text)
    expect(JSON.stringify(style)).toBe(text)
  })

  it('laying brackets takes the dash off', () => {
    for (const dash of ['dashed', 'dotted'] satisfies ShapeDash[]) {
      expect(withFrame(saying(undefined, dash), BRACKETS)).toEqual({ fill: '#557799', frame: BRACKETS })
      expect(withFrame(saying(BRACKETS, dash), BRACKETS)).toEqual({ fill: '#557799', frame: BRACKETS })
    }
  })

  it('laying a dash takes the word off, whatever it says, and keeps the place of a dash that was there', () => {
    for (const word of [BRACKETS, ...NEWER_FRAMES]) {
      expect(withZoneDash(saying(word), 'dashed'), word).toEqual({ fill: '#557799', dash: 'dashed' })
      expect(Object.keys(withZoneDash({ dash: 'dotted', ...saying(word) }, 'dashed')), word).toEqual(['dash', 'fill'])
    }
  })

  it('laying no dash leaves neither word', () => {
    for (const word of [BRACKETS, ...NEWER_FRAMES, undefined]) {
      for (const dash of DASHES) expect(withZoneDash(saying(word, dash), undefined), `${word} ${dash}`).toEqual({ fill: '#557799' })
    }
  })

  it('anything but the one word takes the word off and leaves the dash', () => {
    for (const word of [ZONE_WORDS.frame.off, undefined, ...NEWER_FRAMES, '']) {
      expect(withFrame(saying(BRACKETS, 'dotted'), word), String(word)).toEqual({ fill: '#557799', dash: 'dotted' })
    }
  })

  it('a style that says it already comes back itself', () => {
    const bare = saying(undefined)
    const brackets = saying(BRACKETS)
    const dashed = saying(undefined, 'dashed')
    expect(withoutFrame(bare)).toBe(bare)
    expect(withFrame(bare, undefined)).toBe(bare)
    expect(withFrame(brackets, BRACKETS)).toBe(brackets)
    expect(withZoneDash(dashed, 'dashed')).toBe(dashed)
    expect(withZoneDash(bare, undefined)).toBe(bare)
  })

  it('no hand writes into the style that it is handed', () => {
    const frozen = Object.freeze(saying(BRACKETS, 'dashed'))
    expect(() => [withoutFrame(frozen), withFrame(frozen, BRACKETS), withFrame(frozen, undefined), withZoneDash(frozen, 'dotted'), withZoneDash(frozen, undefined)]).not.toThrow()
    expect(frozen).toEqual({ fill: '#557799', dash: 'dashed', frame: BRACKETS })
  })
})

describe('whether a zone lays its title on a tab', () => {
  /** A style that counts how often the word is read. */
  function counted(titleAs: unknown): { style: { titleAs?: string }; reads: () => number } {
    let reads = 0
    const style = Object.defineProperty({}, 'titleAs', { enumerable: true, get: () => (reads++, titleAs) }) as { titleAs?: string }
    return { style, reads: () => reads }
  }

  it('the one word that this build draws is tab, and the word that takes it off is corner: the table has two rows', () => {
    expect(ZONE_WORDS.titleAs).toEqual({ drawn: 'tab', off: 'corner' })
    expect(TAB).toBe('tab')
    expect(Object.keys(ZONE_WORDS)).toEqual(['frame', 'titleAs'])
  })

  it('a zone does where its style says the word to the letter, and reads it once', () => {
    const { style, reads } = counted(TAB)
    expect(titleOnTab('zone', style)).toBe(true)
    expect(reads()).toBe(1)
  })

  it('a zone that says no style, no word, the off word or a word of a newer build lays its title in the corner', () => {
    expect(titleOnTab('zone', undefined)).toBe(false)
    expect(titleOnTab('zone', {})).toBe(false)
    for (const word of [...NEWER_TITLES, ZONE_WORDS.titleAs.off]) expect(titleOnTab('zone', { titleAs: word }), word).toBe(false)
  })

  it('every kind but a zone answers no, and its style is not read', () => {
    for (const kind of SHAPE_KINDS.filter((kind) => kind !== 'zone')) {
      const { style, reads } = counted(TAB)
      expect(titleOnTab(kind, style), kind).toBe(false)
      expect(reads(), kind).toBe(0)
    }
  })

  it.each([...NO_FRAME_WORDS, ['nothing', null] as [string, unknown]])('%s in memory lays no tab and throws nothing', (_what, value) => {
    expect(titleOnTab('zone', Object.freeze({ titleAs: value }) as { titleAs?: string })).toBe(false)
  })
})
