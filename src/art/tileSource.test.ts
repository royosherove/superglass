import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtIds, packArtwork, registerShapeTheme, setTileSource, themeArtId } from './registry'

/**
 * What the artwork registry does with the source of made tiles (docs/design/ai-factory-spec.md, 7.2), by itself:
 * nothing here loads the model, whose catalogue is the source in the app (src/model/defaults.ts; fallback.test.ts
 * tests the two together). The concepts below are made up, so the Icon tiles have no picture of them.
 */

const picture = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="${fill}" data-role="body"/></svg>`

registerShapeTheme({ id: 'source-few', name: 'Few', description: '' }, { 'source-own': picture('#112233') })

describe('the source of made tiles', () => {
  it('is nobody until it is set: a theme has the pictures it has files for and no others', () => {
    expect(themeArtId('source-few', 'source-own')).toBe('source-few/source-own')
    expect(themeArtId('source-few', 'source-made')).toBeNull()
    expect(packArtwork('source-few/source-made')).toBeNull()
    // Not even the picture of the Icon tiles stands in: nothing says the concept has a fall-back.
    expect(packArtwork('tiles/inbox')).not.toBeNull()
    expect(themeArtId('source-few', 'inbox')).toBeNull()
    expect(packArtwork('source-few/inbox')).toBeNull()
  })

  it('makes the picture of a concept that neither its theme nor the Icon tiles have drawn', () => {
    const asked: string[] = []
    setTileSource((id) => {
      asked.push(id)
      return id === 'source-made' ? picture('#0a0b0c') : id === 'source-cannot' ? null : undefined
    })
    // What was answered before the source was set does not stick.
    expect(themeArtId('source-few', 'source-made')).toBe('source-few/source-made')
    expect(packArtwork('source-few/source-made')?.bodyFill).toBe('#0a0b0c')
    // In every theme with pictures, the Icon tiles among them; never in the classic one, nor in one that is not there.
    expect(packArtwork('tiles/source-made')?.bodyFill).toBe('#0a0b0c')
    expect(themeArtId(CLASSIC_THEME, 'source-made')).toBeNull()
    expect(packArtwork(`${CLASSIC_THEME}/source-made`)).toBeNull()
    expect(themeArtId('source-no-such-theme', 'source-made')).toBeNull()
    expect(packArtwork('source-no-such-theme/source-made')).toBeNull()
    // It is made once, however often and in however many themes it is asked for.
    expect(asked.filter((id) => id === 'source-made')).toHaveLength(1)
    // A made tile is not a file.
    expect(packArtIds()).not.toContain('source-few/source-made')
  })

  it('leaves a concept without a picture when no tile can be made, and one it does not know as it was', () => {
    // Null: the concept has a fall-back, and no tile could be made.
    expect(themeArtId('source-few', 'source-cannot')).toBeNull()
    expect(packArtwork('source-few/source-cannot')).toBeNull()
    // Undefined: no fall-back at all.
    expect(themeArtId('source-few', 'source-unknown')).toBeNull()
    expect(packArtwork('source-few/source-unknown')).toBeNull()
  })

  it('comes after the theme\'s own picture and after the picture of the Icon tiles', () => {
    setTileSource((id) => (id === 'source-own' || id === 'inbox' || id === 'source-cannot' ? picture('#ff0000') : undefined))
    expect(packArtwork('source-few/source-own')?.bodyFill).toBe('#112233')
    expect(packArtwork('source-few/inbox')).toEqual(packArtwork('tiles/inbox'))
    expect(packArtwork('source-few/inbox')?.bodyFill).not.toBe('#ff0000')
    // A new source is asked anew: what the last one could not make, this one can, and what it made is gone.
    expect(packArtwork('source-few/source-cannot')?.bodyFill).toBe('#ff0000')
    expect(packArtwork('source-few/source-made')).toBeNull()
  })

  it('gives way to a picture drawn later, by the theme or among the Icon tiles', () => {
    setTileSource((id) => (id === 'source-later' ? picture('#00ff00') : undefined))
    expect(packArtwork('source-few/source-later')?.bodyFill).toBe('#00ff00')
    registerShapeTheme({ id: 'tiles', name: 'Icon tiles', description: '' }, { 'source-later': picture('#0000ff') })
    expect(packArtwork('source-few/source-later')?.bodyFill).toBe('#0000ff')
    registerShapeTheme({ id: 'source-few', name: 'Few', description: '' }, { 'source-later': picture('#123456') })
    expect(packArtwork('source-few/source-later')?.bodyFill).toBe('#123456')
  })
})
