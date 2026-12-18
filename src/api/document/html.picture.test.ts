// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { createDocument, createNode } from '../../model/defaults'
import { diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../../samples'
import { designDocument } from './build'
import { documentHtml, inlineSvg } from './html'
import { picturesAsked } from './pictures'

/**
 * The picture inside the design document as HTML, held against the SVG file of the same drawing. Both are read
 * by the parsers of jsdom: the page as HTML (parse5), the file as XML (saxes).
 */

const MADE = '2026-11-27T04:00:00.000Z'
const SVG = 'http://www.w3.org/2000/svg'

const QUOTE = String.fromCodePoint(0x22)
const APOSTROPHE = String.fromCodePoint(0x27)
const EQUALS = String.fromCodePoint(0x3d)
const LESS = String.fromCodePoint(0x3c)
const MORE = String.fromCodePoint(0x3e)
const AND = String.fromCodePoint(0x26)

/** The pieces that a made name is put together of: marks and words of markup, as the letters of a name. */
const PIECES: readonly string[] = [
  QUOTE, APOSTROPHE, EQUALS, ' ', 'a', '0.01',
  ` xmlns${EQUALS}`, ` xmlns:xlink${EQUALS}`, ` data-a${EQUALS}`, ` id${EQUALS}`, ` href${EQUALS}`, ` font-size${EQUALS}`,
  'url(#a)', '#a', `${AND}lt;`, `${AND}gt;`, `${AND}quot;`,
  `${LESS}svg${MORE}`, `${LESS}/svg${MORE}`, `${LESS}/title${MORE}`, `${LESS}!--`, `--${MORE}`, `${LESS}![CDATA[`, `]]${MORE}`, `${LESS}?xml ?${MORE}`,
]

/** The same numbers from 0 to 1 at every run, by their seed. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A name of `count` pieces, the same for the same seed. */
function nameOf(seed: number, count: number): string {
  const next = seeded(seed)
  return Array.from({ length: count }, () => PIECES[Math.floor(next() * PIECES.length)]).join('')
}

/** Three shapes on one layer, the first with a diagram inside. */
function drawing(name: string, shape: string, inside: string): ArchDocument {
  const doc = createDocument(name)
  const layerId = doc.layers[0].id
  doc.nodes.one = { ...createNode({ id: 'one', layerId, label: shape }), explodesTo: 'd1' }
  doc.nodes.two = createNode({ id: 'two', layerId, label: 'Two', x: 400 })
  doc.nodes.three = createNode({ id: 'three', layerId, label: 'Three', x: 800 })
  doc.diagrams = { d1: { ...createDocument('In'), id: 'd1', name: inside } }
  return doc
}

/** A drawing as the reader of a file hands it over. */
const readAsAFile = (doc: ArchDocument): ArchDocument => parseDocument(serializeDocument(doc)).doc

/** The document of a drawing as HTML, with the SVG file of every picture that it asks for. */
function pageOf(doc: ArchDocument): { html: string; files: string[] } {
  const document = designDocument(doc, { made: MADE })
  const pictures: Record<string, string> = {}
  for (const picture of picturesAsked(document)) {
    const shown = picture.diagram === null ? flattenToRoot(doc) : diagramAsDocument(doc, picture.diagram)
    if (shown) pictures[picture.key] = renderSvg(shown, { layerIds: picture.layer === undefined ? shown.layers.map((layer) => layer.id) : [picture.layer] }).svg
  }
  return { html: documentHtml(document, pictures), files: Object.values(pictures) }
}

interface Drawn {
  /** How many elements of each name. */
  count: Map<string, number>
  attributes: Set<string>
  /** The words of every text element, in order. */
  texts: string[]
  /** The words of every title but a picture's own. */
  titles: string[]
}

function drawnIn(roots: readonly Element[]): Drawn {
  const drawn: Drawn = { count: new Map(), attributes: new Set(), texts: [], titles: [] }
  for (const root of roots) {
    for (const element of [root, ...root.querySelectorAll('*')]) {
      const name = element.namespaceURI === SVG ? element.localName : `${element.localName}, no element of SVG`
      drawn.count.set(name, (drawn.count.get(name) ?? 0) + 1)
      for (const attribute of element.attributes) drawn.attributes.add(attribute.name.toLowerCase())
      if (name === 'text') drawn.texts.push(element.textContent)
      if (name === 'title' && element.parentElement !== root) drawn.titles.push(element.textContent)
    }
  }
  return drawn
}

/** What the page adds to a picture: its name for a reader who cannot see it, and, where it is laid in parts, the other parts' view of the first. */
const ADDED_ELEMENTS = ['use']
const ADDED_ATTRIBUTES = ['role', 'aria-label', 'href']

function expectEveryShapeLaid(doc: ArchDocument): void {
  const { html, files } = pageOf(doc)
  const page = new DOMParser().parseFromString(html, 'text/html')
  const laid = drawnIn([...page.querySelectorAll('figure svg')])
  const file = drawnIn(files.map((svg) => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement))
  const inParts = page.querySelectorAll('figure > svg > g[id$="-whole"]').length
  expect(files.length).toBeGreaterThan(0)
  expect(page.querySelectorAll('figure').length, 'a figure for each picture at least').toBeGreaterThanOrEqual(files.length)
  expect({ path: laid.count.get('path'), text: laid.count.get('text'), g: laid.count.get('g') }).toEqual({ path: file.count.get('path'), text: file.count.get('text'), g: (file.count.get('g') ?? 0) + inParts || undefined })
  expect(laid.texts).toEqual(file.texts)
  expect(laid.titles).toEqual(file.titles)
  expect([...laid.count.keys()].filter((name) => !file.count.has(name) && !ADDED_ELEMENTS.includes(name))).toEqual([])
  expect([...laid.attributes].filter((name) => !file.attributes.has(name) && !ADDED_ATTRIBUTES.includes(name))).toEqual([])
}

describe('the picture inside the page, tag by tag', () => {
  const words = `a xmlns${EQUALS}${QUOTE}b${QUOTE} data-a${EQUALS}${QUOTE}c${QUOTE} id${EQUALS}${QUOTE}d${QUOTE} href${EQUALS}${QUOTE}#e${QUOTE} url(#f) ${APOSTROPHE}`

  it('passes the words of a title and of a text to the letter', () => {
    const svg = `<svg><title>${words}</title><text x="1">${words}</text><g><title>${words}</title></g></svg>`
    expect(inlineSvg(svg, 1)).toBe(svg)
  })

  it('passes the value of an attribute that names no id to the letter', () => {
    const value = words.replaceAll(QUOTE, `${AND}quot;`)
    expect(inlineSvg(`<svg><g aria-label="${value}" id="c"/></svg>`, 1)).toBe(`<svg><g aria-label="${value}" id="p1-c"/></svg>`)
  })

  it('reads a value in either kind of quotes', () => {
    expect(inlineSvg(`<svg xmlns='a'><g id='b' fill='url(#c)' font-family='"A", serif'/><use href='#b'/></svg>`, 3)).toBe(`<svg><g id='p3-b' fill='url(#p3-c)' font-family='"A", serif'/><use href='#p3-b'/></svg>`)
  })

  it('leaves a comment and a stretch of character data as they are', () => {
    const aside = `<!-- <g id="a" data-a="b"/> --><style><![CDATA[ <g id="a"/> ]]></style>`
    expect(inlineSvg(`<svg>${aside}<g id="a"/></svg>`, 1)).toBe(`<svg>${aside}<g id="p1-a"/></svg>`)
  })
})

describe('the picture of the design document as HTML against the SVG file of the same drawing', () => {
  const said = `a xmlns${EQUALS}${QUOTE}`

  it.each([
    ['the name of the drawing', drawing(said, 'One', 'In')],
    ['the name of a diagram inside', drawing('Drawing', 'One', said)],
    ['the name of a diagram inside, read as a file', readAsAFile(drawing('Drawing', 'One', said))],
    ['the name of a shape', drawing('Drawing', said, 'In')],
  ])('holds every shape whatever %s says', (_where, doc) => {
    expectEveryShapeLaid(doc)
  })

  it.each(Array.from({ length: 200 }, (_, at) => at))('holds every shape under the made name %i', (at) => {
    const name = nameOf(at + 1, 3 + (at % 8))
    expectEveryShapeLaid(drawing(at % 4 === 0 ? name : 'Drawing', at % 4 === 1 ? name : 'One', at % 4 >= 2 ? name : 'In'))
  })

  it('holds every shape under a name of a million letters that the reader of a file cut', () => {
    const long = nameOf(7, 1 << 18).slice(0, 1 << 20)
    const doc = readAsAFile(drawing(long, long, long))
    expect(doc.name.length).toBeLessThan(long.length)
    expectEveryShapeLaid(doc)
  })

  it('cuts a picture in as many parts whatever a name inside says of a size', () => {
    const parts = (inside: string): number => new DOMParser().parseFromString(pageOf(drawing('Drawing', 'One', inside)).html, 'text/html').querySelectorAll('figure').length
    expect(parts(` font-size${EQUALS}${QUOTE}0.01${QUOTE}`)).toBe(parts('In'))
  })

  it.each(SAMPLES.map((sample) => sample.id))('holds every shape of the example %s', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error('no example')
    expectEveryShapeLaid(doc)
  })
})
