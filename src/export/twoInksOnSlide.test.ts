// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { shellInksOn } from '../look/labelInks'
import { resolveTextColor } from '../model/colors'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildFlatDiagram } from './flat/build'
import { addLabelText, hex } from './flat/pptxSlide'
import type { Slide } from './flat/pptxSlide'
import type { FlatLabel } from './flat/types'
import { buildPptx, loadPptxGen } from './pptx'
import { lettersOf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'

/*
 * A label that the stage draws in two inks, on a slide: a run of text a stretch, each with its colour, whichever
 * object carries the words; and where the stage draws one ink, the slide as without the word.
 */

type Style = Partial<NodeItem['style']>

/** A drawing of one shape, "term", a note unless `more` says another kind, with these words and this style. */
function drawing(label: string, style: Style, more: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Inks')
  const term = createNode({ id: 'term', layerId: doc.layers[0].id, kind: more.kind ?? 'note', label, size: { width: 400, depth: 240 }, style: { fill: '#1d1f24', ...style } })
  doc.nodes.term = { ...term, ...more }
  return doc
}

/** The three colours of the words of the shape as a slide says them: of its text, and the two inks on its ground, its fill unless another is said. */
function inksOf(doc: ArchDocument, ground = doc.nodes.term.style.fill) {
  const text = resolveTextColor(doc.nodes.term, doc.settings.background)
  const { soft, accent } = shellInksOn(ground, text)
  return { text: hex(text), soft: hex(soft), accent: hex(accent) }
}

/** The one object that carries words under the title of the slide. */
async function wordedObject(doc: ArchDocument): Promise<SlideObject> {
  const worded = (await slideObjects(doc)).filter(({ name, xml }) => name !== 'Title' && xml.includes('<a:t>'))
  expect(worded).toHaveLength(1)
  return worded[0]
}

/** The paragraphs of that object: of each run its colour and its words as written. */
async function paragraphsOf(doc: ArchDocument): Promise<[colour: string, words: string][][]> {
  return Array.from((await wordedObject(doc)).xml.matchAll(/<a:p>(.*?)<\/a:p>/gs), ([, paragraph]) =>
    Array.from(paragraph.matchAll(/<a:r><a:rPr [^>]*>(.*?)<\/a:rPr><a:t>(.*?)<\/a:t><\/a:r>/gs), ([, said, words]): [string, string] => [/<a:srgbClr val="([^"]*)"/.exec(said)?.[1] ?? '', words]),
  )
}

const SHELL = '$ ls\nrye oats\n$ pwd'
const SAID: Style = { inks: 'shell', prompt: '$' }

/** The objects that carry the words of a shape on a slide: each with its style, what else the shape says, and whether its inks are of the canvas. */
const CARRIERS: [string, Style, Partial<NodeItem>, canvas: boolean][] = [
  ['a note, whose first part carries them', SAID, {}, false],
  ['a note in the monospace font', { ...SAID, font: 'mono' }, {}, false],
  ['a box', SAID, { kind: 'box' }, false],
  ['a box whose corners are cut', { ...SAID, corner: 'cut', radius: 24 }, { kind: 'box' }, false],
  ['a turned note, in a text box of its own', SAID, { rotation: 30 }, false],
  ['free text, in the inks of the canvas', SAID, { kind: 'text' }, true],
  ['turned free text', SAID, { kind: 'text', rotation: 30 }, true],
]

describe('a slide of a label that says the inks of a shell', () => {
  it.each(CARRIERS)('writes a run a stretch, each with its colour, a line a paragraph: on %s', async (_case, style, more, canvas) => {
    const doc = drawing(SHELL, style, more)
    // Free text lies on the canvas: a pale one here, where the fill that the shape says is dark.
    if (canvas) doc.settings.background = '#ffffff'
    const { text, soft, accent } = inksOf(doc, canvas ? doc.settings.background : undefined)
    expect(await paragraphsOf(doc)).toEqual([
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

  it('hands PowerPoint a long line as one run: however it wraps the line, every piece is of that run', async () => {
    const answer = 'the answer runs on and on '.repeat(6).trim()
    const doc = drawing(`$ make\n${answer}`, SAID)
    expect(buildFlatDiagram(doc).layers[0].shapes[0].label?.lines.length).toBeGreaterThan(3)
    expect((await paragraphsOf(doc))[1]).toEqual([[inksOf(doc).soft, answer]])
  })

  it('keeps the ink of a long line on every line of a text box, whose lines are fixed', async () => {
    const doc = drawing(`$ make\n${'the answer runs on and on '.repeat(6).trim()}`, SAID, { rotation: 30 })
    const lines = buildFlatDiagram(doc).layers[0].shapes[0].label?.lines ?? []
    expect(lines.length).toBeGreaterThan(3)
    const { soft } = inksOf(doc)
    expect((await paragraphsOf(doc)).slice(1)).toEqual(lines.slice(1).map((line) => [[soft, line]]))
  })

  it('writes a line in the colour of the text as one run in that colour, and an empty line as a paragraph of its own', async () => {
    const doc = drawing('make\n\nall made', { inks: 'shell' })
    const { text, soft } = inksOf(doc)
    expect(await paragraphsOf(doc)).toEqual([[[text, 'make']], [], [[soft, 'all made']]])
  })

  it('keeps the link of a shape with a diagram inside on the object: no run is a link of its own or underlined', async () => {
    const doc = drawing(SHELL, SAID)
    const inner = newSubDiagram('Inside the note', 'g_inside')
    inner.nodes.n_inner = createNode({ id: 'n_inner', layerId: inner.layers[0].id, label: 'Inner' })
    doc.diagrams = { [inner.id]: inner }
    doc.nodes.term = { ...doc.nodes.term, explodesTo: inner.id }
    const { xml } = await wordedObject(doc)
    expect(xml).toContain('<a:hlinkClick ')
    const runs = xml.match(/<a:rPr [^>]*>.*?<\/a:rPr>/gs) ?? []
    expect(runs).toHaveLength(5)
    for (const run of runs) expect(run).not.toMatch(/hlinkClick| u="/)
  })

  it('writes every word of a stretch as a safe word: the marks of mark-up as their names', async () => {
    const less = String.fromCodePoint(60)
    const marks = String.fromCodePoint(38, 60, 47, 97, 58, 116, 62, 34, 39)
    const doc = drawing(`${less} ls\n${marks}`, { inks: 'shell', prompt: less })
    const { text, soft, accent } = inksOf(doc)
    expect(await paragraphsOf(doc)).toEqual([
      [
        [accent, '&lt; '],
        [text, 'ls'],
      ],
      [[soft, '&amp;&lt;/a:t&gt;&quot;&apos;']],
    ])
  })
})

/** The XML of every slide of a deck. */
async function slidesIn(deck: ArrayBuffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(deck)
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  return Promise.all(slides.map((name) => zip.files[name].async('string')))
}

/** The XML of every slide of the deck of a drawing. */
const slidesOf = async (doc: ArchDocument): Promise<string[]> => slidesIn(await (await buildPptx(doc)).arrayBuffer())

const RUN = /<a:(r|fld)\b[^>]*>.*?<\/a:\1>/gs
const PROPERTIES = /<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>.*?<\/a:pPr>/gs
/** The properties of a paragraph twice with no run between them, or behind a run with no run after them. */
const PROPERTIES_WITHOUT_A_RUN = /\{P\}\{P\}|\{R\}\{P\}(?!\{R\})/
const EMPTY_TEXT = /<a:t><\/a:t>|<a:t\/>/

/**
 * How many paragraphs and runs these slides hold, and the paragraphs among them that no slide may hold: one
 * that says its properties with no run to follow them where it has runs, and one with a run of no text.
 */
function paragraphsIn(slides: string[]): { paragraphs: number; runs: number; unsound: string[] } {
  const all = slides.flatMap((slide) => slide.match(/<a:p>.*?<\/a:p>/gs) ?? [])
  const unsound = all.filter((paragraph) => EMPTY_TEXT.test(paragraph) || PROPERTIES_WITHOUT_A_RUN.test(paragraph.replace(RUN, '{R}').replace(PROPERTIES, '{P}')))
  return { paragraphs: all.length, runs: all.reduce((sum, paragraph) => sum + (paragraph.match(RUN)?.length ?? 0), 0), unsound }
}

type Inks = ReturnType<typeof inksOf>
type Paragraphs = [colour: string, words: string][][]

/** Labels with a line or a stretch that ends where no letter stands, each with the paragraphs of its slide. */
const NO_LETTER: [string, string, (inks: Inks) => Paragraphs][] = [
  [
    'a blank line: a paragraph with no run',
    '$ ls\n\nrye',
    ({ text, soft, accent }) => [
      [
        [accent, '$ '],
        [text, 'ls'],
      ],
      [],
      [[soft, 'rye']],
    ],
  ],
  [
    'a line of blanks alone: a paragraph with no run',
    '$ ls\n   \nrye',
    ({ text, soft, accent }) => [
      [
        [accent, '$ '],
        [text, 'ls'],
      ],
      [],
      [[soft, 'rye']],
    ],
  ],
  ['a sign alone on its line: one run, the sign', '$\nrye', ({ soft, accent }) => [[[accent, '$']], [[soft, 'rye']]]],
  [
    'a stretch that ends at the end of the label: the last run of the last paragraph',
    '$ ls\nrye\n$',
    ({ text, soft, accent }) => [
      [
        [accent, '$ '],
        [text, 'ls'],
      ],
      [[soft, 'rye']],
      [[accent, '$']],
    ],
  ],
]

describe('a slide of inks holds no run without a letter', () => {
  /** The paragraphs of the worded object that hold no run, to the letter. */
  const withoutRuns = async (doc: ArchDocument): Promise<string[]> => ((await wordedObject(doc)).xml.match(/<a:p>.*?<\/a:p>/gs) ?? []).filter((paragraph) => !paragraph.includes('<a:r>'))

  it.each(NO_LETTER)('%s', async (_case, label, paragraphs) => {
    const doc = drawing(label, SAID)
    expect(await paragraphsOf(doc)).toEqual(paragraphs(inksOf(doc)))
    const without = structuredClone(doc)
    delete without.nodes.term.style.inks
    expect(await withoutRuns(doc)).toEqual(await withoutRuns(without))
  })

  it('leaves out a stretch of which a slide carries no letter, and hands a line of such stretches alone as a line with no letters', () => {
    const lost = String.fromCodePoint(0xffff)
    const words = `$ ${lost}\n${lost}\nrye${lost}`
    const label: Pick<FlatLabel, 'color' | 'inks'> = {
      color: '#ffffff',
      inks: {
        words,
        runs: [
          { start: 0, colour: '#00aa00' },
          { start: 2, colour: '#ffffff' },
          { start: 4, colour: '#999999' },
          { start: 9, colour: '#00aa00' },
        ],
      },
    }
    const handed: unknown[] = []
    const slide = { addText: (text: unknown) => handed.push(text) } as unknown as Slide
    addLabelText(slide, label as FlatLabel, words, {}, null)
    expect(handed).toEqual([
      [
        { text: '$ ', options: { color: '00AA00', breakLine: true } },
        { text: '', options: { color: 'FFFFFF', breakLine: true } },
        { text: 'rye', options: { color: '999999' } },
      ],
    ])
  })

  it('names the paragraph that the library writes for a run without text among others, and none where a line is that run alone', async () => {
    const unsound = async (texts: string[]): Promise<string[]> => {
      const deck = new (await loadPptxGen())()
      deck.addSlide().addText(
        texts.map((text) => ({ text, options: { color: '112233' } })),
        { x: 1, y: 1, w: 4, h: 1 },
      )
      return paragraphsIn(await slidesIn((await deck.write({ outputType: 'arraybuffer' })) as ArrayBuffer)).unsound
    }
    expect(await unsound(['one', '', 'two'])).toHaveLength(1)
    expect(await unsound(['one', 'two', ''])).toHaveLength(1)
    expect(await unsound(['one', 'two'])).toEqual([])
    expect(await unsound([''])).toEqual([])
  })

  it('on every carrier of every label of these rows: no paragraph says its properties without a run to follow them, and no run is empty', async () => {
    const labels = [SHELL, ...NO_LETTER.map(([, label]) => label), '$ \nrye', '$ ls\n', '$ ls\r\n\r\nrye', `$ make\n${'the answer runs on and on '.repeat(6).trim()}`]
    const counted = { decks: 0, slides: 0, paragraphs: 0, runs: 0 }
    for (const label of labels)
      for (const [, style, more] of CARRIERS) {
        const slides = await slidesOf(drawing(label, style, more))
        const { paragraphs, runs, unsound } = paragraphsIn(slides)
        expect(unsound).toEqual([])
        counted.decks++
        counted.slides += slides.length
        counted.paragraphs += paragraphs
        counted.runs += runs
      }
    expect(counted).toEqual({ decks: 63, slides: 126, paragraphs: 348, runs: 383 })
  })

  it('on every example of the app with two notes of inks laid into it: the same', { timeout: 300_000 }, async () => {
    const counted = { decks: 0, slides: 0, paragraphs: 0, runs: 0 }
    for (const { id } of SAMPLES) {
      const doc = structuredClone(loadSample(id)) as ArchDocument
      const layerId = doc.layers[0].id
      doc.nodes.inked_note = createNode({ id: 'inked_note', layerId, kind: 'note', label: '$ ls\n\nrye oats\n$', style: SAID })
      doc.nodes.inked_text = createNode({ id: 'inked_text', layerId, kind: 'text', label: '$\n   \n$ pwd', style: { ...SAID, font: 'mono' } })
      await officialArtReady(doc)
      const slides = await slidesOf(doc)
      const { paragraphs, runs, unsound } = paragraphsIn(slides)
      expect(slides.join('')).toContain('<a:t>rye oats</a:t>')
      expect(slides.join('')).toContain('<a:t>pwd</a:t>')
      expect(unsound).toEqual([])
      counted.decks++
      counted.slides += slides.length
      counted.paragraphs += paragraphs
      counted.runs += runs
    }
    expect(counted.decks).toBe(SAMPLES.length)
    expect(counted.slides).toBeGreaterThan(counted.decks)
    expect(counted.runs).toBeGreaterThan(counted.decks * 7)
  })
})

describe('a slide draws one ink where the stage draws one ink', () => {
  /** The objects of the slide of the note with these words and this style, and of the same note without the word of the inks. */
  const pair = async (label: string, style: Style, more: Partial<NodeItem> = {}): Promise<[string[], string[]]> => {
    const withWord = drawing(label, { inks: 'shell', ...style }, more)
    const without = structuredClone(withWord)
    delete without.nodes.term.style.inks
    return [(await slideObjects(withWord)).map(lettersOf), (await slideObjects(without)).map(lettersOf)]
  }

  it.each<[string, string, Style, Partial<NodeItem>]>([
    ['a word of the inks that this build does not draw', SHELL, { prompt: '$', inks: 'by-kind' }, {}],
    ['a label of more than 400 stretches', Array.from({ length: 201 }, () => '$ go').join('\n'), { prompt: '$', font: 'mono' }, {}],
    ['a tab in the monospace font', `$ ls\n\tone`, { prompt: '$', font: 'mono' }, {}],
    ['letters that the font does not draw itself', `$ ls\n${String.fromCodePoint(0x5e9, 0x5dc, 0x5d5, 0x5dd)}`, { prompt: '$' }, {}],
    ['a note that is a small document', `$ ls\n\n- rye\n- oats`, { prompt: '$' }, { labelAs: 'markdown' }],
    ['a first line alone, with no sign said', 'one line', {}, {}],
  ])('%s: the same objects as without the word', async (_case, label, style, more) => {
    const [withWord, without] = await pair(label, style, more)
    expect(withWord.length).toBeGreaterThan(0)
    expect(withWord).toEqual(without)
  })
})
