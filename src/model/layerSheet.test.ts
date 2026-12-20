import { describe, expect, it } from 'vitest'
import { createLayer } from './defaults'
import { keepSheet, keepSheetBox, keepSheetShape, layerCopied, OUTLINE_ONLY, SHEET_BOX_NAMES, SHEET_SHAPES, sheetBoxKept, sheetKept, sheetMark, sheetShapeOf } from './layerSheet'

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

describe('the copy of a layer that another diagram gains', () => {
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
