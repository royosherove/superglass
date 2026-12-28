// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { MONO_ADVANCE } from '../look/mono'
import { NO_TEXT_PLATE } from '../model/colors'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildFlatDiagram } from './flat/build'
import { FIXED_LINES_SPARE } from './flat/pptxSlide'
import type { FlatConnector, FlatDiagram, FlatLabel } from './flat/types'
import { MONO_DECK_FACE, MONO_FONT_FAMILY } from './monoWords'
import { loadSvgFonts, renderSvg } from './svg'
import type { SvgOptions } from './svg'
import { EMU_A_POINT, lettersOf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'

/*
 * A connector that says the monospace font for its label, in the files that a drawing is saved as: the words
 * stand in that font on a plate as wide as they are, and the line stops at the plate. Every other label is saved
 * as before.
 */

// A stand-in of the shipped sets: Reed says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['reed']) }))

const WORDS = 'pours 9 kegs'
/** The two connectors of the made drawing, with the same words: the second is the one that may say the font. */
const IDS = ['usual', 'typed'] as const
const ENDS = { usual: ['Press', 'Vat'], typed: ['Mill', 'Cask'] } as const

/** A drawing of two connectors with the same words, each between two shapes of its own: `inFont` says the monospace font on the second. */
function cidery(inFont: boolean, words = WORDS): ArchDocument {
  const doc = createDocument('Cidery')
  // Two drawings that say the same are the same to the letter: the names that a new drawing draws by lot are said.
  doc.id = 'cidery'
  doc.layers[0].id = 'floor'
  IDS.forEach((id, row) => {
    const [from, to] = ENDS[id]
    doc.nodes[`${id}_from`] = createNode({ id: `${id}_from`, layerId: 'floor', label: from, x: 0, z: row * 220 })
    doc.nodes[`${id}_to`] = createNode({ id: `${id}_to`, layerId: 'floor', label: to, x: 420, z: row * 220 })
    doc.edges[id] = createEdge({ id, source: `${id}_from`, target: `${id}_to`, label: words, style: inFont && id === 'typed' ? { font: 'mono' } : {} })
  })
  return doc
}

const connectorsOf = (flat: FlatDiagram): FlatConnector[] => flat.layers.flatMap((layer) => layer.connectors)
const labelOf = (flat: FlatDiagram, id: string): FlatLabel => connectorsOf(flat).find((connector) => connector.id === id)!.label!
/** How wide the font sets a line: each of its letters one advance. */
const reckoned = (line: string, fontSize: number): number => Array.from(line).length * MONO_ADVANCE * fontSize

const read = (svg: string): Document => new DOMParser().parseFromString(svg, 'image/svg+xml')
const number = (element: Element, name: string): number => Number(element.getAttribute(name))
const labelGroups = (svg: string): Element[] => [...read(svg).querySelectorAll('g[data-label-for]')]
const labelGroup = (svg: string, id: string): Element => read(svg).querySelector(`g[data-label-for="${id}"]`)!
/** The lines of a label that the file sets in the monospace font: the words and the width said for each, and where each begins. */
const inTheFont = (group: Element): Array<{ words: string; width: number; x: number }> =>
  [...group.querySelectorAll('text')].filter((text) => text.getAttribute('font-family') === MONO_FONT_FAMILY).map((text) => ({ words: text.textContent ?? '', width: number(text, 'textLength'), x: number(text, 'x') }))
/** The lines of a label in the usual font, as the file writes them. */
const usualLines = (group: Element): string[] => [...group.querySelectorAll('tspan')].map((span) => span.textContent ?? '')
/** Whether the words of a label are written by the pen: strokes under a title, and no text. */
const byPen = (group: Element): boolean => group.querySelector('title') !== null && group.querySelector('text') === null
/** The numbers of the line of a connector, the first path of its group, in the order of the file. */
const lineOf = (svg: string, id: string): number[] => (read(svg).querySelector(`g[data-id="${id}"] path`)!.getAttribute('d')!.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)

describe('the flat drawing of a connector that says the monospace font for its label', () => {
  it('says the font on the label, which stands on its middle where it stood, as wide as its letters, on the plate of before', () => {
    const typed = labelOf(buildFlatDiagram(cidery(true)), 'typed')
    const before = labelOf(buildFlatDiagram(cidery(false)), 'typed')
    expect([typed.font, typed.align, typed.valign]).toEqual(['mono', 'middle', 'middle'])
    expect([typed.x, typed.y]).toEqual([before.x, before.y])
    expect(typed.lines).toEqual([WORDS])
    expect(typed.width).toBeCloseTo(reckoned(WORDS, typed.fontSize), 9)
    expect(Math.abs(typed.width - before.width)).toBeGreaterThan(1)
    // Its font and its width apart, it is the label of before: the plate, the line height, the colour.
    expect({ ...typed, font: undefined, width: before.width }).toEqual(before)
  })

  it('leaves the label of a connector that does not say the font the object that it was, key for key', () => {
    const flat = buildFlatDiagram(cidery(true))
    const usual = labelOf(flat, 'usual')
    expect(Object.keys(usual)).not.toContain('font')
    expect(usual).toStrictEqual(labelOf(buildFlatDiagram(cidery(false)), 'usual'))
    expect(Object.keys(labelOf(flat, 'typed')).filter((key) => !Object.keys(usual).includes(key))).toEqual(['font'])
  })

  it('is the drawing without the word where the font lacks a letter of the words', () => {
    // A letter of another script, written by its number.
    const words = `pours ${String.fromCodePoint(0x6f22)} kegs`
    expect(JSON.stringify(buildFlatDiagram(cidery(true, words)))).toBe(JSON.stringify(buildFlatDiagram(cidery(false, words))))
  })
})

describe('the SVG of a connector that says the monospace font for its label', () => {
  it('sets each line of the label in the monospace font at its reckoned width, half of it on each side of the middle of the rect', () => {
    const doc = cidery(true)
    const { fontSize } = labelOf(buildFlatDiagram(doc), 'typed')
    const group = labelGroup(renderSvg(doc).svg, 'typed')
    const rect = group.querySelector('rect')!
    const lines = inTheFont(group)
    // The file writes a place to the hundredth of a unit.
    expect(lines.map(({ words }) => words)).toEqual([WORDS])
    expect(group.querySelectorAll('text')).toHaveLength(1)
    expect(lines[0].width).toBeCloseTo(reckoned(WORDS, fontSize), 2)
    expect(lines[0].x + lines[0].width / 2).toBeCloseTo(number(rect, 'x') + number(rect, 'width') / 2, 1)
  })

  it('lays a rect as wide as the words and the room of the plate at both sides, on the middle where the rect of before stood', () => {
    const doc = cidery(true)
    const { fontSize, plate } = labelOf(buildFlatDiagram(doc), 'typed')
    const rect = labelGroup(renderSvg(doc).svg, 'typed').querySelector('rect')!
    const before = labelGroup(renderSvg(cidery(false)).svg, 'typed').querySelector('rect')!
    expect(number(rect, 'width')).toBeCloseTo(reckoned(WORDS, fontSize) + 2 * plate!.padX, 1)
    expect(number(rect, 'x') + number(rect, 'width') / 2).toBeCloseTo(number(before, 'x') + number(before, 'width') / 2, 1)
    expect(['y', 'height', 'rx', 'fill', 'fill-opacity'].map((name) => rect.getAttribute(name))).toEqual(['y', 'height', 'rx', 'fill', 'fill-opacity'].map((name) => before.getAttribute(name)))
  })

  it('ends the line where the rect of the label begins and goes on where it ends, as for the label in the usual font', () => {
    const svg = renderSvg(cidery(true)).svg
    for (const id of IDS) {
      const rect = labelGroup(svg, id).querySelector('rect')!
      // Two stretches, each from a point to a point: the first ends at the rect and the second begins behind it,
      // to the hundredth of a unit that the file writes.
      const line = lineOf(svg, id)
      expect(line).toHaveLength(8)
      expect(line[2]).toBeCloseTo(number(rect, 'x'), 1)
      expect(line[4]).toBeCloseTo(number(rect, 'x') + number(rect, 'width'), 1)
    }
  })

  it('writes the other connector and its label to the letter as in the drawing without the word', () => {
    const written = (svg: string): string[] => [read(svg).querySelector('g[data-id="usual"]')!.outerHTML, labelGroup(svg, 'usual').outerHTML]
    expect(written(renderSvg(cidery(true)).svg)).toEqual(written(renderSvg(cidery(false)).svg))
  })

  it('carries no font file where that label alone would ask for the regular cut, and carries one again without the word', async () => {
    await loadSvgFonts()
    const oneLabel = (inFont: boolean): string => {
      const doc = cidery(inFont)
      for (const node of Object.values(doc.nodes)) node.label = ''
      doc.edges.usual.label = ''
      return renderSvg(doc, { embedFont: true }).svg
    }
    expect(oneLabel(true)).not.toContain('@font-face')
    expect(oneLabel(false)).toContain('@font-face')
  })

  it.each(['Mono', 'MONO', ' mono', 'monospace', 7, ['mono']])('is to the letter the SVG of the drawing without the word where the word is %j', (other) => {
    const saysOther = cidery(false)
    Object.assign(saysOther.edges.typed.style, { font: other })
    expect(renderSvg(saysOther).svg).toBe(renderSvg(cidery(false)).svg)
  })
})

const BY_HAND = 'reed'

/** The far ends of the connectors on a layer of their own, above the near ends. */
function farEndsOnALayer(doc: ArchDocument, visible: boolean): void {
  const layer = createLayer('Loft', 1, 'loft')
  layer.visible = visible
  doc.layers.push(layer)
  for (const id of IDS) doc.nodes[`${id}_to`].layerId = layer.id
}

interface Saved {
  /** How many labels of connectors the file writes. */
  labels: number
  /** How many lines of the label that says the font the file sets in it. Absent: one. */
  lines?: number
  options?: SvgOptions
  words?: string
}

/** Drawings that say the font where a label is laid, cut or mixed in a way of its own: what each changes of the made drawing, and what is saved of it. */
const STILL_SAVED: Array<[where: string, change: (doc: ArchDocument) => void, saved: Saved]> = [
  ['on a see-through connector', (doc) => IDS.forEach((id) => (doc.edges[id].style.opacity = 0.4)), { labels: 2 }],
  [
    'on a connector with one end on the page',
    (doc) => {
      farEndsOnALayer(doc, false)
      // The label stands near the near end, on the stretch that the page shows.
      for (const id of IDS) doc.edges[id].labelAlong = 0.2
    },
    { labels: 2 },
  ],
  [
    'on a connector between two layers that has no line seen from above: the words and the name of the layer are one label in the font',
    (doc) => {
      farEndsOnALayer(doc, true)
      for (const id of IDS) doc.nodes[`${id}_to`].position = { ...doc.nodes[`${id}_from`].position }
    },
    { labels: 2, lines: 2 },
  ],
  ['on a connector that means trust', (doc) => IDS.forEach((id) => (doc.edges[id].means = 'trusts')), { labels: 2 }],
  ['where the lines are drawn by hand', (doc) => void (doc.settings.shapeTheme = BY_HAND), { labels: 2 }],
  ['with a label of three lines', () => {}, { labels: 2, lines: 3, words: 'pours\n9\nkegs' }],
  ['with a label of one letter', () => {}, { labels: 2, words: 'k' }],
  ['with no label at all', () => {}, { labels: 0, lines: 0, words: '' }],
  ['with one word wider than the wrap', () => {}, { labels: 2, words: 'k'.repeat(34) }],
  ['with two spaces in a row', () => {}, { labels: 2, words: 'pours  9 kegs' }],
  ['with spaces at its head', () => {}, { labels: 2, words: '   pours 9 kegs' }],
  ['with a letter that the font lacks: the file without the word', () => {}, { labels: 2, lines: 0, words: `pours ${String.fromCodePoint(0x6f22)} kegs` }],
  ['beside the word that no plate is drawn', (doc) => void (doc.edges.typed.style.textPlate = NO_TEXT_PLATE), { labels: 2 }],
  ['in a drawing saved with no background', () => {}, { labels: 2, options: { background: 'transparent' } }],
  ['saved with the font not embedded', () => {}, { labels: 2, options: { embedFont: false } }],
  ['saved with the font embedded', () => {}, { labels: 2, options: { embedFont: true } }],
]

const MANY = 500

/** A drawing of 500 connectors that say the font, each between two shapes of its own, so that no line waits for a lane. */
function manyMills(): ArchDocument {
  const doc = createDocument('Many mills')
  const layerId = doc.layers[0].id
  for (let at = 0; at < MANY; at++) {
    const place = { x: (at % 20) * 700, z: Math.floor(at / 20) * 260 }
    doc.nodes[`mill_${at}`] = createNode({ id: `mill_${at}`, layerId, label: 'Mill', ...place })
    doc.nodes[`cask_${at}`] = createNode({ id: `cask_${at}`, layerId, label: 'Cask', x: place.x + 420, z: place.z })
    doc.edges[`line_${at}`] = createEdge({ id: `line_${at}`, source: `mill_${at}`, target: `cask_${at}`, label: WORDS, style: { font: 'mono' } })
  }
  return doc
}

describe('a drawing that says the monospace font for a label still saves as an SVG', () => {
  beforeAll(() => loadSvgFonts())

  it.each(STILL_SAVED)('%s', (_where, change, { labels, lines = 1, options, words }) => {
    const saved = (inFont: boolean): string => {
      const doc = cidery(inFont, words)
      change(doc)
      return renderSvg(doc, options).svg
    }
    const typed = saved(true)
    const usual = saved(false)
    expect([labelGroups(typed).length, labelGroups(usual).length]).toEqual([labels, labels])
    if (lines === 0) return expect(typed).toBe(usual)
    const set = inTheFont(labelGroup(typed, 'typed'))
    // The file joins and breaks the words as it does in the usual font, and reckons each line from the letters that it writes.
    const before = labelGroup(usual, 'typed')
    expect(set.map(({ words: line }) => line)).toEqual(byPen(before) ? [WORDS] : usualLines(before))
    expect(set).toHaveLength(lines)
    const { fontSize } = labelOf(buildFlatDiagram(cidery(true)), 'typed')
    for (const line of set) expect(line.width).toBeCloseTo(reckoned(line.words, fontSize), 2)
    expect(inTheFont(labelGroup(typed, 'usual'))).toEqual([])
  })

  it('with the font on 500 connectors of one drawing', { timeout: 600_000 }, () => {
    const groups = labelGroups(renderSvg(manyMills()).svg)
    const { fontSize } = labelOf(buildFlatDiagram(cidery(true)), 'typed')
    expect(groups).toHaveLength(MANY)
    const widths = groups.flatMap((group) => inTheFont(group).map(({ width }) => width))
    expect(widths).toHaveLength(MANY)
    expect(widths.filter((width) => Math.abs(width - reckoned(WORDS, fontSize)) > 0.01)).toEqual([])
  })
})

const isLabel = ({ name }: SlideObject): boolean => name.startsWith('Label: ')
/** Whether the text of an object names the face that a deck has for the monospace font. */
const saysTheFace = ({ xml }: SlideObject): boolean => xml.includes(`typeface="${MONO_DECK_FACE}"`)
const widthOf = ({ box }: SlideObject): number => box.maxX - box.minX
const middleOf = ({ box }: SlideObject): number => (box.minX + box.maxX) / 2

/** The text boxes of the labels of a slide in the order of the slide, and every other object of it. */
async function onSlide(doc: ArchDocument): Promise<{ labels: SlideObject[]; others: SlideObject[] }> {
  const objects = await slideObjects(doc)
  return { labels: objects.filter(isLabel), others: objects.filter((object) => !isLabel(object)) }
}

describe('the slide of a connector that says the monospace font for its label', () => {
  it('names the monospace face of a deck in the text box of that label alone, centred, as wide as the reckoned words with their spare and the room of the plate', async () => {
    const doc = cidery(true)
    const flat = buildFlatDiagram(doc)
    const [usual, typed] = (await onSlide(doc)).labels
    const before = (await onSlide(cidery(false))).labels
    expect([usual, typed].map(saysTheFace)).toEqual([false, true])
    expect(before.map(saysTheFace)).toEqual([false, false])
    expect(typed.xml).toContain('algn="ctr"')
    const asked = (id: string): number => labelOf(flat, id).width * FIXED_LINES_SPARE + 2 * labelOf(flat, id).plate!.padX
    expect(asked('typed')).toBeCloseTo(reckoned(WORDS, labelOf(flat, 'typed').fontSize) * FIXED_LINES_SPARE + 2 * labelOf(flat, 'typed').plate!.padX, 9)
    // Both boxes are laid at one scale: they stand to each other as the widths that the drawing reckons.
    expect(widthOf(typed) / widthOf(usual)).toBeCloseTo(asked('typed') / asked('usual'), 3)
    // The box stands on the middle where the box of before stood, to less than a point, and is as high.
    expect(Math.abs(middleOf(typed) - middleOf(before[1]))).toBeLessThan(EMU_A_POINT)
    expect(typed.box.maxY - typed.box.minY).toBe(before[1].box.maxY - before[1].box.minY)
    expect(lettersOf(usual)).toBe(lettersOf(before[0]))
  })

  it('writes every other object of the slide as without the word, but the pieces of that one line', async () => {
    const { others } = await onSlide(cidery(true))
    const before = (await onSlide(cidery(false))).others
    expect(others.map(({ name }) => name)).toEqual(before.map(({ name }) => name))
    const turned = others.filter((object, at) => lettersOf(object) !== lettersOf(before[at])).map(({ name }) => name)
    // The line before its label and the line after it: each ends at a wider box.
    expect(turned).toHaveLength(2)
    expect(turned.filter((name) => !name.startsWith(`${ENDS.typed[0]} to ${ENDS.typed[1]} (`))).toEqual([])
  })
})

describe('a drawing that says the monospace font for a label still saves as slides', () => {
  // A deck is asked with no word of how it is saved: a row that says such a word is a row of the SVG alone.
  it.each(STILL_SAVED.filter(([, , { options }]) => !options))('%s', async (_where, change, { labels, lines = 1, words }) => {
    const saved = (inFont: boolean): Promise<{ labels: SlideObject[]; others: SlideObject[] }> => {
      const doc = cidery(inFont, words)
      change(doc)
      return onSlide(doc)
    }
    const typed = await saved(true)
    const usual = await saved(false)
    expect([typed.labels.length, usual.labels.length]).toEqual([labels, labels])
    expect(usual.labels.filter(saysTheFace)).toEqual([])
    expect(typed.labels.filter(saysTheFace)).toHaveLength(lines === 0 ? 0 : 1)
    if (lines === 0) expect([...typed.labels, ...typed.others].map(lettersOf)).toEqual([...usual.labels, ...usual.others].map(lettersOf))
  })

  it('with the font on 500 connectors of one drawing', { timeout: 600_000 }, async () => {
    const { labels } = await onSlide(manyMills())
    expect(labels).toHaveLength(MANY)
    expect(labels.filter(saysTheFace)).toHaveLength(MANY)
  })
})

describe('the examples, none of which says a font for the label of a connector', () => {
  it('keep every label of a connector in the usual font', { timeout: 600_000 }, () => {
    let sayTheFont = 0
    let labels = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      for (const drawn of [doc, ...Object.keys(subDiagramsOf(doc)).map((inner) => diagramAsDocument(doc, inner) as ArchDocument)]) {
        sayTheFont += Object.values(drawn.edges).filter((edge) => edge.style.font !== undefined).length
        for (const { label } of connectorsOf(buildFlatDiagram(drawn))) {
          if (!label) continue
          labels++
          expect('font' in label).toBe(false)
        }
      }
    }
    expect(sayTheFont).toBe(0)
    expect(labels).toBeGreaterThan(0)
  })
})
