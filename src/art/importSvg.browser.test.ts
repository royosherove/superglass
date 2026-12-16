import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseCssColour } from './importSvg'

/** Each value that was set as the fill style of the canvas below, but for the two that the importer sets to tell a refused value. */
const set: string[] = []

/** A canvas that takes every fill style and paints one pixel with it. */
const canvas = {
  width: 0,
  height: 0,
  getContext: () => {
    let style = ''
    return {
      get fillStyle() {
        return style
      },
      set fillStyle(value: string) {
        style = value
        if (value !== '#000000' && value !== '#ffffff') set.push(value)
      },
      clearRect: () => {},
      fillRect: () => {},
      getImageData: () => ({ data: [1, 2, 3, 255] }),
    }
  },
}

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => canvas })
  vi.stubGlobal('navigator', { userAgent: 'a browser' })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('the colours of a picture that the browser reads', () => {
  it('asks the browser only for a colour that is written in none of the forms the importer reads itself, and hands it the value as it was written', () => {
    const readByTheImporter = ['#12345', '#1234567', 'rgb(1,2)', 'rgb(a,b,c)', 'hsl(a,50%,50%)', 'transparent', 'red', '#abc']
    for (const value of readByTheImporter) parseCssColour(value)
    expect(set).toEqual([])

    const leftToTheBrowser = ['lab(50% 0 0)', '#12', 'not-a-colour', '  LAB(50% 0 0) ']
    for (const value of leftToTheBrowser) parseCssColour(value, false)
    expect(set).toEqual([])

    for (const value of leftToTheBrowser) parseCssColour(value)
    // One question sets the value twice.
    expect(set).toEqual(leftToTheBrowser.flatMap((value) => [value, value]))
  })
})
