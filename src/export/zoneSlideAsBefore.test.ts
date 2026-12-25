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
 * zone is turned, up to the corner that a zone has by itself. Past it the rounded rectangle of a slide holds its
 * own text further in and down, and the sign and the level text box of a zone turned a quarter go with it: by
 * 0.29289 of what the corner is rounder (zoneSlideSeats.test.ts). At a turn that is no quarter turn both stay
 * where a zone with no radius has them. An SVG, a PDF and the 3D model file lay both past the arc
 * of the corner (zoneRoundTitle.test.ts).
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
/** How far in and down of the zone as it stands its sign begins at each radius of `RADII` where the zone is turned a quarter, in whole units: 12, and at 60 and 200 as much further as the rectangle holds its text. At a turn that is no quarter turn it begins 12 in and down at every radius. */
const BEGINS = [12, 12, 25, 66] as const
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
    RADII.forEach((radius, row) =>
      it(`${said(zone, radius)}: the sign stands ${BEGINS[row]} in and ${BEGINS[row]} down of the zone as it stands at a quarter turn and 12 at any other, and the title 6 past it`, async () => {
        for (const turn of TURNS.filter((one) => one !== 0)) {
          const seats = await seatsOf(zone, radius, turn)
          const begins = turn % 90 === 0 ? BEGINS[row] : 12
          expect([turn, Math.round(seats.in), Math.round(seats.down), Math.round(seats.gap)]).toEqual([turn, begins, begins, 6])
        }
      }),
    )
})

describe('the slide of a zone, byte for byte as it is written with no radius handed to its sign and its title', () => {
  /*
   * `AS_IT_WAS[zone][radius]`: the sums of the first slide at each turn of `TURNS`. They were made once from the
   * slides that are written when the flat shapes lay the sign and the title of every zone with no radius (the
   * last argument of `seatedSign` and of `labelBox` left out in flat/build.ts) and the slide takes both as they
   * come: `sumOf(await slideOf(drawingOf(zone, radius, turn)))`. A slide that changes on purpose gets its sums
   * anew that way. At 60 and at 200 the table keeps the one slide that is written as before: that of a zone with
   * no sign and no turn. The others are held by the seats of their sign and their title.
   */
  const AS_IT_WAS: readonly (readonly string[])[] = [
    // 600 by 400, with a sign
    [
      'cbc17dd0c66a 59e01dbf0700 661793dcd429 e7e5cfbf1e3d 2d34ef439948 ff28920ac7e0 82005f711f28',
      'cbc17dd0c66a 59e01dbf0700 661793dcd429 e7e5cfbf1e3d 2d34ef439948 ff28920ac7e0 82005f711f28',
      '',
      '',
    ],
    // 600 by 400, with no sign
    [
      '2d365659f71c 7d19f30c4504 bf35c3830efe fa777c6f9723 479fb7c10050 1d18eef0311d a54d9b3584bb',
      '2d365659f71c 7d19f30c4504 bf35c3830efe fa777c6f9723 479fb7c10050 1d18eef0311d a54d9b3584bb',
      '6bba87ffdafd',
      'a9fa36cbbeab',
    ],
    // 400 by 600, with a sign
    [
      'de5419575261 0e490c3a8c08 9e6f70b828bf 544d48f81df3 9024ae6fd899 39aefaaf3bf2 8dd5106707da',
      'de5419575261 0e490c3a8c08 9e6f70b828bf 544d48f81df3 9024ae6fd899 39aefaaf3bf2 8dd5106707da',
      '',
      '',
    ],
    // 400 by 600, with no sign
    [
      'c2415c2e6990 d2869ed767b2 9f4825f4652c bab2245f573a 910268f8fe7d 8fd74a5707da 2280874c2044',
      'c2415c2e6990 d2869ed767b2 9f4825f4652c bab2245f573a 910268f8fe7d 8fd74a5707da 2280874c2044',
      '1b5e0e0a76dc',
      '50037a6bef2a',
    ],
  ]

  /** The turns at which the slide of a zone is in the table: every turn up to the corner of its kind; past it, none of a zone with a sign and 0 alone of a zone with none. */
  const keptTurns = (zone: Zone, radius: number | undefined): readonly number[] => (radius === undefined || radius <= 14 ? TURNS : zone.sign ? [] : [0])

  ZONES.forEach((zone, at) =>
    RADII.forEach((radius, row) => {
      const turns = keptTurns(zone, radius)
      if (turns.length === 0) return
      it(`${said(zone, radius)}, turned ${turns.join(', ')}`, async () => {
        const sums: string[] = []
        for (const turn of turns) sums.push(sumOf(await slideOf(drawingOf(zone, radius, turn))))
        expect(sums.join(' ')).toBe(AS_IT_WAS[at][row])
      })
    }),
  )
})
