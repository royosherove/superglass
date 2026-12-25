// @vitest-environment jsdom
import JSZip from 'jszip'
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { zoneTitle } from '../geometry/zoneTitle'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { readableParts } from './flat/parts'
import type { FlatShape } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import type { LabelPainter } from './glb'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/*
 * The title of a zone with round corners in the files that an export writes: an SVG and a PDF (which is drawn
 * from the same flat shapes) and the 3D model file lay it past the arc of the corner; a slide keeps the margins
 * of its rounded rectangle. A zone that says no radius is written as it was.
 */

const NAME = 'Sorting hall'
/** One zone 600 wide and 400 deep; `radius`: what its style says, or nothing. */
function zoneOf(radius?: number, change: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Halls')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: NAME })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width: 600, depth: 400 }, style: radius === undefined ? zone.style : { ...zone.style, radius }, ...change }
  return doc
}

const shapeOf = (doc: ArchDocument): FlatShape => buildFlatDiagram(doc).layers[0].shapes[0]
/** How far the title of the one zone begins from the west edge of the zone, in the flat shapes of a file. */
const titleIn = (doc: ArchDocument): number => (shapeOf(doc).label?.x ?? Number.NaN) + shapeOf(doc).width / 2

describe('the title of a zone with round corners in an SVG and a PDF', () => {
  it('begins 12 in with no radius, 36 in at a radius of 60 and 143.8 in at 200, as far under the north edge as before', () => {
    expect(titleIn(zoneOf())).toBe(12)
    expect(titleIn(zoneOf(60))).toBeCloseTo(36, 9)
    expect(titleIn(zoneOf(200))).toBeCloseTo(143.8, 1)
    expect([shapeOf(zoneOf(60)).label?.y, shapeOf(zoneOf(200)).label?.y]).toEqual([shapeOf(zoneOf()).label?.y, shapeOf(zoneOf()).label?.y])
    expect(shapeOf(zoneOf(60)).label?.maxWidth).toBeCloseTo(600 - 72, 9)
  })

  it('writes the first letter of the title 24 further east in the SVG of a zone of 60 than in that of a zone with no radius', () => {
    const lettersAt = (doc: ArchDocument): number => {
      const parsed = new DOMParser().parseFromString(renderSvg(doc, { embedFont: false }).svg, 'image/svg+xml')
      const text = [...parsed.querySelectorAll('text')].find((one) => one.textContent?.includes(NAME))
      const x = text?.getAttribute('x') ?? text?.querySelector('tspan')?.getAttribute('x')
      return Number(x ?? Number.NaN)
    }
    expect(lettersAt(zoneOf(60)) - lettersAt(zoneOf())).toBeCloseTo(24, 6)
  })

  it('breaks a title of forty letters into rows in the room between the two arcs of a square zone at half its side, with no word cut', () => {
    const square = (radius?: number) => zoneOf(radius, { label: 'Parcels that wait for the evening lorries', size: { width: 400, depth: 400, height: 1 } })
    const [plain, round] = [shapeOf(square()).label!, shapeOf(square(200)).label!]
    expect(plain.lines).toHaveLength(1)
    expect(round.lines.length).toBeGreaterThan(1)
    expect(round.lines.join(' ')).toBe(plain.lines[0])
    expect(round.maxWidth).toBeCloseTo(400 - 2 * titleIn(square(200)), 9)
    // Every row begins where the first begins: the block of the title has one west edge.
    expect(round.x).toBeCloseTo(-200 + 143.8, 1)
  })

  it('lays the title of a zone turned a quarter along the edge that is north on the page', () => {
    const turned = zoneOf(200, { rotation: 90 })
    const shape = shapeOf(turned)
    expect(shape.label?.x).toBeCloseTo(-200 + 143.8, 1)
    expect(Number.isFinite(shape.label?.maxWidth)).toBe(true)
    expect(shape.label?.maxWidth).toBeGreaterThanOrEqual(shape.label?.fontSize ?? Number.NaN)
  })

  it('keeps the title past the arc in what a part of a large drawing keeps of the zone, by the corner of what is left', () => {
    const wide = zoneOf(150, { position: { x: 2200, z: 0 }, size: { width: 4800, depth: 300, height: 1 } })
    for (let at = 0; at < 12; at++) wide.nodes[`box${at}`] = createNode({ id: `box${at}`, kind: 'box', layerId: wide.layers[0].id, label: `Crate ${at}`, x: 400 * at })
    const parts = readableParts(buildFlatDiagram(wide), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
    const zones = parts.flatMap((part) => part.layers.flatMap((layer) => layer.shapes)).filter((shape) => shape.kind === 'zone' && shape.label)
    expect(zones.length).toBeGreaterThan(1)
    for (const zone of zones) {
      const radius = Math.min(150, zone.width / 2, zone.height / 2)
      const title = zoneTitle({ width: zone.width, fontSize: zone.label!.fontSize, radius })
      expect(zone.label!.x).toBeCloseTo(-zone.width / 2 + title.west, 9)
      expect(title.west).toBeGreaterThan(12)
      expect(zone.label!.maxWidth).toBeGreaterThanOrEqual(zone.label!.fontSize)
    }
  })
})

describe('the sign before the title of a zone with round corners in an SVG and a PDF', () => {
  const account = zoneOf(60, { concept: 'aws-account' })

  beforeAll(async () => {
    await officialArtReady(account)
  })

  it('stands past the arc of the corner, and the title a gap past the sign', () => {
    const { sign, label, width } = shapeOf(account)
    expect(sign).toBeDefined()
    expect(sign!.x - sign!.radius).toBeCloseTo(-width / 2 + 36, 9)
    expect(label!.x).toBeCloseTo(sign!.x + sign!.radius + 6, 9)
  })
})

describe('the title of a zone with round corners in a 3D model file', () => {
  /** A label four letters wide and one high, with nothing round it. */
  const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })
  /** Where the title of the one zone lies in the file, east of where it lies with no radius, in units of the drawing. */
  const east = (radius: number): number => {
    const [plain, round] = [buildModel(zoneOf(), {}, paint), buildModel(zoneOf(radius), {}, paint)]
    const at = (model: typeof plain) => model.root.getObjectByName(`${NAME} label`)!.position
    const moved = { x: (at(round).x - at(plain).x) / GLB_SCALE, y: at(round).y - at(plain).y, z: at(round).z - at(plain).z }
    plain.dispose()
    round.dispose()
    expect([moved.y, moved.z]).toEqual([0, 0])
    return moved.x
  }

  it('begins 24 further east at a radius of 60 and 131.8 further east at 200', () => {
    expect(east(60)).toBeCloseTo(24, 6)
    expect(east(200)).toBeCloseTo(131.8, 1)
  })
})

describe('the title of a zone with round corners on a slide', () => {
  /** The left, top and right margins of the text of the zone on the first slide, as the file says them. */
  async function marginsOf(doc: ArchDocument): Promise<Array<string | null>> {
    const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
    const slide = new DOMParser().parseFromString(await zip.files['ppt/slides/slide1.xml'].async('string'), 'application/xml')
    const body = [...slide.getElementsByTagName('p:sp')].find((one) => one.textContent?.includes(NAME))?.getElementsByTagName('a:bodyPr')[0]
    return ['lIns', 'tIns', 'rIns'].map((side) => body?.getAttribute(side) ?? null)
  }

  it('keeps the margins of a zone with no radius at 60 and at 200: the rounded rectangle of a slide holds its text clear of its corners', async () => {
    const plain = await marginsOf(zoneOf())
    expect(plain.every((margin) => margin !== null && Number(margin) > 0)).toBe(true)
    expect(await marginsOf(zoneOf(60))).toEqual(plain)
    expect(await marginsOf(zoneOf(200))).toEqual(plain)
  })
})

describe('the sign before the title of a zone with round corners on a slide', () => {
  /** One unit of the drawing in the lengths of a slide, where the zone is 600 wide. */
  const WIDE = 600
  const account = (radius?: number): ArchDocument => zoneOf(radius, { concept: 'aws-account' })

  beforeAll(async () => {
    await officialArtReady(account())
  })

  /** Where the sign and the title of the one zone stand on the first slide, from the zone's north-west corner, in units of the drawing. */
  async function seatsOf(doc: ArchDocument): Promise<{ sign: number[]; title: number }> {
    const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
    const slide = new DOMParser().parseFromString(await zip.files['ppt/slides/slide1.xml'].async('string'), 'application/xml')
    const zone = [...slide.getElementsByTagName('p:sp')].find((one) => one.textContent?.includes(NAME))
    const picture = slide.getElementsByTagName('p:pic')[0]
    const read = (object: Element | undefined, tag: string, attribute: string) => Number(object?.getElementsByTagName(tag)[0]?.getAttribute(attribute) ?? Number.NaN)
    const unit = read(zone, 'a:ext', 'cx') / WIDE
    return {
      sign: [read(picture, 'a:off', 'x') - read(zone, 'a:off', 'x'), read(picture, 'a:off', 'y') - read(zone, 'a:off', 'y'), read(picture, 'a:ext', 'cx')].map((length) => length / unit),
      title: read(zone, 'a:bodyPr', 'lIns') / unit,
    }
  }

  it('stands 12 in and 12 down at no radius, and as much further in and down as the rectangle holds its text at 60 and at 200, before a title whose margin stays', async () => {
    const plain = await seatsOf(account())
    const side = 2 * (shapeOf(account()).sign?.radius ?? Number.NaN)
    expect(plain.sign[0]).toBeCloseTo(12, 1)
    expect(plain.sign[1]).toBeCloseTo(12, 1)
    expect(plain.sign[2]).toBeCloseTo(side, 1)
    expect(plain.title).toBeCloseTo(12 + side + 6, 1)
    for (const radius of [60, 200]) {
      const round = await seatsOf(account(radius))
      // The text rectangle of a rounded rectangle lies 0.29289 of its corner in: of what the corner is rounder than the 14 of a zone.
      const begins = 12 + 0.29289 * (radius - 14)
      expect(round.sign[0]).toBeCloseTo(begins, 1)
      expect(round.sign[1]).toBeCloseTo(begins, 1)
      expect(round.sign[2]).toBeCloseTo(side, 1)
      expect(round.title).toBe(plain.title)
    }
  })
})
