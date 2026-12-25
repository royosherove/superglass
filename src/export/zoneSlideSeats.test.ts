// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { expectSeats, zoneOnSlides } from './testing/zoneOnSlide'

/*
 * On a slide the sign of a zone whose corner is rounder than the corner of its kind, and the level text box of
 * the title of such a zone that is turned a quarter, stand where the own text of its rounded rectangle begins:
 * 12 in and 12 down of the zone as it stands and 0.29289 of what the corner is rounder further, inside the round
 * wall. At a turn that is no quarter turn both stand where a zone with no radius has them.
 * The same zones with no radius and at the 14 of a zone are held byte for byte (zoneSlideAsBefore.test.ts).
 */

const NAME = 'Parcels that wait for the evening lorries'
const ZONES = [
  { width: 600, depth: 400, sign: true },
  { width: 600, depth: 400, sign: false },
  { width: 400, depth: 600, sign: true },
  { width: 400, depth: 600, sign: false },
] as const
const RADII = [60, 200] as const
const TURNS = [0, 30, 89, 90, 91, 180, 270] as const

type Zone = (typeof ZONES)[number]

function drawingOf({ width, depth, sign }: Zone, radius: number, rotation: number, mono = false): ArchDocument {
  const doc = createDocument('Halls')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: NAME })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width, depth }, style: { ...zone.style, radius, ...(mono && { font: 'mono' as const }) }, rotation, ...(sign && { concept: 'aws-account' }) }
  return doc
}

/** The one zone of the drawing on its slide. */
async function onSlide(zone: Zone, radius: number, turn: number, mono = false) {
  const [seats] = await zoneOnSlides(drawingOf(zone, radius, turn, mono), { name: NAME, radius, turn, measure: ['zone', zone.width] })
  return seats
}

/** A zone with no sign and no turn has neither a picture nor a level text box: its slide is held byte for byte. */
const seated = (zone: Zone, turn: number): boolean => zone.sign || turn !== 0
const said = ({ width, depth, sign }: Zone, radius: number): string => `a zone ${width} by ${depth} with ${sign ? 'a sign' : 'no sign'} and a radius of ${radius}`

beforeAll(async () => {
  await officialArtReady(drawingOf(ZONES[0], 60, 0))
})

describe('the sign and the level title of a zone with round corners on a slide', () => {
  it('are held for 52 slides of the table', () => {
    expect(ZONES.flatMap((zone) => RADII.flatMap(() => TURNS.filter((turn) => seated(zone, turn)))).length).toBe(52)
  })

  for (const zone of ZONES)
    for (const radius of RADII)
      it(`${said(zone, radius)}: both stand where the own text of the rectangle begins at no turn and a quarter turn, and 12 in and down at any other, the title 6 past the sign, turned ${TURNS.filter((turn) => seated(zone, turn)).join(', ')}`, async () => {
        for (const turn of TURNS.filter((one) => seated(zone, one))) {
          const seats = await onSlide(zone, radius, turn)
          expect(seats.sign !== null, `turned ${turn}: a sign`).toBe(zone.sign)
          expect(seats.box !== null, `turned ${turn}: a level title`).toBe(turn !== 0)
          expectSeats(seats, turn, `turned ${turn}`)
        }
      })

  it('begin 25.5 in and down at a radius of 60 and 66.5 at 200, with no turn and turned a quarter', async () => {
    for (const turn of [0, 90]) {
      const [at60, at200] = [await onSlide(ZONES[0], 60, turn), await onSlide(ZONES[0], 200, turn)]
      expect([at60.sign?.in, at60.sign?.down].map((length) => Math.round((length ?? Number.NaN) * 10) / 10)).toEqual([25.5, 25.5])
      expect([at200.sign?.in, at200.sign?.down].map((length) => Math.round((length ?? Number.NaN) * 10) / 10)).toEqual([66.5, 66.5])
    }
  })

  it('wrap the level title of a turned zone in a room as much narrower on each side, also in the monospace font', async () => {
    for (const mono of [false, true])
      for (const turn of [30, 90]) {
        const seats = await onSlide(ZONES[0], 200, turn, mono)
        expectSeats(seats, turn, `${mono ? 'in the monospace font, ' : ''}turned ${turn}`)
      }
  })
})
