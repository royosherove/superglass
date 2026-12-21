import { describe, expect, it } from 'vitest'
import { keptOf, withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { DRAWING_LOOKS, GRID_STYLES } from '../model/choices'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { at, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/** The full fixture with its two grid settings as `grid` says them: a name that `grid` leaves out is not in the file. */
function withGrid(grid: Raw): Raw {
  const input = full()
  const settings = at(input, 'settings')
  delete settings.gridColor
  delete settings.gridStyle
  Object.assign(settings, grid)
  return input
}

/** What a reading makes of the two, what it says of them, and which of them it kept as settings nobody knows. */
function read(grid: Raw) {
  const { doc, warnings, kept } = expectSound(withGrid(grid))
  return {
    gridColor: doc.settings.gridColor,
    gridStyle: doc.settings.gridStyle,
    said: warnings.filter((warning) => warning.includes('grid')),
    keptUnread: kept.filter((name) => name.startsWith('grid')),
  }
}

/** The drawing turned to a look, or back to as drawn, as everything that turns it lays it. */
function turned(doc: ArchDocument, look: LookAsked): ArchDocument {
  const turn = applyLook(doc, look, keptOf(doc.settings))
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

const dropped = { gridColor: undefined, gridStyle: undefined, keptUnread: [] }
const noColour = (written: string): string[] => [`Settings: "gridColor" was ${written}, not a colour like "#3d6dff"; ignored.`]
const noStyle = (written: string): string[] => [`Settings: "gridStyle" was ${written}, not a style of grid like "lines", "dots" or "scanlines"; ignored.`]

describe('the colour and style of a grid, in a file', () => {
  it('are read as settings and written back after the other settings of the grid', () => {
    expect(read({ gridColor: '#3d6dff', gridStyle: 'dots' })).toEqual({ gridColor: '#3d6dff', gridStyle: 'dots', said: [], keptUnread: [] })
    const { doc, repairs } = expectSound(withGrid({ gridStyle: 'dots', gridColor: '#3d6dff' }))
    expect(repairs).toBe(0)
    const written = Object.keys(JSON.parse(serializeDocument(doc)).settings)
    expect(written.slice(written.indexOf('snapToGrid'), written.indexOf('labelMode') + 1)).toEqual(['snapToGrid', 'gridColor', 'gridStyle', 'labelMode'])
  })

  it('the styles of a grid are three: lines, dots, then scanlines', () => {
    expect([...GRID_STYLES]).toEqual(['lines', 'dots', 'scanlines'])
  })

  it.each(GRID_STYLES)('the style %s is read and written as it is said', (style) => {
    const { doc } = expectSound(withGrid({ gridStyle: style }))
    expect(JSON.parse(serializeDocument(doc)).settings.gridStyle).toBe(style)
  })

  it('a colour of six digits or of three is kept as written, in small or capital letters', () => {
    for (const colour of ['#3d6dff', '#3D6DFF', '#36f']) expect(read({ gridColor: colour })).toEqual({ ...dropped, gridColor: colour, said: [] })
  })

  it('a colour with blanks around it is read without them, and said', () => {
    expect(read({ gridColor: ' #3d6dff ' })).toEqual({ ...dropped, gridColor: '#3d6dff', said: ['Settings: "gridColor" had spaces around it, which were removed.'] })
  })

  it.each([
    ['eight digits', '#3d6dff80', '"#3d6dff80"'],
    ['four digits', '#36f8', '"#36f8"'],
    ['the name of a colour', 'blue', '"blue"'],
    ['an empty text', '', '""'],
    ['a number', 4025855, '4025855'],
    ['true', true, 'true'],
    ['a list', ['#3d6dff'], 'a list'],
    ['an object', { r: 61 }, 'an object'],
  ])('a colour that is %s is dropped, and said', (_what, value, written) => {
    expect(read({ gridColor: value })).toEqual({ ...dropped, said: noColour(written) })
  })

  it('a style that is a plain word outside the list is kept as written and said by nothing', () => {
    for (const word of ['hatch', 'DOTS', 'cross-2']) expect(read({ gridStyle: word })).toEqual({ ...dropped, gridStyle: word, said: [] })
  })

  it.each([
    ['a word with a blank after it', 'dots ', '"dots "'],
    ['an empty text', '', '""'],
    ['a word of more than forty letters', 'd'.repeat(41), `"${'d'.repeat(40)}\u2026"`],
    ['a name that every object has', 'constructor', '"constructor"'],
    ['a number', 1, '1'],
    ['true', true, 'true'],
    ['a list', ['dots'], 'a list'],
    ['an object', { style: 'dots' }, 'an object'],
  ])('a style that is %s is dropped, and said', (_what, value, written) => {
    expect(read({ gridStyle: value })).toEqual({ ...dropped, said: noStyle(written) })
  })

  it('a value of null is read as a setting that is left out, as every setting that may be left out is', () => {
    expect(read({ gridColor: null, gridStyle: null })).toEqual({ ...dropped, said: [] })
  })

  it('a value that is dropped is not written back', () => {
    const { doc } = expectSound(withGrid({ gridColor: 'blue', gridStyle: 'dots ' }))
    expect(serializeDocument(doc)).not.toMatch(/gridColor|gridStyle/)
  })

  it.each(DRAWING_LOOKS)('a drawing turned to the look %s and back says for its grid what it said', (look) => {
    const drawn = turned(expectSound(withGrid({ gridColor: '#3d6dff', gridStyle: 'dots' })).doc, 'none')
    const inLook = turned(drawn, look)
    expect(inLook.settings.palette).toBe(look)
    for (const { settings } of [inLook, turned(inLook, 'none')]) expect([settings.gridColor, settings.gridStyle]).toEqual(['#3d6dff', 'dots'])
  })

  it('a drawing with neither is read and written with neither', () => {
    for (const drawing of [withGrid({}), JSON.parse(serializeDocument(loadSample('tiny')!))]) {
      const { doc, warnings } = parseDocument(drawing)
      expect(warnings.filter((warning) => warning.includes('grid'))).toEqual([])
      const written = serializeDocument(doc)
      expect(written).not.toMatch(/gridColor|gridStyle/)
      expect(serializeDocument(parseDocument(JSON.parse(written)).doc)).toBe(written)
    }
  })
})
