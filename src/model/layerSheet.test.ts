import { describe, expect, it } from 'vitest'
import { createLayer } from './defaults'
import { keepSheet, OUTLINE_ONLY, sheetKept, sheetMark } from './layerSheet'

describe('what a layer keeps of its sheet', () => {
  // What is said of a sheet (by a file, an operation, another layer), what a layer keeps of it, and its mark.
  it.each([
    [{}, {}, null],
    [{ solid: 0 }, {}, null],
    [{ solid: 0.6 }, { solid: 0.6 }, '60% solid'],
    [{ solid: 1 }, { solid: 1 }, 'solid'],
    [{ outlineOnly: true }, { outlineOnly: true }, OUTLINE_ONLY],
    [{ solid: 0, outlineOnly: true }, { outlineOnly: true }, OUTLINE_ONLY],
    [{ solid: 0.6, outlineOnly: true }, { solid: 0.6 }, '60% solid'],
  ] as const)('said %j, a layer keeps %j and its sheet is marked %j', (said, kept, mark) => {
    expect(sheetKept(said)).toEqual(kept)
    expect(sheetMark(sheetKept(said))).toBe(mark)
  })

  it('a layer made to keep one thing keeps nothing of the other: never a number beside “outline only”', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheet(layer, { solid: 0.6 })
    expect(layer.solid).toBe(0.6)
    expect('outlineOnly' in layer).toBe(false)
    keepSheet(layer, { outlineOnly: true })
    expect(layer.outlineOnly).toBe(true)
    expect('solid' in layer).toBe(false)
    keepSheet(layer, {})
    expect(layer).toEqual(createLayer('Mid', 1, 'mid'))
  })

  it('the mark rounds as the pane does: solid from 99.5%, nothing under half a percent', () => {
    expect(sheetMark({ solid: 0.996 })).toBe('solid')
    expect(sheetMark({ solid: 0.004 })).toBeNull()
  })
})
