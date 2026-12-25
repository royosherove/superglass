// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { NO_TEXT_PLATE } from '../model/colors'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, EdgeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildFlatDiagram } from './flat/build'
import type { FlatConnector, FlatDiagram, FlatLabel } from './flat/types'
import { createLabelPainter } from './glb'
import type { LabelSpec } from './glb'
import { renderSvg } from './svg'
import type { SvgOptions } from './svg'
import { lettersOf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'
import { curvesIn, drawnInPdf } from './testing/pdfDrawn'

/*
 * A connector that says that no plate is drawn under its text, in the files that a drawing is saved as: the words
 * stand with no plate under them and the line still stops at the words. Every other label is saved as before.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

type Says = Partial<EdgeItem['style']>
type Said = Readonly<Record<string, Says>>

const WORDS = 'fires at dusk'
const TEXT = '#b5651d'
/** The three connectors of the made drawing: one says nothing of its plate, one the word, one the word beside a colour of the plate and a colour of the text. */
const IDS = ['plain', 'bare', 'tinted'] as const
const BARE = ['bare', 'tinted']
const WITH_THE_WORD: Said = { bare: { textPlate: NO_TEXT_PLATE }, tinted: { textPlate: NO_TEXT_PLATE, textBackground: '#203a43', textColor: TEXT } }
/** The same drawing with nothing said of a plate: the third connector keeps the colour of its text. */
const NOTHING_SAID: Said = { tinted: { textColor: TEXT } }

/** A drawing of three connectors with the same words, each between a kiln and a shelf of its own. */
function pottery(said: Said, words = WORDS): ArchDocument {
  const doc = createDocument('Pottery')
  // Two drawings that say the same are the same to the letter: the names that a new drawing draws by lot are said.
  doc.id = 'pottery'
  doc.layers[0].id = 'ground'
  const layerId = doc.layers[0].id
  IDS.forEach((id, row) => {
    doc.nodes[`${id}_kiln`] = createNode({ id: `${id}_kiln`, layerId, label: 'Kiln', x: 0, z: row * 220 })
    doc.nodes[`${id}_shelf`] = createNode({ id: `${id}_shelf`, layerId, label: 'Shelf', x: 420, z: row * 220 })
    doc.edges[id] = createEdge({ id, source: `${id}_kiln`, target: `${id}_shelf`, label: words, style: said[id] })
  })
  return doc
}

const connectorsOf = (flat: FlatDiagram): FlatConnector[] => flat.layers.flatMap((layer) => layer.connectors)
const labelOf = (flat: FlatDiagram, id: string): FlatLabel => connectorsOf(flat).find((connector) => connector.id === id)!.label!

/** A flat drawing as plain values, without the word of a plate that is not drawn. */
const withoutTheWord = (flat: FlatDiagram): unknown => JSON.parse(JSON.stringify(flat, (key, value: unknown) => (key === 'notDrawn' ? undefined : value)))

const labelGroups = (svg: string): Element[] => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g[data-label-for]')]
/** How many rects the group of the label of each connector holds, in the order of the file. */
const platesIn = (svg: string): Array<[string | null, number]> => labelGroups(svg).map((group) => [group.getAttribute('data-label-for'), group.querySelectorAll('rect').length])

/** An SVG without the rect that follows the opening of the group of the label of each of these connectors. */
function withoutPlates(svg: string, ids: readonly string[]): string {
  const lines = svg.split('\n')
  const opensLabel = (line: string | undefined) => line !== undefined && ids.some((id) => line.includes(`data-label-for="${id}"`))
  return lines.filter((line, at) => !(line.trimStart().startsWith('<rect') && opensLabel(lines[at - 1]))).join('\n')
}

describe('the flat drawing of a connector that says that no plate is drawn under its text', () => {
  it('says not drawn on the plate of its label and keeps the room of the plate', () => {
    const flat = buildFlatDiagram(pottery(WITH_THE_WORD))
    const plain = labelOf(flat, 'plain')
    // The label of a connector that does not say the word is the object that it was, key for key.
    expect(Object.keys(plain)).toEqual(['text', 'lines', 'x', 'y', 'align', 'valign', 'maxWidth', 'fontSize', 'wholeWords', 'lineHeight', 'bold', 'italic', 'color', 'width', 'height', 'plate'])
    expect(Object.keys(plain.plate!)).toEqual(['color', 'opacity', 'padX', 'padY', 'radius'])
    expect(plain).toEqual(labelOf(buildFlatDiagram(pottery({})), 'plain'))
    for (const id of BARE) {
      const { notDrawn, ...room } = labelOf(flat, id).plate!
      expect(notDrawn).toBe(true)
      expect(room).toEqual(plain.plate)
    }
  })

  it('lays the page, every line and every label as with nothing said', () => {
    const flat = buildFlatDiagram(pottery(WITH_THE_WORD))
    const usual = buildFlatDiagram(pottery(NOTHING_SAID))
    expect(flat.bounds).toEqual(usual.bounds)
    expect(connectorsOf(flat).map(({ points }) => points)).toEqual(connectorsOf(usual).map(({ points }) => points))
    expect(withoutTheWord(flat)).toEqual(withoutTheWord(usual))
  })
})

describe('the SVG of a connector that says that no plate is drawn under its text', () => {
  it('holds no rect in the group of its label and one in the group of a label that does not say the word', () => {
    expect(platesIn(renderSvg(pottery(WITH_THE_WORD)).svg)).toEqual([
      ['plain', 1],
      ['bare', 0],
      ['tinted', 0],
    ])
  })

  it('is to the letter the SVG of the same drawing with nothing said, without the rects of those labels: the line keeps its gap', () => {
    const usual = renderSvg(pottery(NOTHING_SAID)).svg
    expect(platesIn(usual).map(([, rects]) => rects)).toEqual([1, 1, 1])
    expect(renderSvg(pottery(WITH_THE_WORD)).svg).toBe(withoutPlates(usual, BARE))
  })

  const capital = NO_TEXT_PLATE[0].toUpperCase() + NO_TEXT_PLATE.slice(1)
  it.each([capital, NO_TEXT_PLATE.toUpperCase(), 'outline'])('is to the letter the SVG of the drawing without the word where the word is %s', (other) => {
    const colours = { textBackground: '#203a43', textColor: TEXT }
    const saysOther = pottery({ bare: { textPlate: other }, tinted: { ...colours, textPlate: other } })
    expect(renderSvg(saysOther).svg).toBe(renderSvg(pottery({ tinted: colours })).svg)
  })
})

describe('the PDF of a connector that says that no plate is drawn under its text', () => {
  /** A plate has four round corners, each a curve of the page. */
  const CURVES_OF_A_PLATE = 4

  it('draws the page of the same drawing with nothing said, less the plates of those labels', async () => {
    const usual = await drawnInPdf(pottery(NOTHING_SAID))
    const bare = await drawnInPdf(pottery(WITH_THE_WORD))
    expect(curvesIn(usual) - curvesIn(bare)).toBe(BARE.length * CURVES_OF_A_PLATE)
    expect(textsIn(bare)).toBe(textsIn(usual))
    expect(textsIn(bare)).toBeGreaterThanOrEqual(IDS.length)
  })

  it('still writes a label with a letter that its font does not hold, with no plate', async () => {
    // A letter of another script, written by its number.
    const words = `fires ${String.fromCodePoint(0x6f22)}`
    const usual = await drawnInPdf(pottery(NOTHING_SAID, words))
    const bare = await drawnInPdf(pottery(WITH_THE_WORD, words))
    expect(curvesIn(usual) - curvesIn(bare)).toBe(BARE.length * CURVES_OF_A_PLATE)
    expect(textsIn(bare)).toBe(textsIn(usual))
  })
})

/** How many times the drawing instructions of a PDF begin a text. */
const textsIn = (content: string): number => content.match(/\bBT\b/g)?.length ?? 0

const BY_HAND = 'quill'

/** The shelves on a layer of their own, above the kilns. */
function shelvesOnALayer(doc: ArchDocument, visible: boolean): void {
  const layer = createLayer('Loft', 1, 'loft')
  layer.visible = visible
  doc.layers.push(layer)
  for (const id of IDS) doc.nodes[`${id}_shelf`].layerId = layer.id
}

/** Drawings that say the word where a label is laid, cut or mixed in a way of its own: what each changes of the made drawing, how it is saved, and how many labels it writes. */
const STILL_SAVED: Array<[where: string, change: (doc: ArchDocument) => void, labels: number, options?: SvgOptions, words?: string]> = [
  ['on a see-through connector', (doc) => IDS.forEach((id) => (doc.edges[id].style.opacity = 0.4)), 3],
  [
    'on a connector with one end on the page',
    (doc) => {
      shelvesOnALayer(doc, false)
      // The label stands near the kiln, on the stretch that the page shows.
      for (const id of IDS) doc.edges[id].labelAlong = 0.2
    },
    3,
  ],
  [
    'on a connector between two layers that has no line seen from above',
    (doc) => {
      shelvesOnALayer(doc, true)
      for (const id of IDS) doc.nodes[`${id}_shelf`].position = { ...doc.nodes[`${id}_kiln`].position }
    },
    3,
  ],
  ['on a connector that means trust', (doc) => IDS.forEach((id) => (doc.edges[id].means = 'trusts')), 3],
  ['where the lines are drawn by hand', (doc) => void (doc.settings.shapeTheme = BY_HAND), 3],
  ['with a label of three lines', () => {}, 3, undefined, 'fires\nat\ndusk'],
  ['with a label of one letter', () => {}, 3, undefined, 'q'],
  ['with no label at all', () => {}, 0, undefined, ''],
  ['in a drawing saved with no background', () => {}, 3, { background: 'transparent' }],
]

const MANY = 500

/** A drawing of 500 connectors that say the word, each between two shapes of its own, so that no line waits for a lane. */
function manyKilns(): ArchDocument {
  const doc = createDocument('Many kilns')
  const layerId = doc.layers[0].id
  for (let at = 0; at < MANY; at++) {
    const place = { x: (at % 20) * 700, z: Math.floor(at / 20) * 260 }
    doc.nodes[`kiln_${at}`] = createNode({ id: `kiln_${at}`, layerId, label: 'Kiln', ...place })
    doc.nodes[`shelf_${at}`] = createNode({ id: `shelf_${at}`, layerId, label: 'Shelf', x: place.x + 420, z: place.z })
    doc.edges[`line_${at}`] = createEdge({ id: `line_${at}`, source: `kiln_${at}`, target: `shelf_${at}`, label: WORDS, style: { textPlate: NO_TEXT_PLATE } })
  }
  return doc
}

describe('a drawing that says that no plate is drawn still saves as an SVG', () => {
  it.each(STILL_SAVED)('%s', (_where, change, labels, options, words) => {
    const saved = (said: Said): string => {
      const doc = pottery(said, words)
      change(doc)
      return renderSvg(doc, options).svg
    }
    const bare = saved(WITH_THE_WORD)
    const usual = saved(NOTHING_SAID)
    expect(platesIn(usual).map(([, rects]) => rects)).toEqual(Array.from({ length: labels }, () => 1))
    expect(platesIn(bare).filter(([id]) => BARE.includes(id ?? '')).map(([, rects]) => rects)).toEqual(Array.from({ length: (labels * BARE.length) / IDS.length }, () => 0))
    expect(bare).toBe(withoutPlates(usual, BARE))
  })

  it('with the word on 500 connectors of one drawing', { timeout: 600_000 }, () => {
    const plates = platesIn(renderSvg(manyKilns()).svg)
    expect(plates).toHaveLength(MANY)
    expect(plates.filter(([, rects]) => rects > 0)).toEqual([])
  })
})

const isLabel = ({ name }: SlideObject): boolean => name.startsWith('Label: ')
/** What an object of a slide says of its own form and fill, and what it says of its text. */
const formOf = ({ xml }: SlideObject): string => /<p:spPr>[\s\S]*?<\/p:spPr>/.exec(xml)?.[0] ?? ''
const textOf = (object: SlideObject): string => /<p:txBody>[\s\S]*<\/p:txBody>/.exec(lettersOf(object))?.[0] ?? ''
const hasOwnFill = (object: SlideObject): boolean => formOf(object).includes('<a:solidFill>')

/** The text boxes of the labels of a slide, and every other object of it as it is written. */
async function onSlide(doc: ArchDocument): Promise<{ labels: SlideObject[]; others: string[] }> {
  const objects = await slideObjects(doc)
  return { labels: objects.filter(isLabel), others: objects.filter((object) => !isLabel(object)).map(lettersOf) }
}

describe('the slide of a connector that says that no plate is drawn under its text', () => {
  it('gives the text box of its label no fill of its own, and its letters keep theirs', async () => {
    const { labels } = await onSlide(pottery(WITH_THE_WORD))
    const usual = await onSlide(pottery(NOTHING_SAID))
    expect(labels.map(({ name }) => name)).toEqual(IDS.map(() => `Label: ${WORDS}`))
    expect(usual.labels.map(hasOwnFill)).toEqual([true, true, true])
    expect(labels.map(hasOwnFill)).toEqual([true, false, false])
    // The box is where it was and as large, and the letters are written as with nothing said: in their own fill.
    expect(labels.map(({ box }) => box)).toEqual(usual.labels.map(({ box }) => box))
    expect(labels.map(textOf)).toEqual(usual.labels.map(textOf))
    expect(textOf(labels[2])).toContain(`<a:solidFill><a:srgbClr val="${TEXT.slice(1).toUpperCase()}"/></a:solidFill>`)
  })

  it('writes every other object of the slide as with nothing said: the pieces of each line are as many and as long', async () => {
    const { others } = await onSlide(pottery(WITH_THE_WORD))
    expect(others.length).toBeGreaterThan(IDS.length)
    expect(others).toEqual((await onSlide(pottery(NOTHING_SAID))).others)
  })

  const capital = NO_TEXT_PLATE[0].toUpperCase() + NO_TEXT_PLATE.slice(1)
  it.each([capital, NO_TEXT_PLATE.toUpperCase(), 'outline'])('is to the letter the slide of the drawing without the word where the word is %s', async (other) => {
    const colours = { textBackground: '#203a43', textColor: TEXT }
    const saysOther = pottery({ bare: { textPlate: other }, tinted: { ...colours, textPlate: other } })
    expect((await slideObjects(saysOther)).map(lettersOf)).toEqual((await slideObjects(pottery({ tinted: colours }))).map(lettersOf))
  })
})

describe('a drawing that says that no plate is drawn still saves as slides', () => {
  // A deck is asked with no word of its page: the drawing saved with no background is a row of the SVG alone.
  it.each(STILL_SAVED.filter(([, , , options]) => !options))('%s', async (_where, change, labels, _options, words) => {
    const saved = (said: Said): Promise<{ labels: SlideObject[]; others: string[] }> => {
      const doc = pottery(said, words)
      change(doc)
      return onSlide(doc)
    }
    const bare = await saved(WITH_THE_WORD)
    const usual = await saved(NOTHING_SAID)
    expect(usual.labels.map(hasOwnFill)).toEqual(Array.from({ length: labels }, () => true))
    expect(bare.labels.map(hasOwnFill)).toEqual(Array.from({ length: labels }, (_, at) => !BARE.includes(IDS[at])))
    expect(bare.labels.map(({ box }) => box)).toEqual(usual.labels.map(({ box }) => box))
    expect(bare.others).toEqual(usual.others)
  })

  it('with the word on 500 connectors of one drawing', { timeout: 600_000 }, async () => {
    const { labels } = await onSlide(manyKilns())
    expect(labels).toHaveLength(MANY)
    expect(labels.filter(hasOwnFill)).toEqual([])
  })
})

describe('the picture of a label in a 3D model file', () => {
  /** A canvas that counts the round rectangles it is asked to fill; a letter is half as wide as its font is high. */
  function countingCanvas(): { filled: () => number; restore: () => void } {
    let filled = 0
    const pen = {
      font: '',
      fillStyle: '',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      beginPath: () => {},
      roundRect: () => {},
      fill: () => void filled++,
      fillText: () => {},
      measureText: (text: string) => ({ width: text.length * Number(/([\d.]+)px/.exec(pen.font)?.[1]) * 0.5 }),
    }
    const made = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => pen) as unknown as HTMLCanvasElement['getContext'])
    return { filled: () => filled, restore: () => made.mockRestore() }
  }

  const ROOM = { padX: 6, padY: 3, radius: 4 }
  const words: LabelSpec = { text: WORDS, fontSize: 12, bold: false, italic: false, color: TEXT, maxWidth: Infinity, align: 'center' }
  const sizeOf = (painted: ReturnType<ReturnType<typeof createLabelPainter>>) => painted && [painted.image.width, painted.image.height, painted.width, painted.height, painted.padX, painted.padY]

  it('fills one round rectangle where a plate is said and none where none is said, in a picture as wide and as high', () => {
    const canvas = countingCanvas()
    const paint = createLabelPainter()
    const plated = paint({ ...words, plate: '#203a43', plateShape: ROOM })
    const afterThePlate = canvas.filled()
    const bare = paint({ ...words, plateShape: ROOM })
    const fills = [afterThePlate, canvas.filled() - afterThePlate]
    canvas.restore()
    expect(fills).toEqual([1, 0])
    expect(plated).not.toBeNull()
    expect(sizeOf(bare)).toEqual(sizeOf(plated))
  })

  it('keeps the slim margins of a name that says neither a plate nor the room of one', () => {
    const canvas = countingCanvas()
    const paint = createLabelPainter()
    const name = paint(words)
    const roomy = paint({ ...words, plateShape: ROOM })
    canvas.restore()
    expect(canvas.filled()).toBe(0)
    // The margin of a name follows the size of its letters: 0.12 of it at each side, 0.06 above and below.
    expect(name && [name.padX, name.padY]).toEqual([words.fontSize * 0.12, words.fontSize * 0.06])
    expect(roomy && [roomy.padX, roomy.padY]).toEqual([ROOM.padX, ROOM.padY])
  })
})

describe('the examples, none of which says that no plate is drawn', () => {
  it('keep a plate that is drawn under every label of a connector', { timeout: 600_000 }, () => {
    let sayTheWord = 0
    let labels = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      for (const drawn of [doc, ...Object.keys(subDiagramsOf(doc)).map((inner) => diagramAsDocument(doc, inner) as ArchDocument)]) {
        sayTheWord += Object.values(drawn.edges).filter((edge) => edge.style.textPlate !== undefined).length
        for (const { label } of connectorsOf(buildFlatDiagram(drawn))) {
          if (!label) continue
          labels++
          expect(label.plate && !('notDrawn' in label.plate)).toBe(true)
        }
      }
    }
    expect(sayTheWord).toBe(0)
    expect(labels).toBeGreaterThan(0)
  })
})
