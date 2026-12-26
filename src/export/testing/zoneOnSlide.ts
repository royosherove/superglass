import JSZip from 'jszip'
import { expect } from 'vitest'
import { rounderThanOwn } from '../../geometry/zoneTitle'
import { radiusDrawn } from '../../model/radiusWord'
import type { ArchDocument } from '../../model/types'
import { buildPptx } from '../pptx'

/*
 * The seats of the sign and the title of a zone as a slide writes them, read back from the file: for the rows
 * that hold where both stand in a zone whose corner is rounder than the corner of its kind.
 */

/** The share of its corner radius by which the rounded rectangle of a slide holds its own text in from every side: its text rectangle. */
const TEXT_HELD_IN = 0.29289

/** A slide writes a length to a ten-thousandth of an inch: so many of the lengths of its file. */
const EMU_OF_A_GRAIN = 91.44

/** A zone as a row asks for it on a slide. */
export interface ZoneAsked {
  /** The name of the zone: the name of its rounded rectangle on the slide. Where no rounded rectangle bears it, the zone is the one rounded rectangle of the slide. */
  name: string
  /** The radius that the style of the zone says. */
  radius: number | undefined
  /** By how many degrees the zone is turned. */
  turn: number
  /** An object of every slide whose width in units of the drawing is known: what its name matches, or the zone itself, and that width. */
  measure: readonly [name: RegExp | 'zone', width: number]
}

/** What a slide says of a zone, in units of the drawing, counted from the north-west corner of the zone as it stands. */
export interface ZoneOnSlide {
  /** How far the frame of the zone lies from the west edge of its slide, in the lengths of the file. */
  fromWest: number
  /** How wide and deep the zone stands on the slide: what a part of a large drawing keeps of it, on its side where it is turned a quarter. */
  stands: { width: number; depth: number }
  /** The corner radius that the zone draws there (0: none said), and how much further in the rectangle holds its own text than that of a zone with the corner of its kind. */
  radius: number
  held: number
  /** The rounded rectangle of the zone as the file says it: how wide and deep it is before it is turned, by how many degrees it is turned, and the radius of its corners. */
  frame: { width: number; depth: number; turned: number; radius: number }
  /** The grain of the slide in units of the drawing: a slide writes each edge to a ten-thousandth of an inch. */
  grain: number
  /** The sign: its west and its north edge and its side. Null: the slide has none. */
  sign: { in: number; down: number; side: number } | null
  /** The level text box of the title of a turned zone: its west and its north edge. Null: the title is the own text of the rectangle, or there is none. */
  box: { in: number; down: number } | null
  /** Where the own text of the rectangle begins by the rule of the format: its west margin and what the rectangle holds its text in. No number: the rectangle has no text. */
  ownText: number
}

/** The frame of an object of a slide: its west and north edge, its width and its depth, in the lengths of the file. */
function frameOf(object: Element): number[] {
  const read = (tag: string, attribute: string) => Number(object.getElementsByTagName(tag)[0]?.getAttribute(attribute) ?? Number.NaN)
  return [read('a:off', 'x'), read('a:off', 'y'), read('a:ext', 'cx'), read('a:ext', 'cy')]
}

const nameOf = (object: Element): string => object.getElementsByTagName('p:cNvPr')[0]?.getAttribute('name') ?? ''

/** The zone on every slide of the deck of a drawing that shows it, slide by slide. */
export async function zoneOnSlides(doc: ArchDocument, { name, radius: says, turn, measure: [measured, measuredWidth] }: ZoneAsked): Promise<ZoneOnSlide[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
  const files = Object.keys(zip.files).filter((file) => /^ppt\/slides\/slide\d+\.xml$/.test(file))
  const out: ZoneOnSlide[] = []
  for (const file of files) {
    const slide = new DOMParser().parseFromString(await zip.files[file].async('string'), 'application/xml')
    const shapes = [...slide.getElementsByTagName('p:sp')]
    const round = shapes.filter((one) => one.getElementsByTagName('a:prstGeom')[0]?.getAttribute('prst') === 'roundRect')
    const zone = round.find((one) => nameOf(one) === name) ?? (round.length === 1 ? round[0] : undefined)
    const ruler = measured === 'zone' ? zone : shapes.find((one) => measured.test(nameOf(one)))
    if (!zone || !ruler) continue
    const unit = frameOf(ruler)[2] / measuredWidth
    const [fromWest] = frameOf(zone)
    const [west, north, wide, deep] = frameOf(zone).map((length) => length / unit)
    const onItsSide = Math.abs(Math.round(turn / 90 - 1e-9)) % 2 === 1
    const stands = onItsSide ? { width: deep, depth: wide } : { width: wide, depth: deep }
    const corner = { x: west + wide / 2 - stands.width / 2, y: north + deep / 2 - stands.depth / 2 }
    const radius = radiusDrawn('zone', { width: wide, depth: deep }, { radius: says }) ?? 0
    const held = TEXT_HELD_IN * rounderThanOwn(radius)
    const seat = (object: Element | undefined) => {
      if (!object) return null
      const [x, y, side] = frameOf(object).map((length) => length / unit)
      return { in: x - corner.x, down: y - corner.y, side }
    }
    const picture = [...slide.getElementsByTagName('p:pic')].find((one) => nameOf(one).includes(' (sign '))
    const margin = Number(zone.getElementsByTagName('a:bodyPr')[0]?.getAttribute('lIns') ?? Number.NaN) / unit
    const turned = Number(zone.getElementsByTagName('a:xfrm')[0]?.getAttribute('rot') ?? 0) / 60000
    // The corner of a rounded rectangle is a share of its short side, in hundred-thousandths.
    const share = Number(/^val (\d+)$/.exec(zone.getElementsByTagName('a:gd')[0]?.getAttribute('fmla') ?? '')?.[1] ?? Number.NaN) / 100000
    const frame = { width: wide, depth: deep, turned, radius: share * Math.min(wide, deep) }
    out.push({ fromWest, stands, radius, held, frame, grain: EMU_OF_A_GRAIN / unit, sign: seat(picture), box: seat(shapes.find((one) => nameOf(one).endsWith(' (label)'))), ownText: margin + TEXT_HELD_IN * radius })
  }
  return out
}

/** How far outside the round wall of a zone that stands this wide and deep a point lies, `x` in from its west edge and `y` under its north edge: nothing or less where it is inside. */
export function outsideWall({ width, depth }: ZoneOnSlide['stands'], radius: number, x: number, y: number): number {
  const [fromSide, fromEnd] = [Math.min(x, width - x), Math.min(y, depth - y)]
  if (fromSide < 0 || fromEnd < 0) return Math.max(-fromSide, -fromEnd)
  if (fromSide >= radius || fromEnd >= radius) return 0
  return Math.hypot(radius - fromSide, radius - fromEnd) - radius
}

/**
 * How far outside a zone a point of its slide lies, `at.in` and `at.down` of the north-west corner of the zone as
 * it stands: the point is turned back into the rounded rectangle as the file turns it and held against its box
 * and against its round wall. Nothing where the point is inside.
 */
export function outOfZone({ stands, frame }: ZoneOnSlide, at: { in: number; down: number }): { box: number; wall: number } {
  const [x, y] = [at.in - stands.width / 2, at.down - stands.depth / 2]
  const [cos, sin] = [Math.cos((frame.turned * Math.PI) / 180), Math.sin((frame.turned * Math.PI) / 180)]
  const own = [x * cos + y * sin + frame.width / 2, y * cos - x * sin + frame.depth / 2] as const
  return { box: Math.max(0, outsideWall(frame, 0, ...own)), wall: Math.max(0, outsideWall(frame, frame.radius, ...own)) }
}

/**
 * Holds the seats of a zone on a slide: its sign 12 in and 12 down of the zone as it stands and, at no turn and
 * at a quarter turn, as much further as the rectangle holds its own text in, at most by half the room that the
 * short side of the zone leaves past 12 on both sides and the sign, or that the zone as it stands leaves past 12
 * and where its level title begins; the level title of a turned zone in the row of the sign, 6 past where the sign ends with no radius and
 * as much further in as the sign, at most by the room east of where it begins, or where the sign would begin;
 * the own text of a zone with no turn as far past the sign as with no radius, and further by what the sign was
 * not held in; and, in a zone that stands level and has room for the whole of what the rectangle holds its text
 * in, the four corners of the sign and the corner of the level title inside the round wall.
 */
export function expectSeats(zone: ZoneOnSlide, turn: number, says: string): void {
  const { sign, box, stands, radius } = zone
  // The corner that a zone has by itself, where it has the room: the own text of such a zone begins this share of it past its margin.
  const own = radius - rounderThanOwn(radius)
  const within = (room: number) => (turn % 90 !== 0 ? 0 : Math.max(0, Math.min(zone.held, room)))
  const west = sign ? 12 + sign.side + 6 : 12
  const held = within(Math.min(Math.min(stands.width, stands.depth) - 24 - (sign?.side ?? 0), box ? stands.width - 12 - west : Number.POSITIVE_INFINITY) / 2)
  const begins = 12 + held
  if (sign) {
    expect(sign.in, `${says}: the sign from the west`).toBeCloseTo(begins, 1)
    expect(sign.down, `${says}: the sign from the north`).toBeCloseTo(begins, 1)
    // A zone with no title has no text of its own.
    if (turn === 0 && Number.isFinite(zone.ownText)) expect(zone.ownText - (sign.in + sign.side), `${says}: the own text past the sign`).toBeCloseTo(6 + TEXT_HELD_IN * own + zone.held - held, 1)
    const fits = begins + sign.side <= stands.width - begins && begins + sign.side <= stands.depth - begins
    if (turn % 90 === 0 && held === zone.held && fits)
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(outsideWall(stands, radius, sign.in + x * sign.side, sign.down + y * sign.side), `${says}: a corner of the sign`).toBeLessThanOrEqual(1e-6)
  }
  if (box) {
    expect(box.in, `${says}: the title from the west`).toBeCloseTo(west + Math.min(held, within(stands.width - west)), 1)
    expect(box.down, `${says}: the title from the north`).toBeCloseTo(begins, 1)
    if (turn % 90 === 0 && box.in <= stands.width - begins) expect(outsideWall(stands, radius, box.in, box.down), `${says}: the corner of the title`).toBeLessThanOrEqual(1e-6)
  }
}
