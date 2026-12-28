import { describe, expect, it } from 'vitest'
import { GLOW_BOUNDS } from '../look/glow'
import { createLayer } from './defaults'
import { keepSheet, keepSheetBox, keepSheetGlow, keepSheetShape, keepSheetTint, layerCopied, OUTLINE_ONLY, SHEET_BOX_NAMES, SHEET_SHAPES, sheetBoxKept, sheetGlowOf, sheetKept, sheetMark, sheetShapeOf, sheetTintOf } from './layerSheet'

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

describe('the box that a layer keeps of its sheet', () => {
  const box = { x: 40, z: -20, width: 800, depth: 600 }

  it('is four numbers or nothing: a layer that says three of them keeps no box', () => {
    expect(sheetBoxKept({})).toBeNull()
    expect(sheetBoxKept({ sheetX: 40, sheetZ: -20, sheetWidth: 800, sheetDepth: 600 })).toEqual(box)
    for (const name of SHEET_BOX_NAMES) {
      const three = { sheetX: 40, sheetZ: -20, sheetWidth: 800, sheetDepth: 600 }
      delete (three as Partial<typeof three>)[name]
      expect(sheetBoxKept(three)).toBeNull()
    }
  })

  it('is written and taken away whole, and leaves how the sheet looks alone', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheet(layer, { solid: 0.6 })
    keepSheetBox(layer, box)
    expect(layer).toEqual({ ...createLayer('Mid', 1, 'mid'), solid: 0.6, sheetX: 40, sheetZ: -20, sheetWidth: 800, sheetDepth: 600 })
    expect(sheetBoxKept(layer)).toEqual(box)
    // What a copy of the layer takes of its sheet is the look, never the box.
    expect(sheetKept(layer)).toEqual({ solid: 0.6 })
    keepSheetBox(layer, null)
    expect(layer).toEqual({ ...createLayer('Mid', 1, 'mid'), solid: 0.6 })
    expect(SHEET_BOX_NAMES.some((name) => name in layer)).toBe(false)
  })
})

describe('the outline that a layer keeps of its sheet', () => {
  it('offers the square first, then the four that a layer says by a word', () => {
    expect(SHEET_SHAPES).toEqual(['square', 'rounded', 'circle', 'diamond', 'hexagon'])
  })

  it('a layer with no word has the square, and the square is kept as no word', () => {
    const layer = createLayer('Mid', 1, 'mid')
    expect(sheetShapeOf(layer)).toBe('square')
    keepSheetShape(layer, 'circle')
    expect(layer.sheetShape).toBe('circle')
    expect(sheetShapeOf(layer)).toBe('circle')
    keepSheetShape(layer, 'square')
    expect(layer).toEqual(createLayer('Mid', 1, 'mid'))
    keepSheetShape(layer, undefined)
    expect('sheetShape' in layer).toBe(false)
  })

  it('a word this build does not know is kept and reads as the square', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetShape(layer, 'star')
    expect(layer.sheetShape).toBe('star')
    expect(sheetShapeOf(layer)).toBe('square')
  })

  it('the outline goes beside what else the sheet keeps: its look and its box stay', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheet(layer, { solid: 0.6 })
    keepSheetBox(layer, { x: 1, z: 2, width: 300, depth: 200 })
    keepSheetShape(layer, 'hexagon')
    expect(layer).toMatchObject({ solid: 0.6, sheetShape: 'hexagon', sheetWidth: 300 })
    keepSheet(layer, { outlineOnly: true })
    expect(layer.sheetShape).toBe('hexagon')
  })
})

describe('the glowing edge that a layer keeps of its sheet', () => {
  it('a layer with no number has none, and a number above 0 up to 1 is kept as it is', () => {
    const layer = createLayer('Mid', 1, 'mid')
    expect(sheetGlowOf(layer)).toBe(0)
    for (const glow of [0.01, 0.35, 1]) {
      keepSheetGlow(layer, glow)
      expect(layer.sheetGlow).toBe(glow)
      expect(sheetGlowOf(layer)).toBe(glow)
    }
  })

  it.each([undefined, 0, -0, -3, Number.NaN, Number.POSITIVE_INFINITY])('%s is kept as no number', (none) => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetGlow(layer, 0.35)
    keepSheetGlow(layer, none)
    expect(layer).toEqual(createLayer('Mid', 1, 'mid'))
  })

  it('a number over the most that a glow may be is kept as the most, and one that a layer holds past it is read as the most', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetGlow(layer, 7)
    expect(layer.sheetGlow).toBe(GLOW_BOUNDS.most)
    expect(sheetGlowOf({ sheetGlow: 1e308 })).toBe(GLOW_BOUNDS.most)
    expect(sheetGlowOf({ sheetGlow: 'bright' as unknown as number })).toBe(0)
  })

  it('goes beside what else the sheet keeps: its look, its box and its outline stay', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheet(layer, { outlineOnly: true })
    keepSheetShape(layer, 'hexagon')
    keepSheetGlow(layer, 0.35)
    expect(layer).toMatchObject({ outlineOnly: true, sheetShape: 'hexagon', sheetGlow: 0.35 })
    keepSheet(layer, { solid: 0.6 })
    expect(layer.sheetGlow).toBe(0.35)
  })
})

describe('how much more of its colour a layer lets its sheet wear', () => {
  it('a layer with no number wears no more, and a number above 0 up to 1 is kept to the digit and read in hundredths', () => {
    const layer = createLayer('Mid', 1, 'mid')
    expect(sheetTintOf(layer)).toBe(0)
    for (const [tint, read] of [[0.35, 0.35], [0.996, 1], [0.004, 0], [1, 1]]) {
      keepSheetTint(layer, tint)
      expect(layer.sheetTint).toBe(tint)
      expect(sheetTintOf(layer)).toBe(read)
    }
  })

  it.each([undefined, 0, -0, -3, Number.NaN, Number.POSITIVE_INFINITY])('%s is kept as no number', (none) => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetTint(layer, 0.35)
    keepSheetTint(layer, none)
    expect(layer).toEqual(createLayer('Mid', 1, 'mid'))
  })

  it('stays with the layer while its sheet is see-through or outline only, and is no word of how solid it is', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetTint(layer, 0.6)
    keepSheet(layer, { outlineOnly: true })
    keepSheet(layer, {})
    expect(layer.sheetTint).toBe(0.6)
    expect(sheetMark(layer)).toBeNull()
  })

  it('goes with a copy of the layer, and none goes where the layer has none', () => {
    expect(layerCopied({ ...createLayer('Mid', 1, 'mid'), solid: 1, sheetTint: 0.6 }, 'copy')).toMatchObject({ solid: 1, sheetTint: 0.6 })
    expect('sheetTint' in layerCopied(createLayer('Mid', 1, 'mid'), 'copy')).toBe(false)
  })
})

describe('the copy of a layer that another diagram gains', () => {
  it('has the glowing edge of its sheet, and none where the layer has none', () => {
    const layer = { ...createLayer('Mid', 1, 'mid'), sheetGlow: 0.35 }
    expect(layerCopied(layer, 'copy').sheetGlow).toBe(0.35)
    expect('sheetGlow' in layerCopied(createLayer('Mid', 1, 'mid'), 'copy')).toBe(false)
  })

  it('has its name, its colour, the look and the outline of its sheet, under a new id, shown and unlocked', () => {
    const layer = { ...createLayer('Mid', 1, 'mid'), visible: false, locked: true, solid: 0.6, sheetShape: 'circle' }
    expect(layerCopied(layer, 'copy')).toEqual({ id: 'copy', name: 'Mid', color: layer.color, visible: true, locked: false, solid: 0.6, sheetShape: 'circle' })
  })

  it('keeps no box of its sheet: the sheet of the copy is worked out from what went with it', () => {
    const layer = createLayer('Mid', 1, 'mid')
    keepSheetBox(layer, { x: 1, z: 2, width: 300, depth: 200 })
    expect(layerCopied(layer, 'copy')).toEqual({ id: 'copy', name: 'Mid', color: layer.color, visible: true, locked: false })
  })

  it('keeps a word of the outline that this build does not know, and writes none for the square', () => {
    expect(layerCopied({ ...createLayer('Mid', 1, 'mid'), sheetShape: 'star' }, 'copy').sheetShape).toBe('star')
    expect('sheetShape' in layerCopied({ ...createLayer('Mid', 1, 'mid'), sheetShape: 'square' }, 'copy')).toBe(false)
  })
})
