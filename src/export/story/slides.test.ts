import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFactory, readRun, simulate } from '../../factory/engine'
import { ticketToPr, toldTicketSteps } from '../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { buildStoryboard } from '../../factory/story'
import type { Storyboard, StoryFrame } from '../../factory/story'
import type { StoryPicture } from '../../factory/story/storyboard'
import { TONE_COLORS } from '../../model/factory'
import { fontsOfDeck, LEFT_BY_A_VALUE, NO_FONT_NAMES } from '../../testing/deckFonts'
import type { FlatLabel, FlatRaster } from '../flat/types'
import { PDF_MIME } from '../pdf'
import { PPTX_MIME } from '../pptx'
import { measureTextFromTable, wrapText } from '../text'
import type { TextMeasurer } from '../text'
import { BLACK_PIXEL, GREEN_RECKONED_AS_BLACK } from '../testing/reckonedAlike'
import { buildStoryPdf, buildStoryPptx, clearOfWords } from './slides'
import type { StorySlidesOptions } from './slides'

/** A picture of 16 by 9, as small as a JPEG gets. */
const JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAEKADAAQAAAABAAAACQAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgACQAQAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMACQkJCQkJEAkJEBYQEBAWHhYWFhYeJh4eHh4eJi4mJiYmJiYuLi4uLi4uLjc3Nzc3N0BAQEBASEhISEhISEhISP/bAEMBCwwMEhESHxERH0szKjNLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS//dAAQAAf/aAAwDAQACEQMRAD8A5GiiivAP1w//2Q=='

/* ------------------------------------------------------------------ the story */

/** The engine's own told case: a ticket, one agent, CI red once, a person at the gate. */
const spec = ticketToPr()
const doc = factoryDoc(spec.shapes, spec.connectors)
const told = scenario({ id: 'told', name: 'A ticket becomes a pull request', about: 'One ticket, from the board to production.', steps: toldTicketSteps })
const graph = readFactory(doc)
const run = simulate(graph, told)
const reader = readRun(run, graph)
const beats = reader.beats()
/** The board every test is made on: the storyboard's own, of that run. */
const board: Storyboard = buildStoryboard(doc, graph, run, reader, beats)

const picturesFor = (of: Storyboard, but: readonly number[] = []): StoryPicture[] =>
  of.frames.map((_, frame) => ({ frame, dataUrl: JPEG, width: 2560, height: 1440 })).filter((picture) => !but.includes(picture.frame))

/** The board with one of its stops changed. */
function withStep(change: Partial<StoryFrame>, at = 3): { board: Storyboard; index: number } {
  const index = board.frames.findIndex((frame, i) => frame.kind === 'step' && i >= at)
  return { board: { ...board, frames: board.frames.map((frame, i) => (i === index ? { ...frame, ...change } : frame)) }, index }
}

/* ------------------------------------------------------------------ reading a deck */

interface Deck {
  blob: Blob
  zip: JSZip
  slides: string[]
  notes: string[]
}

async function deckOf(of: Storyboard, pictures: readonly StoryPicture[] = picturesFor(of), opts?: StorySlidesOptions, build = buildStoryPptx): Promise<Deck> {
  const blob = await build(of, pictures, opts)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const count = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length
  const slides: string[] = []
  const notes: string[] = []
  for (let i = 1; i <= count; i++) {
    slides.push(await zip.file(`ppt/slides/slide${i}.xml`)!.async('string'))
    notes.push(await zip.file(`ppt/notesSlides/notesSlide${i}.xml`)!.async('string'))
  }
  return { blob, zip, slides, notes }
}

interface Obj {
  name: string
  xml: string
}

const unescape = (xml: string): string => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
/** Every shape and picture on a slide, in drawing order. */
const objects = (slide: string): Obj[] => [...slide.matchAll(/<p:(sp|pic|cxnSp|grpSp|graphicFrame)>.*?<\/p:\1>/gs)].map((m) => ({ name: /<p:cNvPr id="\d+" name="([^"]*)"/.exec(m[0])?.[1] ?? '', xml: m[0] }))
const named = (slide: string, name: string): Obj | undefined => objects(slide).find((o) => o.name === name)
/** The text runs of a piece of XML, as written. */
const texts = (xml: string): string[] => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => unescape(m[1]))
const EMU_PER_POINT = 12700
const frameOf = (xml: string) => {
  const m = /<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(xml)
  if (!m) throw new Error('No frame')
  return { x: Number(m[1]) / EMU_PER_POINT, y: Number(m[2]) / EMU_PER_POINT, width: Number(m[3]) / EMU_PER_POINT, height: Number(m[4]) / EMU_PER_POINT }
}
const sizes = (xml: string): number[] => [...xml.matchAll(/<a:rPr [^>]*\bsz="(\d+)"/g)].map((m) => Number(m[1]) / 100)
/** The colour a block's words are set in, as the slide writes it ("9EA7B4"). */
const inkOf = (xml: string): string => /<a:rPr [^>]*>\s*<a:solidFill><a:srgbClr val="([0-9A-F]{6})"\/>/.exec(xml)![1]
/** How light a colour is, from 0 (black) to 765 (white). */
const lightness = (color: string): number => [0, 2, 4].reduce((sum, at) => sum + parseInt(color.replace('#', '').slice(at, at + 2), 16), 0)

/** A font a quarter wider than the one the slides are laid out for: what Arial is to Arial Narrow, and a little more. */
const wider: TextMeasurer = (text, fontSize, bold, italic) => 1.25 * measureTextFromTable(text, fontSize, bold, italic)

/**
 * Where a slide program puts the words of a text box when it sets them in that wider font, by the box's own
 * properties: broken into lines inside its insets (one line a paragraph when the box does not wrap), single
 * spaced, and hung from the top, the middle or the bottom of the box.
 */
function setWider(xml: string): { lines: number; top: number; bottom: number } {
  const at = frameOf(xml)
  const body = /<a:bodyPr([^>]*)>/.exec(xml)![1]
  const inset = (name: string) => Number(new RegExp(` ${name}="(\\d+)"`).exec(body)![1]) / EMU_PER_POINT
  const size = sizes(xml)[0]
  const text = texts(xml).join('\n')
  const lines = body.includes('wrap="none"') ? text.split('\n') : wrapText(text, at.width - inset('lIns') - inset('rIns'), size, / b="1"/.test(xml), { measure: wider })
  const height = lines.length * size * 1.2
  const anchor = / anchor="(\w+)"/.exec(body)![1]
  const [first, last] = [at.y + inset('tIns'), at.y + at.height - inset('bIns')]
  const top = anchor === 'b' ? last - height : anchor === 'ctr' ? (first + last - height) / 2 : first
  return { lines: lines.length, top, bottom: top + height }
}

function wellFormed(xml: string): void {
  const stack: string[] = []
  for (const m of xml.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<\?[^>]*\?>/g)) {
    if (!m[2]) continue
    if (m[1]) expect(stack.pop(), `closing ${m[2]}`).toBe(m[2])
    else if (!m[4]) stack.push(m[2])
  }
  expect(stack).toEqual([])
  expect(xml.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/)
}

/* ------------------------------------------------------------------ reading a PDF */

interface PdfText {
  text: string
  /** Where it starts, in points from the top left of the page (the baseline). */
  x: number
  baseline: number
  size: number
  /** The colour it is set in, as "#rrggbb". */
  color: string
}

/** A rectangle painted on a page, in points from its top left. */
interface PdfFill {
  color: string
  x: number
  y: number
  width: number
  height: number
}

interface PdfPage {
  width: number
  height: number
  runs: PdfText[]
  /** Everything written on the page, the runs joined by spaces. */
  text: string
  /** How many pictures are drawn on it. */
  pictures: number
  /** The rectangles painted on it, in order: the page, the band, a stripe, a plate. */
  fills: PdfFill[]
}

interface Pdf {
  blob: Blob
  raw: string
  pages: PdfPage[]
}

/** The stream of an object, inflated where it is deflated. */
function streamOf(body: string): string {
  const start = body.indexOf('stream')
  const end = body.lastIndexOf('endstream')
  if (start < 0 || end < 0) return ''
  const data = Buffer.from(body.slice(start + 6, end).replace(/^\r?\n/, ''), 'latin1')
  try {
    return inflateSync(data).toString('latin1')
  } catch {
    return data.toString('latin1')
  }
}

/** A font's table from the codes of a text run to the characters they stand for (its /ToUnicode). */
function unicodeMap(cmap: string): Map<number, string> {
  const map = new Map<number, string>()
  const chars = (hexString: string) => (hexString.match(/.{4}/g) ?? []).map((unit) => String.fromCharCode(parseInt(unit, 16))).join('')
  for (const block of cmap.matchAll(/beginbfchar([^]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(m[1], 16), chars(m[2]))
  }
  for (const block of cmap.matchAll(/beginbfrange([^]*?)endbfrange/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const [from, to, first] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
      for (let code = from; code <= to; code++) map.set(code, String.fromCharCode(first + code - from))
    }
  }
  return map
}

/** Reads a PDF the way a viewer finds its text: page by page, every run decoded through its font's own table. */
async function pdfOf(of: Storyboard, pictures: readonly StoryPicture[] = picturesFor(of), opts?: StorySlidesOptions, build = buildStoryPdf): Promise<Pdf> {
  const blob = await build(of, pictures, opts)
  const raw = Buffer.from(await blob.arrayBuffer()).toString('latin1')
  const bodies = new Map<number, string>()
  for (const m of raw.matchAll(/(\d+) 0 obj\b([^]*?)endobj/g)) bodies.set(Number(m[1]), m[2])

  const fonts = new Map<string, Map<number, string> | null>()
  for (const body of bodies.values()) {
    const dictionary = /\/Font\s*<<([^>]*)>>/.exec(body)
    if (!dictionary) continue
    for (const m of dictionary[1].matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const table = /\/ToUnicode (\d+) 0 R/.exec(bodies.get(Number(m[2])) ?? '')
      fonts.set(m[1], table ? unicodeMap(streamOf(bodies.get(Number(table[1])) ?? '')) : null)
    }
  }

  const order = (/\/Kids \[([^\]]*)\]/.exec(raw)?.[1].match(/\d+(?= 0 R)/g) ?? []).map(Number)
  const pages = order.map((id): PdfPage => {
    const body = bodies.get(id) ?? ''
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(body)
    const height = Number(box?.[2])
    const content = streamOf(bodies.get(Number(/\/Contents (\d+) 0 R/.exec(body)?.[1])) ?? '')
    const runs: PdfText[] = []
    const fills: PdfFill[] = []
    let font: Map<number, string> | null = null
    let size = 0
    let at = { x: 0, y: 0 }
    let color = '#000000'
    const number = '(-?[\\d.]+)'
    const marks = new RegExp(
      `/(F\\d+) ([\\d.]+) Tf|${number} ${number} Td|<([0-9a-fA-F]*)> Tj|\\(((?:\\\\.|[^\\\\)])*)\\) Tj|${number} ${number} ${number} rg|${number} ${number} ${number} ${number} re\\s+f\\b`,
      'g',
    )
    for (const m of content.matchAll(marks)) {
      if (m[1]) {
        font = fonts.get(m[1]) ?? null
        size = Number(m[2])
      } else if (m[3] !== undefined) {
        at = { x: Number(m[3]), y: Number(m[4]) }
      } else if (m[5] !== undefined) {
        const table = font
        const text = (m[5].match(/.{4}/g) ?? []).map((code) => table?.get(parseInt(code, 16)) ?? '?').join('')
        runs.push({ text, x: at.x, baseline: height - at.y, size, color })
      } else if (m[6] !== undefined) {
        runs.push({ text: m[6].replace(/\\([\\()])/g, '$1'), x: at.x, baseline: height - at.y, size, color })
      } else if (m[7] !== undefined) {
        color = `#${[m[7], m[8], m[9]].map((part) => Math.round(Number(part) * 255).toString(16).padStart(2, '0')).join('')}`
      } else if (m[10] !== undefined) {
        // A rectangle is given by its upper left corner, counted from the foot of the page, and a height downwards.
        fills.push({ color, x: Number(m[10]), y: height - Number(m[11]), width: Number(m[12]), height: -Number(m[13]) })
      }
    }
    return { width: Number(box?.[1]), height, runs, text: runs.map((r) => r.text).join(' '), pictures: (content.match(/\/I\d+ Do\b/g) ?? []).length, fills }
  })
  return { blob, raw, pages }
}

/** Text with nothing but its letters: a caption is broken into lines in a PDF, and a viewer joins them again. */
const letters = (text: string): string => text.replace(/\s+/g, '')
/** True when a colour read from a page is `color`: a page writes a colour it paints with to a hundredth. */
const isColor = (read: string, color: string): boolean => [1, 3, 5].every((at) => Math.abs(parseInt(read.slice(at, at + 2), 16) - parseInt(color.slice(at, at + 2), 16)) <= 2)

/** What a frame says on its slide, block by block. */
function wordsOf(of: Storyboard, frame: StoryFrame): { title: string; say: string; facts: string } {
  if (frame.kind !== 'title') return { title: frame.title, say: frame.say, facts: frame.facts }
  const lead = of.lead ? `One piece of work: ${of.lead}.` : ''
  return { title: frame.title || of.name, say: frame.say || of.about, facts: [lead, frame.facts].filter(Boolean).join(' ') }
}

/* ------------------------------------------------------------------ tests */

describe('the board the tests are made on, from buildStoryboard', () => {
  it('is the told ticket story of the engine: a title, a frame for each beat, an end', () => {
    expect(beats).toHaveLength(toldTicketSteps.length)
    expect(board.frames.filter((frame) => frame.kind === 'step')).toHaveLength(beats.length)
    expect(board.frames[0].kind).toBe('title')
    expect(board.frames[board.frames.length - 1].kind).toBe('end')
    expect(board.frames.filter((frame) => frame.kind === 'step').map((frame) => frame.say)).toEqual(beats.map((beat) => beat.say))
  })
})

describe('buildStoryPptx', () => {
  it('makes a 16:9 deck named after the story, with one slide for each frame', async () => {
    const { blob, zip, slides, notes } = await deckOf(board)
    expect(blob.type).toBe(PPTX_MIME)
    expect(slides).toHaveLength(board.frames.length)
    for (const xml of [...slides, ...notes]) wellFormed(xml)
    expect(await zip.file('ppt/presentation.xml')!.async('string')).toContain('<p:sldSz cx="12192000" cy="6858000"')
    expect(await zip.file('docProps/core.xml')!.async('string')).toContain(`<dc:title>${board.name}</dc:title>`)
  })

  it('names the font that was asked for in every run of text and in its theme', async () => {
    const deck = await fontsOfDeck(await buildStoryPptx(board, picturesFor(board), { fontFace: ' Calibri ' }))
    expect(new Set(deck.runs)).toEqual(new Set(['Calibri']))
    expect(deck.theme).toEqual(['Calibri', 'Calibri'])
    expect(deck.whole).not.toContain('Arial Narrow')
  })

  it.each(NO_FONT_NAMES)('is set in Arial Narrow where the font asked for is %s, and holds nothing of it', async (_what, value) => {
    const deck = await fontsOfDeck(await buildStoryPptx(board, picturesFor(board), { fontFace: value as string }))
    expect(new Set(deck.runs)).toEqual(new Set(['Arial Narrow']))
    expect(deck.theme).toEqual(['Arial Narrow', 'Arial Narrow'])
    expect(deck.whole).not.toContain(LEFT_BY_A_VALUE)
  })

  it('has on every slide the frame as text that can be edited: its number, its title, its caption and its facts', async () => {
    const { slides } = await deckOf(board)
    board.frames.forEach((frame, i) => {
      const words = wordsOf(board, frame)
      const title = named(slides[i], 'Title')
      const caption = named(slides[i], 'Caption')
      const facts = named(slides[i], 'Facts')
      // Every block of words is a text box of its own, named after what it is.
      for (const box of [title, caption, facts]) if (box) expect(box.xml).toContain('txBox="1"')
      // A stop's number goes before its title, in the same run: one thing to edit.
      if (frame.kind === 'step') expect(texts(title!.xml)).toEqual([`${frame.number}  ${words.title}`])
      else expect(texts(title!.xml)).toEqual([words.title])
      if (words.say) expect(texts(caption!.xml).join('\n')).toBe(words.say)
      else expect(caption).toBeUndefined()
      if (words.facts) expect(texts(facts!.xml)).toEqual([words.facts])
      else expect(facts).toBeUndefined()
    })
  })

  it('says who the lead is and where it starts on the title slide, and how it went on the last', async () => {
    const { slides } = await deckOf(board)
    const first = texts(slides[0])
    expect(first[0]).toBe(board.name)
    if (board.lead) expect(first[first.length - 1].startsWith(`One piece of work: ${board.lead}.`)).toBe(true)
    expect(first[first.length - 1].endsWith(board.frames[0].facts)).toBe(true)
    const end = board.frames[board.frames.length - 1]
    expect(texts(slides[slides.length - 1])).toEqual([end.title, end.say, end.facts].filter(Boolean))
    expect(end.title).toBe('How it went')
  })

  it('puts the picture of the frame under the words, edge to edge, as the JPEG it was given', async () => {
    const { zip, slides } = await deckOf(board)
    board.frames.forEach((frame, i) => {
      const drawn = objects(slides[i])
      expect(drawn.filter((o) => o.xml.startsWith('<p:pic>'))).toHaveLength(1)
      // The picture first, then the band, then the words on it.
      expect(drawn[0].name).toBe('Picture')
      expect(drawn[0].xml).toContain(`descr="${frame.title}"`)
      // The whole slide, to the unit PowerPoint counts in.
      expect(drawn[0].xml).toContain('<a:off x="0" y="0"/>')
      expect(drawn[0].xml).toContain('<a:ext cx="12192000" cy="6858000"/>')
    })
    const media = Object.keys(zip.files).filter((f) => /^ppt\/media\/.+/.test(f))
    expect(media.length).toBeGreaterThan(0)
    for (const file of media) {
      expect(file).toMatch(/\.jpe?g$/)
      expect(Buffer.from(await zip.file(file)!.async('uint8array')).toString('base64')).toBe(JPEG.slice(JPEG.indexOf(',') + 1))
    }
  })

  it('draws nothing of the stage a second time: a picture, a band, a stripe and words', async () => {
    const { slides } = await deckOf(board)
    for (const slide of slides) {
      expect(slide).not.toContain('<p:cxnSp>')
      for (const o of objects(slide)) expect(['Picture', 'Band', 'Tone', 'Title', 'Caption', 'Facts']).toContain(o.name)
      const band = named(slide, 'Band')
      if (!band) continue
      // Along the bottom, in the background colour at 85%.
      const at = frameOf(band.xml)
      expect(at.x).toBe(0)
      expect(at.width).toBeCloseTo(960, 1)
      expect(at.y + at.height).toBeCloseTo(540, 1)
      expect(band.xml).toContain('<a:srgbClr val="0F172A"><a:alpha val="85000"/></a:srgbClr>')
    }
  })

  it("marks the tone of a step with a stripe down the band in the tone's own colour, and a plain one with none", async () => {
    const colours = new Set<string>()
    for (const tone of ['good', 'warn', 'bad'] as const) {
      const { board: toned, index } = withStep({ tone })
      const slide = (await deckOf(toned)).slides[index]
      const stripe = named(slide, 'Tone')!
      const colour = /<a:solidFill><a:srgbClr val="([0-9A-F]{6})"\/>/.exec(stripe.xml)![1]
      expect(colour, tone).toBe(TONE_COLORS[tone].slice(1).toUpperCase())
      colours.add(colour)
      // Down the band's left edge, from its top to its foot.
      const [at, band] = [frameOf(stripe.xml), frameOf(named(slide, 'Band')!.xml)]
      expect(at.x).toBe(0)
      expect(at.width).toBeCloseTo(6, 1)
      expect(at.y).toBeCloseTo(band.y, 1)
      expect(at.height).toBeCloseTo(band.height, 1)
    }
    expect(colours.size).toBe(3)
    const plain = withStep({ tone: 'plain' })
    expect(named((await deckOf(plain.board)).slides[plain.index], 'Tone')).toBeUndefined()
  })

  it('sets the line of facts in a quieter ink than the caption, on a dark diagram and on a light one', async () => {
    const step = board.frames.findIndex((frame) => frame.kind === 'step' && frame.say !== '' && frame.facts !== '')
    for (const background of ['#0f172a', '#f5f7fb']) {
      for (const at of [0, step, board.frames.length - 1]) {
        const slide = (await deckOf(board, undefined, { background })).slides[at]
        const [title, caption, facts] = ['Title', 'Caption', 'Facts'].map((name) => lightness(inkOf(named(slide, name)!.xml)))
        expect(title).toBe(caption)
        // Between the caption's ink and the band behind it, nearer the ink: it steps back and can still be read.
        const [fromGround, ofInk] = [facts - lightness(background), caption - lightness(background)]
        expect(fromGround / ofInk).toBeGreaterThan(0.5)
        expect(fromGround / ofInk).toBeLessThan(0.8)
      }
    }
  })

  it('calls the last slide "How it went" when the board gives its end no title', async () => {
    const last = board.frames.length - 1
    const untitled: Storyboard = { ...board, frames: board.frames.map((frame, i) => (i === last ? { ...frame, title: '' } : frame)) }
    expect(texts(named((await deckOf(untitled)).slides[last], 'Title')!.xml)).toEqual(['How it went'])
    expect(letters((await pdfOf(untitled)).pages[last].text).startsWith(letters('How it went'))).toBe(true)
  })

  it("keeps a stop's notes and its hop in words in the slide's notes", async () => {
    const { board: noted, index } = withStep({ notes: 'Say why it was red.\nThen wait for a question.', moves: 'CI pipeline to Coding agent' })
    const { notes } = await deckOf(noted)
    expect(texts(notes[index])[0].replace(/\r\n/g, '\n')).toBe('Say why it was red.\nThen wait for a question.\n\nCI pipeline to Coding agent')
    board.frames.forEach((frame, i) => {
      if (i === index) return
      const expected = [frame.notes, frame.moves].filter(Boolean).join('\n\n')
      if (expected) expect(texts(notes[i])[0].replace(/\r\n/g, '\n')).toBe(expected)
    })
  })

  it('keeps a caption of 190 characters whole, at its full size', async () => {
    const say = 'The request lands in the inbox of the reviewer, with the workings attached, and the run holds nothing while it waits there for an answer from a person who is out of the office until Tuesday.'
    expect(say).toHaveLength(190)
    const { board: long, index } = withStep({ say })
    const caption = named((await deckOf(long)).slides[index], 'Caption')!
    expect(texts(caption.xml)).toEqual([say])
    expect(sizes(caption.xml)).toEqual([20])
    // Room for three lines of it, and no more.
    expect(frameOf(caption.xml).height).toBeLessThanOrEqual(3 * 20 * 1.2 + 0.01)
  })

  it('sets a caption that is longer than three lines smaller, and never cuts it', async () => {
    const sentence = 'The agent reads the ticket, asks the model what to change, and runs the tests again. '
    for (const times of [6, 14, 60]) {
      const say = sentence.repeat(times).trim()
      const { board: long, index } = withStep({ say })
      const slide = (await deckOf(long)).slides[index]
      const caption = named(slide, 'Caption')!
      expect(texts(caption.xml)).toEqual([say])
      expect(sizes(caption.xml)[0]).toBeLessThan(20)
      // The band grows with it and stays on the slide, under the stop's title.
      const band = frameOf(named(slide, 'Band')!.xml)
      const title = frameOf(named(slide, 'Title')!.xml)
      expect(band.y).toBeGreaterThanOrEqual(title.y + title.height - 0.01)
      expect(frameOf(caption.xml).y + frameOf(caption.xml).height).toBeLessThanOrEqual(540)
    }
  })

  it('keeps a title with <, & and a quote whole, on the slide and as the name of its picture', async () => {
    const title = 'Is "a < b" & c > d? It\'s so'
    const { board: odd, index } = withStep({ title, say: 'Tom & Jerry <said> "no".', facts: '5 < 6 & 7 > 2', notes: 'a < b & "c"', moves: 'A & B to <C>' })
    const { slides, notes } = await deckOf(odd)
    wellFormed(slides[index])
    wellFormed(notes[index])
    expect(texts(named(slides[index], 'Title')!.xml)).toEqual([`${odd.frames[index].number}  ${title}`])
    expect(texts(named(slides[index], 'Caption')!.xml)).toEqual(['Tom & Jerry <said> "no".'])
    expect(texts(named(slides[index], 'Facts')!.xml)).toEqual(['5 < 6 & 7 > 2'])
    expect(unescape(/descr="([^"]*)"/.exec(named(slides[index], 'Picture')!.xml)![1])).toBe(title)
    expect(texts(notes[index])[0].replace(/\r\n/g, '\n')).toBe('a < b & "c"\n\nA & B to <C>')
  })

  it('fits a title of 80 characters on its plate at the top left, on two lines at its full size', async () => {
    const title = 'The reviewer reads the pull request line by line and then asks for one change in it'.slice(0, 80)
    expect(title).toHaveLength(80)
    const { board: long, index } = withStep({ title })
    const box = named((await deckOf(long)).slides[index], 'Title')!
    expect(texts(box.xml)).toEqual([`${long.frames[index].number}  ${title}`])
    expect(sizes(box.xml)).toEqual([20])
    const at = frameOf(box.xml)
    expect(at.x).toBeCloseTo(24, 1)
    expect(at.y).toBeCloseTo(20, 1)
    // Room for two lines of it and the plate's own insets, and no more.
    expect(at.height).toBeCloseTo(2 * 20 * 1.2 + 2 * 5, 1)
    // The plate is in the band's colour, so the title reads on any picture.
    expect(box.xml).toContain('<a:srgbClr val="0F172A"><a:alpha val="85000"/></a:srgbClr>')
  })

  it("gives a title in capitals room to spare on its plate, for the wider capitals of the deck's font", async () => {
    // Arial Narrow sets "MERGED TO MAIN" in bold about 9% wider than the label font the plate is measured in:
    // with less room than that the last word would fall under the plate in PowerPoint.
    for (const title of ['CI', 'OK', 'MERGED TO MAIN']) {
      const { board: caps, index } = withStep({ title })
      const box = named((await deckOf(caps)).slides[index], 'Title')!
      const text = `${caps.frames[index].number}  ${title}`
      expect(texts(box.xml)).toEqual([text])
      const at = frameOf(box.xml)
      // One line at its full size, in a plate a tenth wider than the label font makes the words, inside its insets.
      expect(sizes(box.xml)).toEqual([20])
      expect(at.height).toBeCloseTo(20 * 1.2 + 2 * 5, 1)
      expect(at.width - 2 * 12).toBeGreaterThanOrEqual(1.1 * measureTextFromTable(text, 20, true) - 0.01)
    }
  })

  it("leaves the top right corner of a stop's slide to the legend, however long the title is", async () => {
    // While a story's pictures are taken the legend's plate stands at the top right: at
    // the most 240 pixels of the stage wide and 16 inside the frame, which is the right 30% of a slide or less.
    const word = 'Reconciles the books and '
    for (const title of ['In the inbox', word.repeat(3).trim(), word.repeat(8).trim(), word.repeat(30).trim()]) {
      const { board: long, index } = withStep({ title })
      const slide = (await deckOf(long)).slides[index]
      const box = named(slide, 'Title')!
      expect(texts(box.xml)).toEqual([`${long.frames[index].number}  ${title}`])
      const at = frameOf(box.xml)
      expect(at.x + at.width).toBeLessThanOrEqual(960 * 0.7 + 0.01)
      // And it stays above the band, on the slide.
      expect(at.y + at.height).toBeLessThanOrEqual(frameOf(named(slide, 'Band')!.xml).y + 0.01)
    }
  })

  it("keeps a stop's title on one line on its plate where the deck's font is missing and a wider one stands in", async () => {
    // A deck names its font and cannot carry it. A title that was measured on one line is a box that does not
    // wrap and is sized to its text: in a wider font the line gets longer, it does not break and leave the plate.
    const { board: named9, index } = withStep({ title: 'In the inbox' })
    const { slides } = await deckOf(named9)
    const stops = named9.frames.map((frame, i) => ({ frame, i })).filter(({ frame }) => frame.kind === 'step')
    expect(stops.length).toBeGreaterThan(10)
    for (const { i } of stops) {
      const box = named(slides[i], 'Title')!
      const at = frameOf(box.xml)
      expect(/<a:bodyPr[^>]*>/.exec(box.xml)![0], `stop ${i}`).toContain('wrap="none"')
      expect(box.xml).toContain('<a:spAutoFit/>')
      const set = setWider(box.xml)
      expect(set.lines).toBe(1)
      expect(set.top).toBeGreaterThanOrEqual(at.y)
      expect(set.bottom).toBeLessThanOrEqual(at.y + at.height)
    }
    expect(texts(named(slides[index], 'Title')!.xml)).toEqual([`${named9.frames[index].number}  In the inbox`])

    // A title on two lines has to wrap, to stay out of the legend's corner: it keeps its box.
    const title = 'The reviewer reads the pull request line by line and then asks for one change in it'.slice(0, 80)
    const long = withStep({ title })
    const two = named((await deckOf(long.board)).slides[long.index], 'Title')!
    expect(/<a:bodyPr[^>]*>/.exec(two.xml)![0]).toContain('wrap="square"')
    expect(two.xml).toContain('<a:normAutofit/>')
  })

  it('lets a caption that takes a line more in a wider font go up over the picture, never down onto the facts', async () => {
    const column = 960 - 2 * 36
    const words = 'The request lands in the inbox of the reviewer, with the workings attached, and waits there for a person.'.split(' ')
    for (const lines of [1, 2, 3]) {
      // A caption that fills its lines as the slide is laid out, and needs one more in the wider font.
      let say = ''
      for (let i = 0; i < 400; i++) {
        say = say ? `${say} ${words[i % words.length]}` : words[0]
        if (wrapText(say, column * 0.94, 20, false, { measure: measureTextFromTable }).length === lines && wrapText(say, column, 20, false, { measure: wider }).length === lines + 1) break
      }
      const { board: full, index } = withStep({ say })
      const slide = (await deckOf(full)).slides[index]
      const [title, caption, facts] = ['Title', 'Caption', 'Facts'].map((name) => named(slide, name)!.xml)
      // As laid out it has room for its lines and no more, at its full size.
      expect(sizes(caption)).toEqual([20])
      expect(frameOf(caption).height).toBeCloseTo(lines * 20 * 1.2, 1)
      const set = setWider(caption)
      expect(set.lines).toBe(lines + 1)
      // The line more is above the box: the caption still ends where it ended, clear of the facts under it,
      expect(set.bottom).toBeCloseTo(frameOf(caption).y + frameOf(caption).height, 1)
      expect(set.bottom).toBeLessThanOrEqual(setWider(facts).top)
      // and it begins under the stop's title, on the slide.
      expect(set.top).toBeGreaterThan(frameOf(title).y + frameOf(title).height)
      expect(setWider(facts).lines).toBe(1)
    }
  })

  it('lets a line of facts that breaks in a wider font go down into the inset under it, not up onto the caption', async () => {
    const column = 960 - 2 * 36
    const words = 'Tue 09:31, takes 20 min, by a person, lap 2, after a wait of 3 days for the reviewer,'.split(' ')
    let facts = ''
    for (let i = 0; i < 400; i++) {
      facts = facts ? `${facts} ${words[i % words.length]}` : words[0]
      if (wrapText(facts, column * 0.94, 13, false, { measure: measureTextFromTable }).length === 1 && wrapText(facts, column, 13, false, { measure: wider }).length === 2) break
    }
    const { board: full, index } = withStep({ facts })
    const slide = (await deckOf(full)).slides[index]
    const [caption, line] = ['Caption', 'Facts'].map((name) => named(slide, name)!.xml)
    expect(sizes(line)).toEqual([13])
    expect(setWider(line).lines).toBe(2)
    expect(setWider(line).top).toBeGreaterThanOrEqual(setWider(caption).bottom)
    // The inset under the facts holds the line more: nothing leaves the slide.
    expect(setWider(line).bottom).toBeLessThanOrEqual(540)
  })

  it('lets the name on the title slide go up, too, when a wider font breaks it: never onto what the story shows', async () => {
    const column = 960 - 2 * 36
    const words = 'How a month-end close for Acme goes from the first ledger to the partner who signs it off in March'.split(' ')
    let name = ''
    for (let i = 0; i < 100; i++) {
      name = name ? `${name} ${words[i % words.length]}` : words[0]
      if (wrapText(name, column * 0.88, 34, true, { measure: measureTextFromTable }).length === 1 && wrapText(name, column, 34, true, { measure: wider }).length === 2) break
    }
    const story: Storyboard = { ...board, name, frames: board.frames.map((frame, i) => (i === 0 ? { ...frame, title: name } : frame)) }
    const slide = (await deckOf(story)).slides[0]
    const [title, caption, facts] = ['Title', 'Caption', 'Facts'].map((part) => named(slide, part)!.xml)
    expect(sizes(title)).toEqual([34])
    expect(setWider(title).lines).toBe(2)
    expect(setWider(title).bottom).toBeLessThanOrEqual(setWider(caption).top)
    expect(setWider(caption).bottom).toBeLessThanOrEqual(setWider(facts).top)
  })

  it('makes one slide of a board that is the title alone', async () => {
    const alone: Storyboard = { ...board, frames: [board.frames[0]] }
    const { slides } = await deckOf(alone)
    expect(slides).toHaveLength(1)
    expect(texts(slides[0])[0]).toBe(board.name)
  })

  it('makes one slide, with the name and what it shows, of a board with no frames', async () => {
    const empty: Storyboard = { ...board, lead: '', frames: [] }
    const { slides } = await deckOf(empty, [])
    expect(slides).toHaveLength(1)
    expect(texts(slides[0])).toEqual([board.name, board.about].filter(Boolean))
    expect(objects(slides[0]).some((o) => o.xml.startsWith('<p:pic>'))).toBe(false)
  })

  it('still has the words of a frame whose picture is missing, on the background colour alone', async () => {
    const missing = board.frames.findIndex((frame) => frame.kind === 'step')
    const { slides } = await deckOf(board, picturesFor(board, [missing]), { background: '#f5f7fb' })
    expect(objects(slides[missing]).some((o) => o.xml.startsWith('<p:pic>'))).toBe(false)
    expect(texts(slides[missing])).toEqual(expect.arrayContaining([`${board.frames[missing].number}  ${board.frames[missing].title}`, board.frames[missing].say]))
    expect(slides[missing]).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="F5F7FB"/>')
    expect(objects(slides[missing + 1]).filter((o) => o.xml.startsWith('<p:pic>'))).toHaveLength(1)
  })

  it('takes the band and the ink of the words from the background: dark words on a light diagram', async () => {
    const step = board.frames.findIndex((frame) => frame.kind === 'step')
    const light = (await deckOf(board, undefined, { background: '#ffffff' })).slides[step]
    const dark = (await deckOf(board)).slides[step]
    const ink = (slide: string) => /<a:solidFill><a:srgbClr val="([0-9A-F]{6})"\/>/.exec(named(slide, 'Caption')!.xml)![1]
    const light8 = parseInt(ink(light).slice(0, 2), 16)
    const dark8 = parseInt(ink(dark).slice(0, 2), 16)
    expect(light8).toBeLessThan(80)
    expect(dark8).toBeGreaterThan(200)
    expect(named(light, 'Band')!.xml).toContain('<a:srgbClr val="FFFFFF"><a:alpha val="85000"/></a:srgbClr>')
  })

  it('draws a tour as the board holds it: no lead on the title slide and no "How it went"', async () => {
    const stops = board.frames.filter((frame) => frame.kind === 'step').slice(0, 3)
    const tour: Storyboard = {
      ...board,
      lead: '',
      endLine: '',
      frames: [{ ...board.frames[0], facts: '' }, ...stops.map((frame, i) => ({ ...frame, moves: '', facts: ['Agents', 'Tools', 'Memory'][i] }))],
    }
    const { slides, notes } = await deckOf(tour)
    expect(slides).toHaveLength(4)
    expect(texts(slides[0])).toEqual([board.name, board.about].filter(Boolean))
    for (const xml of [...slides, ...notes]) {
      expect(xml).not.toContain('How it went')
      expect(xml).not.toContain('The lead')
    }
    expect(texts(named(slides[1], 'Facts')!.xml)).toEqual(['Agents'])
  })
})

describe('buildStoryPdf', () => {
  it('holds the pictures of two slides that the PDF’s library reckons alike as two images: the document names each by its address', async () => {
    const pictures = picturesFor(board).map((picture) => ({ ...picture, dataUrl: [BLACK_PIXEL, GREEN_RECKONED_AS_BLACK][picture.frame] ?? picture.dataUrl }))
    const { raw } = await pdfOf(board, pictures)

    expect(raw.split('/Subtype /Image\n/Width 1\n/Height 1\n/ColorSpace /DeviceRGB').length - 1).toBe(2)
  })

  it('makes the same slides as pages of 960 by 540, named after the story', async () => {
    const pdf = await pdfOf(board)
    expect(pdf.blob.type).toBe(PDF_MIME)
    expect(pdf.raw.startsWith('%PDF-')).toBe(true)
    expect(pdf.pages).toHaveLength(board.frames.length)
    for (const page of pdf.pages) expect([page.width, page.height]).toEqual([960, 540])
    expect(pdf.raw).toContain(`/Title (${board.name})`)
  })

  it('has the words of every frame as text on its page, in the label font', async () => {
    const pdf = await pdfOf(board)
    expect(pdf.raw).toContain('/BaseFont /BarlowSemiCondensed-Medium')
    expect(pdf.raw).toContain('/BaseFont /BarlowSemiCondensed-Bold')
    expect(pdf.raw).not.toContain('Helvetica')
    board.frames.forEach((frame, i) => {
      const words = wordsOf(board, frame)
      const page = letters(pdf.pages[i].text)
      for (const block of [words.title, words.say, words.facts]) if (block) expect(page).toContain(letters(block))
      if (frame.kind === 'step') expect(pdf.pages[i].runs[0].text.startsWith(`${frame.number}  `)).toBe(true)
      // One picture a page, and nothing but pictures and words: no notes.
      expect(pdf.pages[i].pictures).toBe(1)
      if (frame.notes) expect(page).not.toContain(letters(frame.notes))
    })
  })

  it("paints a step's tone down the left edge of the band in the tone's own colour, and nothing for a plain one", async () => {
    for (const tone of ['good', 'warn', 'bad'] as const) {
      const { board: toned, index } = withStep({ tone })
      const { fills } = (await pdfOf(toned)).pages[index]
      // The page, the band, the stripe on it, the title's plate.
      expect(fills, tone).toHaveLength(4)
      const [, band, stripe] = fills
      expect(isColor(stripe.color, TONE_COLORS[tone]), `${tone}: ${stripe.color}`).toBe(true)
      for (const other of ['good', 'warn', 'bad'] as const) if (other !== tone) expect(isColor(stripe.color, TONE_COLORS[other])).toBe(false)
      expect([stripe.x, stripe.width]).toEqual([0, 6])
      expect(stripe.y).toBeCloseTo(band.y, 1)
      expect(stripe.height).toBeCloseTo(band.height, 1)
      expect(band.y + band.height).toBeCloseTo(540, 1)
    }
    const plain = withStep({ tone: 'plain' })
    expect((await pdfOf(plain.board)).pages[plain.index].fills).toHaveLength(3)
  })

  it('sets the line of facts in the quieter ink the deck gives it', async () => {
    const step = board.frames.findIndex((frame) => frame.kind === 'step' && frame.say !== '' && frame.facts !== '')
    for (const background of ['#0f172a', '#f5f7fb']) {
      const slide = (await deckOf(board, undefined, { background })).slides[step]
      const page = (await pdfOf(board, undefined, { background })).pages[step]
      const frame = board.frames[step]
      const run = (words: string) => page.runs.find((r) => r.text.trim() !== '' && letters(words).startsWith(letters(r.text)) && !r.text.startsWith(`${frame.number}  `))!
      expect(run(frame.say).color).toBe(`#${inkOf(named(slide, 'Caption')!.xml).toLowerCase()}`)
      expect(run(frame.facts).color).toBe(`#${inkOf(named(slide, 'Facts')!.xml).toLowerCase()}`)
      expect(run(frame.facts).color).not.toBe(run(frame.say).color)
    }
  })

  it('sets the words where the deck has them', async () => {
    const [deck, pdf] = [await deckOf(board), await pdfOf(board)]
    board.frames.forEach((frame, i) => {
      for (const name of ['Title', 'Caption', 'Facts'] as const) {
        const box = named(deck.slides[i], name)
        if (!box) continue
        const first = texts(box.xml).find((run) => run.trim() !== '')!
        const at = frameOf(box.xml)
        // A title may open its caption: the title is the first run that starts the block, the others the last.
        const starts = pdf.pages[i].runs.filter((r) => r.text.trim() !== '' && letters(first).startsWith(letters(r.text)))
        const run = name === 'Title' ? starts[0] : starts[starts.length - 1]
        expect(run, `${name} of frame ${i} (${frame.kind})`).toBeDefined()
        // The first line of the block starts inside the deck's text box, at its left edge.
        expect(run!.baseline).toBeGreaterThan(at.y)
        expect(run!.baseline).toBeLessThan(at.y + at.height)
        expect(run!.x).toBeGreaterThanOrEqual(at.x - 0.01)
        expect(run!.x).toBeLessThan(at.x + 40)
        expect(run!.size).toBeCloseTo(sizes(box.xml)[0], 1)
      }
    })
  })

  it('keeps a caption of 190 characters whole, on no more than three lines', async () => {
    const say = 'The request lands in the inbox of the reviewer, with the workings attached, and the run holds nothing while it waits there for an answer from a person who is out of the office until Tuesday.'
    const { board: long, index } = withStep({ say, facts: '' })
    const page = (await pdfOf(long)).pages[index]
    expect(letters(page.text)).toContain(letters(say))
    const lines = page.runs.filter((run) => run.size === 20 && say.includes(run.text.trim()))
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.length).toBeLessThanOrEqual(3)
    for (const line of lines) expect(line.baseline).toBeLessThan(540)
  })

  it('keeps a title with <, & and a quote whole', async () => {
    const title = 'Is "a < b" & c > d? It\'s so'
    const { board: odd, index } = withStep({ title, say: 'Tom & Jerry <said> "no" (twice) \\ once.' })
    const page = (await pdfOf(odd)).pages[index]
    expect(letters(page.text)).toContain(letters(title))
    expect(letters(page.text)).toContain(letters('Tom & Jerry <said> "no" (twice) \\ once.'))
  })

  it('sets a title of 80 characters on two lines at the top left, whole', async () => {
    const title = 'The reviewer reads the pull request line by line and then asks for one change in it'.slice(0, 80)
    const { board: long, index } = withStep({ title })
    const page = (await pdfOf(long)).pages[index]
    // The lines of the title: bold, 20 points, above the band, each starting inside the plate's left inset.
    const lines = page.runs.filter((run) => run.size === 20 && run.baseline < 100)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line.x).toBeCloseTo(24 + 12, 1)
    expect(letters(lines.map((line) => line.text).join(' '))).toBe(letters(`${long.frames[index].number} ${title}`))
    expect(lines[1].baseline - lines[0].baseline).toBeCloseTo(20 * 1.2, 1)
  })

  it('makes one page of a board that is the title alone, and of a board with no frames', async () => {
    const alone = await pdfOf({ ...board, frames: [board.frames[0]] })
    expect(alone.pages).toHaveLength(1)
    expect(letters(alone.pages[0].text)).toContain(letters(board.name))
    const empty = await pdfOf({ ...board, lead: '', frames: [] }, [])
    expect(empty.pages).toHaveLength(1)
    expect(letters(empty.pages[0].text)).toBe(letters([board.name, board.about].filter(Boolean).join(' ')))
    expect(empty.pages[0].pictures).toBe(0)
  })

  it('still has the words of a page whose picture is missing', async () => {
    const missing = board.frames.findIndex((frame) => frame.kind === 'step')
    const pdf = await pdfOf(board, picturesFor(board, [missing]))
    expect(pdf.pages[missing].pictures).toBe(0)
    expect(letters(pdf.pages[missing].text)).toContain(letters(board.frames[missing].say))
    expect(pdf.pages[missing + 1].pictures).toBe(1)
  })

  it('draws a tour as the board holds it', async () => {
    const stops = board.frames.filter((frame) => frame.kind === 'step').slice(0, 3)
    const tour: Storyboard = { ...board, lead: '', endLine: '', frames: [{ ...board.frames[0], facts: '' }, ...stops.map((frame) => ({ ...frame, moves: '', facts: 'Agents' }))] }
    const pdf = await pdfOf(tour)
    expect(pdf.pages).toHaveLength(4)
    for (const page of pdf.pages) {
      expect(page.text).not.toContain('How it went')
      expect(page.text).not.toContain('The lead')
    }
  })
})

describe('clearOfWords', () => {
  it('says how much of the picture the bands of words leave free on every slide of the story', async () => {
    const { slides } = await deckOf(board)
    const highest = Math.min(...slides.map((slide) => frameOf(named(slide, 'Band')!.xml).y))
    expect(clearOfWords(board)).toBeCloseTo(highest / 540, 4)
    // The title slide's band is the tallest: a name, what the story shows, where it starts.
    expect(highest).toBeCloseTo(frameOf(named(slides[0], 'Band')!.xml).y, 4)
    expect(clearOfWords(board)).toBeGreaterThan(0.7)
    expect(clearOfWords(board)).toBeLessThan(0.9)
  })

  it('is the whole picture where no slide has words along the bottom, and never under six tenths of it', () => {
    const stops = board.frames.filter((frame) => frame.kind === 'step').slice(0, 2)
    expect(clearOfWords({ ...board, frames: stops.map((frame) => ({ ...frame, say: '', facts: '' })) })).toBe(1)
    const { board: long } = withStep({ say: 'The agent reads the ticket, asks the model what to change, and runs the tests again. '.repeat(60).trim() })
    expect(clearOfWords(long)).toBe(0.6)
  })
})

describe('a story whose name has <, &, quotes and a dash', () => {
  const name = 'Q&A <draft> "one" — it\'s … (final)'
  const story: Storyboard = { ...board, name, about: 'What "we" ask & answer.', lead: 'Tom & Jerry <2>', frames: board.frames.map((frame, i) => (i === 0 ? { ...frame, title: name, say: 'What "we" ask & answer.' } : frame)) }

  it('is the title of the deck and the first words of its title slide, whole', async () => {
    const { zip, slides } = await deckOf(story)
    const core = await zip.file('docProps/core.xml')!.async('string')
    wellFormed(core)
    expect(unescape(/<dc:title>([^<]*)<\/dc:title>/.exec(core)![1])).toBe(name)
    wellFormed(slides[0])
    expect(texts(slides[0])[0]).toBe(name)
    expect(texts(slides[0])[1]).toBe('What "we" ask & answer.')
    expect(texts(slides[0])[2].startsWith('One piece of work: Tom & Jerry <2>.')).toBe(true)
  })

  it('is the title of the PDF and text on its first page, whole', async () => {
    const pdf = await pdfOf(story)
    expect(letters(pdf.pages[0].text)).toContain(letters(name))
    expect(letters(pdf.pages[0].text)).toContain(letters('One piece of work: Tom & Jerry <2>.'))
    // A title with characters beyond Latin-1 is written as UTF-16 with its mark, brackets escaped.
    const written = /\/Title \(((?:\\.|[^\\)])*)\)/s.exec(pdf.raw)![1].replace(/\\([\\()])/g, '$1')
    expect(written.startsWith('þÿ')).toBe(true)
    const units = Buffer.from(written.slice(2), 'latin1')
    expect(units.swap16().toString('utf16le')).toBe(name)
  })
})

describe('the deck and the PDF in a browser', () => {
  afterEach(() => {
    vi.doUnmock('../text')
    vi.doUnmock('../flat/raster')
    vi.resetModules()
  })

  it('break a caption at the same words and set it at the same size, though a canvas measures a line a little narrower', async () => {
    // In a browser a line is measured by a canvas, with the font's kerning: a little narrower than the sum of
    // its characters, which is what the PDF's own font gives it.
    const narrow: TextMeasurer = (text, fontSize, bold, italic) => 0.97 * measureTextFromTable(text, fontSize, bold, italic)
    // A caption that takes three lines at its full size by the narrow measure, and four by the font's table.
    const column = (960 - 2 * 36) * 0.94
    const words = 'The reviewer opens the request, reads the workings that came with it and corrects two of the four lines before lunch.'.split(' ')
    let say = ''
    for (let i = 0; i < 400; i++) {
      say = say ? `${say} ${words[i % words.length]}` : words[0]
      if (wrapText(say, column, 20, false, { measure: narrow }).length === 3 && wrapText(say, column, 20, false, { measure: measureTextFromTable }).length === 4) break
    }
    expect(wrapText(say, column, 20, false, { measure: narrow })).toHaveLength(3)
    expect(wrapText(say, column, 20, false, { measure: measureTextFromTable })).toHaveLength(4)

    vi.resetModules()
    vi.doMock('../text', async (original) => ({ ...(await original<typeof import('../text')>()), measureText: narrow }))
    const browser = await import('./slides')
    const { board: long, index } = withStep({ say })
    const caption = named((await deckOf(long, undefined, undefined, browser.buildStoryPptx)).slides[index], 'Caption')!
    const page = (await pdfOf(long, undefined, undefined, browser.buildStoryPdf)).pages[index]
    expect(texts(caption.xml)).toEqual([say])
    // Both are set smaller, by the same step, and the deck's box is as high as the lines the PDF sets.
    const size = sizes(caption.xml)[0]
    expect(size).toBeLessThan(20)
    const lines = page.runs.filter((run) => run.text.trim().length > 20 && say.includes(run.text.trim()))
    expect(letters(lines.map((line) => line.text).join(' '))).toBe(letters(say))
    for (const line of lines) expect(line.size).toBeCloseTo(size, 2)
    expect(frameOf(caption.xml).height).toBeCloseTo(lines.length * size * 1.2, 1)
  })

  it('keep the rest of a line as text in the PDF where words of it have to be pictures', async () => {
    // A browser draws the words the label font lacks into pictures. Here a picture of one dot stands for each,
    // as wide as the words are measured.
    const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const drawn: string[] = []
    const picture = (label: FlatLabel): FlatRaster => {
      drawn.push(label.text)
      const pad = label.fontSize * 0.4
      return { href: DOT, x: label.x - pad, y: label.y - pad, width: measureTextFromTable(label.text, label.fontSize, label.bold) + 2 * pad, height: label.height + 2 * pad }
    }
    vi.resetModules()
    vi.doMock('../flat/raster', async (original) => ({ ...(await original<typeof import('../flat/raster')>()), rasteriseLabel: picture }))
    const browser = await import('./slides')

    const say = 'An arrow → a tick ✓ and 日本語 東京 are not in the label font; naïve café is.'
    const { board: odd, index } = withStep({ title: 'Ünïcödé → 日本語', say })
    const page = (await pdfOf(odd, undefined, undefined, browser.buildStoryPdf)).pages[index]
    // Only the words the font lacks went to be drawn, those that follow one another together.
    expect(drawn).toEqual(['→ 日本語', '→', '✓', '日本語 東京'])
    // Every other word of the two lines is text on the page: it can be selected and searched.
    const title = page.runs.filter((r) => r.baseline < 100)
    expect(title.map((r) => r.text)).toEqual([`${odd.frames[index].number}  Ünïcödé `])
    const caption = page.runs.filter((r) => r.size === 20 && r.baseline > 400)
    expect(caption.map((r) => r.text)).toEqual(['An arrow ', ' a tick ', ' and ', ' are not in the label font; naïve café is.'])
    // On one line, each stretch after the one before it and the picture between them.
    for (let i = 1; i < caption.length; i++) {
      expect(caption[i].baseline).toBe(caption[0].baseline)
      expect(caption[i].x).toBeGreaterThan(caption[i - 1].x + measureTextFromTable(caption[i - 1].text, 20, false) + 5)
    }
    // The picture of the frame, and the four of words.
    expect(page.pictures).toBe(5)
  })
})
