// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE, MONO_LINE_HEIGHT } from '../look/mono'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeStyle } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { soundNode } from './flat/sound'
import type { FlatLabel } from './flat/types'
import { MONO_FONT_FAMILY, monoFontCss } from './monoWords'
import { loadSvgFonts, renderSvg } from './svg'
import { LINE_HEIGHT } from './text'

/** A title in a frame of box characters: three lines of sixteen. */
const FRAME = '┌──────────────┐\n│  AI factory  │\n└──────────────┘'
const SIZE = 24
const SIXTEEN = 16 * MONO_ADVANCE * SIZE

/** A drawing of one free text, `title`, 400 wide: in the monospace font unless the style says otherwise. */
function titled(style: Partial<NodeStyle> = {}, label = FRAME): ArchDocument {
  const doc = createDocument('Title')
  const size = { width: 400, depth: 120, height: 0 }
  doc.nodes.title = createNode({ id: 'title', layerId: doc.layers[0].id, kind: 'text', label, size, style: { fontSize: SIZE, bold: false, font: 'mono', ...style } })
  return doc
}

function labelOf(doc: ArchDocument): FlatLabel {
  return buildFlatDiagram(doc).layers[0].shapes[0].label as FlatLabel
}

function written(doc: ArchDocument, options: Parameters<typeof renderSvg>[1] = {}): { svg: string; lines: Element[] } {
  const { svg } = renderSvg(doc, options)
  return { svg, lines: [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g[data-id="title"] text')] }
}

describe('a shape whose words are set in the monospace font, exported', () => {
  it('keeps the font of a shape that is made sound, and no font that is not one', () => {
    const title = titled().nodes.title
    expect(soundNode(title).style.font).toBe('mono')
    expect('font' in soundNode({ ...title, style: { ...title.style, font: 'serif' as 'mono' } }).style).toBe(false)
    expect('font' in soundNode(titled({ font: undefined }).nodes.title).style).toBe(false)
  })

  it('lays the words out as the stage does: their blanks kept, each line as wide as its characters, the block placed as a whole and set from its left edge', () => {
    const usual = labelOf(titled({ font: undefined }))
    const label = labelOf(titled())
    expect(label.font).toBe('mono')
    expect(label.lines).toEqual(['┌──────────────┐', '│\u00a0\u00a0AI factory\u00a0\u00a0│', '└──────────────┘'])
    expect(label.width).toBeCloseTo(SIXTEEN, 9)
    expect(label.align).toBe('start')
    expect(usual.align).toBe('middle')
    expect(label.x).toBeCloseTo(usual.x - SIXTEEN / 2, 9)
  })

  it('sets a frame of box characters at the font’s own line distance, as the stage does, and letters at the usual one', () => {
    expect(labelOf(titled()).lineHeight).toBeCloseTo(SIZE * MONO_LINE_HEIGHT, 9)
    expect(labelOf(titled()).height).toBeCloseTo(3 * SIZE * MONO_LINE_HEIGHT, 9)
    const [top, , bottom] = written(titled()).lines.map((line) => Number(line.getAttribute('y')))
    expect(bottom - top).toBeCloseTo(2 * SIZE * MONO_LINE_HEIGHT, 1)
    expect(labelOf(titled({}, 'if (ready)\ngo()')).lineHeight).toBeCloseTo(SIZE * LINE_HEIGHT, 9)
  })

  it('wraps the words where the font’s own advance says, whatever a canvas would measure', () => {
    // As many characters a line as the font's advance lets into the title's room, and no more: the usual font would set half as many again.
    const most = Math.floor(labelOf(titled()).maxWidth / (MONO_ADVANCE * SIZE))
    const label = labelOf(titled({}, `${'a'.repeat(most)} ${'b'.repeat(most)} c`))
    expect(label.lines).toEqual(['a'.repeat(most), 'b'.repeat(most), 'c'])
    expect(label.width).toBeCloseTo(most * MONO_ADVANCE * SIZE, 9)
  })

  it('sets slanted words upright and takes bold words from the bold cut', () => {
    const label = labelOf(titled({ bold: true, italic: true }))
    expect([label.bold, label.italic]).toEqual([true, false])
    const { lines } = written(titled({ bold: true, italic: true }))
    expect(lines.map((line) => [line.getAttribute('font-weight'), line.getAttribute('font-style')])).toEqual(Array(3).fill(['700', null]))
  })

  it('writes the SVG’s words one text a line: the font’s family with the system’s monospace fonts behind it, from the left, each line with its reckoned width', () => {
    const { lines } = written(titled())
    expect(lines.map((line) => line.textContent)).toEqual(labelOf(titled()).lines)
    for (const line of lines) {
      expect(line.getAttribute('font-family')).toBe(MONO_FONT_FAMILY)
      // Sixteen characters are sixteen advances wide in whatever monospace font a reader has.
      expect(Number(line.getAttribute('textLength'))).toBeCloseTo(SIXTEEN, 2)
      // A narrower or wider font is drawn to that width, characters and all: the lines of the frame still meet.
      expect(line.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs')
      expect(line.getAttribute('text-anchor')).toBeNull()
      expect(Number(line.getAttribute('x'))).toBeCloseTo(labelOf(titled()).x, 2)
      expect(line.getAttribute('font-weight')).toBeNull()
    }
    expect(MONO_FONT_FAMILY).toMatch(/^'DejaVu Sans Mono', .*, monospace$/)
  })

  it('writes no text for a line that is empty or holds blanks alone, so no width of nought, and the lines after it keep their place', () => {
    const { lines } = written(titled({}, 'top\n\n   \nbottom'))
    expect(lines.map((line) => line.textContent)).toEqual(['top', 'bottom'])
    const widths = lines.map((line) => Number(line.getAttribute('textLength')))
    expect(widths[0]).toBeCloseTo(3 * MONO_ADVANCE * SIZE, 2)
    expect(widths[1]).toBeCloseTo(6 * MONO_ADVANCE * SIZE, 2)
    const [top, bottom] = lines.map((line) => Number(line.getAttribute('y')))
    expect(bottom - top).toBeCloseTo(3 * LINE_HEIGHT * SIZE, 6)
  })

  it('puts no font file into the SVG for such words: not the monospace font, and no cut of the usual font that no other label asks for', async () => {
    await loadSvgFonts()
    expect(written(titled({ bold: true }), { embedFont: true }).svg).not.toContain('@font-face')
    expect(written(titled({ font: undefined }), { embedFont: true }).svg).toContain('@font-face')
  })

  it('names the font’s two cuts to a canvas that draws such words as a picture', () => {
    expect([monoFontCss(false, 16), monoFontCss(true, 16)]).toEqual([`400 16px ${MONO_FONT_FAMILY}`, `700 16px ${MONO_FONT_FAMILY}`])
  })

  it('exports words the font cannot draw as the stage paints them: in the usual font', () => {
    const label = labelOf(titled({}, 'Queue 漢字'))
    expect(label.font).toBeUndefined()
    expect(label.align).toBe('middle')
    expect(written(titled({}, 'Queue 漢字')).lines[0].getAttribute('text-anchor')).toBe('middle')
  })
})
