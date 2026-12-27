// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FREEHAND } from '../freehand/line'
import { penWidth, penWords } from '../freehand/penWords'
import { createEdge } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { fontVariant } from '../scene/nodes/textFit'
import { buildFlatDiagram } from './flat/build'
import { penNamePath, penRoom } from './flat/penNames'
import type { FlatDiagram, FlatLabel } from './flat/types'
import { renderFlatSvg } from './svg'
import { curvesOf, numbersOf, penDrawing, TWO_ENDS } from './testing/penNameFiles'
import type { MadeShape } from './testing/penNameFiles'
import { penPart } from './testing/penPart'
import { baselineOf, measureTextFromTable } from './text'

/*
 * A name by the pen in a saved SVG: one group with the words of the name as its title and all its lines as one
 * path of round strokes. The rows take names as a part by hand, which the one place does not say; every file is
 * read again by a reader of XML.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

/** The sign for which the table of the usual letters answers no advance in a row, or none. */
const lacks = vi.hoisted(() => ({ code: -1 }))
vi.mock('../scene/nodes/fontMetrics', async (original) => {
  const real = await original<typeof import('../scene/nodes/fontMetrics')>()
  return { ...real, bundledAdvance: (code: number, variant: Parameters<typeof real.bundledAdvance>[1]) => (code === lacks.code ? undefined : real.bundledAdvance(code, variant)) }
})

/** A text from the numbers of its signs: the marks of markup are typed nowhere in this file. */
const signs = (...codes: number[]): string => String.fromCharCode(...codes)
const LESS = 60
const MORE = 62
const AMP = 38

interface Written {
  flat: FlatDiagram
  svg: string
  dom: Document
  /** The groups of the names by the pen, in the order of the file. */
  pens: Element[]
}

/**
 * The drawing as a file, read again; with `measured`, as the text that a PDF is made from: a measurer is handed in,
 * which here says twice the width of the table, and the bold cut as the one that its file carries; without
 * `carriesBold` the converter names no cut of its own.
 */
function written(doc: ArchDocument, measured = false, carriesBold = true): Written {
  const flat = buildFlatDiagram(doc)
  const { svg } = renderFlatSvg(flat, measured ? { measuredText: { measure: (...line) => 2 * measureTextFromTable(...line), fontFamily: () => 'Helvetica', styled: true, ...(carriesBold && { carried: { bold: true, italic: false } }) } } : {})
  const dom = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(dom.querySelector('parsererror')).toBeNull()
  return { flat, svg, dom, pens: [...dom.querySelectorAll('g[role="img"]')] }
}

/** The file as the one place, asked as it is, has it written. */
function printed(doc: ArchDocument): Written {
  penPart.taken = false
  try {
    return written(doc)
  } finally {
    penPart.taken = true
  }
}

const labelOf = (flat: FlatDiagram, id: string): FlatLabel => [...flat.layers[0].shapes, ...flat.layers[0].connectors].find((drawn) => drawn.id === id)?.label as FlatLabel
const pathOf = (pen: Element): Element => pen.querySelector('path') as Element
const said = (pen: Element): string => pathOf(pen).getAttribute('d') ?? ''
const texts = (dom: Document): string[] => [...dom.querySelectorAll('text')].map((text) => text.textContent ?? '')
/** How many cubics the pen lays for the lines of a label. */
const cubicsOf = (label: FlatLabel): number => (penWords(label.lines, label.fontSize, fontVariant(label.bold, label.italic), label.penSeed ?? '', bundledAdvance) ?? []).reduce((sum, line) => sum + line.cubics.length / 8, 0)
/** How far a stroke may stand off its place: half the pen and the sum of the wobble of the hand. */
const offPlace = (label: FlatLabel): number => penWidth(label.fontSize, label.bold) / 2 + (FREEHAND.penOff + FREEHAND.penLean + FREEHAND.penPush) * label.fontSize
const top = (label: FlatLabel): number => (label.valign === 'middle' ? label.y - label.height / 2 : label.y)
const text = (id: string, label: string, style: MadeShape['style'] = {}): MadeShape => ({ id, kind: 'text', label, style })

beforeEach(() => {
  penPart.taken = true
  lacks.code = -1
})

describe('a name by the pen in a saved SVG', () => {
  it.each([false, true])('a name of two lines, bold %s, is one group: its words as a title, one path of round strokes, and no text element', (bold) => {
    const doc = penDrawing([text('sort', 'Sort by door\nthen by van', { bold }), { id: 'note', kind: 'note', label: 'Ask the yard' }])
    const { flat, dom, pens } = written(doc)
    const label = labelOf(flat, 'sort')
    expect(pens).toHaveLength(1)
    expect([...pens[0].children].map((child) => child.tagName)).toEqual(['title', 'path'])
    expect(pens[0].querySelector('title')?.textContent).toBe('Sort by door then by van')
    const path = pathOf(pens[0])
    expect(curvesOf(said(pens[0]))).toBe(cubicsOf(label))
    expect(cubicsOf(label)).toBeGreaterThan(40)
    expect(path.getAttribute('fill')).toBe('none')
    expect(path.getAttribute('stroke')).toBe(label.color)
    expect(path.getAttribute('stroke-linecap')).toBe('round')
    expect(path.getAttribute('stroke-linejoin')).toBe('round')
    expect(Number(path.getAttribute('stroke-width'))).toBeCloseTo(penWidth(label.fontSize, bold), 2)
    expect(path.hasAttribute('stroke-opacity')).toBe(false)
    expect(texts(dom).some((words) => words.includes('Sort') || words.includes('van'))).toBe(false)
    // The note beside it is printed, to the letter as without the pen.
    const noteIn = (svg: string): string[] => svg.match(/<text[^>]*>[^\n]*Ask the yard[^\n]*<\/text>/g) ?? []
    expect(noteIn(written(doc).svg)).toHaveLength(1)
    expect(noteIn(written(doc).svg)).toEqual(noteIn(printed(doc).svg))
  })

  it('every number of the path lies inside the block that the label says, widened by half the pen and the wobble', () => {
    const doc = penDrawing([text('sort', 'Sort by door\nthen by van'), { id: 'on-face', kind: 'box', label: 'Weigh the trays' }, ...TWO_ENDS], [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over gladly' })])
    const { flat, pens } = written(doc)
    const labels = ['sort', 'on-face', 'porter', 'clerk', 'hands'].map((id) => labelOf(flat, id))
    expect(pens).toHaveLength(labels.length)
    pens.forEach((pen) => {
      const label = labels.find((one) => one.lines.join(' ') === pen.querySelector('title')?.textContent) as FlatLabel
      const room = offPlace(label) + 0.005
      const left = label.align === 'middle' ? label.x - label.width / 2 : label.x
      const numbers = numbersOf(said(pen))
      numbers.forEach((number, at) => {
        if (at % 2 === 0) expect(number >= left - room && number <= left + label.width + room, `x ${number} of ${label.text}`).toBe(true)
        else expect(number >= top(label) - room && number <= top(label) + label.height + room, `y ${number} of ${label.text}`).toBe(true)
      })
    })
  })

  it('a capital stands on the base line of its line and reaches up from it; a small g reaches under it; a second line stands one line height lower', () => {
    const heights = (name: string) => {
      const { flat, pens } = written(penDrawing([text('one', name)]))
      const label = labelOf(flat, 'one')
      const ys = numbersOf(said(pens[0])).filter((_, at) => at % 2 === 1)
      return { label, base: baselineOf(0, top(label), label.fontSize, label.lineHeight), high: Math.min(...ys), low: Math.max(...ys) }
    }
    const capital = heights('I')
    const size = capital.label.fontSize
    // The file counts down: what stands above the base line has the smaller number.
    expect(capital.base - capital.high).toBeGreaterThan(0.6 * size)
    expect(capital.base - capital.high).toBeLessThan(0.8 * size)
    expect(capital.low - capital.base).toBeLessThanOrEqual(offPlace(capital.label) + 0.005)
    const small = heights('g')
    expect(small.low - small.base).toBeGreaterThan(0.1 * size)
    const two = heights('I\nI')
    expect(Math.abs(two.low - two.high - (capital.low - capital.high) - two.label.lineHeight)).toBeLessThanOrEqual(2 * offPlace(two.label))
    // An empty line between two lines keeps its room.
    const apart = heights('I\n\nI')
    expect(Math.abs(apart.low - apart.high - (capital.low - capital.high) - 2 * apart.label.lineHeight)).toBeLessThanOrEqual(2 * offPlace(apart.label))
  })

  it('a centred line is centred on the place of its label: to a millionth in the commands, to two decimals in the file', () => {
    const doc = penDrawing(TWO_ENDS, [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over' })])
    const { flat, dom } = written(doc)
    const label = labelOf(flat, 'hands')
    expect(label.align).toBe('middle')
    const [line] = penWords(label.lines, label.fontSize, 'regular', 'hands|name', bundledAdvance) ?? []
    const first = penNamePath(label, label.lines, top(label), penRoom())?.path[0] as { op: string; x: number; y: number }
    expect(first.op).toBe('M')
    expect(Math.abs(first.x - (label.x - line.width / 2 + line.cubics[0]))).toBeLessThan(1e-6)
    expect(Math.abs(first.y - (baselineOf(0, top(label), label.fontSize, label.lineHeight) - line.cubics[1]))).toBeLessThan(1e-6)
    const inFile = numbersOf(said(dom.querySelector('g[data-label-for="hands"] g[role="img"]') as Element))
    expect(Math.abs(inFile[0] - first.x)).toBeLessThanOrEqual(0.005 + 1e-9)
    expect(Math.abs(inFile[1] - first.y)).toBeLessThanOrEqual(0.005 + 1e-9)
  })

  it('two writings give the same path, and the text that a PDF is made from holds the same numbers', () => {
    const doc = penDrawing([text('sort', 'Sort by door\nthen by van'), { id: 'on-face', kind: 'box', label: 'Weigh the trays' }, ...TWO_ENDS], [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over the trays of the morning gladly' })])
    const paths = written(doc).pens.map(said)
    expect(paths).toHaveLength(5)
    expect(labelOf(written(doc).flat, 'hands').lines.length).toBeGreaterThan(1)
    expect(written(doc).pens.map(said)).toEqual(paths)
    expect(written(doc, true).pens.map(said)).toEqual(paths)
  })

  it('the text that a PDF is made from holds each line of a name once more as a text with no fill and no stroke, on the base line of its line, centred on its place in the cut that the PDF carries; a saved file holds none', () => {
    const doc = penDrawing([text('sort', 'Sort by door\nthen by van', { bold: false, italic: true }), { id: 'on-face', kind: 'box', label: 'Weigh the trays' }])
    expect(texts(written(doc).dom)).toEqual([])
    const { flat, dom, pens } = written(doc, true)
    expect(texts(dom)).toEqual(['Sort by door', 'then by van', 'Weigh the trays'])
    expect([...dom.querySelectorAll('text')].every((element) => element.parentElement?.getAttribute('role') === 'img')).toBe(true)
    expect(pens.map((pen) => [...pen.children].map((child) => child.tagName))).toEqual([['title', 'path', 'text', 'text'], ['title', 'path', 'text']])
    const label = labelOf(flat, 'sort')
    pens[0].querySelectorAll('text').forEach((element, at) => {
      const said = Object.fromEntries([...element.attributes].map((attribute) => [attribute.name, attribute.value]))
      expect(Object.keys(said).sort()).toEqual(['fill', 'font-family', 'font-size', 'font-style', 'font-weight', 'x', 'y'])
      expect([said.fill, said['font-weight'], said['font-style'], Number(said['font-size'])]).toEqual(['none', 'bold', 'normal', label.fontSize])
      expect(Number(said.y)).toBeCloseTo(baselineOf(at, top(label), label.fontSize, label.lineHeight), 2)
      // The measurer of the row says twice the width of the table, for the bold cut that it is asked for.
      expect(Number(said.x)).toBeCloseTo(label.x - measureTextFromTable(label.lines[at], label.fontSize, true, false), 2)
    })
    // A converter that names no cut of its own is handed the words in the cut of the name.
    const own = written(doc, true, false).pens[0].querySelector('text')
    expect([own?.getAttribute('font-weight'), own?.getAttribute('font-style')]).toEqual(['normal', 'italic'])
  })

  it('a word that the fit broke over two lines is one word in the title, and the breaks that the name says are one space each', () => {
    const long = 'weighbridge'.repeat(12)
    const doc = penDrawing([text('broken', `${long} of\nthe yard\n\nat dawn`)])
    const { flat, pens } = written(doc)
    const label = labelOf(flat, 'broken')
    expect(label.lines.length).toBeGreaterThan(4)
    expect(label.lines.some((line) => line.length < long.length && long.startsWith(line))).toBe(true)
    expect(pens).toHaveLength(1)
    expect(pens[0].querySelector('title')?.textContent).toBe(`${long} of the yard at dawn`)
  })

  it.each([
    ['the closing tag of a title and an opening tag of a script', signs(LESS, 47) + 'title' + signs(MORE, LESS) + 'script' + signs(MORE)],
    ['an ampersand and the letters of an entity', `Tom ${signs(AMP)} Jerry ${signs(AMP)}lt; co`],
    ['both quotation marks', `say ${signs(34)}hi${signs(34)} and ${signs(39)}bye${signs(39)}`],
  ])('a name that is %s is kept to the letter in its title and adds no element', (_, name) => {
    const { svg, dom, pens } = written(penDrawing([text('hostile', name)]))
    expect(pens).toHaveLength(1)
    expect(pens[0].querySelector('title')?.textContent).toBe(name)
    expect([...pens[0].children].map((child) => child.tagName)).toEqual(['title', 'path'])
    expect(dom.querySelectorAll('script')).toHaveLength(0)
    const kinds = new Set([...dom.querySelectorAll('*')].map((element) => element.tagName))
    expect([...new Set([...printed(penDrawing([text('hostile', name)])).dom.querySelectorAll('*')].map((element) => element.tagName)), 'path'].sort()).toEqual(expect.arrayContaining([...kinds]))
    expect(pens[0].getAttribute('id')).toMatch(/^name-[a-z0-9-]*$/)
    expect([...pens[0].attributes].map((attribute) => attribute.name).sort()).toEqual(['id', 'role'])
    expect(svg).not.toContain(`${signs(LESS)}script`)
  })

  it('a title of a zone by the pen is stroked at the share of its title and keeps its words; at nought neither stands in the file', () => {
    const zone = (labelOpacity?: number): Written => written(penDrawing([{ id: 'store', kind: 'zone', label: 'Cold store', style: labelOpacity === undefined ? {} : { labelOpacity } }]))
    const half = zone(0.5)
    expect(half.pens).toHaveLength(1)
    expect(pathOf(half.pens[0]).getAttribute('stroke-opacity')).toBe('0.5')
    expect(half.pens[0].querySelector('title')?.textContent).toBe('Cold store')
    const least = zone(Number.MIN_VALUE)
    expect(least.pens[0].querySelector('title')?.textContent).toBe('Cold store')
    expect(pathOf(least.pens[0]).getAttribute('stroke-opacity')).toBe('0')
    const nought = zone(0)
    expect(nought.pens).toHaveLength(0)
    expect(nought.dom.querySelectorAll('title').length).toBe(zone().dom.querySelectorAll('title').length - 1)
    expect(texts(nought.dom)).toEqual([])
    const whole = zone()
    expect(whole.pens).toHaveLength(1)
    expect(pathOf(whole.pens[0]).hasAttribute('stroke-opacity')).toBe(false)
  })

  it('the label of a connector lies as a path over its plate, the plate as wide as the label says, and the line stops at the plate as it does for a printed label', () => {
    const doc = penDrawing(TWO_ENDS, [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over' })])
    const pen = written(doc)
    const label = labelOf(pen.flat, 'hands')
    const group = pen.dom.querySelector('g[data-label-for="hands"]') as Element
    expect([...group.children].map((child) => child.tagName)).toEqual(['rect', 'g'])
    expect(Number(group.querySelector('rect')?.getAttribute('width'))).toBeCloseTo(label.width + 2 * (label.plate?.padX ?? 0), 2)
    expect(group.querySelector('g')?.getAttribute('role')).toBe('img')
    const lineOf = ({ svg }: Written): string[] => svg.slice(svg.indexOf('data-id="hands"')).split('</g>')[0].match(/ d="[^"]*"/g) ?? []
    expect(lineOf(pen).length).toBeGreaterThan(0)
    expect(lineOf(pen)).toEqual(lineOf(printed(doc)))
  })

  it('a name that the pen does not lay is written in the usual letters, whole, as without the pen', () => {
    const doc = penDrawing([text('quay', 'Quay of the yard')])
    expect(written(doc).pens).toHaveLength(1)
    const usual = printed(doc).svg
    lacks.code = 'y'.charCodeAt(0)
    const kept = written(doc)
    expect(kept.pens).toHaveLength(0)
    expect(texts(kept.dom)).toEqual(['Quay of the yard'])
    expect(kept.svg.match(/<text[^\n]*<\/text>/g)).toEqual(usual.match(/<text[^\n]*<\/text>/g))
  })

  it('a name of spaces alone is written as without the pen, and a size or a place that is no number lays no path and throws nothing', () => {
    const blank = penDrawing([text('blank', '   ')])
    expect(written(blank).svg).toBe(printed(blank).svg)
    const { flat } = written(penDrawing([text('one', 'Weigh')]))
    const label = labelOf(flat, 'one')
    expect(penNamePath(label, label.lines, top(label), penRoom())).not.toBeNull()
    for (const odd of [Number.NaN, Number.POSITIVE_INFINITY, 0, -4]) expect(penNamePath({ ...label, fontSize: odd }, label.lines, top(label), penRoom())).toBeNull()
    expect(penNamePath({ ...label, x: Number.NaN }, label.lines, top(label), penRoom())).toBeNull()
    expect(penNamePath(label, label.lines, Number.NEGATIVE_INFINITY, penRoom())).toBeNull()
    const { penSeed: _, ...usual } = label
    expect(penNamePath(usual, label.lines, top(label), penRoom())).toBeNull()
  })
})
