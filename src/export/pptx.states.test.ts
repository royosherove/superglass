// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { rotatePoint } from './flat/path'
import { markParts } from './flat/symbols'
import { nestedDocument } from './flat/testDiagrams'
import type { FlatShape } from './flat/types'
import { buildPptx, heldByDeck } from './pptx'
import type { PptxOptions } from './pptx'

/*
 * A deck draws the states of the shapes: each shape that has a state wears its mark at its bottom left, a slide
 * carries the key of the states that it shows under the drawing, and the selection pane says the state beside
 * the shape. The deck of a drawing with no state is written as it was.
 */

/** English Metric Units, in which a slide says every place and size, to an inch. */
const EMU = 914400
/** Places of a slide are written to a ten thousandth of an inch. */
const NEAR = 400

/** Three shapes of three kinds, each with the same state. */
function drawingOfThree(state = 'built'): ArchDocument {
  const doc = createDocument('States')
  ;(['box', 'diamond', 'zone'] as const).forEach((kind, at) => {
    doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, kind, layerId: doc.layers[0].id, label: `S${at}`, x: at * 300 }), state }
  })
  return doc
}

/** The same drawing with no state on any shape. */
function withNoState(doc: ArchDocument): ArchDocument {
  const bare = structuredClone(doc)
  for (const node of Object.values(bare.nodes)) delete node.state
  return bare
}

/** One object of a slide, as the selection pane names it and where it lies. */
interface Laid {
  name: string
  /** Its frame in EMU, and its turn in degrees. */
  x: number
  y: number
  width: number
  height: number
  turn: number
  /** A preset by its name, or `custGeom` with how many lines it begins and how many curves it has. */
  geometry: string
  begun: number
  curves: number
  text: string
  linked: boolean
}

/** The objects of one slide in the order in which they lie, read by a parser that takes no XML that is not well formed. */
function laidOn(xml: string): Laid[] {
  const parsed = new DOMParser().parseFromString(xml, 'application/xml')
  expect(parsed.querySelector('parsererror')).toBeNull()
  const first = (within: Element, tag: string) => within.getElementsByTagName(tag)[0]
  return [...parsed.getElementsByTagName('p:sp'), ...parsed.getElementsByTagName('p:pic')].map((object) => {
    const said = first(object, 'p:cNvPr')
    const frame = first(object, 'a:xfrm')
    const number = (tag: string, attribute: string) => Number(first(frame, tag).getAttribute(attribute))
    return {
      name: said.getAttribute('name') ?? '',
      x: number('a:off', 'x'),
      y: number('a:off', 'y'),
      width: number('a:ext', 'cx'),
      height: number('a:ext', 'cy'),
      turn: Number(frame.getAttribute('rot') ?? 0) / 60000,
      geometry: first(object, 'a:prstGeom')?.getAttribute('prst') ?? 'custGeom',
      begun: object.getElementsByTagName('a:moveTo').length,
      curves: object.getElementsByTagName('a:cubicBezTo').length,
      text: [...object.getElementsByTagName('a:t')].map((run) => run.textContent).join(''),
      linked: said.getElementsByTagName('a:hlinkClick').length > 0,
    }
  })
}

/** Every file of a deck but the one that says when it was made, by its name. */
async function filesOf(doc: ArchDocument, options: PptxOptions = {}): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, options)).arrayBuffer())
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir && name !== 'docProps/core.xml')
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await zip.files[name].async('string')] as const)))
}

/** The slides of the drawing alone: no title slide and no title, the page of all layers first. */
async function slidesOf(doc: ArchDocument): Promise<Laid[][]> {
  const files = await filesOf(doc, { slideTitles: false })
  const count = Object.keys(files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).length
  return Array.from({ length: count }, (_, at) => laidOn(files[`ppt/slides/slide${at + 1}.xml`]))
}

const named = (slide: readonly Laid[], name: string): Laid => {
  const found = slide.filter((laid) => laid.name === name)
  expect(found.map((laid) => laid.name)).toEqual([name])
  return found[0]
}
const middle = (laid: Laid) => ({ x: laid.x + laid.width / 2, y: laid.y + laid.height / 2 })
/** What of a slide is the key of its states. */
const ofKey = (slide: readonly Laid[]) => slide.filter((laid) => laid.name.startsWith('Key: '))
/** What of a slide says a state beside a shape. */
const ofMarks = (slide: readonly Laid[]) => slide.filter((laid) => laid.name.includes('(state '))

describe('the deck of a drawing with no state', () => {
  /** Shapes of six kinds, one of them turned, with a connector: nothing of it has a state. */
  function plain(): ArchDocument {
    const doc = createDocument('Plain')
    doc.id = 'd_plain'
    doc.layers[0].id = 'l_plain'
    ;(['box', 'diamond', 'zone', 'cloud', 'person', 'cylinder'] as const).forEach((kind, at) => {
      doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, kind, layerId: 'l_plain', label: `S${at}`, x: at * 300 }), ...(at === 1 && { rotation: 30 }) }
    })
    doc.edges.e = createEdge({ id: 'e', source: 's0', target: 's1', label: 'to' })
    return doc
  }

  it('is written as it was before a deck drew a state, file for file: a change that means to move the deck writes these letters anew', async () => {
    const files = await filesOf(plain())
    const letters = createHash('sha256')
    for (const name of Object.keys(files).sort()) letters.update(`${name}\n${files[name]}\n`)
    expect(`${Object.keys(files).length} ${letters.digest('hex').slice(0, 16)}`).toBe('23 57bd6d8bd54311ea')
  })

  it('has no mark, no key and no more to count than the drawing holds', async () => {
    const doc = withNoState(drawingOfThree())
    const [slide] = await slidesOf(doc)
    expect(ofMarks(slide)).toEqual([])
    expect(ofKey(slide)).toEqual([])
    expect(heldByDeck(doc)).toBe(3)
  })
})

describe('the mark of a state on a slide', () => {
  it('names the mark of each shape after the shape with its state in brackets, and its form after that, and leaves the name of the shape', async () => {
    const [slide] = await slidesOf(drawingOfThree())
    expect(ofMarks(slide).map((laid) => laid.name)).toEqual(['S2 (state built)', 'S2 (state built), form', 'S0 (state built)', 'S0 (state built), form', 'S1 (state built)', 'S1 (state built), form'])
    for (const name of ['S0', 'S1', 'S2']) named(slide, name)
  })

  it('seats the mark where the SVG seats it: at the bottom left of the shape, as wide as there, and turned with a turned shape', async () => {
    const doc = drawingOfThree()
    doc.nodes.s0.rotation = 30
    const [slide] = await slidesOf(doc)
    const shapes = buildFlatDiagram(doc, { states: true }).layers[0].shapes
    for (const shape of shapes) {
      const [mark] = shape.marks as NonNullable<FlatShape['marks']>
      // A turned preset carries its name in a text box of its own; the body keeps the name of the shape.
      const body = named(slide, shape.name)
      const scale = body.width / shape.width
      const plate = named(slide, `${shape.name} (state built)`)
      const seat = rotatePoint({ x: mark.x, y: mark.y }, shape.rotation)
      expect(mark.x).toBeLessThan(0)
      expect(mark.y).toBeGreaterThan(0)
      expect(plate.geometry).toBe('ellipse')
      expect(Math.abs(middle(plate).x - (middle(body).x + seat.x * scale))).toBeLessThan(NEAR)
      expect(Math.abs(middle(plate).y - (middle(body).y + seat.y * scale))).toBeLessThan(NEAR)
      expect(Math.abs(plate.width - 2 * mark.radius * scale)).toBeLessThan(NEAR)
      expect(plate.turn).toBe(body.turn)
      expect(named(slide, `${shape.name} (state built), form`).turn).toBe(body.turn)
    }
    expect(named(slide, 'S0').turn).toBe(30)
  })

  it.each(['planned', 'built', 'tested', 'open', 'closed', 'in review'] as const)('draws the form of %s from the lines of the one painter of a mark: as many closed lines and as many curves', async (state) => {
    const [slide] = await slidesOf(drawingOfThree(state))
    const [mark] = buildFlatDiagram(drawingOfThree(state), { states: true }).layers[0].shapes[0].marks as NonNullable<FlatShape['marks']>
    const [, painted] = markParts(mark.form, 0, 0, 10)
    const form = named(slide, `S0 (state ${state}), form`)
    expect(form.geometry).toBe('custGeom')
    expect(form.begun).toBe(painted.path.filter((step) => step.op === 'M').length)
    expect(form.curves).toBe(painted.path.filter((step) => step.op === 'C').length)
    expect(form.begun).toBeGreaterThan(0)
  })

  it('writes no mark on a shape that is too small for one, and none of a state that is blank', async () => {
    const doc = drawingOfThree()
    doc.nodes.s0.size = { ...doc.nodes.s0.size, width: 20 }
    doc.nodes.s1.state = '  '
    const [slide] = await slidesOf(doc)
    expect(ofMarks(slide).map((laid) => laid.name)).toEqual(['S2 (state built)', 'S2 (state built), form'])
  })

  it('makes the mark of a shape with a diagram inside a way into that diagram, as every piece of the shape', async () => {
    const doc = nestedDocument()
    const orders = Object.values(doc.nodes).find((node) => node.label === 'Orders')
    if (!orders) throw new Error('The shape Orders is gone.')
    orders.state = 'tested'
    const [slide] = await slidesOf(doc)
    expect(named(slide, 'Orders (diagram inside)').linked).toBe(true)
    expect(named(slide, 'Orders (state tested)').linked).toBe(true)
    expect(named(slide, 'Orders (state tested), form').linked).toBe(true)
  })
})

describe('the key of the states on a slide', () => {
  /** Two layers: two built shapes on the lower one, a planned one on the upper. */
  function twoLayers(): ArchDocument {
    const doc = createDocument('States')
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.a = { ...createNode({ id: 'a', layerId: doc.layers[0].id, label: 'A' }), state: 'built' }
    doc.nodes.b = { ...createNode({ id: 'b', layerId: doc.layers[0].id, label: 'B', x: 300 }), state: 'Built' }
    doc.nodes.c = { ...createNode({ id: 'c', layerId: upper.id, label: 'C', x: 600 }), state: 'planned' }
    return doc
  }

  it('lists on each slide the states of its own shapes: the title, then a mark and its words a row', async () => {
    const [all, upper, lower] = await slidesOf(twoLayers())
    expect(ofKey(all).map((laid) => laid.name)).toEqual(['Key: States', 'Key: planned', 'Key: planned, form', 'Key: planned (1)', 'Key: built', 'Key: built, form', 'Key: built (2)'])
    expect(ofKey(upper).map((laid) => laid.name)).toEqual(['Key: States', 'Key: planned', 'Key: planned, form', 'Key: planned (1)'])
    expect(ofKey(lower).map((laid) => laid.name)).toEqual(['Key: States', 'Key: built', 'Key: built, form', 'Key: built (2)'])
    expect(named(all, 'Key: States').text).toBe('States')
    expect(named(all, 'Key: built (2)').text).toBe('built (2)')
    expect(named(all, 'Key: built').geometry).toBe('ellipse')
    expect(named(all, 'Key: built, form').geometry).toBe('custGeom')
  })

  it('lays the key under the drawing at the left, inside the slide, its rows side by side under a drawing that is wide', async () => {
    const [all] = await slidesOf(twoLayers())
    const shapes = ['A', 'B', 'C'].map((name) => named(all, name))
    const key = ofKey(all)
    const foot = Math.max(...shapes.map((laid) => laid.y + laid.height))
    for (const laid of key) {
      expect(laid.y).toBeGreaterThan(foot)
      expect(laid.y + laid.height).toBeLessThanOrEqual(7.5 * EMU)
    }
    const title = named(all, 'Key: States')
    const planned = named(all, 'Key: planned (1)')
    const built = named(all, 'Key: built (2)')
    expect(title.x).toBeLessThan(middle(shapes[0]).x)
    expect(named(all, 'Key: planned').x).toBeLessThan(middle(shapes[0]).x)
    expect(middle(planned).y).toBeGreaterThan(middle(title).y)
    // The second row stands on the line of the first, after its words.
    expect(Math.abs(middle(built).y - middle(planned).y)).toBeLessThan(NEAR)
    expect(named(all, 'Key: built').x).toBeGreaterThan(planned.x)
    // The mark of a row stands before its words, on their line.
    expect(named(all, 'Key: built').x + named(all, 'Key: built').width).toBeLessThanOrEqual(built.x)
    expect(Math.abs(middle(named(all, 'Key: built')).y - middle(built).y)).toBeLessThan(NEAR)
  })

  it('says how many states more a slide shows than the key has rows', async () => {
    const doc = createDocument('States')
    for (let at = 0; at < 10; at++) doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, layerId: doc.layers[0].id, label: `S${at}`, x: at * 300 }), state: `stage ${at}` }
    const [slide] = await slidesOf(doc)
    expect(ofKey(slide).filter((laid) => laid.text !== '').map((laid) => laid.text)).toEqual(['States', ...Array.from({ length: 8 }, (_, at) => `stage ${at} (1)`), 'and 2 more'])
  })
})

describe('a word of a stranger as a state in a deck', () => {
  /** Marks that a file of XML escapes or cannot carry, each by its number: a quote, an ampersand, angle brackets, an apostrophe, a bell, a line break, a mark that turns the direction, the first half of a pair alone. */
  const hostile = String.fromCodePoint(0x22, 0x26, 0x3c, 0x62, 0x3e, 0x27, 0x07, 0x0a, 0x202e, 0x78) + String.fromCharCode(0xd83d) + String.fromCodePoint(0x79)

  it('is written as text alone on one line: every slide is well formed and the pane and the key say the word as a state is said', async () => {
    const doc = drawingOfThree(hostile)
    // What is left of it: the bell, the turning mark and the lone half are gone, and the line break is a blank.
    const said = String.fromCodePoint(0x22, 0x26, 0x3c, 0x62, 0x3e, 0x27, 0x20, 0x78, 0x79)
    const slides = await slidesOf(doc)
    expect(slides.length).toBeGreaterThan(0)
    for (const slide of slides) {
      expect(ofMarks(slide).map((laid) => laid.name)).toEqual(['s2', 's0', 's1'].flatMap((id) => [`${doc.nodes[id].label} (state ${said})`, `${doc.nodes[id].label} (state ${said}), form`]))
      expect(ofKey(slide).map((laid) => laid.name)).toEqual(['Key: States', `Key: ${said}`, `Key: ${said}, form`, `Key: ${said} (3)`])
      expect(named(slide, `Key: ${said} (3)`).text).toBe(`${said} (3)`)
    }
  })

  it('is cut where a state ends, in the pane and in the key', async () => {
    const long = 'w'.repeat(STATE_MAX_LENGTH + 30)
    const [slide] = await slidesOf(drawingOfThree(long))
    const cut = 'w'.repeat(STATE_MAX_LENGTH)
    named(slide, `S0 (state ${cut})`)
    expect(named(slide, `Key: ${cut} (3)`).text).toBe(`${cut} (3)`)
  })
})

describe('what a deck with states counts', () => {
  it('holds a mark for each stated shape and a line of the key for each state more than the drawing with none', () => {
    const doc = drawingOfThree()
    expect(heldByDeck(doc)).toBe(heldByDeck(withNoState(doc)) + 3 + 1)
    doc.nodes.s0.state = 'planned'
    expect(heldByDeck(doc)).toBe(heldByDeck(withNoState(doc)) + 3 + 2)
  })

  it('says before the first slide how much its slides draw: on each slide the marks of its shapes and the lines of its key more', async () => {
    const drawn = async (doc: ArchDocument): Promise<number> => {
      let said = -1
      await buildPptx(doc, { beforeDrawing: (count) => void (said = count) })
      return said
    }
    const doc = drawingOfThree()
    expect(await drawn(doc)).toBe((await drawn(withNoState(doc))) + 3 + 1)
  })
})
