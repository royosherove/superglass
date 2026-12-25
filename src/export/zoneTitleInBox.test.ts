// @vitest-environment jsdom
import JSZip from 'jszip'
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { buildFlatDiagram } from './flat/build'
import type { FlatShape } from './flat/types'
import { buildModel, GLB_SCALE } from './glb'
import type { LabelPainter } from './glb'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/*
 * A zone 60 wide and 180 deep with a sign, letters of 14 and a corner radius of half its width has no room for
 * the sign, one letter and the arcs of both corners: the arc gives way (geometry/zoneTitle.ts), and the files of
 * an export begin the sign and the title inside the west and the east edge of the zone, as with no radius.
 */

const NAME = 'Cold store'
const [WIDTH, DEPTH, LETTERS] = [60, 180, 14]

function narrow(radius?: number, rotation = 0): ArchDocument {
  const doc = createDocument('Yard')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: NAME })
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

  it('seat the sign of a slide 12 in and 12 down of the zone as it stands and its title 6 past the sign, with no turn, on its side and turned half', async () => {
    for (const turn of [0, 90, 180]) {
      const zip = await JSZip.loadAsync(await (await buildPptx(narrow(WIDTH / 2, turn), { slideTitles: false })).arrayBuffer())
      const slide = new DOMParser().parseFromString(await zip.files['ppt/slides/slide1.xml'].async('string'), 'application/xml')
      const frameOf = (object: Element | undefined): number[] => {
        const read = (tag: string, attribute: string) => Number(object?.getElementsByTagName(tag)[0]?.getAttribute(attribute) ?? Number.NaN)
        return [read('a:off', 'x'), read('a:off', 'y'), read('a:ext', 'cx'), read('a:ext', 'cy')]
      }
      const named = (name: string) => [...slide.getElementsByTagName('p:sp')].find((one) => one.getElementsByTagName('p:cNvPr')[0]?.getAttribute('name') === name)
      const zone = frameOf(named(NAME))
      const unit = zone[2] / WIDTH
      const [stands, lies] = turn === 90 ? [DEPTH, WIDTH] : [WIDTH, DEPTH]
      const corner = { x: zone[0] + zone[2] / 2 - (stands * unit) / 2, y: zone[1] + zone[3] / 2 - (lies * unit) / 2 }
      const sign = frameOf(slide.getElementsByTagName('p:pic')[0])
      expect([turn, Math.round((sign[0] - corner.x) / unit), Math.round((sign[1] - corner.y) / unit)]).toEqual([turn, 12, 12])
      // The title of a zone with no turn is the own text of its rectangle, behind a west margin; that of a turned zone is a level text box.
      const title = turn === 0 ? zone[0] + Number(named(NAME)?.getElementsByTagName('a:bodyPr')[0]?.getAttribute('lIns') ?? Number.NaN) : frameOf(named(`${NAME} (label)`))[0]
      expect([turn, Math.round((title - sign[0] - sign[2]) / unit)]).toEqual([turn, 6])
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
