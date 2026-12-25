// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { outOfZone, zoneOnSlides } from './testing/zoneOnSlide'
import type { ZoneOnSlide } from './testing/zoneOnSlide'

/*
 * On a slide the sign of a zone with round corners, and the level title of such a zone that is turned a quarter,
 * are held in by no more than half their room; at a turn that is no quarter turn both stand where they stand
 * with no corner radius. A draw of zones barely larger than their sign, near squares among them, at every turn
 * holds each against the same zone with no corner radius, read from its own slide and laid into the round zone
 * as the file turns it: what stands inside the box of that zone, or inside its round wall, stands inside it with
 * the radius too, and what stands out of it stands no further out.
 */

const NAME = 'Pallets'
/** Every turn that the app steps to, and four typed ones beside a quarter and a half turn. */
const TURNS = [...Array.from({ length: 24 }, (_, step) => 15 * step), 1, 89, 91, 179].sort((a, b) => a - b)
const LETTERS = [8, 14, 22, 30, 40, 48, 96, 120] as const
/** The zones of a turn: of no turn and of a quarter turn, where a round zone holds its sign in; of any other. */
const EACH = { level: 120, leaning: 36 } as const
const level = (turn: number): boolean => turn % 90 === 0
/** A seat is read from the edges of two slides, each written to one grain: this many grains is as fine as it gets. */
const GRAINS = 3

interface Drawn {
  width: number
  depth: number
  letters: number
  sign: boolean
  title: boolean
  radius: number
}

/** The same numbers at every run: a draw from 0 up to 1. */
function drawFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/**
 * The zones of a turn. Two in three wear a sign (a line and a half of letters 1.2 high): their short side is 12
 * and the sign, from 10 less to 10 and half a sign more, or 6 further for the start of the title. One in three is
 * bare, with a short side from 20. One in ten is a square and two in ten are at most a quarter longer than wide;
 * the others are longer by 60 and more. The short side is the width or the depth; the radius goes from 15 past
 * half the short side.
 */
function zonesOf(turn: number): Drawn[] {
  const draw = drawFrom(7919 + turn)
  return Array.from({ length: level(turn) ? EACH.level : EACH.leaning }, (_, at) => {
    const letters = LETTERS[Math.floor(draw() * LETTERS.length)]
    const sign = at % 3 !== 2
    const side = 1.8 * letters
    const short = sign ? 12 + side + (draw() < 0.5 ? 0 : 6) + draw() * (20 + side / 2) - 10 : 20 + draw() * (30 + letters)
    const shape = draw()
    const long = shape < 0.1 ? short : shape < 0.3 ? short * (1 + draw() / 4) : short + 60 + draw() * 200
    const radius = [15, 14 + (short / 2 - 14) * draw(), short / 2, short, 5000][Math.floor(draw() * 5)]
    return { ...(draw() < 0.5 ? { width: short, depth: long } : { width: long, depth: short }), letters, sign, title: draw() < 0.8, radius: Math.max(15, radius) }
  })
}

function drawingOf({ width, depth, letters, sign, title }: Drawn, turn: number, radius?: number): ArchDocument {
  const doc = createDocument('Depot')
  const zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, label: title ? NAME : '' })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width, depth }, rotation: turn, style: { ...zone.style, fontSize: letters, ...(radius !== undefined && { radius }) }, ...(sign && { concept: 'aws-account' }) }
  return doc
}

/** One thing of one zone against one edge: how far out of it the thing stands with no radius and with its radius, and how fine both are read. */
type Held = { plain: number; round: number; fine: number }
/** The things of a draw: the signs and the starts of the level titles, each against the box of its zone and against its round wall, the gap between each sign and its level title, and by how many grains the radius moved the sign or the title of each zone. */
type Kept = { signBox: Held[]; signWall: Held[]; titleBox: Held[]; titleWall: Held[]; gaps: number[]; moved: number[] }
const nothingKept = (): Kept => ({ signBox: [], signWall: [], titleBox: [], titleWall: [], gaps: [], moved: [] })
type Seat = { in: number; down: number } | null

/** How far the four corners of a sign, or the start of a level title, reach out of the round zone. */
function reach(round: ZoneOnSlide, sign: ZoneOnSlide['sign'], box: ZoneOnSlide['box']) {
  const corners = sign ? [0, 1].flatMap((x) => [0, 1].map((y) => outOfZone(round, { in: sign.in + x * sign.side, down: sign.down + y * sign.side }))) : []
  const start = box && outOfZone(round, box)
  return { signBox: Math.max(0, ...corners.map((one) => one.box)), signWall: Math.max(0, ...corners.map((one) => one.wall)), titleBox: start?.box ?? 0, titleWall: start?.wall ?? 0 }
}

async function seatsOf(zone: Drawn, turn: number, into: Kept): Promise<void> {
  const read = async (radius?: number) => (await zoneOnSlides(drawingOf(zone, turn, radius), { name: zone.title ? NAME : '', radius, turn, measure: ['zone', zone.width] }))[0]
  const [plain, round] = [await read(), await read(zone.radius)]
  const fine = GRAINS * Math.max(plain.grain, round.grain)
  const [before, after] = [reach(round, plain.sign, plain.box), reach(round, round.sign, round.box)]
  if (plain.sign && round.sign) for (const edge of ['signBox', 'signWall'] as const) into[edge].push({ plain: before[edge], round: after[edge], fine })
  if (plain.box && round.box) for (const edge of ['titleBox', 'titleWall'] as const) into[edge].push({ plain: before[edge], round: after[edge], fine })
  if (round.sign && round.box) into.gaps.push(round.box.in - round.sign.in - round.sign.side)
  const apart = (one: Seat, other: Seat) => (one && other ? Math.max(Math.abs(one.in - other.in), Math.abs(one.down - other.down)) / Math.max(plain.grain, round.grain) : 0)
  into.moved.push(Math.max(apart(plain.sign, round.sign), apart(plain.box, round.box)))
}

async function keptAt(turn: number): Promise<Kept> {
  const kept = nothingKept()
  for (const zone of zonesOf(turn)) await seatsOf(zone, turn, kept)
  return kept
}

const drawn = new Map<number, Promise<Kept>>()
const drawnAt = (turn: number) => drawn.get(turn) ?? drawn.set(turn, keptAt(turn)).get(turn)!

/** What a draw says of its things against one edge: how many stand inside with no radius and how many out, how many of each the radius moved out or further out, and the furthest. */
function counted(things: Held[]) {
  const inside = things.filter((one) => one.plain <= one.fine)
  const further = (some: Held[]) => some.filter((one) => one.round > one.plain + one.fine)
  const worst = Math.max(0, ...further(things).map((one) => one.round - one.plain))
  return { inside: inside.length, outside: things.length - inside.length, left: further(inside).length, furtherOut: further(things).length - further(inside).length, worst: Math.round(worst * 100) / 100 }
}

const EDGES = ['signBox', 'signWall', 'titleBox', 'titleWall'] as const
const countedAll = (some: Kept[]) => Object.fromEntries(EDGES.map((edge) => [edge, counted(some.flatMap((one) => one[edge]))]))

beforeAll(async () => {
  await officialArtReady(drawingOf({ width: 60, depth: 180, letters: 14, sign: true, title: true, radius: 30 }, 0))
})

describe('the sign and the level title of a small zone with round corners on a slide', () => {
  const none = { left: 0, furtherOut: 0, worst: 0 }

  it.each(TURNS)('stand no further out of the box of the zone and of its round wall than with no radius, turned %i', async (turn) => {
    expect(countedAll([await drawnAt(turn)])).toMatchObject({ signBox: none, signWall: none, titleBox: none, titleWall: none })
  }, 120_000)

  it('are held over 1,344 zones: the signs and the starts of the level titles that stand inside with no radius and those that stand out', async () => {
    const all = await Promise.all(TURNS.map(drawnAt))
    expect(TURNS.map((turn) => zonesOf(turn).length).reduce((sum, one) => sum + one)).toBe(1344)
    expect({ level: countedAll(all.filter((_, at) => level(TURNS[at]))), leaning: countedAll(all.filter((_, at) => !level(TURNS[at]))) }).toEqual({
      level: {
        signBox: { inside: 283, outside: 28, ...none },
        signWall: { inside: 153, outside: 158, ...none },
        titleBox: { inside: 265, outside: 21, ...none },
        titleWall: { inside: 228, outside: 58, ...none },
      },
      leaning: {
        signBox: { inside: 120, outside: 434, ...none },
        signWall: { inside: 78, outside: 476, ...none },
        titleBox: { inside: 430, outside: 259, ...none },
        titleWall: { inside: 375, outside: 314, ...none },
      },
    })
  }, 120_000)

  it('stand where a zone with no radius has them at every turn that is no quarter turn', async () => {
    const moved = (await Promise.all(TURNS.filter((turn) => !level(turn)).map(drawnAt))).flatMap((one) => one.moved)
    expect(moved.length).toBe(24 * EACH.leaning)
    expect(Math.max(...moved)).toBeLessThanOrEqual(GRAINS)
  }, 120_000)

  it('keep the gap of 6 between a sign and its level title', async () => {
    const gaps = (await Promise.all(TURNS.map(drawnAt))).flatMap((one) => one.gaps)
    expect(gaps.length).toBe(621)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5.9)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(6.1)
  }, 120_000)

  it.each([179, 255])('seat the sign of a long zone with large letters no further out of its wall than with no radius, turned %i', async (turn) => {
    const kept = nothingKept()
    await seatsOf({ width: 1120, depth: 303, letters: 96, sign: true, title: true, radius: 5000 }, turn, kept)
    expect(countedAll([kept])).toMatchObject({ signBox: none, signWall: none, titleBox: none, titleWall: none })
  })
})
