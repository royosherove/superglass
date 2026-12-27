// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { penWords } from '../freehand/penWords'
import type { ArchDocument } from '../model/types'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { buildFlatDiagram } from './flat/build'
import { curvesIn, streamsOf, writtenPdf } from './testing/pdfDrawn'
import { timesIn } from './testing/pdfFile'
import { fontNamesOf, objectsOf, textsOf, wordsOf } from './testing/pdfWords'
import { penDrawing } from './testing/penNameFiles'
import type { MadeShape } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * A PDF is the SVG of the drawing converted: a name by the pen is curves with round ends in it, and its words
 * stand in the file once more as a text that is not painted, a text a line. The rows take names as a part by
 * hand, which the one place does not say; every file is read again by a reader of its objects and its texts.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

const text = (id: string, label: string, style: MadeShape['style'] = {}): MadeShape => ({ id, kind: 'text', label, style })
/** One text shape with that name: a text shape has no line round it, so the name is all that the pen draws. */
const named = (name: string, style: MadeShape['style'] = {}) => penDrawing([text('sort', name, style), { id: 'on-face', kind: 'box', label: '' }])

/** Whether a stroke is given round ends. */
const roundEnds = (content: string): boolean => /(^|\n)1 J\n/.test(content)
/** A text from the numbers of its signs: the marks of markup and of a PDF are typed nowhere in this file. */
const signs = (...codes: number[]): string => String.fromCharCode(...codes)
const [LESS, MORE, AMP, QUOTE, OPEN, CLOSE, BACK, PERCENT] = [60, 62, 38, 34, 40, 41, 92, 37]
const HOST = 'http://127.0.0.1:15901'

/** Names that the pen writes, made of the signs and the words that markup and the instructions of a PDF are written in. */
const HOSTILE: readonly string[] = [
  signs(LESS, MORE, AMP, QUOTE, 39).repeat(12),
  signs(93, 93, MORE, LESS) + '![CDATA[ opened',
  signs(LESS) + '!-- kept --' + signs(MORE),
  signs(LESS),
  signs(LESS).repeat(40),
  signs(LESS).repeat(41),
  signs(LESS).repeat(180),
  `Tom ${signs(AMP)}amp; ${signs(AMP)}lt; ${signs(QUOTE)}co${signs(QUOTE)}`,
  `${signs(LESS)}g onload=x${signs(OPEN, CLOSE, MORE, LESS)}a href=${HOST}/x${signs(MORE)}`,
  signs(LESS, 47) + 'title' + signs(MORE, LESS) + 'script' + signs(MORE) + 'z' + signs(OPEN, CLOSE, LESS, 47) + 'script' + signs(MORE),
  'Sort by door\nthen by van',
  `${signs(CLOSE)} Tj ET Q ${signs(OPEN, BACK, BACK, CLOSE)} ${signs(BACK)}`,
  `ET endstream endobj ${signs(MORE, MORE)}`,
  `${signs(LESS, LESS)}/S /JavaScript /JS ${signs(OPEN)}x${signs(CLOSE, MORE, MORE)}`,
  `${signs(PERCENT, PERCENT)}EOF trailer`,
  `/URI ${signs(OPEN)}${HOST}/y${signs(CLOSE)}`,
  `ends with a sign under the space${signs(0)}`,
]
/**
 * Names that the pen does not write: a sign beyond its table, and more signs than it lays for one name, where the
 * ends of the lines that the name is broken into are counted too.
 */
const PRINTED: readonly string[] = [`Caf${signs(0xe9)} of the yard`, ...[199, 201].map((count) => signs(LESS).repeat(count))]
/** The keys by which a dictionary of a PDF names an action, an address or a file. */
const ACTS = ['/URI', '/JS', '/JavaScript', '/Launch', '/AA', '/EmbeddedFile', '/SubmitForm', '/GoToR', '/RichMedia', '/XFA', '/Annots']

/** The lines of each name of a drawing as the flat drawing lays them, and whether it hands the name to the pen, in the order of the shapes. */
const namesOf = (doc: ArchDocument): { byPen: boolean; lines: string[] }[] => buildFlatDiagram(doc).layers[0].shapes.map(({ label }) => ({ byPen: label?.penSeed !== undefined, lines: label?.lines.filter(Boolean) ?? [] }))
/** The signs of a text that are drawn: those above the space. */
const drawnSigns = (words: string): string => Array.from(words).filter((sign) => sign.charCodeAt(0) > 32).join('')
const dictionaries = (raw: string): string => [...objectsOf(raw).values()].map((object) => object.head).join('\n')

beforeEach(() => {
  penPart.taken = true
})

describe('a name by the pen in a PDF', () => {
  it('is as many curves as the pen laid cubics, with round ends, and no text is painted for it', async () => {
    const label = buildFlatDiagram(named('Sort by door')).layers[0].shapes.find((shape) => shape.id === 'sort')?.label
    const laid = (penWords(label?.lines ?? [], label?.fontSize ?? 0, 'regular', 'sort|name', bundledAdvance) ?? []).reduce((sum, line) => sum + line.cubics.length / 8, 0)
    expect(laid).toBeGreaterThan(20)
    const bare = await writtenPdf(named(''))
    const pen = await writtenPdf(named('Sort by door'))
    expect(curvesIn(streamsOf(pen)) - curvesIn(streamsOf(bare))).toBe(laid)
    expect(roundEnds(streamsOf(pen))).toBe(true)
    expect(wordsOf(pen, true)).toEqual(wordsOf(bare, true))
  })

  it('with the one place asked as it is, the name is painted as a text, adds no curve, and no text of the file is unpainted', async () => {
    penPart.taken = false
    const bare = await writtenPdf(named(''))
    const usual = await writtenPdf(named('Sort by door'))
    expect(curvesIn(streamsOf(usual))).toBe(curvesIn(streamsOf(bare)))
    expect(wordsOf(usual, true)).toEqual([...wordsOf(bare, true), 'Sort by door'])
    expect(wordsOf(usual, false)).toEqual([])
  })

  it('its words stand in the file once, a text a line in the order of the lines, in the size of the name, and none of them is painted', async () => {
    const doc = named('Sort by door\nthen by van')
    const label = buildFlatDiagram(doc).layers[0].shapes.find((shape) => shape.id === 'sort')?.label
    const unpainted = textsOf(await writtenPdf(doc)).filter((written) => !written.painted)
    expect(unpainted.map((written) => written.words)).toEqual(['Sort by door', 'then by van'])
    expect(unpainted.map((written) => written.size)).toEqual([label?.fontSize, label?.fontSize])
  })

  it('a name in a cut that no printed word of the file is in brings no font: the file names the fonts of the same file without the name', async () => {
    for (const style of [{ bold: false }, { bold: false, italic: true }, { bold: true, italic: true }]) {
      const pen = await writtenPdf(named('Sort by door', style))
      expect(wordsOf(pen, false)).toEqual(['Sort by door'])
      expect(fontNamesOf(pen)).toEqual(fontNamesOf(await writtenPdf(named('', style))))
    }
  })

  it('names of brackets, backslashes and the words of instructions are in the file as words alone, read back to the letter; no dictionary of the file names an action or an address', async () => {
    const doc = penDrawing([...HOSTILE, ...PRINTED].map((name, at) => text(`n${at}`, name)))
    // Five in a row, so the drawing is read on one page.
    Object.values(doc.nodes).forEach((node, at) => (node.position = { x: (at % 5) * 400, z: Math.floor(at / 5) * 400 }))
    const names = namesOf(doc)
    expect(names.map((name) => name.byPen)).toEqual([...HOSTILE.map(() => true), ...PRINTED.map(() => false)])
    HOSTILE.forEach((name, at) => expect(drawnSigns(names[at].lines.join(''))).toBe(drawnSigns(name)))
    const raw = await writtenPdf(doc)
    expect(timesIn(raw, '/Type /Page\n')).toBe(1)
    expect(wordsOf(raw, false)).toEqual(names.flatMap((name) => (name.byPen ? name.lines : [])))
    // The names that the pen does not write are painted as they are without the pen, after the title of the page.
    expect(wordsOf(raw, true)).toEqual(['Yard', ...names.flatMap((name) => (name.byPen ? [] : name.lines))])
    // The file reads again whole: an end mark, each text that is begun is ended, and no dictionary says more than those of the printed file.
    expect(raw.trimEnd().endsWith(signs(PERCENT, PERCENT) + 'EOF')).toBe(true)
    const drawn = streamsOf(raw)
    expect(timesIn(drawn, '\nBT\n')).toBe(timesIn(drawn, '\nET\n'))
    for (const key of ACTS) expect([key, timesIn(dictionaries(raw), key)]).toEqual([key, 0])
    penPart.taken = false
    expect(timesIn(dictionaries(raw), '/OpenAction')).toBe(timesIn(dictionaries(await writtenPdf(doc)), '/OpenAction'))
  })
})
