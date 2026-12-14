import { afterEach, describe, expect, it } from 'vitest'
import { fitSheetsToOwnShapes, sheetsFitOwnShapes } from './sheetFit'

afterEach(() => fitSheetsToOwnShapes(true))

describe('what a layer sheet fits, as the stage holds it', () => {
  it('where nobody says, each sheet fits the shapes of its own layer; a choice holds from the moment it is made', () => {
    expect(sheetsFitOwnShapes()).toBe(true)
    fitSheetsToOwnShapes(false)
    expect(sheetsFitOwnShapes()).toBe(false)
    fitSheetsToOwnShapes(true)
    expect(sheetsFitOwnShapes()).toBe(true)
  })
})
