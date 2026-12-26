import { describe, expect, it } from 'vitest'
import { shellInksOn } from '../look/labelInks'
import { resolveTextColor } from '../model/colors'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { MONO_ADVANCE } from '../look/mono'
import { measureText } from './text'
import { renderFlatSvg, renderSvg } from './svg'

type Style = Partial<NodeItem['style']>

/** A drawing of one note, "term", with these words and this style, on a white canvas. */
function drawing(label: string, style: Style, more: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Inks')
  const term = createNode({ id: 'term', layerId: doc.layers[0].id, kind: more.kind ?? 'note', label, size: { width: 400, depth: 240 }, style: { fill: '#1d1f24', ...style } })
  doc.nodes.term = { ...term, ...more }
  return doc
}

/** The three colours of the words of the note of a drawing: of its text, and the two inks on its ground. */
function inksOf(doc: ArchDocument, ground = doc.nodes.term.style.fill) {
  const text = resolveTextColor(doc.nodes.term, '#ffffff')
  return { text, ...shellInksOn(ground, text) }
}

/** Every text element of the words of the note, as written. */
const textsOf = (svg: string): string[] => svg.match(/<text[^>]*>(?:(?!<\/text>).)*<\/text>/gs)?.filter((text) => !text.includes('<title')) ?? []

/** The spans of one text element: the fill and the words of each. */
const spansOf = (text: string): [string, string][] => Array.from(text.matchAll(/<tspan fill="([^"]*)">([^<]*)<\/tspan>/g), (found) => [found[1], found[2]])

const SHELL = '$ ls\nrye oats\n$ pwd'

describe('a saved SVG of a label that says the inks of a shell', () => {
  it('in the monospace font: each stretch a span with its fill inside the one text element of its line, the width of the line kept', () => {
    const doc = drawing(SHELL, { font: 'mono', inks: 'shell', prompt: '$', fontSize: 16 })
    const { text, soft, accent } = inksOf(doc)
    const lines = textsOf(renderSvg(doc).svg)
    expect(lines.map(spansOf)).toEqual([
      [
        [accent, '$ '],
        [text, 'ls'],
      ],
      [[soft, 'rye oats']],
      [
        [accent, '$ '],
        [text, 'pwd'],
      ],
    ])
    const widths = lines.map((line) => Number(/ textLength="([^"]*)"/.exec(line)?.[1]))
    expect(widths.map((width) => Math.round(width / (MONO_ADVANCE * 16)))).toEqual([4, 8, 5])
    for (const line of lines) expect(line).toMatch(new RegExp(`^<text [^>]*lengthAdjust="spacingAndGlyphs"[^>]* fill="${text}">`))
  })

  it('in the usual font: the spans stand inside the span of their line', () => {
    const doc = drawing(SHELL, { inks: 'shell', prompt: '$' })
    const { text, soft, accent } = inksOf(doc)
    const [block] = textsOf(renderSvg(doc).svg)
    const lines = block.match(/<tspan x="[^"]*" y="[^"]*">.*?<\/tspan>(?=<tspan x=|<\/text>)/g) ?? []
    expect(lines.map(spansOf)).toEqual([
      [
        [accent, '$ '],
        [text, 'ls'],
      ],
      [[soft, 'rye oats']],
      [
        [accent, '$ '],
        [text, 'pwd'],
      ],
    ])
  })

  it('for a writer that places its own lines, as the PDF does: each span says where it begins', () => {
    const doc = drawing(SHELL, { inks: 'shell', prompt: '$' })
    const { text, accent } = inksOf(doc)
    const flat = buildFlatDiagram(doc)
    const { svg } = renderFlatSvg(flat, { measuredText: { measure: measureText, fontFamily: () => 'Held', styled: false } })
    const [first] = textsOf(svg)
    const x = Number(/^<text x="([^"]*)"/.exec(first)?.[1])
    const spans = Array.from(first.matchAll(/<tspan x="([^"]*)" fill="([^"]*)">([^<]*)<\/tspan>/g), (found) => [Number(found[1]), found[2], found[3]])
    const size = flat.layers[0].shapes[0].label?.fontSize ?? 0
    expect(spans.map(([, fill, words]) => [fill, words])).toEqual([
      [accent, '$ '],
      [text, 'ls'],
    ])
    expect(spans[0][0]).toBeCloseTo(x, 1)
    expect(spans[1][0]).toBeCloseTo(x + measureText('$ ', size, false, false), 1)
  })

  it('keeps the ink of a long line on every piece that it wraps into', () => {
    const doc = drawing(`$ make\n${'the answer runs on and on '.repeat(6).trim()}`, { inks: 'shell', prompt: '$' })
    const { soft } = inksOf(doc)
    const label = buildFlatDiagram(doc).layers[0].shapes[0].label
    expect(label?.lines.length).toBeGreaterThan(3)
    const [block] = textsOf(renderSvg(doc).svg)
    const fills = Array.from(block.matchAll(/<tspan fill="([^"]*)">/g), (found) => found[1])
    expect(fills.slice(2)).toEqual(Array.from({ length: (label?.lines.length ?? 0) - 1 }, () => soft))
  })

  it('takes the inks of the canvas for free text, as the stage does', () => {
    const doc = drawing(SHELL, { inks: 'shell', prompt: '$' }, { kind: 'text' })
    const { accent, soft } = inksOf(doc, '#ffffff')
    const fills = new Set(Array.from(renderSvg(doc, { background: '#ffffff' }).svg.matchAll(/<tspan fill="([^"]*)">/g), (found) => found[1]))
    expect(fills).toEqual(new Set([accent, soft, resolveTextColor(doc.nodes.term, '#ffffff')]))
  })

  it('writes every word of a stretch as a safe word: the marks of mark-up as their names', () => {
    const marks = String.fromCodePoint(38, 60, 47, 116, 115, 112, 97, 110, 62, 34, 39)
    const doc = drawing(`${String.fromCodePoint(60)} ls\n${marks}`, { inks: 'shell', prompt: String.fromCodePoint(60) })
    const { svg } = renderSvg(doc)
    const { soft, accent } = inksOf(doc)
    expect(svg).toContain(`<tspan fill="${accent}">&lt; </tspan>`)
    expect(svg).toContain(`<tspan fill="${soft}">&amp;&lt;/tspan&gt;"'</tspan>`)
    expect(svg.match(/<\/tspan>/g)).toHaveLength(svg.match(/<tspan[ >]/g)?.length ?? 0)
  })
})

describe('a saved SVG draws one ink where the stage draws one ink', () => {
  /** The SVG of the note with these words and this style, and of the same note without the word of the inks. */
  const pair = (label: string, style: Style, more: Partial<NodeItem> = {}): [string, string] => {
    const withWord = drawing(label, { inks: 'shell', ...style }, more)
    const without = structuredClone(withWord)
    delete without.nodes.term.style.inks
    return [renderSvg(withWord).svg, renderSvg(without).svg]
  }

  it.each<[string, string, Style, Partial<NodeItem>]>([
    ['a word of the inks that this build does not draw', SHELL, { prompt: '$', inks: 'by-kind' }, {}],
    ['a label of more than 400 stretches', Array.from({ length: 201 }, () => '$ go').join('\n'), { prompt: '$', font: 'mono' }, {}],
    ['a tab in the monospace font', `$ ls\n\tone`, { prompt: '$', font: 'mono' }, {}],
    ['letters that the font does not draw itself', `$ ls\n${String.fromCodePoint(0x5e9, 0x5dc, 0x5d5, 0x5dd)}`, { prompt: '$' }, {}],
    ['a note that is a small document', `$ ls\n\n- rye\n- oats`, { prompt: '$' }, { labelAs: 'markdown' }],
  ])('%s: the same bytes as without the word', (_case, label, style, more) => {
    const [withWord, without] = pair(label, style, more)
    expect(withWord).toBe(without)
    expect(withWord).not.toContain('<tspan fill=')
  })

  it.each<[string, unknown]>([
    ['a number', 7],
    ['a list', ['$']],
    ['two lines', '$\n$'],
    ['thirteen letters', '$'.repeat(13)],
  ])('a sign that is no sign (%s) is not asked: the first line alone is a command, no stretch wears the ink of a sign', (_case, prompt) => {
    const doc = drawing(SHELL, { inks: 'shell', prompt: prompt as string })
    const { soft, accent } = inksOf(doc)
    const fills = Array.from(renderSvg(doc).svg.matchAll(/<tspan fill="([^"]*)">/g), (found) => found[1])
    expect(fills).toEqual([soft, soft])
    expect(fills).not.toContain(accent)
  })

  it('a first line alone, with no sign said: the same bytes as without the word', () => {
    const [withWord, without] = pair('one line', {})
    expect(withWord).toBe(without)
  })
})
