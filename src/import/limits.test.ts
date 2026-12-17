import { describe, expect, it } from 'vitest'
import { DRAWIO_LIMITS } from '../drawio/limits'
import { formatOf } from './formats'
import { IMPORT_LIMITS } from './limits'

describe('the bounds that every reader of a file of another tool shares', () => {
  it('holds the figure of the reader of draw.io files for every bound that both name', () => {
    const theirs: Readonly<Record<string, number>> = DRAWIO_LIMITS
    const both = Object.entries(IMPORT_LIMITS).filter(([key]) => Object.hasOwn(theirs, key))
    expect(both.map(([key]) => key)).toEqual(expect.arrayContaining(['ofEach', 'labelCharacters', 'labelCharactersInAll', 'name', 'place', 'layers', 'slice', 'parts']))
    for (const [key, figure] of both) expect(figure, key).toBe(theirs[key])
  })

  it('holds its figure for the two bounds that it names in other words', () => {
    expect(IMPORT_LIMITS.zonesDeep).toBe(DRAWIO_LIMITS.parents)
    expect(IMPORT_LIMITS.depth).toBe(DRAWIO_LIMITS.openElements)
  })

  it('is whole numbers above nought', () => {
    for (const [key, figure] of Object.entries(IMPORT_LIMITS)) expect(Number.isSafeInteger(figure) && figure > 0, key).toBe(true)
  })

  it('goes with a row for draw.io whose bound of bytes is the one of its reader', () => {
    expect(formatOf('drawio').fileBytes).toBe(DRAWIO_LIMITS.fileBytes)
  })
})
