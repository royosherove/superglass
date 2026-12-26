// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { CUT_CORNER, radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, NodeItem, ShapeKind } from '../model/types'
import { BRACKETS, TAB } from '../model/zoneWords'
import { loadSample, SAMPLES } from '../samples'
import { buildFlatDiagram } from './flat/build'
import { pathBox } from './flat/path'
import type { Box } from './flat/path'
import { singleLine } from './flat/pptxSlide'
import { TAB_ROLE, turnedPath, WALL_ROLE } from './flat/symbols'
import type { FlatLabel, FlatPart, FlatShape } from './flat/types'
import { deckObjects, EMU_A_POINT, lettersOf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'
import { paragraphsIn, slidesOf } from './testing/slideParagraphs'
import { outsideWall, zoneOnSlides } from './testing/zoneOnSlide'

/*
 * A zone whose style lays its title on a tab, on a slide of a deck: the plate that the flat shape draws under the
 * title is one closed freeform, the first object of the zone, in the paint of the wall; the title is a level text
 * box and the sign a picture where the flat shape laid them. A zone that draws no tab is written as it was.
 */

const PADDOCK = { width: 360, depth: 240 }
const STRAW = '#c9a646'

interface Stands {
  turn?: number
  label?: string
  size?: { width: number; depth: number }
  kind?: ShapeKind
  concept?: string
}

/** A drawing of one shape, "Paddock", whose style lays its title on a tab and says these `words` beside. */
function farm(words: Record<string, unknown> = {}, { turn = 0, label = 'Paddock', size = PADDOCK, kind = 'zone', concept }: Stands = {}): ArchDocument {
  const doc = createDocument('Farm')
  doc.settings.shapeTheme = CLASSIC_THEME
  const made = createNode({ id: 'n_paddock', layerId: doc.layers[0].id, kind, label, size })
  doc.nodes.n_paddock = { ...made, rotation: turn, ...(concept && { concept }), style: { ...made.style, fill: STRAW, titleAs: TAB, ...words } as NodeItem['style'] }
  return doc
}

/** The same drawing with no word of where a title lies. */
function unsaid(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  for (const node of Object.values(copy.nodes)) delete (node.style as { titleAs?: string }).titleAs
  return copy
}

const flatOf = (doc: ArchDocument, id = 'n_paddock'): FlatShape => {
  const shape = buildFlatDiagram(doc)
    .layers.flatMap((layer) => layer.shapes)
    .find((one) => one.id === id)
  if (!shape) throw new Error(`no flat shape ${id}`)
  return shape
}

const plateOf = (shape: FlatShape): FlatPart => shape.parts.find((part) => part.role === TAB_ROLE) as FlatPart

/** The plate of a flat shape as it lies level on the page, counted from the middle of the shape as it stands. */
const levelPlate = (shape: FlatShape): Box => pathBox(turnedPath(plateOf(shape).path, shape.rotation)) as Box

/** A slide writes each edge of a frame to a ten-thousandth of an inch: so many of the lengths of its file. */
const GRAIN = (72 * EMU_A_POINT) / 10_000

const isTab = (object: SlideObject): boolean => object.name.endsWith(` (${TAB_ROLE})`)
const isFloor = (object: SlideObject): boolean => object.xml.includes('prst="roundRect"')
const isTitle = (object: SlideObject): boolean => object.name.endsWith(' (label)')

/** By how many quarter turns the file turns an object. */
const quarters = ({ xml }: SlideObject): number => Number(/<a:xfrm[^>]* rot="(-?\d+)"/.exec(xml)?.[1] ?? 0) / 5_400_000

/** The box of an object as it is seen: turned a quarter about its middle, its width lies where its depth lay. */
function seen(object: SlideObject): Box {
  const { box } = object
  if (Math.round(quarters(object)) % 2 === 0) return box
  const [x, y, halfWide, halfDeep] = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.maxY - box.minY) / 2, (box.maxX - box.minX) / 2]
  return { minX: x - halfWide, minY: y - halfDeep, maxX: x + halfWide, maxY: y + halfDeep }
}

/** The points of a freeform that the file does not turn, in the lengths of the file, and how its path is made. */
function outlineOf({ box, xml }: SlideObject): { points: Array<{ x: number; y: number }>; lines: number; curves: number; closed: boolean } {
  const points = [...xml.matchAll(/<a:pt x="(-?\d+)" y="(-?\d+)"/g)].map(([, x, y]) => ({ x: box.minX + Number(x), y: box.minY + Number(y) }))
  const count = (tag: string): number => xml.split(`<a:${tag}>`).length - 1
  return { points, lines: count('moveTo') + count('lnTo'), curves: count('cubicBezTo'), closed: /<a:close\s*\/>/.test(xml) }
}

/** The colour and the strength of the fill of an object, as the file says them, and whether it says a line. */
const paintOf = ({ xml }: SlideObject): { fill: string | undefined; line: boolean } => ({ fill: /<a:solidFill>.*?<\/a:solidFill>/.exec(xml.slice(xml.indexOf('</a:custGeom>')))?.[0], line: !xml.includes('<a:ln></a:ln>') })

/** A name or a text of a slide as it reads: the file writes five letters by their names. */
const unescaped = (letters: string): string => letters.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

const linesOf = ({ xml }: SlideObject): string[] => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(([, text]) => unescaped(text))

/** A zone of a slide, read back: its objects in the order of the slide, and how a box of the slide reads in units of the drawing from the middle of the zone. */
interface ZoneRead {
  objects: SlideObject[]
  tabs: SlideObject[]
  floor: SlideObject
  title: SlideObject | undefined
  /** How many lengths of the file a unit of the drawing is. */
  unit: number
  inUnits: (box: Box) => Box
  /** Two grains of the slide in units of the drawing: an edge is a place and a length, each written to a grain. */
  grain: number
}

function zoneRead(slide: SlideObject[], flat: Pick<FlatShape, 'name' | 'width'>): ZoneRead {
  const name = singleLine(flat.name)
  const objects = slide.filter((object) => unescaped(object.name) === name || unescaped(object.name).startsWith(`${name} (`))
  const floor = objects.find(isFloor) as SlideObject
  const unit = (floor.box.maxX - floor.box.minX) / flat.width
  const [x, y] = [(floor.box.minX + floor.box.maxX) / 2, (floor.box.minY + floor.box.maxY) / 2]
  const inUnits = (box: Box): Box => ({ minX: (box.minX - x) / unit, minY: (box.minY - y) / unit, maxX: (box.maxX - x) / unit, maxY: (box.maxY - y) / unit })
  return { objects, tabs: objects.filter(isTab), floor, title: objects.find(isTitle), unit, inUnits, grain: (2 * GRAIN) / unit }
}

function expectBox(got: Box, want: Box, within: number, says: string): void {
  for (const side of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(Math.abs(got[side] - want[side]), `${says}: ${side} ${got[side]} for ${want[side]}`).toBeLessThanOrEqual(within)
}

/** Holds the plate and the title of a zone on its slide against the flat shape: one plate, the first object, where the flat part lies; the title level where the flat label lies, with its lines. */
function expectTabAsFlat(read: ZoneRead, flat: FlatShape, says: string): void {
  expect(read.tabs, `${says}: one object of the tab`).toHaveLength(1)
  expect(read.objects[0], `${says}: the first object of the zone`).toBe(read.tabs[0])
  expectBox(read.inUnits(seen(read.tabs[0])), levelPlate(flat), read.grain, `${says}: the plate`)
  const label = flat.label as FlatLabel
  expect(linesOf(read.floor), `${says}: the rounded rectangle bears no text`).toEqual([])
  expect(read.objects.filter(isTitle), `${says}: one text box of the title`).toHaveLength(1)
  const title = read.title as SlideObject
  expect(quarters(title), `${says}: the title lies level`).toBe(0)
  expect(linesOf(title), `${says}: the lines of the drawing`).toEqual(label.lines.filter((line) => line !== ''))
  const seat = read.inUnits(title.box)
  expect(Math.abs(seat.minX - label.x), `${says}: the title from the west`).toBeLessThanOrEqual(read.grain)
  expect(Math.abs(seat.minY - label.y), `${says}: the title from the north`).toBeLessThanOrEqual(read.grain)
}

const FRAMES: Array<[what: string, words: Record<string, unknown>]> = [
  ['a wall', {}],
  ['dashes', { dash: 'dashed' }],
  ['brackets', { frame: BRACKETS }],
]

const ROUND: Array<[what: string, radius: number, size: { width: number; depth: number }]> = [
  ['a radius of 60', 60, PADDOCK],
  ['a pill', 100, { width: 440, depth: 200 }],
  ['a circle', 130, { width: 260, depth: 260 }],
]

const QUARTER_TURNS = [90, 180, 270, -90]

const NO_TAB: Array<[what: string, drawing: () => ArchDocument]> = [
  ['cut corners', () => farm({ corner: CUT_CORNER })],
  ['a turn of 30', () => farm({}, { turn: 30 })],
  ['a name of blanks', () => farm({}, { label: '   ' })],
  ['a word under titleAs that is no tab', () => farm({ titleAs: 'ribbon' })],
  ['the word on a box', () => farm({}, { kind: 'box' })],
]

/** A name with the letters that a slide escapes, then a line break, then a word: made from code points. */
const ESCAPED = `${String.fromCodePoint(0x3c, 0x68, 0x3e, 0x26, 0x22, 0x27)}${String.fromCodePoint(0x0a)}Hay`

const TITLES: Array<[what: string, label: string]> = [
  ['an empty line', 'Hay\n\nloft'],
  ['three lines', 'Hay\nloft\nladder'],
  ['the letters that a slide escapes and a line break', ESCAPED],
]

const BARN = 'Threshing barn'

/** A zone far wider than a page, with stalls along it: its deck shows it whole and then in parts. */
function barn(words: Record<string, unknown> = {}, label = BARN): ArchDocument {
  const doc = createDocument('Long barn')
  doc.settings.shapeTheme = CLASSIC_THEME
  const layerId = doc.layers[0].id
  const zone = createNode({ id: 'n_barn', kind: 'zone', layerId, label, x: 2400, z: 0, size: { width: 5400, depth: 640 } })
  doc.nodes.n_barn = { ...zone, style: { ...zone.style, titleAs: TAB, ...words } as NodeItem['style'] }
  for (let at = 0; at < 13; at++) doc.nodes[`n_stall${at}`] = createNode({ id: `n_stall${at}`, kind: 'box', layerId, label: `Stall ${at}`, x: 400 * at, z: 0 })
  return doc
}

/** The paddock with a gate so far east that the slide of the whole drawing makes the plate smaller than a grain. */
function speck(): ArchDocument {
  const doc = farm()
  doc.nodes.n_gate = createNode({ id: 'n_gate', kind: 'box', layerId: doc.layers[0].id, label: 'Far gate', x: 12_000_000, z: 0 })
  return doc
}

/** The paddock with a diagram inside it, which holds a zone with its title on a tab, "Pen". */
function opened(): ArchDocument {
  const doc = farm()
  const inner = newSubDiagram('In the paddock', 'g_in_paddock')
  const layerId = inner.layers[0].id
  inner.nodes.n_trough = createNode({ id: 'n_trough', layerId, label: 'Trough' })
  const pen = createNode({ id: 'n_pen', kind: 'zone', layerId, label: 'Pen', x: 0, z: 320, size: { width: 300, depth: 200 } })
  inner.nodes.n_pen = { ...pen, style: { ...pen.style, titleAs: TAB } as NodeItem['style'] }
  doc.diagrams = { [inner.id]: inner }
  doc.nodes.n_paddock = { ...doc.nodes.n_paddock, explodesTo: inner.id }
  return doc
}

const named = (slide: SlideObject[], name: string): SlideObject[] => slide.filter((object) => object.name === name)

describe('the tab of a zone on a slide', () => {
  it.each(FRAMES)('with %s is one closed freeform with no line, the first object of the zone, where the flat shape draws its plate', async (what, words) => {
    const doc = farm(words)
    const flat = flatOf(doc)
    const read = zoneRead(await slideObjects(doc), flat)
    expectTabAsFlat(read, flat, what)
    const [tab] = read.tabs
    const outline = outlineOf(tab)
    expect(tab.xml).toContain('<a:custGeom>')
    expect(outline.closed).toBe(true)
    expect(outline.lines + outline.curves).toBe(plateOf(flat).path.length - 1)
    expect(paintOf(tab).line).toBe(false)
    expect(paintOf(tab).fill).toContain(`<a:srgbClr val="${STRAW.slice(1).toUpperCase()}"><a:alpha val="${Math.round((plateOf(flat).fillOpacity ?? 1) * 100) * 1000}"/>`)
    // The plate begins inside the frame of the zone and lies before its floor; the kerb comes after the floor as before.
    expect(read.inUnits(tab.box).minX).toBeGreaterThan(-PADDOCK.width / 2)
    expect(read.objects.indexOf(tab)).toBeLessThan(read.objects.indexOf(read.floor))
    const kerbs = read.objects.filter((object) => / \((dashes|brackets \d)\)$/.test(object.name))
    expect(kerbs).toHaveLength(what === 'a wall' ? 0 : what === 'dashes' ? 1 : 4)
    for (const kerb of kerbs) expect(read.objects.indexOf(kerb)).toBeGreaterThan(read.objects.indexOf(read.floor))
  })

  it('wears the colour and the strength of the wall of its slide', async () => {
    const read = zoneRead(await slideObjects(farm()), flatOf(farm()))
    const wall = read.objects.find((object) => object.name === `Paddock (${WALL_ROLE})`) as SlideObject
    expect(paintOf(read.tabs[0]).fill).toBe(paintOf(wall).fill)
    expect(read.objects.map((object) => object.name)).toEqual(['Paddock (tab)', 'Paddock (wall)', 'Paddock', 'Paddock (label)'])
  })

  it('ends east and south of the words of a title that is shorter than its row', async () => {
    const doc = farm()
    const flat = flatOf(doc)
    const label = flat.label as FlatLabel
    const read = zoneRead(await slideObjects(doc), flat)
    const [plate, seat] = [read.inUnits(read.tabs[0].box), read.inUnits((read.title as SlideObject).box)]
    expect(plate.maxX - (seat.minX + label.width)).toBeCloseTo(12, 1)
    expect(plate.maxY - (seat.minY + label.height)).toBeCloseTo(6, 1)
    // The title of a zone with a wall begins on the wall, 12 in and down, and its plate inside the wall, 16 in and down.
    expect([plate.minX - seat.minX, plate.minY - seat.minY].map((length) => Math.round(length * 10) / 10)).toEqual([4, 4])
  })

  it('ends at the wall under a title that fills its row, which ends 12 before the edge of the zone', async () => {
    const doc = farm({}, { label: 'Paddock of the grey mares and of the foals that were born in the spring' })
    const flat = flatOf(doc)
    const label = flat.label as FlatLabel
    const read = zoneRead(await slideObjects(doc), flat)
    expectTabAsFlat(read, flat, 'a long title')
    expect(label.lines.length).toBeGreaterThan(1)
    const [plate, seat] = [read.inUnits(read.tabs[0].box), read.inUnits((read.title as SlideObject).box)]
    expect(plate.maxX).toBeCloseTo(PADDOCK.width / 2 - 16, 1)
    expect(seat.minX + label.width).toBeLessThanOrEqual(PADDOCK.width / 2 - 12 + read.grain)
    expect(plate.maxY - (seat.minY + label.height)).toBeCloseTo(6, 1)
  })

  it('bears the sign of the zone where the flat shape seats it, on the plate', async () => {
    const doc = farm({ radius: 60 }, { concept: 'aws-account' })
    await officialArtReady(doc)
    const flat = flatOf(doc)
    const [sign, label] = [flat.sign as NonNullable<FlatShape['sign']>, flat.label as FlatLabel]
    const [seats] = await zoneOnSlides(doc, { name: 'Paddock', radius: 60, turn: 0, measure: ['zone', PADDOCK.width] })
    const corner = { x: -PADDOCK.width / 2, y: -PADDOCK.depth / 2 }
    expect(seats.sign?.in).toBeCloseTo(sign.x - sign.radius - corner.x, 1)
    expect(seats.sign?.down).toBeCloseTo(sign.y - sign.radius - corner.y, 1)
    expect(seats.box?.in).toBeCloseTo(label.x - corner.x, 1)
    expect(seats.box?.down).toBeCloseTo(label.y - corner.y, 1)
    expect(seats.ownText).toBeNaN()
    const plate = levelPlate(flat)
    expect(plate.maxX).toBeGreaterThan(sign.x + sign.radius)
    expect(plate.maxY).toBeGreaterThan(sign.y + sign.radius)
    expectTabAsFlat(zoneRead((await deckObjects(doc))[1], flat), flat, 'a zone with a sign')
  })
})

describe('the tab of a round zone on a slide', () => {
  it.each(ROUND)('with %s has the points of the outline that was cut to the round floor, no curve, and none outside the wall', async (what, radius, size) => {
    const doc = farm({ radius }, { size })
    const flat = flatOf(doc)
    const read = zoneRead(await slideObjects(doc), flat)
    expectTabAsFlat(read, flat, what)
    const outline = outlineOf(read.tabs[0])
    expect(plateOf(flat).path.some((command) => command.op === 'C')).toBe(false)
    expect(outline).toMatchObject({ curves: 0, closed: true, lines: plateOf(flat).path.length - 1 })
    expect(outline.points).toHaveLength(outline.lines)
    const drawn = radiusDrawn('zone', size, { radius }) ?? 0
    for (const { x, y } of outline.points) {
      const at = read.inUnits({ minX: x, minY: y, maxX: x, maxY: y })
      expect(outsideWall(size, drawn, at.minX + size.width / 2, at.minY + size.depth / 2), `${what}: a point of the plate outside the wall`).toBeLessThanOrEqual(read.grain)
    }
  })
})

describe('the tab of a zone turned by quarter turns on a slide', () => {
  it.each(QUARTER_TURNS)('turned by %s degrees turns with the zone and lies level at the corner of the zone as it stands, under the level title', async (turn) => {
    const doc = farm({}, { turn })
    const flat = flatOf(doc)
    const label = flat.label as FlatLabel
    const read = zoneRead(await slideObjects(doc), flat)
    expectTabAsFlat(read, flat, `turned ${turn}`)
    const [tab] = read.tabs
    expect(quarters(tab)).toBe((((turn % 360) + 360) % 360) / 90)
    expect(quarters(tab)).toBe(quarters(named(read.objects, `Paddock (${WALL_ROLE})`)[0]))
    const stands = turn % 180 === 0 ? PADDOCK : { width: PADDOCK.depth, depth: PADDOCK.width }
    const [plate, seat] = [read.inUnits(seen(tab)), read.inUnits((read.title as SlideObject).box)]
    expect(plate.minX).toBeCloseTo(-stands.width / 2 + 16, 1)
    expect(plate.minY).toBeCloseTo(-stands.depth / 2 + 16, 1)
    expect(plate.maxX - (seat.minX + label.width)).toBeCloseTo(12, 1)
    expect(plate.maxY - (seat.minY + label.height)).toBeCloseTo(6, 1)
  })
})

describe('a zone that draws no tab on a slide', () => {
  it.each(NO_TAB)('with %s is written to the letter as without the word', async (_what, drawing) => {
    const doc = drawing()
    const [withWord, without] = [await slideObjects(doc), await slideObjects(unsaid(doc))]
    expect(withWord.length).toBeGreaterThan(0)
    expect(withWord.filter(isTab)).toEqual([])
    expect(withWord.map(lettersOf)).toEqual(without.map(lettersOf))
  })
})

describe('a deck in parts of a zone far wider than a page', () => {
  it('has one object of the tab inside every piece of the zone that it keeps, before the piece, and none on a slide with no piece', async () => {
    const slides = await deckObjects(barn())
    let pieces = 0
    for (const slide of slides) {
      const [floors, tabs] = [named(slide, BARN).filter(isFloor), named(slide, `${BARN} (${TAB_ROLE})`)]
      expect(floors.length).toBeLessThanOrEqual(1)
      expect(tabs).toHaveLength(floors.length)
      if (floors.length === 0) continue
      pieces++
      expect(named(slide, `${BARN} (label)`)).toHaveLength(1)
      expect(slide.indexOf(tabs[0])).toBeLessThan(slide.indexOf(floors[0]))
      const [plate, piece] = [tabs[0].box, floors[0].box]
      expect(plate.minX).toBeGreaterThanOrEqual(piece.minX - 2 * GRAIN)
      expect(plate.minY).toBeGreaterThanOrEqual(piece.minY - 2 * GRAIN)
      expect(plate.maxX).toBeLessThanOrEqual(piece.maxX + 2 * GRAIN)
      expect(plate.maxY).toBeLessThanOrEqual(piece.maxY + 2 * GRAIN)
    }
    expect(pieces).toBeGreaterThan(2)
    expect(slides.length).toBeGreaterThan(pieces)
  })

  it('KNOWN: a title that the slide sets larger than its scale passes its plate, which is not asked anew', async () => {
    const long = 'Threshing barn of the upper farm by the mill stream'
    const doc = barn({ fontSize: 11 }, long)
    const [label, stall] = [flatOf(doc, 'n_barn').label as FlatLabel, flatOf(doc, 'n_stall0')]
    expect(label.lines).toHaveLength(1)
    const passes: number[] = []
    for (const slide of await deckObjects(doc)) {
      const [[tab], [title], ruler] = [named(slide, `${long} (${TAB_ROLE})`), named(slide, `${long} (label)`), slide.find((object) => /^Stall \d+$/.test(object.name))]
      if (!tab || !title || !ruler) continue
      const unit = (ruler.box.maxX - ruler.box.minX) / stall.width
      // The size in points that the title has at the scale of its slide, against the size that the slide sets.
      const growth = Number(/ sz="(\d+)"/.exec(title.xml)?.[1]) / 100 / ((label.fontSize * unit) / EMU_A_POINT)
      if (growth > 1.05) passes.push(label.width * growth - (tab.box.maxX - title.box.minX) / unit)
    }
    expect(passes.length).toBeGreaterThan(0)
    expect(Math.max(...passes)).toBeGreaterThan(0)
    // A name grows by half at the most, and the plate ends 12 past the words as they were measured.
    expect(Math.max(...passes)).toBeLessThanOrEqual(label.width / 2 - 12)
  })
})

describe('the honest inputs of a tabbed zone on a slide', () => {
  it('a zone that opens a diagram inside: every object of the zone is a link, the tab too, and a zone of the diagram inside has its tab', async () => {
    const slides = await deckObjects(opened())
    const read = zoneRead(slides[1], flatOf(farm()))
    expect(read.tabs).toHaveLength(1)
    expect(read.objects[0]).toBe(read.tabs[0])
    expect(read.objects.length).toBeGreaterThan(4)
    for (const object of read.objects) expect(object.xml, object.name).toContain('<a:hlinkClick ')
    const inside = slides.find((slide) => named(slide, 'Trough').length > 0) as SlideObject[]
    expect(inside.filter((object) => object.name.startsWith('Pen')).map((object) => object.name)).toEqual(['Pen (tab)', 'Pen (wall)', 'Pen', 'Pen (label)'])
    expect(named(inside, 'Pen (tab)')[0].xml).not.toContain('<a:hlinkClick ')
  })

  it.each(TITLES)('a title with %s: the slide parses, the tab is named in one line and the plate ends 6 under the last line', async (what, title) => {
    const doc = farm({}, { label: title })
    const flat = flatOf(doc)
    const label = flat.label as FlatLabel
    const deck = await deckObjects(doc)
    const read = zoneRead(deck[1], flat)
    expectTabAsFlat(read, flat, what)
    expect(read.tabs[0].name).not.toMatch(/[\n\r]/)
    expect(paragraphsIn(read.objects.map((object) => object.xml)).unsound).toEqual([])
    for (const xml of await slidesOf(doc)) {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)
      if (xml.includes(` (${TAB_ROLE})"`)) expect([...parsed.getElementsByTagName('p:cNvPr')].map((one) => one.getAttribute('name'))).toContain(`${title.replace(/\s+/g, ' ')} (${TAB_ROLE})`)
    }
    const [plate, seat] = [read.inUnits(read.tabs[0].box), read.inUnits((read.title as SlideObject).box)]
    expect(plate.maxY - (seat.minY + label.height)).toBeCloseTo(6, 1)
  })
})

describe('the plates of the tabs of every deck', () => {
  /** Holds what no slide of the deck of a drawing may hold, and counts its slides, its plates and the slides that show `zone` with no plate. */
  async function swept(doc: ArchDocument, zone: string | null): Promise<{ slides: number; plates: number; leftOut: number }> {
    const slides = await deckObjects(doc)
    expect(paragraphsIn(slides.map((slide) => slide.map((object) => object.xml).join(''))).unsound).toEqual([])
    const counted = { slides: slides.length, plates: 0, leftOut: 0 }
    for (const slide of slides) {
      const plates = slide.filter(isTab)
      for (const plate of plates) {
        const outline = outlineOf(plate)
        expect(plate.box.maxX - plate.box.minX, plate.name).toBeGreaterThan(0)
        expect(plate.box.maxY - plate.box.minY, plate.name).toBeGreaterThan(0)
        expect(outline.closed, plate.name).toBe(true)
        expect(outline.lines + outline.curves, plate.name).toBeGreaterThanOrEqual(3)
      }
      counted.plates += plates.length
      if (zone !== null && named(slide, zone).some(isFloor) && named(slide, `${zone} (${TAB_ROLE})`).length === 0) counted.leftOut++
    }
    return counted
  }

  it('a zone so small on the slide of the whole drawing that its plate rounds to nothing has no object of the tab there, and keeps its title', async () => {
    const slides = await deckObjects(speck())
    const whole = slides.find((slide) => named(slide, 'Far gate').length > 0 && named(slide, 'Paddock').length > 0) as SlideObject[]
    expect(named(whole, `Paddock (${TAB_ROLE})`)).toEqual([])
    expect(named(whole, 'Paddock (label)')).toHaveLength(1)
    expect(slides.flat().filter(isTab)).toEqual([])
  })

  it('on every deck of these rows: each is closed with three points at the least and has a width and a depth, and no paragraph is unsound', { timeout: 120_000 }, async () => {
    const signed = farm({ radius: 60 }, { concept: 'aws-account' })
    await officialArtReady(signed)
    const drawings: Array<[ArchDocument, string | null]> = [
      ...FRAMES.map(([, words]): [ArchDocument, string] => [farm(words), 'Paddock']),
      ...ROUND.map(([, radius, size]): [ArchDocument, string] => [farm({ radius }, { size }), 'Paddock']),
      ...QUARTER_TURNS.map((turn): [ArchDocument, string] => [farm({}, { turn }), 'Paddock']),
      ...NO_TAB.map(([, drawing]): [ArchDocument, null] => [drawing(), null]),
      ...TITLES.map(([, label]): [ArchDocument, null] => [farm({}, { label }), null]),
      [signed, 'Paddock'],
      [barn(), BARN],
      [barn({ fontSize: 11 }), BARN],
      [opened(), 'Paddock'],
      [speck(), 'Paddock'],
    ]
    const counted = { decks: 0, slides: 0, plates: 0, leftOut: 0 }
    for (const [doc, zone] of drawings) {
      const { slides, plates, leftOut } = await swept(doc, zone)
      counted.decks++
      counted.slides += slides
      counted.plates += plates
      counted.leftOut += leftOut
    }
    expect(counted).toEqual({ decks: 23, slides: 53, plates: 24, leftOut: 1 })
  })

  it('on every example of the app with a zone on a tab laid into it: the same', { timeout: 300_000 }, async () => {
    const counted = { decks: 0, slides: 0, plates: 0, leftOut: 0 }
    for (const { id } of SAMPLES) {
      const doc = structuredClone(loadSample(id)) as ArchDocument
      const yard = createNode({ id: 'swept_yard', layerId: doc.layers[0].id, kind: 'zone', label: 'Swept yard', size: { width: 300, depth: 200 } })
      doc.nodes.swept_yard = { ...yard, style: { ...yard.style, titleAs: TAB } as NodeItem['style'] }
      await officialArtReady(doc)
      const { slides, plates, leftOut } = await swept(doc, 'Swept yard')
      expect(plates, id).toBeGreaterThan(0)
      counted.decks++
      counted.slides += slides
      counted.plates += plates
      counted.leftOut += leftOut
    }
    expect(counted.decks).toBe(SAMPLES.length)
    expect(counted.slides).toBeGreaterThan(counted.decks)
    expect(counted.plates).toBeGreaterThanOrEqual(counted.decks)
    expect(counted.leftOut).toBe(0)
  })
})
