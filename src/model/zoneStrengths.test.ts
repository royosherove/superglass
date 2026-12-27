import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import type { NodeStyle, ShapeKind } from './types'
import { knownNodeStyle } from './validate'
import { ZONE_STRENGTH_BOUNDS, ZONE_STRENGTH_WORDS, ZONE_STRENGTHS_SET, ZONE_STRENGTHS_TAKEN, titleShareDrawn, withZoneStrength, zoneStrengths } from './zoneStrengths'

/** The style of a shape of a kind that says `words` beside what its kind says. */
const styleOf = (kind: ShapeKind, words: Partial<NodeStyle> = {}): NodeStyle => createNode({ layerId: 'base', kind, style: words }).style

const ALL = { fillOpacity: 0.6, labelOpacity: 0.8, strokeOpacity: 0.3 } as const
const NOUGHTS = { fillOpacity: 0, labelOpacity: 0, strokeOpacity: 0 } as const

describe('the strengths that a shape draws', () => {
  it('a zone that says no word: its floor as strong as its opacity, its frame and its title whole', () => {
    expect(zoneStrengths('zone', styleOf('zone'))).toEqual({ floor: styleOf('zone').opacity, frame: 1, title: 1 })
    expect(zoneStrengths('zone', styleOf('zone', { opacity: 0.45 }))).toEqual({ floor: 0.45, frame: 1, title: 1 })
  })

  it('a zone that says all three: its floor as said, in the place of its opacity, and the two shares', () => {
    expect(zoneStrengths('zone', styleOf('zone', { opacity: 0.45, ...ALL }))).toEqual({ floor: 0.6, frame: 0.3, title: 0.8 })
  })

  it.each([
    ['fillOpacity', { floor: 0.2 }],
    ['strokeOpacity', { frame: 0.2 }],
    ['labelOpacity', { title: 0.2 }],
  ] as const)('a zone that says %s alone moves that one answer', (word, moved) => {
    expect(zoneStrengths('zone', styleOf('zone', { opacity: 0.45, [word]: 0.2 }))).toEqual({ floor: 0.45, frame: 1, title: 1, ...moved })
  })

  it('a nought is a word: no floor, no frame and no title', () => {
    expect(zoneStrengths('zone', styleOf('zone', NOUGHTS))).toEqual({ floor: 0, frame: 0, title: 0 })
  })

  it.each(['box', 'cylinder', 'note'] as const)('a %s that says all three answers as one that says none: its opacity, and the whole twice', (kind) => {
    expect(zoneStrengths(kind, styleOf(kind, { opacity: 0.45, ...ALL }))).toEqual({ floor: 0.45, frame: 1, title: 1 })
    expect(zoneStrengths(kind, styleOf(kind, { opacity: 0.45, ...NOUGHTS }))).toEqual(zoneStrengths(kind, styleOf(kind, { opacity: 0.45 })))
  })

  it('the share of the title for a writer that reads a style in memory: held to the bounds, and the whole for what is no finite number and for a shape that is no zone', () => {
    expect(titleShareDrawn('zone', styleOf('zone'))).toBe(1)
    expect([0.4, 0, 1, 7, -3].map((share) => titleShareDrawn('zone', styleOf('zone', { labelOpacity: share })))).toEqual([0.4, 0, 1, 1, 0])
    for (const share of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.4', null]) expect(titleShareDrawn('zone', { ...styleOf('zone'), labelOpacity: share as never })).toBe(1)
    expect(titleShareDrawn('roundedBox', styleOf('roundedBox', { labelOpacity: 0.4 }))).toBe(1)
  })

  it('the words stand in the order of their names, and each says a number from 0 to 1', () => {
    expect([...ZONE_STRENGTH_WORDS]).toEqual(['fillOpacity', 'labelOpacity', 'strokeOpacity'])
    expect(ZONE_STRENGTH_BOUNDS).toEqual({ least: 0, most: 1 })
  })
})

describe('the strengths of a zone are of its look', () => {
  it('a copied look brings the three over a zone that says none and over a zone that says others', () => {
    for (const own of [styleOf('zone'), styleOf('zone', { fillOpacity: 0.1, labelOpacity: 0.1, strokeOpacity: 0.1 })]) {
      expect(knownNodeStyle(styleOf('zone', ALL), own)).toMatchObject(ALL)
    }
  })

  it('a new shape made like its source says the three, a nought as a nought', () => {
    expect(knownNodeStyle(styleOf('zone', ALL))).toMatchObject(ALL)
    expect(knownNodeStyle(styleOf('zone', NOUGHTS))).toMatchObject(NOUGHTS)
  })

  it('a copied look that says none takes the three off', () => {
    const taken = knownNodeStyle(styleOf('zone'), styleOf('zone', ALL))
    expect(ZONE_STRENGTH_WORDS.filter((word) => word in taken)).toEqual([])
  })
})

describe('the hand that lays a strength of a zone, or takes it off', () => {
  const SET = ZONE_STRENGTHS_SET.map(({ word }) => word)
  const says = (style: NodeStyle, word: keyof NodeStyle): boolean => Object.keys(style).includes(word)

  it.each(SET)('%s is laid as the number that was handed, and nothing else of the style moves', (word) => {
    const before = styleOf('zone', { opacity: 0.45, labelOpacity: 0.8 })
    const after = withZoneStrength(before, word, 0.37)
    expect(after).toEqual({ ...before, [word]: 0.37 })
    expect(after).not.toBe(before)
    expect(before).toEqual(styleOf('zone', { opacity: 0.45, labelOpacity: 0.8 }))
  })

  it.each([
    [7, 1],
    [1.0000001, 1],
    [1e308, 1],
    [-0.5, 0],
    [-1e308, 0],
    [1, 1],
    [0.004, 0.004],
    [5e-324, 5e-324],
    [0.9999999, 0.9999999],
  ])('a number of %s is held to the bounds: %s', (handed, kept) => {
    for (const word of SET) expect(withZoneStrength(styleOf('zone'), word, handed)[word]).toBe(kept)
  })

  it('a nought is a word and is kept; a minus nought is the nought', () => {
    for (const word of SET) {
      const nought = withZoneStrength(styleOf('zone'), word, 0)
      expect(says(nought, word)).toBe(true)
      expect(nought[word]).toBe(0)
      expect(Object.is(withZoneStrength(styleOf('zone'), word, -0)[word], 0)).toBe(true)
      expect(Object.is(withZoneStrength(styleOf('zone', { [word]: 0.5 }), word, -0)[word], 0)).toBe(true)
    }
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.4', true, null, [0.4], { valueOf: () => 0.4 }])(
    'what is no finite number (%s) lays nothing: the style itself comes back',
    (handed) => {
      for (const word of SET) {
        for (const style of [styleOf('zone'), styleOf('zone', { [word]: 0.5 })]) expect(withZoneStrength(style, word, handed as number)).toBe(style)
      }
    },
  )

  it('nothing handed takes the word off and leaves no key behind', () => {
    for (const word of SET) {
      const taken = withZoneStrength(styleOf('zone', { ...ALL, opacity: 0.45 }), word, undefined)
      expect(says(taken, word)).toBe(false)
      expect(taken).toEqual(Object.fromEntries(Object.entries(styleOf('zone', { ...ALL, opacity: 0.45 })).filter(([key]) => key !== word)))
      const nought = withZoneStrength(styleOf('zone', NOUGHTS), word, undefined)
      expect(says(nought, word)).toBe(false)
    }
  })

  it('the style itself comes back where nothing changes', () => {
    for (const word of SET) {
      const none = styleOf('zone')
      expect(withZoneStrength(none, word, undefined)).toBe(none)
      const said = styleOf('zone', { [word]: 0.3 })
      expect(withZoneStrength(said, word, 0.3)).toBe(said)
      const whole = styleOf('zone', { [word]: 1 })
      expect(withZoneStrength(whole, word, 7)).toBe(whole)
      const nought = styleOf('zone', { [word]: 0 })
      expect(withZoneStrength(nought, word, -0)).toBe(nought)
    }
  })

  it('the hand lays three words, and an operation takes the same three in that order, each with the part that the zone draws by it', () => {
    expect(SET).toEqual(['fillOpacity', 'strokeOpacity', 'labelOpacity'])
    expect(ZONE_STRENGTHS_TAKEN.map(({ word }) => word)).toEqual(SET)
    expect(ZONE_STRENGTHS_TAKEN.map(({ word }) => word).sort()).toEqual([...ZONE_STRENGTH_WORDS].sort())
    const drawn = zoneStrengths('zone', styleOf('zone', { fillOpacity: 0.1, strokeOpacity: 0.2, labelOpacity: 0.3 }))
    expect(ZONE_STRENGTHS_TAKEN.map(({ part }) => drawn[part])).toEqual([0.1, 0.2, 0.3])
  })

  it.each(SET)('%s is laid and taken off alone: the two other words stay as they were', (word) => {
    const said = styleOf('zone', { fillOpacity: 0.6, strokeOpacity: 0.3, labelOpacity: 0.4 })
    expect(withZoneStrength(said, word, 0.2)).toEqual({ ...said, [word]: 0.2 })
    const { [word]: _taken, ...others } = said
    expect(withZoneStrength(said, word, undefined)).toEqual(others)
  })

  it('a style in the hand of the store (frozen) is answered and not written in', () => {
    const frozen = Object.freeze(styleOf('zone', { fillOpacity: 0.6 }))
    expect(withZoneStrength(frozen, 'fillOpacity', 0.2).fillOpacity).toBe(0.2)
    expect(withZoneStrength(frozen, 'fillOpacity', undefined)).not.toHaveProperty('fillOpacity')
    expect(frozen.fillOpacity).toBe(0.6)
  })
})
