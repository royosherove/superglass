import { afterEach, describe, expect, it, vi } from 'vitest'
import { codeInksOn, INK_RUNS_MOST, labelInks, shellInksOn } from '../look/labelInks'
import { MONO_ADVANCE } from '../look/mono'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../model/types'
import { displayText } from '../scene/nodes/labelText'
import { buildModel, createLabelPainter, writeGlb } from './glb'
import type { LabelPainter, LabelSpec } from './glb'
import { PaintedSquare, readGlb, withCanvas, withFileReader } from './testing/glbFile'

/**
 * A 3D model file paints the words of a shape in the inks that the stage draws them in: the model asks the one
 * place for them (src/look/labelInks.ts) with the words as they are drawn, the colour of the text and the
 * colour that the words lie on, and its painter writes a line a stretch at a time. A label that wears no inks
 * is asked for and painted as it was.
 */

const COLUMN = String.fromCodePoint(0xa0)
const TAB = String.fromCodePoint(9)
/** A character that the monospace font does not draw. */
const NOT_IN_THE_FONT = String.fromCodePoint(0x6876)

const PALE = '#eef1f5'
const DARK = '#1d1f24'

/** Lines of a cooper: a comment, a quoted text and a number. */
const CASK = '// one cask of the cellar\nwood = "oak"\nhoops = 6'
/** A cooper at a shell: two commands and their answers. */
const CELLAR = '$ count casks\n14 full\n$ tap 3\nopened'

type Look = Partial<NodeItem['style']>
const CODE: Look = { inks: 'code' }
const SHELL: Look = { inks: 'shell', prompt: '$' }

interface Drawn {
  kind: ShapeKind
  label: string
  style?: Look
  labelAs?: NodeItem['labelAs']
}

/** A drawing of these shapes, side by side, on a canvas of this colour. */
function drawing(shapes: Drawn[], canvas = PALE): ArchDocument {
  const doc = createDocument('Cooperage')
  doc.settings.background = canvas
  shapes.forEach(({ labelAs, ...shape }, index) => {
    const id = `cask${index}`
    doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[0].id, x: index * 600, ...shape }), ...(labelAs ? { labelAs } : null) }
  })
  return doc
}

/** The specs that a model asks its painter for, in the order of the asking. */
function asked(doc: ArchDocument): LabelSpec[] {
  const specs: LabelSpec[] = []
  buildModel(doc, {}, (spec) => (specs.push(spec), null)).dispose()
  return specs
}

const PLACES: Array<{ place: string; kind: ShapeKind; style: Look; onCanvas: boolean }> = [
  { place: 'the face', kind: 'box', style: {}, onCanvas: false },
  { place: 'the caption below', kind: 'person', style: {}, onCanvas: true },
  { place: 'the title of a zone in its corner', kind: 'zone', style: {}, onCanvas: true },
  { place: 'the tag that stands above', kind: 'box', style: { labelMode: 'billboard' }, onCanvas: false },
]

const WORDS = [
  { word: 'code', label: CASK, style: CODE },
  { word: 'shell', label: CELLAR, style: SHELL },
]

const FONTS: Array<{ font: string; style: Look }> = [
  { font: 'the monospace font', style: { font: 'mono' } },
  { font: 'the usual font', style: {} },
]

const GROUNDS = [
  { tone: 'a pale fill on a dark canvas', fill: PALE, canvas: DARK },
  { tone: 'a dark fill on a pale canvas', fill: DARK, canvas: PALE },
]

const EVERY_ASKING = PLACES.flatMap((place) => WORDS.flatMap((word) => FONTS.flatMap((font) => GROUNDS.map((ground) => ({ ...place, word, font, ground })))))

describe('the inks of the words of a shape, as a 3D model asks its painter for them', () => {
  it.each(EVERY_ASKING)('are the runs of the one place, on the ground of $place: $word.word, $font.font, $ground.tone', ({ kind, style, onCanvas, word, font, ground }) => {
    const look = { ...style, ...word.style, ...font.style, fill: ground.fill }
    const specs = asked(drawing([{ kind, label: word.label, style: look }], ground.canvas))
    expect(specs).toHaveLength(1)
    const [spec] = specs
    const words = displayText(word.label, look.font)
    const runs = labelInks(words, look, spec.color, onCanvas ? ground.canvas : ground.fill)
    expect(runs?.length).toBeGreaterThan(2)
    expect(spec.inks).toEqual({ words, runs })
  })

  const TODAY: Drawn = { kind: 'box', label: CASK, style: { font: 'mono' } }
  const ONE_INK: Array<{ what: string; shape: Drawn }> = [
    { what: 'the word none', shape: { ...TODAY, style: { font: 'mono', inks: 'none' } } },
    { what: 'a word that this build does not draw', shape: { ...TODAY, style: { font: 'mono', inks: 'tannin' } } },
    { what: 'a tab', shape: { ...TODAY, label: `hoops${TAB}= 6 // six`, style: { font: 'mono', ...CODE } } },
    { what: 'a letter that the font lacks', shape: { ...TODAY, label: `wood = "${NOT_IN_THE_FONT}" // 6`, style: { font: 'mono', ...CODE } } },
    { what: 'a small document', shape: { kind: 'note', label: CASK, labelAs: 'markdown', style: CODE } },
    { what: '201 pairs of a number and a word', shape: { ...TODAY, label: Array.from({ length: 201 }, (_, stave) => `${stave} staves`).join('\n'), style: { font: 'mono', ...CODE } } },
  ]

  it('are not said by a shape that says no word: the spec holds the keys that it held', () => {
    const [spec] = asked(drawing([TODAY]))
    expect(Object.keys(spec)).toMatchInlineSnapshot(`
      [
        "text",
        "bold",
        "italic",
        "color",
        "font",
        "fontSize",
        "maxWidth",
        "align",
      ]
    `)
  })

  it.each(ONE_INK)('are not said with $what: the spec is the spec of the same shape without the word', ({ shape }) => {
    const { inks: _word, ...look } = shape.style ?? {}
    const [without] = asked(drawing([{ ...shape, style: look }]))
    const specs = asked(drawing([shape]))
    expect(specs).toHaveLength(1)
    expect(specs[0]).toStrictEqual(without)
    expect(specs[0]).not.toHaveProperty('inks')
  })
})

interface Written {
  line: string
  x: number
  y: number
  colour: string
  align: string
  font: string
}

const pixelsOf = (font: string): number => Number(/([\d.]+)px/.exec(font)?.[1])

/** Gives the painter a page whose every canvas draws with this pen. */
function onEveryCanvas(pen: object): void {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) })
}

/**
 * A canvas that records what it writes and every colour that it is handed. It has no font of its own: it
 * answers that a character is `share` of the font size wide, which the monospace font is not.
 */
function recordingCanvas(share: number): { written: Written[]; colours: string[]; restore: () => void } {
  const written: Written[] = []
  const colours: string[] = []
  let colour = ''
  const pen = {
    font: '',
    get fillStyle() {
      return colour
    },
    set fillStyle(handed: string) {
      colour = handed
      colours.push(handed)
    },
    textAlign: 'start',
    textBaseline: 'alphabetic',
    beginPath: () => {},
    roundRect: () => {},
    fill: () => {},
    fillText: (line: string, x: number, y: number) => void written.push({ line, x, y, colour, align: pen.textAlign, font: pen.font }),
    measureText: (text: string) => ({ width: Array.from(text).length * pixelsOf(pen.font) * share }),
  }
  onEveryCanvas(pen)
  return { written, colours, restore: () => vi.unstubAllGlobals() }
}

/** A canvas that tells every call and every value that it is handed, in their order. */
function tellingCanvas(): { told: string[]; restore: () => void } {
  const told: string[] = []
  const held: Record<string, unknown> = { font: '' }
  const pen = new Proxy(held, {
    set(_, key, value) {
      held[String(key)] = value
      told.push(`${String(key)} = ${String(value)}`)
      return true
    },
    get(_, key) {
      if (key === 'measureText') return (text: string) => ({ width: Array.from(text).length * pixelsOf(String(held.font)) * 0.5 })
      if (key in held) return held[String(key)]
      return (...handed: unknown[]) => void told.push(`${String(key)}(${handed.map((value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : JSON.stringify(value))).join(', ')})`)
    },
  })
  onEveryCanvas(pen)
  return { told, restore: () => vi.unstubAllGlobals() }
}

describe('the painter of a 3D model, for words that wear inks', () => {
  const SIZE = 10

  /** Paints with a canvas that answers `share` and says what was written and how large the picture is. */
  function painted(spec: LabelSpec, share = 0.5) {
    const canvas = recordingCanvas(share)
    const label = createLabelPainter()(spec)
    canvas.restore()
    if (!label) throw new Error('nothing was painted')
    const pixels = pixelsOf(canvas.written[0].font)
    return { label, written: canvas.written, colours: canvas.colours, pixels, perUnit: pixels / spec.fontSize, side: [label.image.width, label.image.height] }
  }

  /** The spec that a model asks for one shape on a pale fill, with all the room that its words take. */
  function specOf(label: string, style: Look, more: Partial<LabelSpec> = {}): LabelSpec {
    const [spec] = asked(drawing([{ kind: 'box', label, style: { ...style, fill: PALE } }]))
    return { ...spec, fontSize: SIZE, maxWidth: Infinity, ...more }
  }

  /** The written lines in their order from the top, each with its pieces from the left. */
  function linesOf(written: Written[]): Written[][] {
    const lines = new Map<number, Written[]>()
    for (const piece of written) lines.set(piece.y, [...(lines.get(piece.y) ?? []), piece])
    return [...lines.values()]
  }

  /** Each piece with its colour and how many characters of its line stand before it, by a character of `unit` pixels and a line that begins at `leftOf` it. */
  function pieces(written: Written[], unit: number, leftOf: (line: string) => number): Array<[string, string, number]> {
    return linesOf(written).flatMap((line) => {
      const left = leftOf(line.map((piece) => piece.line).join(''))
      return line.map((piece): [string, string, number] => [piece.line, piece.colour, Math.round(((piece.x - left) / unit) * 1e6) / 1e6])
    })
  }

  afterEach(() => vi.unstubAllGlobals())

  it('writes a label without inks by the calls that it made, to the call and in their order', () => {
    const canvas = tellingCanvas()
    const painter = createLabelPainter()
    painter({ text: 'Staves and hoops for the cellar', fontSize: SIZE, bold: true, italic: true, color: '#20303a', maxWidth: 90, align: 'center', plate: PALE, plateEdge: { color: '#56616f', width: 1 } })
    painter({ text: `oak${COLUMN}${COLUMN}12\nash${COLUMN}${COLUMN}${COLUMN}3`, fontSize: SIZE, bold: false, italic: false, color: '#20303a', maxWidth: Infinity, align: 'left', font: 'mono' })
    canvas.restore()
    expect(canvas.told).toMatchInlineSnapshot(`
      [
        "font = italic 700 40px "Superglass Label", "Arial Narrow", Arial, sans-serif",
        "fillStyle = #56616f",
        "beginPath()",
        "roundRect(0, 0, 368, 117, 20.8)",
        "fill()",
        "fillStyle = #eef1f5",
        "beginPath()",
        "roundRect(4, 4, 360, 109, 16.8)",
        "fill()",
        "font = italic 700 40px "Superglass Label", "Arial Narrow", Arial, sans-serif",
        "fillStyle = #20303a",
        "textAlign = center",
        "textBaseline = alphabetic",
        "fillText("Staves and hoops", 184, 48.4)",
        "fillText("for the cellar", 184, 96.4)",
        "font = 400 40px 'DejaVu Sans Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
        "font = 400 40px 'DejaVu Sans Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
        "fillStyle = #20303a",
        "textAlign = left",
        "textBaseline = alphabetic",
        "fillText("oak  12", 4.8, 40.4)",
        "fillText("ash   3", 4.8, 88.4)",
      ]
    `)
  })

  it.each([0.3, 0.5, 0.9])('writes each stretch of code in its colour where the letters before it end, by the advance of the monospace font: a canvas that answers %f', (share) => {
    const spec = specOf(CASK, { ...CODE, font: 'mono' })
    const inks = codeInksOn(PALE, spec.color)
    const { written, pixels, label, perUnit } = painted(spec, share)
    expect(pieces(written, MONO_ADVANCE * pixels, () => label.padX * perUnit)).toEqual([
      ['// one cask of the cellar', inks.comment, 0],
      ['wood = ', spec.color, 0],
      ['"oak"', inks.quoted, 7],
      ['hoops = ', spec.color, 0],
      ['6', inks.number, 8],
    ])
    expect(new Set([spec.color, inks.comment, inks.quoted, inks.number]).size).toBe(4)
  })

  it('writes the commands and the answers of a shell in their inks, the sign in its own', () => {
    const spec = specOf(CELLAR, { ...SHELL, font: 'mono' })
    const inks = shellInksOn(PALE, spec.color)
    const { written, pixels, label, perUnit } = painted(spec)
    expect(pieces(written, MONO_ADVANCE * pixels, () => label.padX * perUnit)).toEqual([
      ['$ ', inks.accent, 0],
      ['count casks', spec.color, 2],
      ['14 full', inks.soft, 0],
      ['$ ', inks.accent, 0],
      ['tap 3', spec.color, 2],
      ['opened', inks.soft, 0],
    ])
  })

  it('writes each stretch in the usual font where the canvas says that the letters before it end, from where the centred line begins', () => {
    const spec = specOf(CASK, CODE)
    const inks = codeInksOn(PALE, spec.color)
    const share = 0.4
    const { written, pixels, side } = painted(spec, share)
    const unit = share * pixels
    expect(pieces(written, unit, (line) => side[0] / 2 - (Array.from(line).length * unit) / 2)).toEqual([
      ['// one cask of the cellar', inks.comment, 0],
      ['wood = ', spec.color, 0],
      ['"oak"', inks.quoted, 7],
      ['hoops = ', spec.color, 0],
      ['6', inks.number, 8],
    ])
    expect(written.every((piece) => piece.align === 'left')).toBe(true)
  })

  it('keeps the ink of a line on every piece that its room breaks it into', () => {
    const comment = '// the staves are shaved by hand before the hoops go on'
    const spec = specOf(`${comment}\nhoops = 6`, { ...CODE, font: 'mono' }, { maxWidth: 14 * MONO_ADVANCE * SIZE + 0.01 })
    const inks = codeInksOn(PALE, spec.color)
    const lines = linesOf(painted(spec).written)
    const ofTheComment = lines.slice(0, -1)
    expect(ofTheComment.length).toBeGreaterThan(2)
    expect(ofTheComment.every((line) => line.length === 1 && line[0].colour === inks.comment)).toBe(true)
    expect(ofTheComment.map((line) => line[0].line).join(' ')).toBe(comment)
    expect(lines.at(-1)?.map((piece) => piece.colour)).toEqual([spec.color, inks.number])
  })

  it.each(FONTS)('gives the picture the sides, the margins and the height of the same words in one ink: $font', ({ style }) => {
    const spec = specOf(`${CASK}\n// the staves are shaved by hand before the hoops go on`, { ...CODE, ...style }, { maxWidth: 120 })
    const { inks: _inks, ...oneInk } = spec
    expect(spec.inks).toBeDefined()
    const inked = painted(spec)
    const plain = painted(oneInk)
    expect(inked.side).toEqual(plain.side)
    expect(inked.label).toEqual({ ...plain.label, image: inked.label.image })
    expect(linesOf(inked.written).map((line) => line.map((piece) => piece.line).join(''))).toEqual(plain.written.map((piece) => piece.line))
    expect(inked.written.length).toBeGreaterThan(plain.written.length)
  })

  it('writes letters by no more calls than the lines and the runs together, at the most runs that a label may wear', () => {
    const label = Array.from({ length: INK_RUNS_MOST / 2 }, (_, stave) => `${stave} staves`).join('\n')
    const spec = specOf(label, { ...CODE, font: 'mono' })
    expect(spec.inks?.runs).toHaveLength(INK_RUNS_MOST)
    const { written } = painted(spec)
    const lines = linesOf(written).length
    expect(lines).toBe(INK_RUNS_MOST / 2)
    expect(written.length).toBeGreaterThan(lines)
    expect(written.length).toBeLessThanOrEqual(lines + INK_RUNS_MOST)
  })

  it.each(WORDS)('hands the canvas no colour but the colour of the text and the inks of the one place: $word', ({ label, style }) => {
    const spec = specOf(label, { ...style, font: 'mono' })
    const allowed = new Set<string>([spec.color, ...Object.values(codeInksOn(PALE, spec.color)), ...Object.values(shellInksOn(PALE, spec.color))])
    const { colours } = painted(spec)
    expect(colours.length).toBeGreaterThan(2)
    expect(colours.filter((colour) => !allowed.has(colour))).toEqual([])
  })

  const LONGEST_SIDE = 2048

  it('writes a label of 10,000 letters whole, within the longest side of a picture', () => {
    const label = Array.from({ length: 1250 }, (_, stave) => `stave ${String(stave).padStart(4, '0')}`).join('\n')
    expect(label.replaceAll('\n', '')).toHaveLength(12500)
    const spec = specOf(label, { ...CODE, font: 'mono' })
    const { written, side } = painted(spec)
    expect(Math.max(...side)).toBeLessThanOrEqual(LONGEST_SIDE)
    expect(linesOf(written).map((line) => line.map((piece) => piece.line).join('')).join('\n')).toBe(label)
  })

  it('writes a label that its room breaks into a hundred lines whole, within the longest side of a picture', () => {
    const label = `// ${'hoop'.repeat(100)} 6`
    const spec = specOf(label, { ...CODE, font: 'mono' }, { maxWidth: 4 * MONO_ADVANCE * SIZE + 0.01 })
    const { written, side } = painted(spec)
    const lines = linesOf(written)
    expect(lines.length).toBeGreaterThanOrEqual(100)
    expect(Math.max(...side)).toBeLessThanOrEqual(LONGEST_SIDE)
    expect(lines.map((line) => line.map((piece) => piece.line).join('')).join('')).toBe(label.replaceAll(' ', ''))
  })
})

describe('the pictures of labels that a 3D model shares', () => {
  const block = (label: string, style: Look = {}): Drawn => ({ kind: 'box', label, style: { font: 'mono', fill: PALE, ...style } })

  it('are one for the same words in the same inks on the same ground', () => {
    expect(asked(drawing([block(CASK, CODE), block(CASK, CODE)]))).toHaveLength(1)
  })

  it('are two for the same words with and without the word', () => {
    expect(asked(drawing([block(CASK, CODE), block(CASK)]))).toHaveLength(2)
  })

  it('are two for the same words in one colour of the text on a pale and on a dark fill', () => {
    const grey: Look = { ...CODE, textColor: '#8a8f98' }
    const specs = asked(drawing([block(CASK, grey), block(CASK, { ...grey, fill: DARK })]))
    expect(specs).toHaveLength(2)
    const [pale, dark] = specs
    expect({ ...pale, inks: null }).toEqual({ ...dark, inks: null })
  })

  it('are 300 for 300 Code blocks of other words', { timeout: 240_000 }, () => {
    const blocks = Array.from({ length: 300 }, (_, cask) => block(`// cask ${cask}\nhoops = ${cask}`, CODE))
    expect(asked(drawing(blocks))).toHaveLength(300)
  })
})

describe('the inks in the written file', () => {
  withFileReader()

  /** A painter that hands a square for every spec. */
  const square: LabelPainter = () => ({ image: new PaintedSquare() as unknown as HTMLCanvasElement, width: 40, height: 12, padX: 1, padY: 1, textHeight: 10 })

  const fileOf = async (doc: ArchDocument) => {
    const blob = await withCanvas(() => writeGlb(buildModel(doc, { base: false, sheets: false }, square)))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return { bytes, ...readGlb(bytes) }
  }

  it('leave a drawing of labelled shapes that says none the file that it was: the same length and the same sum', async () => {
    const { bytes } = await fileOf(
      drawing([
        { kind: 'box', label: 'Cooperage' },
        { kind: 'person', label: 'Cooper' },
        { kind: 'zone', label: 'Cellar' },
        { kind: 'box', label: 'Cask', style: { labelMode: 'billboard' } },
        { kind: 'note', label: CASK, style: { font: 'mono' } },
        { kind: 'text', label: CELLAR, style: { font: 'mono', prompt: '$' } },
      ]),
    )
    expect({ length: bytes.length, sum: bytes.reduce((sum, byte) => sum + byte, 0) }).toMatchInlineSnapshot(`
      {
        "length": 57524,
        "sum": 4351457,
      }
    `)
  })

  it('hold one picture more for two notes of the same words where one of them says the word', async () => {
    const note = (style: Look): Drawn => ({ kind: 'note', label: CASK, style: { font: 'mono', ...style } })
    const without = await fileOf(drawing([note({}), note({})]))
    const withTheWord = await fileOf(drawing([note({}), note(CODE)]))
    expect(without.json.images).toHaveLength(1)
    expect(withTheWord.json.images).toHaveLength(2)
  })
})
