// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildPptx } from './pptx'

/*
 * A slide writes the sign and the title of a zone as a zone that says no corner radius has them, however the
 * zone is turned: the rounded rectangle of a slide holds its own text clear of its corners, and the level text
 * box of a turned zone goes with it. An SVG, a PDF and the 3D model file lay both past the arc of the corner
 * (zoneRoundTitle.test.ts).
 */

/** Long enough to break into rows in the room between the two arcs of a round zone. */
const NAME = 'Parcels that wait for the evening lorries'
const ZONES = [
  { width: 600, depth: 400, sign: true },
  { width: 600, depth: 400, sign: false },
  { width: 400, depth: 600, sign: true },
  { width: 400, depth: 600, sign: false },
] as const
const RADII = [undefined, 14, 60, 200] as const
const TURNS = [0, 30, 89, 90, 91, 180, 270] as const
/** The turns of `TURNS` at which a zone stands on its side: its depth lies where its width lay. */
const ON_ITS_SIDE: readonly number[] = [89, 90, 91, 270]

type Zone = (typeof ZONES)[number]

function drawingOf({ width, depth, sign }: Zone, radius: number | undefined, rotation: number): ArchDocument {
  const doc = createDocument('Halls')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: NAME })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width, depth }, style: radius === undefined ? zone.style : { ...zone.style, radius }, rotation, ...(sign && { concept: 'aws-account' }) }
  return doc
}

/** The first slide of the deck of a drawing, as its file says it. */
async function slideOf(doc: ArchDocument): Promise<string> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
  return zip.files['ppt/slides/slide1.xml'].async('string')
}

const sumOf = (slide: string): string => createHash('sha256').update(slide).digest('hex').slice(0, 12)
const said = ({ width, depth, sign }: Zone, radius: number | undefined): string => `a zone ${width} by ${depth} with ${sign ? 'a sign' : 'no sign'} and ${radius === undefined ? 'no radius' : `a radius of ${radius}`}`

beforeAll(async () => {
  await officialArtReady(drawingOf(ZONES[0], undefined, 0))
})

describe('the sign and the title of a turned zone on a slide', () => {
  /** The frame of an object of the slide: its west and north edge, its width and its depth. */
  function frameOf(object: Element | undefined): number[] {
    const read = (tag: string, attribute: string) => Number(object?.getElementsByTagName(tag)[0]?.getAttribute(attribute) ?? Number.NaN)
    return [read('a:off', 'x'), read('a:off', 'y'), read('a:ext', 'cx'), read('a:ext', 'cy')]
  }

  /** How far in and down of the north-west corner of the zone as it stands its sign begins, and how far past the sign its title, in units of the drawing. */
  async function seatsOf(zone: Zone, radius: number | undefined, turn: number): Promise<{ in: number; down: number; gap: number }> {
    const slide = new DOMParser().parseFromString(await slideOf(drawingOf(zone, radius, turn)), 'application/xml')
    const named = (name: string) => [...slide.getElementsByTagName('p:sp')].find((one) => one.getElementsByTagName('p:cNvPr')[0]?.getAttribute('name') === name)
    const [west, north, wide, deep] = frameOf(named(NAME))
    const unit = wide / zone.width
    const [stands, lies] = ON_ITS_SIDE.includes(turn) ? [zone.depth, zone.width] : [zone.width, zone.depth]
    const corner = { x: west + wide / 2 - (stands * unit) / 2, y: north + deep / 2 - (lies * unit) / 2 }
    const sign = frameOf(slide.getElementsByTagName('p:pic')[0])
    const title = frameOf(named(`${NAME} (label)`))
    return { in: (sign[0] - corner.x) / unit, down: (sign[1] - corner.y) / unit, gap: (title[0] - sign[0] - sign[2]) / unit }
  }

  for (const zone of ZONES.filter((one) => one.sign))
    for (const radius of RADII)
      it(`${said(zone, radius)}: the sign stands 12 in and 12 down of the zone as it stands and the title 6 past it, at every turn`, async () => {
        for (const turn of TURNS.filter((one) => one !== 0)) {
          const seats = await seatsOf(zone, radius, turn)
          expect([turn, Math.round(seats.in), Math.round(seats.down), Math.round(seats.gap)]).toEqual([turn, 12, 12, 6])
        }
      })
})

describe('the slide of a zone, byte for byte as it is written with no radius handed to its sign and its title', () => {
  /*
   * `AS_IT_WAS[zone][radius]`: the sums of the first slide at each turn of `TURNS`. They were made once from the
   * slides that are written when the flat shapes lay the sign and the title of every zone with no radius (the
   * last argument of `seatedSign` and of `labelBox` left out in flat/build.ts) and the slide takes both as they
   * come: `sumOf(await slideOf(drawingOf(zone, radius, turn)))`. A slide that changes on purpose gets its sums
   * anew that way.
   */
  const AS_IT_WAS: readonly (readonly string[])[] = [
    // 600 by 400, with a sign
    [
      'cbc17dd0c66a 59e01dbf0700 661793dcd429 e7e5cfbf1e3d 2d34ef439948 ff28920ac7e0 82005f711f28',
      'cbc17dd0c66a 59e01dbf0700 661793dcd429 e7e5cfbf1e3d 2d34ef439948 ff28920ac7e0 82005f711f28',
      'a50764551d92 bcb501bf5e9c d2146491ab4e e644a68ce222 95f5473ccf29 97d66dfc0b1e 3babe0055092',
      '5dbddb589d66 a8e539b188f4 eb22d3cb4dda 6f0337a836d3 21c7b10bbbf9 9c4331dffaeb 7246c9958ef2',
    ],
    // 600 by 400, with no sign
    [
      '2d365659f71c 7d19f30c4504 bf35c3830efe fa777c6f9723 479fb7c10050 1d18eef0311d a54d9b3584bb',
      '2d365659f71c 7d19f30c4504 bf35c3830efe fa777c6f9723 479fb7c10050 1d18eef0311d a54d9b3584bb',
      '6bba87ffdafd c8b8d40262e8 0008da4220b5 16d33e30c132 3f5e588680bb f8ea0cc9714b 7c08a1f56869',
      'a9fa36cbbeab e18f6f5fe18f 8f900ac963e9 9b2a5f648b45 4bc48c1d08ea f3142158ee5a e9337cf1821b',
    ],
    // 400 by 600, with a sign
    [
      'de5419575261 0e490c3a8c08 9e6f70b828bf 544d48f81df3 9024ae6fd899 39aefaaf3bf2 8dd5106707da',
      'de5419575261 0e490c3a8c08 9e6f70b828bf 544d48f81df3 9024ae6fd899 39aefaaf3bf2 8dd5106707da',
      '59d37c2aacb6 7de247cba8ac fe7f80f581c9 aa2c5152b01c 8ca05ead9290 e3bb21ccc3e9 f95ce71c91df',
      'f6caca08d3d8 aa11a4945872 0c22856f1789 66fcd47e362b c3f387d74f3a 147d3c191e3b a9c84af03edc',
    ],
    // 400 by 600, with no sign
    [
      'c2415c2e6990 d2869ed767b2 9f4825f4652c bab2245f573a 910268f8fe7d 8fd74a5707da 2280874c2044',
      'c2415c2e6990 d2869ed767b2 9f4825f4652c bab2245f573a 910268f8fe7d 8fd74a5707da 2280874c2044',
      '1b5e0e0a76dc c1a0a4c675e9 d5a98b2553c5 9b06bba4816d 1664957ba460 33f46e57aebf ecc61cbf2b74',
      '50037a6bef2a 9c8fa2829dd8 144d2d563e73 00a157d6b807 609ec06a5221 a3168bfbfea9 ac4f05c9a801',
    ],
  ]

  ZONES.forEach((zone, at) =>
    RADII.forEach((radius, row) =>
      it(`${said(zone, radius)}, turned ${TURNS.join(', ')}`, async () => {
        const sums: string[] = []
        for (const turn of TURNS) sums.push(sumOf(await slideOf(drawingOf(zone, radius, turn))))
        expect(sums.join(' ')).toBe(AS_IT_WAS[at][row])
      }),
    ),
  )

  it('a zone 600 by 400 with a sign, a radius of 200 and its title in the monospace font, turned 30 and 90', async () => {
    const inMono = (turn: number): ArchDocument => {
      const doc = drawingOf(ZONES[0], 200, turn)
      doc.nodes.zone = { ...doc.nodes.zone, style: { ...doc.nodes.zone.style, font: 'mono' } }
      return doc
    }
    expect([sumOf(await slideOf(inMono(30))), sumOf(await slideOf(inMono(90)))].join(' ')).toBe('a04b0a436ce1 c710f02d5350')
  })
})
