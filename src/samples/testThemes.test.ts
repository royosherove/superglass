import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { CONCEPTS } from '../model/defaults'
import { drawableConcepts, MIXED_THEME, themesUnderTest, TOKENS_THEME } from './testThemes'

describe('the concepts that the test themes draw', () => {
  it('are none of the zones and none of the shapes that stay plain: no theme may draw a picture for one', () => {
    const left = CONCEPTS.filter((concept) => concept.kind === 'zone' || concept.plain)
    expect(left.filter((concept) => concept.plain).length).toBeGreaterThan(0)
    const drawn = new Set(drawableConcepts())
    expect(left.filter((concept) => drawn.has(concept))).toEqual([])
    expect(drawableConcepts().map((concept) => concept.id)).toEqual(expect.arrayContaining(['queue', 'agent']))
  })
})

describe('the themes an example is tested in', () => {
  it('begin with the classic shapes and hold the two made-up themes, each theme once', () => {
    const themes = themesUnderTest()
    expect(themes[0]).toBe(CLASSIC_THEME)
    expect(themes).toEqual(expect.arrayContaining([TOKENS_THEME, MIXED_THEME]))
    expect(new Set(themes).size).toBe(themes.length)
  })
})
