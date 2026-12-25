// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { signCorner, signOnStage, signSeat } from '../scene/cornerMarks/zoneSignRules'
import { buildFlatDiagram } from './flat/build'
import { readableParts } from './flat/parts'
import type { FlatShape } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import type { LabelPainter } from './glb'
import { renderSvg } from './svg'
import { expectSeats, zoneOnSlides } from './testing/zoneOnSlide'

/*
 * A zone 60 wide and 180 deep with a sign, letters of 14 and a corner radius of half its width has no room for
 * the sign, one letter and the arcs of both corners: the arc gives way (geometry/zoneTitle.ts), and the files of
 * an export begin the sign and the title inside the west and the east edge of the zone, as with no radius.
 */

const NAME = 'Cold store'
const [WIDTH, DEPTH, LETTERS] = [60, 180, 14]

function narrow(radius?: number, rotation = 0, name = NAME): ArchDocument {
  const doc = createDocument('Yard')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: name })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width: WIDTH, depth: DEPTH }, rotation, style: { ...zone.style, fontSize: LETTERS, ...(radius !== undefined && { radius }) }, concept: 'aws-account' }
  return doc
}

/** A zone 40 wide with no sign and letters of 30: one letter has no room between the arcs of a radius of 20. */
function narrowBare(radius?: number): ArchDocument {
  const doc = createDocument('Yard')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: NAME })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width: 40, depth: DEPTH }, style: { ...zone.style, fontSize: 30, ...(radius !== undefined && { radius }) } }
  return doc
}

const shapeOf = (doc: ArchDocument): FlatShape => buildFlatDiagram(doc).layers[0].shapes[0]

beforeAll(async () => {
  await officialArtReady(narrow())
})

describe('the sign and the title of a narrow zone with round corners in the files of an export', () => {
  it('begin inside the edges of the zone in the flat shapes of an SVG and a PDF: the sign no further west than with no radius, the title a gap past the sign, its first letter west of the east edge', () => {
    const [round, plain] = [shapeOf(narrow(WIDTH / 2)), shapeOf(narrow())]
    const west = (shape: FlatShape) => shape.sign!.x - shape.sign!.radius + WIDTH / 2
    expect(west(plain)).toBe(12)
    expect(west(round)).toBeGreaterThan(12)
    expect(round.label!.x - (round.sign!.x + round.sign!.radius)).toBeCloseTo(plain.label!.x - (plain.sign!.x + plain.sign!.radius), 9)
    expect(round.label!.x + WIDTH / 2 + LETTERS).toBeCloseTo(WIDTH, 9)
    expect(plain.label!.x + WIDTH / 2 + LETTERS).toBeLessThan(WIDTH)
  })

  it('write the first letter of the title in the SVG as far east of where it stands with no radius as the flat shapes lay it', () => {
    const lettersAt = (doc: ArchDocument): number => {
      const parsed = new DOMParser().parseFromString(renderSvg(doc, { embedFont: false }).svg, 'image/svg+xml')
      const text = [...parsed.querySelectorAll('text')].find((one) => one.textContent?.includes(NAME.split(' ')[0]))
      return Number(text?.getAttribute('x') ?? text?.querySelector('tspan')?.getAttribute('x') ?? Number.NaN)
    }
    const east = shapeOf(narrow(WIDTH / 2)).label!.x - shapeOf(narrow()).label!.x
    expect(east).toBeGreaterThan(0)
    expect(lettersAt(narrow(WIDTH / 2)) - lettersAt(narrow())).toBeCloseTo(east, 6)
  })

  it('lay the title of a zone 40 wide with no sign and letters of 30 where it lies with no radius, in the flat shapes and in the 3D model file', () => {
    const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })
    const [plain, round] = [buildModel(narrowBare(), {}, paint), buildModel(narrowBare(20), {}, paint)]
    const at = (model: typeof plain) => model.root.getObjectByName(`${NAME} label`)!.position
    const east = (at(round).x - at(plain).x) / GLB_SCALE
    plain.dispose()
    round.dispose()
    expect(east).toBeCloseTo(0, 6)
    expect(shapeOf(narrowBare(20)).label!.x).toBe(shapeOf(narrowBare()).label!.x)
  })

  it('seat the sign of a slide where the own text of its rounded rectangle begins and its title 6 past the sign, with no turn, on its side and turned half', async () => {
    for (const turn of [0, 90, 180]) {
      const [seats] = await zoneOnSlides(narrow(WIDTH / 2, turn), { name: NAME, radius: WIDTH / 2, turn, measure: ['zone', WIDTH] })
      expect(seats.sign).not.toBeNull()
      expectSeats(seats, turn, `turned ${turn}`)
    }
  })

  /** A slide is fitted to its drawing, so the zone lies on it by what its title reaches past its east edge. */
  const fromWest = async (doc: ArchDocument, width: number, radius?: number) => (await zoneOnSlides(doc, { name: NAME, radius, turn: 0, measure: ['zone', width] }))[0].fromWest

  it('lie on the slide of the zone with a sign as far from its west edge as is kept here', async () => {
    expect(await fromWest(narrow(WIDTH / 2), WIDTH, WIDTH / 2)).toBe(5_613_410)
  })

  it('lie on the slide of the zone 40 wide with no sign where the same zone with no radius lies', async () => {
    expect(await fromWest(narrowBare(20), 40, 20)).toBe(await fromWest(narrowBare(), 40))
  })

  it('seat the sign of a zone with no title where the stage seats it, in the whole drawing and in what a part of a large drawing keeps of the zone', () => {
    const west = (shape: FlatShape) => shape.sign!.x - shape.sign!.radius + shape.width / 2
    const whole = narrow(WIDTH / 2, 0, '')
    const { size } = whole.nodes.zone
    const stage = signOnStage(whole.nodes.zone)!
    const onStage = signSeat(size, stage.side, signCorner(size, stage.corner), stage.letters).x + WIDTH / 2
    expect(onStage).toBeGreaterThan(12)
    expect(onStage).toBeLessThan(18)
    expect(west(shapeOf(whole))).toBeCloseTo(onStage, 9)
    // The same zone 4800 deep beside twelve boxes in a column: the frames of the parts cut it along its long side.
    const tall = narrow(WIDTH / 2, 0, '')
    tall.nodes.zone = { ...tall.nodes.zone, size: { ...size, depth: 4800 }, position: { ...tall.nodes.zone.position, x: 0, z: 2200 } }
    for (let at = 0; at < 12; at++) tall.nodes[`box${at}`] = createNode({ id: `box${at}`, kind: 'box', layerId: tall.layers[0].id, label: `Box ${at}`, z: 400 * at })
    const parts = readableParts(buildFlatDiagram(tall), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
    const signed = parts.flatMap((part) => part.layers.flatMap((layer) => layer.shapes)).filter((shape) => shape.sign)
    expect(parts.length).toBeGreaterThan(1)
    expect(signed.length).toBeGreaterThan(0)
    for (const kept of signed) {
      expect(kept.height).toBeLessThan(4800)
      expect(west(kept)).toBeCloseTo(onStage, 9)
    }
  })

  it('save the drawing in the words of the same zone with no radius and the one word of its radius, and write it again as it was read', () => {
    const text = serializeDocument(narrow(WIDTH / 2))
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
    const [round, plain] = [JSON.parse(text).nodes.zone, JSON.parse(serializeDocument(narrow())).nodes.zone]
    expect(Object.keys(round)).toEqual(Object.keys(plain))
    expect(Object.keys(round.style).filter((key) => !(key in plain.style))).toEqual(['radius'])
    expect(round.style.radius).toBe(WIDTH / 2)
  })
})
