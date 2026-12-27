// @vitest-environment jsdom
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
import { lettersOf, paintedInPdf, slideObjects } from './testing/filesRead'

/*
 * A zone whose style says how strong its floor and its frame are, in the files that a drawing is saved as: the
 * flat diagram that an SVG, a PNG, a PDF and a slide are drawn from, and the 3D model, draw the floor at the said
 * strength and everything round it at the said share, as the stage does (model/zoneStrengths.ts).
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

/** Words that say what a zone draws without them, and a share of its title, which no file draws. */
const AS_WITHOUT = { fillOpacity: WASH, strokeOpacity: 1, labelOpacity: 0.4 }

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

  it('words that say what a zone draws without them, and a share of its title, move nothing', () => {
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

describe('a slide of a zone that says how strong its floor and its frame are', () => {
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
})

describe('the 3D model of a zone that says how strong its floor and its frame are', () => {
  // A painter that stands in: every title is a picture 80 wide and 24 high.
  const paint: LabelPainter = () => ({ image: {} as HTMLCanvasElement, width: 80, height: 24, padX: 2, padY: 2, textHeight: 20 })

  /** How strong each paint of the body of the zone is, in their order, and how strong the tab is where the model has one. */
  function paints(doc: ArchDocument): { body: number[]; tab: number | null; label: boolean } {
    const { root, dispose } = buildModel(doc, {}, paint)
    try {
      const strong = (name: string): number[] => {
        const material = (root.getObjectByName(name) as THREE.Mesh | undefined)?.material
        return material === undefined ? [] : [material].flat().map((one) => one.opacity)
      }
      return { body: strong('Orchard shape'), tab: strong('Orchard tab')[0] ?? null, label: root.getObjectByName('Orchard label') !== undefined }
    } finally {
      dispose()
    }
  }

  const wall = zoneWallStrength(WASH)

  it('paints the floor at the said strength and the line, the wall and the tab at the share of theirs', () => {
    expect(paints(orchard({ titleAs: TAB }))).toEqual({ body: [WASH, ZONE_WALL.line, wall], tab: wall, label: true })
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
    expect(paints(orchard({ ...words, titleAs: TAB, strokeOpacity: 0 }))).toEqual({ body: [WASH], tab: null, label: true })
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

  it('words that say what a zone draws without them, and a share of its title, leave every paint', () => {
    const plain = orchard({ dash: 'dashed', titleAs: TAB })
    expect(paints(saying(plain, AS_WITHOUT))).toEqual(paints(plain))
  })
})
