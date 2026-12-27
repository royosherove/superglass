import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import type { NodeStyle, ShapeKind } from './types'
import { knownNodeStyle } from './validate'
import { ZONE_STRENGTH_BOUNDS, ZONE_STRENGTH_WORDS, zoneStrengths } from './zoneStrengths'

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
