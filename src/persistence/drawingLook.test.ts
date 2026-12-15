import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { at, full, problems } from './testing/documents'

/** The fixture with the look of its drawing and the canvas colour that the look replaced written as given; left out for undefined. */
function withLook(palette: unknown, paletteOver: unknown): ReturnType<typeof full> {
  const doc = full()
  const settings = at(doc, 'settings')
  for (const [key, value] of Object.entries({ palette, paletteOver })) {
    if (value === undefined) delete settings[key]
    else settings[key] = value
  }
  return doc
}

const read = (palette: unknown, paletteOver?: unknown) => {
  const { doc, warnings, kept } = parseDocument(withLook(palette, paletteOver))
  return {
    palette: doc.settings.palette,
    paletteOver: doc.settings.paletteOver,
    said: warnings.filter((warning) => warning.includes('palette')),
    keptUnread: kept.filter((name) => name.startsWith('palette')),
  }
}

describe('the look of a drawing, in a file', () => {
  it('a look and the canvas colour that it replaced are read as they are written, and written back', () => {
    expect(read('neon', '#ffffff')).toEqual({ palette: 'neon', paletteOver: '#ffffff', said: [], keptUnread: [] })
    expect(read('dark')).toEqual({ palette: 'dark', paletteOver: undefined, said: [], keptUnread: [] })
    const written = JSON.parse(serializeDocument(parseDocument(withLook('neon', '#ffffff')).doc)).settings
    expect([written.palette, written.paletteOver]).toEqual(['neon', '#ffffff'])
  })

  it('a look that is no word of the list is dropped with its canvas colour, and said', () => {
    expect(read('sepia', '#ffffff')).toEqual({
      palette: undefined,
      paletteOver: undefined,
      said: ['Settings: "palette" was "sepia", which is not allowed; ignored.', 'Settings: "paletteOver" is kept only beside "palette"; ignored.'],
      keptUnread: [],
    })
    expect(read({ look: 'dark' }).palette).toBeUndefined()
  })

  it('a canvas colour that is no colour is dropped, and said', () => {
    expect(read('dark', 'white')).toEqual({ palette: 'dark', paletteOver: undefined, said: ['Settings: "paletteOver" was "white", not a colour like "#3d6dff"; ignored.'], keptUnread: [] })
    expect(read('dark', ['#ffffff']).paletteOver).toBeUndefined()
  })

  it('a canvas colour with no look is dropped, and said', () => {
    expect(read(undefined, '#ffffff')).toEqual({ palette: undefined, paletteOver: undefined, said: ['Settings: "paletteOver" is kept only beside "palette"; ignored.'], keptUnread: [] })
  })

  it('a drawing with neither is read and written with neither', () => {
    for (const drawing of [withLook(undefined, undefined), JSON.parse(serializeDocument(loadSample('tiny')!))]) {
      const { doc, warnings } = parseDocument(drawing)
      expect(warnings.filter((warning) => warning.includes('palette'))).toEqual([])
      const written = serializeDocument(doc)
      expect(written).not.toContain('palette')
      expect(serializeDocument(parseDocument(JSON.parse(written)).doc)).toBe(written)
    }
  })

  it('the judge of a kept document refuses a look that is no word of the list and a canvas colour that is no colour', () => {
    const kept = parseDocument(withLook('dark', '#ffffff')).doc
    expect(problems(kept)).toEqual([])
    expect(problems({ ...kept, settings: { ...kept.settings, palette: 'sepia' as never } }).length).toBeGreaterThan(0)
    expect(problems({ ...kept, settings: { ...kept.settings, paletteOver: 'white' } }).length).toBeGreaterThan(0)
  })
})
