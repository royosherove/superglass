import { describe, expect, it } from 'vitest'
import { bytesToBase64, cutOf, dataUrlBytes, FONT_CUTS, fontFaceCss, loadedLabelFonts, loadLabelFonts, woffToSfnt } from './fonts'

/**
 * Reading the four font files takes a moment, and many times longer on a machine that is busy with other work:
 * the tests that wait for them get more than the usual five seconds.
 */
const LOADING = 30_000

describe('label fonts', () => {
  it('loads the four cuts on demand, once', async () => {
    const first = loadLabelFonts()
    expect(loadLabelFonts()).toBe(first)
    const fonts = await first
    expect(loadedLabelFonts()).toBe(fonts)
    for (const cut of FONT_CUTS) expect(fonts[cut].startsWith('data:font/woff;base64,')).toBe(true)
    expect(new Set(FONT_CUTS.map((cut) => fonts[cut])).size).toBe(4)
  }, LOADING)

  it('names the cut for a style', () => {
    expect(cutOf(false, false)).toBe('regular')
    expect(cutOf(true, false)).toBe('bold')
    expect(cutOf(false, true)).toBe('italic')
    expect(cutOf(true, true)).toBe('boldItalic')
  })

  it('writes @font-face rules for the cuts in use', async () => {
    const fonts = await loadLabelFonts()
    const css = fontFaceCss(fonts, ['bold', 'italic', 'bold'])
    expect(css.match(/@font-face/g)).toHaveLength(2)
    expect(css).toContain('font-family:"Barlow Semi Condensed";font-style:normal;font-weight:700;')
    expect(css).toContain('font-style:italic;font-weight:500;')
    expect(css).toContain('format("woff")')
    expect(fontFaceCss(fonts, [])).toBe('')
  }, LOADING)

  it('unwraps WOFF into a TrueType file', async () => {
    const fonts = await loadLabelFonts()
    const woff = dataUrlBytes(fonts.bold)
    expect(String.fromCharCode(...woff.subarray(0, 4))).toBe('wOFF')
    const sfnt = await woffToSfnt(woff)
    const view = new DataView(sfnt.buffer)
    expect(view.getUint32(0)).toBe(0x00010000) // TrueType outlines
    const tables = view.getUint16(4)
    expect(tables).toBe(new DataView(woff.buffer, woff.byteOffset).getUint16(12))
    // the size the WOFF header promises for the unpacked font
    expect(sfnt.length).toBe(new DataView(woff.buffer, woff.byteOffset).getUint32(16))
    const tags: string[] = []
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16
      tags.push(String.fromCharCode(...sfnt.subarray(record, record + 4)))
      const offset = view.getUint32(record + 8)
      const length = view.getUint32(record + 12)
      expect(offset % 4).toBe(0)
      expect(offset + length).toBeLessThanOrEqual(sfnt.length)
    }
    for (const needed of ['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name']) expect(tags).toContain(needed)
    expect(tags).toEqual([...tags].sort())
  })

  it('rejects data that is not a WOFF font', async () => {
    await expect(woffToSfnt(new Uint8Array(64))).rejects.toThrow('Not a WOFF font')
  })

  it('round-trips bytes through base64', () => {
    const bytes = new Uint8Array(70000).map((_, i) => (i * 31) % 256)
    expect(dataUrlBytes(`data:application/octet-stream;base64,${bytesToBase64(bytes)}`)).toEqual(bytes)
  })
})
