// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { codeInksOn } from '../look/labelInks'
import { resolveTextColor } from '../model/colors'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, Color } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { hex } from './flat/pptxSlide'
import { renderFlatSvg, renderSvg } from './svg'
import { slideObjects } from './testing/filesRead'
import { measureText } from './text'

/*
 * A label that says the inks of code, in a saved SVG, for the writer of a PDF and on a slide: each comment, each
 * quoted text and each number a stretch with its colour, as the stage draws them. Every line is of a made-up
 * bakery.
 */

const CODE = 'trays = 12 // warm\nbread = "rye"'

/** A drawing of one pale note, "block", with these words in the inks of code; in the monospace font where `mono` says so. */
function drawing(label: string, mono = false): ArchDocument {
  const doc = createDocument('Inks')
  doc.nodes.block = createNode({ id: 'block', layerId: doc.layers[0].id, kind: 'note', label, size: { width: 400, depth: 240 }, style: { fill: '#dfe5ee', inks: 'code', ...(mono && { font: 'mono', fontSize: 16 }) } })
  return doc
}

/** The colour of the text of the note and its three inks on its ground, each as `written` says a colour. */
function inksOf(doc: ArchDocument, canvas: Color, written: (colour: Color) => string = (colour) => colour) {
  const text = resolveTextColor(doc.nodes.block, canvas)
  const { comment, quoted, number } = codeInksOn(doc.nodes.block.style.fill, text)
  return { text: written(text), comment: written(comment), quoted: written(quoted), number: written(number) }
}

/** The words of a stretch as they were before they were written as safe words. */
const asTyped = (words: string): string => words.replaceAll('&quot;', '"')

/** Every text element of the words of the note, as written. */
const textsOf = (svg: string): string[] => svg.match(/<text[^>]*>(?:(?!<\/text>).)*<\/text>/gs)?.filter((text) => !text.includes('<title')) ?? []

/** The spans of one text element: the fill and the words of each. */
const spansOf = (text: string): [string, string][] => Array.from(text.matchAll(/<tspan (?:x="[^"]*" )?fill="([^"]*)">([^<]*)<\/tspan>/g), (found) => [found[1], asTyped(found[2])])

/** The stretches of the two lines of `CODE`, a line a list: a blank between two stretches is written with the one before it. */
const stretches = ({ text, comment, quoted, number }: ReturnType<typeof inksOf>): [string, string][][] => [
  [
    [text, 'trays = '],
    [number, '12 '],
    [comment, '// warm'],
  ],
  [
    [text, 'bread = '],
    [quoted, '"rye"'],
  ],
]

describe('a label that says the inks of code, in a saved file', () => {
  it('a saved SVG: each stretch a span with its fill inside the text element of its line', () => {
    const doc = drawing(CODE, true)
    expect(textsOf(renderSvg(doc).svg).map(spansOf)).toEqual(stretches(inksOf(doc, '#ffffff')))
  })

  it('a writer that places its own lines, as the PDF does: each stretch a span with its fill and its place', () => {
    const doc = drawing(CODE)
    const { svg } = renderFlatSvg(buildFlatDiagram(doc), { measuredText: { measure: measureText, fontFamily: () => 'Held', styled: false } })
    expect(textsOf(svg).map(spansOf)).toEqual(stretches(inksOf(doc, '#ffffff')))
    expect(svg.match(/<tspan x="[^"]*" fill="/g)).toHaveLength(5)
  })

  it('a slide: a run a stretch, each with its colour, a line a paragraph', async () => {
    const doc = drawing(CODE)
    const [worded] = (await slideObjects(doc)).filter(({ name, xml }) => name !== 'Title' && xml.includes('<a:t>'))
    const paragraphs = Array.from(worded.xml.matchAll(/<a:p>(.*?)<\/a:p>/gs), ([, paragraph]) =>
      Array.from(paragraph.matchAll(/<a:r><a:rPr [^>]*>(.*?)<\/a:rPr><a:t>(.*?)<\/a:t><\/a:r>/gs), ([, said, words]): [string, string] => [/<a:srgbClr val="([^"]*)"/.exec(said)?.[1] ?? '', asTyped(words)]),
    )
    expect(paragraphs).toEqual(stretches(inksOf(doc, doc.settings.background, hex)))
  })

  it('a long comment that wraps keeps its ink on every piece, under a first line in the colour of the text', () => {
    const doc = drawing(`bake()\n// ${'the note runs on and on '.repeat(6).trim()}`)
    const { comment } = inksOf(doc, '#ffffff')
    const lines = buildFlatDiagram(doc).layers[0].shapes[0].label?.lines.length ?? 0
    expect(lines).toBeGreaterThan(3)
    const [block] = textsOf(renderSvg(doc).svg)
    expect(Array.from(block.matchAll(/<tspan fill="([^"]*)">/g), (found) => found[1])).toEqual(Array.from({ length: lines - 1 }, () => comment))
  })
})
