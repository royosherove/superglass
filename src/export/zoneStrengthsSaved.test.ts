// @vitest-environment jsdom
import { Box3 } from 'three'
import type * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { ZONE_WALL, zoneWallStrength } from '../geometry/zoneWall'
import { createDocument, createNode } from '../model/defaults'
import { floorOpacity } from '../model/floorOpacity'
import type { ArchDocument, NodeItem } from '../model/types'
import { BRACKETS, TAB } from '../model/zoneWords'
import { buildFlatDiagram } from './flat/build'
import { FREEHAND_ROLE } from './flat/freehand'
import { BRACKETS_ROLE, DASHES_ROLE, TAB_ROLE, WALL_ROLE } from './flat/symbols'
import type { FlatPart, FlatShape } from './flat/types'
import { buildModel } from './glb'
import type { LabelPainter } from './glb'
import { renderSvg } from './svg'
import { runs } from './testing/boxesThatRun'
import { fillStrengthsInPdf, lettersOf, paintedInPdf, slideObjects } from './testing/filesRead'

/*
 * A zone whose style says how strong its floor, its frame and its title are, in the files that a drawing is saved
 * as: the flat diagram that an SVG, a PDF and a slide are drawn from, and the 3D model, draw the floor at the said
 * strength, everything round it at the said share and the title at its share, as the stage does
 * (model/zoneStrengths.ts).
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const TINT = '#557799'
const SHARE = 0.3
const FLOOR = 0.6

type Words = Record<string, unknown>

/** A drawing of one zone, "Orchard", with what its style says. */
function orchard(words: Words = {}, theme: string = CLASSIC_THEME): ArchDocument {
  const doc = createDocument('Farm')
  doc.settings.shapeTheme = theme
  const made = createNode({ id: 'n_orchard', layerId: doc.layers[0].id, kind: 'zone', label: 'Orchard', size: { width: 260, depth: 150 } })
  doc.nodes.n_orchard = { ...made, style: { ...made.style, fill: TINT, ...words } as NodeItem['style'] }
  return doc
}

/** The same drawing, to the id of its layer, with these words more in the style of the zone. */
function saying(doc: ArchDocument, words: Words): ArchDocument {
  const copy = structuredClone(doc)
  copy.nodes.n_orchard.style = { ...copy.nodes.n_orchard.style, ...words } as NodeItem['style']
  return copy
}

/** The wash that the zone has without a word. */
const WASH = orchard().nodes.n_orchard.style.opacity

function flatOf(doc: ArchDocument): FlatShape {
  const shape = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((one) => one.id === 'n_orchard')
  if (!shape) throw new Error('no flat shape of the orchard')
  return shape
}

const partOf = (shape: FlatShape, role: string): FlatPart | undefined => shape.parts.find((part) => part.role === role)

/** The floor of the flat zone: its one part that is filled and is neither its wall nor its tab. */
const floorOf = (shape: FlatShape): FlatPart | undefined => shape.parts.find((part) => part.fill !== null && part.role !== WALL_ROLE && part.role !== TAB_ROLE)

/** Words that say what a zone draws without them: the wash of its floor, and the whole of its frame and of its title. */
const AS_WITHOUT = { fillOpacity: WASH, strokeOpacity: 1, labelOpacity: 1 }

/** The ways in which a zone draws what stands round it, each with the role of the part that a flat zone draws for it. */
const FRAMES: Array<[string, Words, string]> = [
  ['dashes', { dash: 'dashed' }, DASHES_ROLE],
  ['dots', { dash: 'dotted' }, DASHES_ROLE],
  ['corner brackets', { frame: BRACKETS }, BRACKETS_ROLE],
]

describe('the flat diagram of a zone that says how strong its floor and its frame are', () => {
  it('draws the wall and the tab at the share of their strength and says the share of the line; the floor stays', () => {
    const [plain, faint] = [flatOf(orchard({ titleAs: TAB })), flatOf(orchard({ titleAs: TAB, strokeOpacity: SHARE }))]
    expect(partOf(plain, WALL_ROLE)?.fillOpacity).toBe(zoneWallStrength(WASH))
    expect(partOf(faint, WALL_ROLE)?.fillOpacity).toBe(zoneWallStrength(WASH) * SHARE)
    expect(partOf(faint, TAB_ROLE)?.fillOpacity).toBe(zoneWallStrength(WASH) * SHARE)
    expect([plain.strokeOpacity, faint.strokeOpacity]).toEqual([undefined, SHARE])
    expect([faint.stroke, faint.strokeWidth, faint.fillOpacity]).toEqual([plain.stroke, plain.strokeWidth, WASH])
  })

  it.each(FRAMES)('draws its %s at the share of the strength of their paint, in the colour that reads over the floor', (_what, words, role) => {
    const [plain, faint] = [partOf(flatOf(orchard(words)), role), partOf(flatOf(orchard({ ...words, strokeOpacity: SHARE })), role)]
    expect(plain?.strokeOpacity).toBe(ZONE_WALL.line)
    expect(faint).toEqual({ ...plain, strokeOpacity: ZONE_WALL.line * SHARE })
    // The colour of the dashes is read against the floor as it is drawn: the said floor, as a wash of that strength reads it.
    expect(partOf(flatOf(orchard({ ...words, fillOpacity: FLOOR })), role)?.stroke).toBe(partOf(flatOf(orchard({ ...words, opacity: FLOOR })), role)?.stroke)
  })

  it('draws the floor at the said strength, a nought too, and the wall as strong as the wash makes it', () => {
    for (const floor of [FLOOR, 0.15, 0]) {
      const shape = flatOf(orchard({ fillOpacity: floor }))
      expect(shape.fillOpacity).toBe(floor)
      expect(floorOf(shape)?.fillOpacity).toBeUndefined()
      expect(partOf(shape, WALL_ROLE)?.fillOpacity).toBe(zoneWallStrength(WASH))
      expect(shape.strokeOpacity).toBeUndefined()
    }
  })

  it.each([['a wall', {}], ...FRAMES.map(([what, words]) => [what, words])] as Array<[string, Words]>)('a share of nought leaves out everything round a zone of %s: no wall, no line, no tab; the floor is there', (_what, words) => {
    const shape = flatOf(orchard({ ...words, titleAs: TAB, strokeOpacity: 0 }))
    expect(shape.parts.map((part) => part.role)).toEqual([floorOf(flatOf(orchard(words)))?.role])
    expect([shape.stroke, shape.strokeWidth, shape.strokeOpacity]).toEqual([null, 0, undefined])
    expect(shape.parts.every((part) => part.stroke === null && part.fill !== null)).toBe(true)
    expect(shape.label?.text).toBe('Orchard')
  })

  it('a floor that runs from one colour into another is never fainter than the stage draws it', () => {
    const running = (words: Words): FlatShape => {
      const doc = orchard(words)
      doc.nodes.n_orchard = runs(doc.nodes.n_orchard)
      return flatOf(doc)
    }
    for (const said of [0, 0.2, 0.8]) {
      const floor = running({ fillOpacity: said }).parts.find((part) => part.run !== undefined)
      expect(floor?.fillOpacity).toBe(floorOpacity({ kind: 'zone', style: { opacity: said } }, true))
    }
  })

  it('the line of the pen of a zone that is drawn by hand follows the share of the zone', () => {
    const [plain, faint] = [flatOf(orchard({}, 'quill')), flatOf(orchard({ strokeOpacity: SHARE }, 'quill'))]
    expect(partOf(plain, FREEHAND_ROLE)).toBeDefined()
    expect(partOf(faint, FREEHAND_ROLE)).toEqual(partOf(plain, FREEHAND_ROLE))
    expect([plain.strokeOpacity, faint.strokeOpacity]).toEqual([undefined, SHARE])
    const strengths = (doc: ArchDocument): string[] => renderSvg(doc).svg.match(/stroke-opacity="[^"]*"/g) ?? []
    expect([strengths(orchard({}, 'quill')), strengths(orchard({ strokeOpacity: SHARE }, 'quill'))]).toEqual([[], [`stroke-opacity="${SHARE}"`]])
  })

  it('words that say what a zone draws without them move nothing', () => {
    for (const words of [{}, { dash: 'dashed', titleAs: TAB }, { frame: BRACKETS }]) {
      const plain = orchard(words)
      expect(flatOf(saying(plain, AS_WITHOUT))).toEqual(flatOf(plain))
      expect(renderSvg(saying(plain, AS_WITHOUT)).svg).toBe(renderSvg(plain).svg)
    }
  })
})

/** Every strength that the saved SVG of a drawing says for a fill, and for a line, in the order of the file. */
function saidInSvg(doc: ArchDocument): { fills: number[]; lines: number[] } {
  const svg = renderSvg(doc).svg
  const all = (name: string): number[] => [...svg.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((found) => Number(found[1]))
  return { fills: all('fill-opacity'), lines: all('stroke-opacity') }
}

describe('a saved SVG and PDF of a zone that says how strong its floor and its frame are', () => {
  it('the SVG says the share on the line of the zone and on its wall, and the said strength on its floor', () => {
    const wall = zoneWallStrength(WASH)
    // The wall lies before the floor in the file.
    expect(saidInSvg(orchard())).toEqual({ fills: [wall, WASH], lines: [] })
    const faint = saidInSvg(orchard({ strokeOpacity: SHARE, fillOpacity: FLOOR }))
    expect(faint.lines).toEqual([SHARE])
    // A file says a strength to two places.
    expect(faint.fills[0]).toBeCloseTo(wall * SHARE, 2)
    expect(faint.fills[1]).toBe(FLOOR)
  })

  it('the SVG of a zone with a share of nought draws the floor and the title and no line: nothing in it is stroked', () => {
    const svg = renderSvg(orchard({ dash: 'dashed', titleAs: TAB, strokeOpacity: 0 })).svg
    expect(svg).not.toMatch(/ stroke="#/)
    expect(saidInSvg(orchard({ dash: 'dashed', titleAs: TAB, strokeOpacity: 0 }))).toEqual({ fills: [WASH], lines: [] })
    expect(svg).toContain('Orchard')
  })

  it('the PDF strokes no outline of a zone with a share of nought and fills its floor alone', async () => {
    const [plain, bare] = [await paintedInPdf(orchard({ titleAs: TAB })), await paintedInPdf(orchard({ titleAs: TAB, strokeOpacity: 0 }))]
    expect(plain.stroked).toBeGreaterThan(0)
    expect(bare.stroked).toBe(0)
    // Gone with the frame: the wall and the tab under the title.
    expect(plain.filled - bare.filled).toBe(2)
  })

  it('the PDF of a zone with a share draws as many outlines as without the words', async () => {
    expect(await paintedInPdf(orchard({ titleAs: TAB, strokeOpacity: SHARE, fillOpacity: FLOOR }))).toEqual(await paintedInPdf(orchard({ titleAs: TAB })))
  })
})

/** The ways in which a zone stands, a plain wall and a title on a tab among them, over which the share of its title is tried. */
const STANDS: Array<[string, Words]> = [['a wall', {}], ...FRAMES.map(([what, words]): [string, Words] => [what, words]), ['a tab', { titleAs: TAB }]]

/** The words of a title: in the usual font, in the monospace font, and in more than one ink. */
const TITLES: Array<[string, Words, string]> = [
  ['the usual font', {}, 'Orchard'],
  ['the monospace font', { font: 'mono' }, 'Orchard'],
  ['more than one ink', { inks: 'code' }, 'const rows = 7'],
]

/** Every zone of STANDS with every title of TITLES: what the row is called, and the drawing. */
const TITLED: Array<[string, ArchDocument]> = STANDS.flatMap(([stands, frame]) =>
  TITLES.map(([font, look, title]): [string, ArchDocument] => {
    const doc = orchard({ ...frame, ...look })
    doc.nodes.n_orchard.label = title
    return [`${stands}, the title in ${font}`, doc]
  }),
)

/** The elements that open a text in a saved SVG. */
const textsOf = (svg: string): string[] => svg.match(/<text[^>]*>/g) ?? []

/** A saved SVG without the lines that write a text. */
const withoutTexts = (svg: string): string =>
  svg
    .split('\n')
    .filter((line) => !/^\s*<text[ >]/.test(line))
    .join('\n')

const FAINT = 0.4

describe('the flat diagram and the saved SVG of a zone that says how strong its title is', () => {
  it('the title of the third kind wears more than one ink', () => {
    expect(flatOf(TITLED[2][1]).label?.inks).toBeDefined()
  })

  it.each(TITLED)('%s: no word and the whole are the zone without the word, to the letter', (_what, plain) => {
    expect(flatOf(plain).label?.strength).toBeUndefined()
    expect(flatOf(saying(plain, { labelOpacity: 1 }))).toEqual(flatOf(plain))
    expect(renderSvg(saying(plain, { labelOpacity: 1 })).svg).toBe(renderSvg(plain).svg)
  })

  it.each(TITLED)('%s: a share stands on the label and on the text of the title, and on nothing else', (_what, plain) => {
    const [whole, faint] = [flatOf(plain), flatOf(saying(plain, { labelOpacity: FAINT }))]
    expect(faint).toEqual({ ...whole, label: { ...whole.label, strength: FAINT } })
    const [wholeSvg, faintSvg] = [renderSvg(plain).svg, renderSvg(saying(plain, { labelOpacity: FAINT })).svg]
    const texts = textsOf(faintSvg)
    expect(texts.length).toBeGreaterThan(0)
    expect(texts.every((text) => text.includes(` fill-opacity="${FAINT}"`))).toBe(true)
    expect(textsOf(wholeSvg).some((text) => text.includes('fill-opacity'))).toBe(false)
    // With the share taken off its texts the file is that of the zone without the word, to the byte.
    expect(faintSvg.replace(new RegExp(`(<text[^>]*) fill-opacity="${FAINT}"`, 'g'), '$1')).toBe(wholeSvg)
  })

  it.each(TITLED)('%s: at nought the file has no words of the title, still names the zone, and every other line is that of the zone without the word', (_what, plain) => {
    const [whole, bare] = [flatOf(plain), flatOf(saying(plain, { labelOpacity: 0 }))]
    // The label keeps its measure: the tab under it, the sign before it and the room of the title stand as they stood.
    expect(bare).toEqual({ ...whole, label: { ...whole.label, strength: 0 } })
    const [wholeSvg, bareSvg] = [renderSvg(plain).svg, renderSvg(saying(plain, { labelOpacity: 0 })).svg]
    expect(textsOf(wholeSvg).length).toBeGreaterThan(0)
    expect(textsOf(bareSvg)).toEqual([])
    expect(bareSvg).toContain(`data-name="${plain.nodes.n_orchard.label}"`)
    expect(bareSvg).toBe(withoutTexts(wholeSvg))
  })

  it('the PDF fills the text of the title at its share and paints the same outlines as without the word', async () => {
    const plain = orchard({ titleAs: TAB })
    const [whole, faint, bare] = [await fillStrengthsInPdf(plain), await fillStrengthsInPdf(saying(plain, { labelOpacity: FAINT })), await fillStrengthsInPdf(saying(plain, { labelOpacity: 0 }))]
    expect(whole).not.toContain(FAINT)
    expect(faint).toEqual([...whole, FAINT].sort((a, b) => a - b))
    expect(bare).toEqual(whole)
    for (const share of [FAINT, 0]) expect(await paintedInPdf(saying(plain, { labelOpacity: share }))).toEqual(await paintedInPdf(plain))
  })

  it('a box, a note and a text that keep the word are saved to the same bytes as without it', () => {
    for (const kind of ['roundedBox', 'note', 'text'] as const) {
      const doc = orchard()
      doc.nodes.n_orchard = { ...doc.nodes.n_orchard, kind }
      expect(flatOf(saying(doc, { labelOpacity: FAINT }))).toEqual(flatOf(doc))
      expect(renderSvg(saying(doc, { labelOpacity: 0 })).svg).toBe(renderSvg(doc).svg)
    }
  })

  it('a share in memory that is no finite number leaves the title whole, and a number outside the bounds is held to them', () => {
    const plain = orchard({ titleAs: TAB })
    for (const share of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.4', null, {}]) {
      expect(flatOf(saying(plain, { labelOpacity: share }))).toEqual(flatOf(plain))
      expect(renderSvg(saying(plain, { labelOpacity: share })).svg).toBe(renderSvg(plain).svg)
    }
    expect(flatOf(saying(plain, { labelOpacity: 7 }))).toEqual(flatOf(plain))
    expect(flatOf(saying(plain, { labelOpacity: -3 })).label?.strength).toBe(0)
    expect(textsOf(renderSvg(saying(plain, { labelOpacity: -3 })).svg)).toEqual([])
  })

  it('the least share above nought keeps the words of the title in the file, at a strength that the file writes as a nought', () => {
    const least = saying(orchard(), { labelOpacity: Number.MIN_VALUE })
    expect(flatOf(least).label?.strength).toBe(Number.MIN_VALUE)
    expect(textsOf(renderSvg(least).svg)).toEqual([expect.stringContaining(' fill-opacity="0"')])
    expect(renderSvg(least).svg).toContain('>Orchard<')
  })
})

describe('a slide of a zone that says how strong its floor, its frame and its title are', () => {
  /** How see-through a slide says each paint of an object: a hundred thousand is whole; a paint that says none is whole. */
  const alphas = (xml: string): number[] => [...xml.matchAll(/<a:alpha val="(\d+)"\/>/g)].map((found) => Number(found[1]) / 100000)
  const lineOf = (xml: string): string => /<a:ln[ >].*?<\/a:ln>|<a:ln\/>/s.exec(xml)?.[0] ?? ''
  const named = async (doc: ArchDocument, name: string) => (await slideObjects(doc)).find((object) => object.name === name)

  it('the line, the wall and the tab are as see-through as the share makes them, and the floor as the said strength', async () => {
    const doc = orchard({ titleAs: TAB, strokeOpacity: SHARE, fillOpacity: FLOOR })
    const [body, wall, tab] = [await named(doc, 'Orchard'), await named(doc, `Orchard (${WALL_ROLE})`), await named(doc, `Orchard (${TAB_ROLE})`)]
    expect(alphas(lineOf(body?.xml ?? ''))).toEqual([SHARE])
    expect(alphas((body?.xml ?? '').replace(lineOf(body?.xml ?? ''), ''))).toEqual([FLOOR])
    const share = Math.round(zoneWallStrength(WASH) * SHARE * 100) / 100
    expect([alphas(wall?.xml ?? ''), alphas(tab?.xml ?? '')]).toEqual([[share], [share]])
  })

  it.each(FRAMES)('its %s are as see-through as the share makes their paint', async (_what, words, role) => {
    const objects = (await slideObjects(orchard({ ...words, strokeOpacity: SHARE }))).filter((object) => object.name.startsWith(`Orchard (${role}`))
    expect(objects.length).toBeGreaterThan(0)
    for (const object of objects) expect(alphas(lineOf(object.xml))).toEqual([Math.round(ZONE_WALL.line * SHARE * 100) / 100])
  })

  it('a share of nought leaves one object of the zone, with a floor and no line, and no object of no size', async () => {
    for (const words of [{}, ...FRAMES.map(([, said]) => said)]) {
      const objects = (await slideObjects(orchard({ ...words, titleAs: TAB, strokeOpacity: 0 }))).filter((object) => object.name.startsWith('Orchard'))
      expect(objects.map((object) => object.name)).toEqual(['Orchard'])
      expect(lineOf(objects[0].xml)).not.toContain('<a:solidFill>')
      expect(objects[0].box.maxX - objects[0].box.minX).toBeGreaterThan(0)
      expect(objects[0].box.maxY - objects[0].box.minY).toBeGreaterThan(0)
    }
  })

  it('words that say what a zone draws without them leave every object of the slide to the letter', async () => {
    const plain = orchard({ dash: 'dashed', titleAs: TAB })
    expect((await slideObjects(saying(plain, AS_WITHOUT))).map(lettersOf)).toEqual((await slideObjects(plain)).map(lettersOf))
  })

  /** The same drawing with its zone turned: the title of a turned zone is a level text box. */
  function turned(doc: ArchDocument): ArchDocument {
    const copy = structuredClone(doc)
    copy.nodes.n_orchard.rotation = 30
    return copy
  }

  /** The ways in which a slide writes the title of a zone. */
  const ON_A_SLIDE: Array<[string, ArchDocument]> = [
    ['the own text of its body', orchard()],
    ['a level text box over a turned zone', turned(orchard())],
    ['a level text box over a tab', orchard({ titleAs: TAB })],
    ['words in more than one ink', TITLED[2][1]],
  ]

  /** The text that an object of a slide bears, with the looks of its runs. */
  const textOf = (xml: string): string => /<p:txBody>.*<\/p:txBody>/s.exec(xml)?.[0] ?? ''
  /** An object as its file says it, with every colour of its text said whole. */
  const withWholeText = (object: Parameters<typeof lettersOf>[0]): string =>
    lettersOf(object).replace(textOf(object.xml), (text) => text.replace(/<a:srgbClr val="(\w+)"><a:alpha val="\d+"\/><\/a:srgbClr>/g, '<a:srgbClr val="$1"/>'))
  /** What an object is drawn with: its fill and its line. A body without text says in so many letters that its line is solid, which a body with text is without saying it. */
  const drawnWith = (xml: string): string => (/<p:spPr>.*<\/p:spPr>/s.exec(xml)?.[0] ?? '').replace('<a:prstDash val="solid"/>', '')
  /** The objects of a slide that are of the zone and bear letters: the slide has a title of its own beside them. */
  const lettered = (objects: Awaited<ReturnType<typeof slideObjects>>, doc: ArchDocument) => objects.filter((object) => object.name.startsWith(doc.nodes.n_orchard.label) && /<a:t>[^<]/.test(object.xml))

  it.each(ON_A_SLIDE)('the title as %s: the file says every run of its text as see-through as the share, and every other letter of the slide stays', async (_what, plain) => {
    const [whole, faint] = [await slideObjects(plain), await slideObjects(saying(plain, { labelOpacity: FAINT }))]
    const titles = lettered(faint, plain)
    expect(titles).toHaveLength(1)
    const said = alphas(textOf(titles[0].xml))
    expect(said.length).toBeGreaterThan(0)
    expect(new Set(said)).toEqual(new Set([FAINT]))
    expect(whole.flatMap((object) => alphas(textOf(object.xml)))).toEqual([])
    expect(faint.map(withWholeText)).toEqual(whole.map(lettersOf))
  })

  it('a title in more than one ink says the share on each of its runs', async () => {
    const [title] = lettered(await slideObjects(saying(TITLED[2][1], { labelOpacity: FAINT })), TITLED[2][1])
    expect(alphas(textOf(title.xml)).length).toBeGreaterThan(1)
  })

  it.each(ON_A_SLIDE)('the title as %s: at nought the slide has no text and no text box of it; the zone keeps its name, its fill and its line, and every other object stays to the letter', async (_what, plain) => {
    const [whole, bare] = [await slideObjects(plain), await slideObjects(saying(plain, { labelOpacity: 0 }))]
    expect(lettered(whole, plain)).toHaveLength(1)
    expect(lettered(bare, plain)).toEqual([])
    const zone = plain.nodes.n_orchard.label
    expect(bare.map((object) => object.name)).toEqual(whole.map((object) => object.name).filter((name) => name !== `${zone} (label)`))
    expect(bare.map((object) => object.name)).toContain(zone)
    const body = (objects: typeof whole): string => drawnWith(objects.find((object) => object.name === zone)?.xml ?? '')
    expect(body(bare)).toBe(body(whole))
    const others = (objects: typeof whole): string[] => objects.filter((object) => object.name !== zone && object.name !== `${zone} (label)`).map(lettersOf)
    expect(others(bare)).toEqual(others(whole))
  })

  it.each(ON_A_SLIDE)('the title as %s: no word and the whole leave every object of the slide to the letter', async (_what, plain) => {
    expect((await slideObjects(saying(plain, { labelOpacity: 1 }))).map(lettersOf)).toEqual((await slideObjects(plain)).map(lettersOf))
  })
})

describe('the 3D model of a zone that says how strong its floor, its frame and its title are', () => {
  // A painter that stands in: every title is a picture 80 wide and 24 high.
  const paint: LabelPainter = () => ({ image: {} as HTMLCanvasElement, width: 80, height: 24, padX: 2, padY: 2, textHeight: 20 })

  /** How strong each paint of the body of the zone is, in their order, and how strong the tab and the label are where the model has one. */
  function paints(doc: ArchDocument): { body: number[]; tab: number | null; label: number | null } {
    const { root, dispose } = buildModel(doc, {}, paint)
    try {
      const strong = (name: string): number[] => {
        const material = (root.getObjectByName(name) as THREE.Mesh | undefined)?.material
        return material === undefined ? [] : [material].flat().map((one) => one.opacity)
      }
      return { body: strong('Orchard shape'), tab: strong('Orchard tab')[0] ?? null, label: strong('Orchard label')[0] ?? null }
    } finally {
      dispose()
    }
  }

  const wall = zoneWallStrength(WASH)

  it('paints the floor at the said strength and the line, the wall and the tab at the share of theirs', () => {
    expect(paints(orchard({ titleAs: TAB }))).toEqual({ body: [WASH, ZONE_WALL.line, wall], tab: wall, label: 1 })
    const faint = paints(orchard({ titleAs: TAB, strokeOpacity: SHARE, fillOpacity: FLOOR }))
    expect(faint.body[0]).toBe(FLOOR)
    expect(faint.body[1]).toBeCloseTo(ZONE_WALL.line * SHARE, 3)
    expect(faint.body[2]).toBeCloseTo(wall * SHARE, 3)
    expect(faint.tab).toBeCloseTo(wall * SHARE, 3)
  })

  it.each(FRAMES)('paints its %s at the share of the strength of their paint', (_what, words) => {
    const [plain, faint] = [paints(orchard(words)).body, paints(orchard({ ...words, strokeOpacity: SHARE })).body]
    expect(plain).toEqual([WASH, ZONE_WALL.line])
    expect(faint[0]).toBe(WASH)
    expect(faint[1]).toBeCloseTo(ZONE_WALL.line * SHARE, 3)
  })

  it.each([['a wall', {}], ...FRAMES.map(([what, words]) => [what, words])] as Array<[string, Words]>)('a share of nought leaves the floor of a zone of %s alone: one paint, no tab, the title still', (_what, words) => {
    expect(paints(orchard({ ...words, titleAs: TAB, strokeOpacity: 0 }))).toEqual({ body: [WASH], tab: null, label: 1 })
  })

  it('a zone without the frame beside one of the same size with it: each has its own body', () => {
    const doc = orchard({ strokeOpacity: 0 })
    const twin = createNode({ id: 'n_twin', layerId: doc.layers[0].id, kind: 'zone', label: 'Twin', size: { width: 260, depth: 150 }, x: 400, z: 0 })
    doc.nodes.n_twin = { ...twin, style: { ...twin.style, fill: TINT } }
    const { root, dispose } = buildModel(doc, {}, paint)
    const count = (name: string): number => [(root.getObjectByName(name) as THREE.Mesh).material].flat().length
    const groups = (name: string): number => (root.getObjectByName(name) as THREE.Mesh).geometry.groups.length
    expect([count('Orchard shape'), count('Twin shape')]).toEqual([1, 3])
    expect([groups('Orchard shape'), groups('Twin shape')]).toEqual([0, 3])
    dispose()
  })

  it('words that say what a zone draws without them leave every paint', () => {
    const plain = orchard({ dash: 'dashed', titleAs: TAB })
    expect(paints(saying(plain, AS_WITHOUT))).toEqual(paints(plain))
  })

  it('paints the label at the share of the title; the body and the tab keep their paints', () => {
    const plain = orchard({ titleAs: TAB })
    expect(paints(saying(plain, { labelOpacity: FAINT }))).toEqual({ ...paints(plain), label: FAINT })
    expect(paints(saying(plain, { labelOpacity: 1 }))).toEqual(paints(plain))
  })

  /** Where the tab of the zone lies in the model: the corners of its box. */
  function tabBox(doc: ArchDocument): number[] {
    const { root, dispose } = buildModel(doc, {}, paint)
    try {
      const tab = root.getObjectByName('Orchard tab')
      if (!tab) throw new Error('no tab of the orchard')
      const { min, max } = new Box3().setFromObject(tab)
      return [...min.toArray(), ...max.toArray()]
    } finally {
      dispose()
    }
  }

  it('a title at nought leaves no label of the zone in the model, and the tab where it stood', () => {
    const plain = orchard({ titleAs: TAB })
    expect(paints(saying(plain, { labelOpacity: 0 }))).toEqual({ ...paints(plain), label: null })
    expect(tabBox(saying(plain, { labelOpacity: 0 }))).toEqual(tabBox(plain))
  })

  it('a share in memory that is no finite number paints the label whole, and a number outside the bounds is held to them', () => {
    const plain = orchard()
    for (const share of [Number.NaN, Number.POSITIVE_INFINITY, '0.4', null, 7]) expect(paints(saying(plain, { labelOpacity: share })).label).toBe(1)
    expect(paints(saying(plain, { labelOpacity: -3 })).label).toBeNull()
    expect(paints(saying(plain, { labelOpacity: Number.MIN_VALUE })).label).toBe(Number.MIN_VALUE)
  })

  /** Two zones with the same words, the second with these words more in its style: the materials of their labels, and the pictures that those bear. */
  function labelsOfTwo(first: Words, second: Words): { materials: number; pictures: number } {
    const doc = orchard(first)
    const twin = createNode({ id: 'n_twin', layerId: doc.layers[0].id, kind: 'zone', label: 'Orchard', size: { width: 260, depth: 150 }, x: 400, z: 0 })
    doc.nodes.n_twin = { ...twin, style: { ...twin.style, fill: TINT, ...second } as NodeItem['style'] }
    const { root, dispose } = buildModel(doc, {}, paint)
    try {
      const materials = new Set<THREE.MeshBasicMaterial>()
      root.traverse((object) => {
        if (/ label$/.test(object.name)) materials.add((object as THREE.Mesh).material as THREE.MeshBasicMaterial)
      })
      return { materials: materials.size, pictures: new Set([...materials].map((material) => material.map)).size }
    } finally {
      dispose()
    }
  }

  it('two zones with the same words share one material; at different shares each has its own, on one picture', () => {
    expect(labelsOfTwo({}, {})).toEqual({ materials: 1, pictures: 1 })
    expect(labelsOfTwo({ labelOpacity: FAINT }, { labelOpacity: FAINT })).toEqual({ materials: 1, pictures: 1 })
    expect(labelsOfTwo({}, { labelOpacity: FAINT })).toEqual({ materials: 2, pictures: 1 })
    expect(labelsOfTwo({ labelOpacity: 1 }, { labelOpacity: 0 })).toEqual({ materials: 1, pictures: 1 })
  })

  it('zones that say a share at each end and between, and a box that keeps the word, are saved in each kind with nothing thrown', async () => {
    const doc = orchard()
    const shares = [0, 1, 0.004, 0.9999999, Number.MIN_VALUE]
    shares.forEach((share, at) => {
      const made = createNode({ id: `n_plot${at}`, layerId: doc.layers[0].id, kind: 'zone', label: `Plot ${at}`, size: { width: 200, depth: 120 }, x: 300 * (at + 1), z: 0 })
      doc.nodes[made.id] = { ...made, style: { ...made.style, titleAs: TAB, labelOpacity: share } }
    })
    const box = createNode({ id: 'n_shed', layerId: doc.layers[0].id, kind: 'roundedBox', label: 'Shed', x: 0, z: 300 })
    doc.nodes.n_shed = { ...box, style: { ...box.style, labelOpacity: FAINT } }
    expect(renderSvg(doc).svg).toContain('data-name="Plot 0"')
    expect((await slideObjects(doc)).length).toBeGreaterThan(shares.length)
    const { root, dispose } = buildModel(doc, {}, paint)
    expect(shares.map((_share, at) => root.getObjectByName(`Plot ${at} label`) !== undefined)).toEqual([false, true, true, true, true])
    dispose()
  })
})
