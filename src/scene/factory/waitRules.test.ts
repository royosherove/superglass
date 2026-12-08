import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { THRESHOLDS } from '../../factory/findings/thresholds'
import type { WaitSign } from '../../factory/stage'
import type { WaitCause } from '../../factory/waits'
import { nodeFootprint } from '../../geometry/outline'
import { createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { REASON_GLYPHS } from './itemBuffers'
import { hasMark } from './marks'
import {
  BEAT_EASE_MS,
  BEAT_GROWS,
  beatLook,
  beatNow,
  CARD_DWELL,
  CARD_TITLE_ROWS,
  CAUSE_GLYPHS,
  cardWanted,
  drawnBounds,
  easedLook,
  frameChange,
  FULLEST,
  HOLDS_PIXELS,
  isStubLeg,
  KEEPS_GLYPH,
  legsSeen,
  PACE_PIXELS,
  pressIsSigns,
  REST_BEAT_MS,
  REST_BEATS,
  restLook,
  RING_FROM,
  RING_TO,
  rowsCounted,
  SAME_FRAME,
  sameCard,
  saysCount,
  SIGN_COVERS_MOST,
  signFace,
  signOffTies,
  signOnTie,
  signPartUnder,
  signReach,
  SIGNS_APART,
  signsApart,
  signsToDraw,
  signStands,
  signTextBox,
  signTexts,
  signUnder,
  STILL,
  textSide,
  TEXT_NEAR,
  TIE_FAR,
  tiesAwaited,
  WAITS_PIXELS,
  waitSpot,
  waitSpotOn,
  whichBeats,
  wordsOnTie,
} from './waitRules'
import type { SignAsk, SignTextAsk, TieLegAt } from './waitRules'

function sign(over: Partial<WaitSign> = {}): WaitSign {
  return { sign: 'waits', cause: 'full', line: true, text: null, count: 1, keeps: false, never: false, tone: 'plain', pace: false, beat: 1, past: false, ...over }
}

function shape(over: Partial<NodeItem> = {}): NodeItem {
  return {
    id: 'n',
    kind: 'box',
    label: 'Shape',
    layerId: 'l',
    position: { x: 100, z: 50 },
    size: { width: 80, depth: 40, height: 20 },
    rotation: 0,
    ...over,
  } as NodeItem
}

describe('what a sign is made of (T2.2)', () => {
  it('has a glyph for every cause, each one a drawing the stage can stroke', () => {
    const causes: WaitCause[] = ['full', 'closed', 'machine', 'answer', 'parts', 'batch', 'timer', 'crash', 'budget']
    expect(Object.keys(CAUSE_GLYPHS).sort()).toEqual([...causes].sort())
    for (const cause of causes) expect(hasMark(CAUSE_GLYPHS[cause]), cause).toBe(true)
    expect(CAUSE_GLYPHS).toEqual({
      full: 'hand',
      closed: 'moon',
      machine: 'plug',
      answer: 'hourglass',
      parts: 'puzzle',
      batch: 'boxes',
      timer: 'hourglass',
      crash: 'zap',
      budget: 'coins',
    })
  })

  it('draws a cause as the discs on held work draw their reason: one table, read by the causes', () => {
    expect(CAUSE_GLYPHS.closed).toBe(REASON_GLYPHS.hours)
    for (const reason of ['machine', 'answer', 'parts', 'batch', 'timer', 'crash', 'budget'] as const) expect(CAUSE_GLYPHS[reason]).toBe(REASON_GLYPHS[reason])
  })

  it('has the hand and the lock as drawings of their own, not the dot for an unknown glyph', () => {
    expect(hasMark('hand')).toBe(true)
    expect(hasMark(KEEPS_GLYPH)).toBe(true)
    expect(KEEPS_GLYPH).toBe('lock')
  })

  it('holds work up: a filled disc of 20 px with the glyph of its cause, and no lock', () => {
    expect(signFace(sign({ sign: 'holds', cause: 'closed', keeps: true }))).toEqual({ pixels: 20, disc: 'filled', glyph: 'moon', lock: false, rim: false, never: false })
    expect(signFace(sign({ sign: 'holds', cause: 'full' })).glyph).toBe('hand')
    expect(signFace(sign({ sign: 'holds', cause: 'machine' })).glyph).toBe('plug')
    expect(signFace(sign({ sign: 'holds', cause: 'batch' })).glyph).toBe('boxes')
    expect(signFace(sign({ sign: 'holds', cause: 'timer' })).glyph).toBe('hourglass')
    expect(signFace(sign({ sign: 'holds', cause: 'crash' })).glyph).toBe('zap')
    expect(signFace(sign({ sign: 'holds', cause: 'budget' })).glyph).toBe('coins')
  })

  it('the one that sets the pace is 24 px and has a second rim', () => {
    const face = signFace(sign({ sign: 'holds', cause: 'closed', pace: true }))
    expect(face.pixels).toBe(24)
    expect(face.rim).toBe(true)
    expect([WAITS_PIXELS, HOLDS_PIXELS, PACE_PIXELS]).toEqual([16, 20, 24])
  })

  it('waits in line: a hatched disc of 16 px with no glyph', () => {
    expect(signFace(sign({ sign: 'waits', cause: 'closed', line: true }))).toEqual({ pixels: 16, disc: 'hatched', glyph: null, lock: false, rim: false, never: false })
  })

  it('waits, held: a dotted rim with the glyph of the reason, and a lock when the work keeps its place', () => {
    expect(signFace(sign({ sign: 'waits', cause: 'answer', line: false, keeps: true }))).toEqual({
      pixels: 16,
      disc: 'dotted',
      glyph: 'hourglass',
      lock: true,
      rim: false,
      never: false,
    })
    expect(signFace(sign({ sign: 'waits', cause: 'machine', line: false })).glyph).toBe('plug')
    expect(signFace(sign({ sign: 'waits', cause: 'parts', line: false })).glyph).toBe('puzzle')
    expect(signFace(sign({ sign: 'waits', cause: 'budget', line: false })).glyph).toBe('coins')
    // A "waits" sign never has a second rim, whatever the runtime says of the pace.
    expect(signFace(sign({ sign: 'waits', pace: true })).rim).toBe(false)
  })

  it('carries the tone of a wait that never ends, and no other', () => {
    expect(signFace(sign({ never: true })).never).toBe(true)
    expect(signFace(sign({ tone: 'warn' })).never).toBe(false)
  })

  it('says a count where its text has a number: the rows of work at its shape then say none of their own', () => {
    expect(saysCount(sign({ text: '83 wait' }))).toBe(true)
    expect(saysCount(sign({ sign: 'holds', text: 'closed · holds up 403' }))).toBe(true)
    expect(saysCount(sign({ sign: 'holds', text: 'batch · 12 of 20' }))).toBe(true)
    expect(saysCount(sign({ text: 'in line' }))).toBe(false)
    expect(saysCount(sign({ sign: 'holds', text: 'closed' }))).toBe(false)
    // A sign has no text where the line of the lens Waiting under its shape says it, and a shape may wear none.
    expect(saysCount(sign({ text: null }))).toBe(false)
    expect(saysCount(undefined)).toBe(false)
  })

  it('a length of time is no count: the lead alone says how long, and its rows keep their own number', () => {
    for (const text of ['waits 2.6 days', 'waited 2.6 days', 'closed · 2.6 days', '24 h', 'waits 1 day', 'waits 20 min', 'timer · 45 s', 'waits 12 days', 'waits 0.5 s']) {
      expect(saysCount(sign({ text })), text).toBe(false)
    }
    // Every text of a load, as the runtime writes them, says how many.
    for (const text of ['733 wait', '1 waits', '1.2k wait', '1,204 wait', 'all 6 busy · holds up 186', 'busy · holds up 83', 'no machine · holds up 731', '1 of 3 missing', 'spent · 38 over budget', 'closed · holds up 403\nsets the pace']) {
      expect(saysCount(sign({ text })), text).toBe(true)
    }
    // A count beside a length of time is still a count.
    expect(saysCount(sign({ text: '5 wait · 24 h' }))).toBe(true)
  })

  it('the rows of work say no count of the rest where the sign that says a count is in the drawing', () => {
    const says = sign({ text: '733 wait' })
    const stage = { gaveWay: false, outOfFrame: false, picture: false }
    // The sign stands, or has only now come into the drawing: no "+N" beside it, from its first drawing on.
    expect(rowsCounted(says, stage)).toBe(true)
    // A sign that gave way past twenty-four, or that is not drawn at all, leaves the rows their counts: on the stage and in a picture.
    expect(rowsCounted(says, { ...stage, gaveWay: true })).toBe(false)
    expect(rowsCounted(says, { ...stage, gaveWay: true, picture: true })).toBe(false)
    // A sign outside the stage's frame leaves the rows their counts on the stage ...
    expect(rowsCounted(says, { ...stage, outOfFrame: true })).toBe(false)
    // ... and says nothing of a picture, which is framed its own way: framed to the whole diagram it has the sign.
    expect(rowsCounted(says, { ...stage, outOfFrame: true, picture: true })).toBe(true)
    // A sign that says no count, and no sign: the rows' own.
    expect(rowsCounted(sign({ text: 'in line' }), stage)).toBe(false)
    expect(rowsCounted(sign({ text: 'waits 2.6 days' }), stage)).toBe(false)
    expect(rowsCounted(sign({ text: null }), stage)).toBe(false)
    expect(rowsCounted(undefined, stage)).toBe(false)
  })

  it('reaches as far as its paper, its second rim or its lock', () => {
    expect(signReach(signFace(sign({ sign: 'holds' })))).toBe(11.5)
    expect(signReach(signFace(sign({ sign: 'holds', pace: true })))).toBe(16.5)
    expect(signReach(signFace(sign({ sign: 'waits' })))).toBe(9.5)
    expect(signReach(signFace(sign({ sign: 'waits', line: false, keeps: true })))).toBeCloseTo(13.6, 5)
  })
})

describe('where a sign stands (T2.2, waitSpot)', () => {
  const node = shape()

  it('work that comes in from the west leaves the south-east corner', () => {
    // The way back out points west.
    expect(waitSpot(node, { x: 60, z: 50, outX: -1, outZ: 0 })).toEqual({ x: 40, z: 20, side: 'east' })
  })

  it('work that comes in from the east leaves the south-west corner', () => {
    expect(waitSpot(node, { x: 140, z: 50, outX: 1, outZ: 0 })).toEqual({ x: -40, z: 20, side: 'west' })
  })

  it('a way in from the north or the south: the corner across from where the door lies', () => {
    expect(waitSpot(node, { x: 80, z: 30, outX: 0, outZ: -1 }).side).toBe('east')
    expect(waitSpot(node, { x: 120, z: 30, outX: 0, outZ: -1 }).side).toBe('west')
    expect(waitSpot(node, { x: 100, z: 70, outX: 0, outZ: 1 }).side).toBe('east')
  })

  it('no door: the east corner', () => {
    expect(waitSpot(node, null)).toEqual({ x: 40, z: 20, side: 'east' })
  })

  it('turns with the shape: the corner is in the shape`s own frame, the door in the diagram`s', () => {
    // Turned half round, the shape's own east points to the diagram's west: work from the diagram's west comes in at its own east.
    const turned = shape({ rotation: 180 })
    expect(waitSpot(turned, { x: 60, z: 50, outX: -1, outZ: 0 }).side).toBe('west')
  })

  describe('on a shape that is a picture: half on what is drawn, not on the corner of the box it is fitted into', () => {
    const picture = (inner: string): string => `<svg viewBox="0 0 100 100" data-height="20">${inner}</svg>`

    it('a round picture: where the picture ends on the way from its middle to the corner', () => {
      const round = createNode({ layerId: 'l', artSvg: picture('<circle cx="50" cy="50" r="50" fill="#3d6dff" data-role="body"/>'), label: 'Inbox' })
      expect(round.kind).toBe('art')
      const radius = round.size.width / 2
      const spot = waitSpot(round, null)
      expect(spot.side).toBe('east')
      // On the circle, toward the south-east: about 0.71 of the way to the box's corner on both axes.
      expect(Math.hypot(spot.x, spot.z)).toBeGreaterThan(radius * 0.97)
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(radius * 1.01)
      expect(spot.x).toBeGreaterThan(radius * 0.6)
      expect(spot.x).toBeLessThan(radius * 0.8)
      expect(spot.z).toBeGreaterThan(radius * 0.6)
      expect(spot.z).toBeLessThan(radius * 0.8)
      // And it is a point of what is drawn: no further from the middle than the footprint reaches that way.
      const far = Math.max(...nodeFootprint(round).map((p) => Math.hypot(p.x, p.z)))
      expect(Math.hypot(spot.x, spot.z)).toBeLessThanOrEqual(far + 1e-6)
      // Work that comes in from the east: the other side, the same way.
      const west = waitSpot(round, { x: round.position.x + radius, z: round.position.z, outX: 1, outZ: 0 })
      expect(west.side).toBe('west')
      expect(west.x).toBeCloseTo(-spot.x, 0)
      expect(west.z).toBeCloseTo(spot.z, 0)
    })

    it('a picture that stops short of its box: the corner of what is drawn, and its bounds are what a sign covers no more than half of', () => {
      // The picture spans x 10..90 and y 0..80 of 100 x 100: it ends 10 short of the east edge and 20 short of the south.
      const short = createNode({ layerId: 'l', artSvg: picture('<rect x="10" y="0" width="80" height="80" fill="#3d6dff" data-role="body"/>'), label: 'Planner' })
      const unit = short.size.width / 100
      const spot = waitSpot(short, null)
      expect(spot.x).toBeCloseTo(40 * unit, 0)
      expect(spot.z).toBeCloseTo(30 * unit, 0)
      const bounds = drawnBounds(short)
      expect(bounds.west).toBeCloseTo(-40 * unit, 0)
      expect(bounds.east).toBeCloseTo(40 * unit, 0)
      expect(bounds.north).toBeCloseTo(-50 * unit, 0)
      expect(bounds.south).toBeCloseTo(30 * unit, 0)
    })

    it('every basic shape: its whole box, and the corner of it', () => {
      expect(drawnBounds(node)).toEqual({ west: -40, east: 40, north: -20, south: 20 })
      const person = createNode({ layerId: 'l', kind: 'person', label: 'Customer' })
      expect(waitSpot(person, null)).toEqual({ x: person.size.width / 2, z: person.size.depth / 2, side: 'east' })
      // A picture that cannot be found is drawn as its box.
      const lost = shape({ kind: 'art', art: 'no-such-theme/no-such-shape' } as Partial<NodeItem>)
      const corner = waitSpot(lost, null)
      expect(corner.x).toBeCloseTo(40, 9)
      expect(corner.z).toBeCloseTo(20, 9)
      expect(corner.side).toBe('east')
    })
  })
})

describe('never over half of its shape, and no two on each other', () => {
  const big = { x: 100, y: 100, width: 120, height: 80 }

  it('stands on the corner of a shape that is large enough: half on the shape', () => {
    expect(signStands({ x: 220, y: 180 }, 11.5, big, { x: 160, y: 140 })).toEqual({ x: 220, y: 180 })
  })

  it('stands off the corner of a shape that is as small as itself, away from the shape`s middle, and covers no more than half of it', () => {
    const small = { x: 100, y: 100, width: 20, height: 14 }
    const corner = { x: 120, y: 114 }
    const from = { x: 110, y: 107 }
    const radius = 16.5
    const stands = signStands(corner, radius, small, from)
    expect(stands).not.toEqual(corner)
    // Away from the middle: further east and further south than the corner.
    expect(stands.x).toBeGreaterThan(corner.x)
    expect(stands.y).toBeGreaterThan(corner.y)
    const wide = Math.min(stands.x + radius, small.x + small.width) - Math.max(stands.x - radius, small.x)
    const high = Math.min(stands.y + radius, small.y + small.height) - Math.max(stands.y - radius, small.y)
    const covered = wide > 0 && high > 0 ? wide * high : 0
    expect(covered).toBeLessThanOrEqual(small.width * small.height * SIGN_COVERS_MOST)
    // As far as it must and no further: a pixel nearer it would cover more than half.
    const length = Math.hypot(stands.x - corner.x, stands.y - corner.y)
    const back = { x: stands.x - (stands.x - corner.x) / length, y: stands.y - (stands.y - corner.y) / length }
    const wideBack = Math.min(back.x + radius, small.x + small.width) - Math.max(back.x - radius, small.x)
    const highBack = Math.min(back.y + radius, small.y + small.height) - Math.max(back.y - radius, small.y)
    expect(wideBack * highBack).toBeGreaterThan(small.width * small.height * SIGN_COVERS_MOST)
  })

  it('at every size of a shape from 4 px to 60 px a sign covers no more than half of it', () => {
    for (let side = 4; side <= 60; side += 2) {
      const box = { x: 200, y: 200, width: side, height: side * 0.6 }
      const corner = { x: 200 + side, y: 200 + side * 0.6 }
      for (const radius of [9.5, 11.5, 16.5, 19.8]) {
        const stands = signStands(corner, radius, box, { x: 200 + side / 2, y: 200 + side * 0.3 })
        const wide = Math.min(stands.x + radius, box.x + box.width) - Math.max(stands.x - radius, box.x)
        const high = Math.min(stands.y + radius, box.y + box.height) - Math.max(stands.y - radius, box.y)
        const covered = wide > 0 && high > 0 ? wide * high : 0
        expect(covered, `${side} px, radius ${radius}`).toBeLessThanOrEqual(box.width * box.height * SIGN_COVERS_MOST + 1e-9)
      }
    }
  })

  it('a shape that cannot be seen whole: the corner', () => {
    expect(signStands({ x: 5, y: 5 }, 10, null, null)).toEqual({ x: 5, y: 5 })
  })

  it('its text stands on the side away from the shape', () => {
    expect(textSide({ x: 220 }, { x: 160 }, 'west')).toBe('east')
    expect(textSide({ x: 100 }, { x: 160 }, 'east')).toBe('west')
    expect(textSide({ x: 160 }, { x: 160 }, 'west')).toBe('west')
    expect(textSide({ x: 160 }, null, 'east')).toBe('east')
  })

  const ask = (id: string, over: Partial<SignAsk> = {}): SignAsk => ({ id, holds: false, pace: false, count: 1, depth: 10, x: 0, y: 0, reach: 9.5, ...over })
  const apartEnough = (a: { x: number; y: number; reach: number }, b: { x: number; y: number; reach: number }): boolean =>
    Math.hypot(a.x - b.x, a.y - b.y) >= a.reach + b.reach + SIGNS_APART - 1e-6

  it('two neighbours` signs that would read as one place are moved apart: what holds work up keeps its place', () => {
    // Inbox and Reviewer at 14.6% of the reference: their signs 9 px apart.
    const inbox = ask('inbox', { x: 300, y: 200, count: 33 })
    const reviewer = ask('reviewer', { holds: true, x: 309, y: 200, reach: 11.5, count: 33 })
    const moved = signsApart([inbox, reviewer])
    expect(moved.has('reviewer')).toBe(false)
    const at = moved.get('inbox')
    expect(at).toBeDefined()
    if (!at) return
    expect(apartEnough({ ...inbox, ...at }, reviewer)).toBe(true)
    // Away from the other, along the line between them.
    expect(at.x).toBeLessThan(300)
    expect(at.y).toBe(200)
  })

  it('the one that sets the pace keeps its place before every other, then the more work', () => {
    const pace = ask('pace', { holds: true, pace: true, x: 100, y: 100, reach: 19.8, count: 5 })
    const other = ask('other', { holds: true, x: 104, y: 100, reach: 11.5, count: 900 })
    const moved = signsApart([other, pace])
    expect(moved.has('pace')).toBe(false)
    expect(moved.has('other')).toBe(true)
    const few = ask('few', { x: 500, y: 100, count: 2 })
    const many = ask('many', { x: 503, y: 100, count: 40 })
    const again = signsApart([few, many])
    expect(again.has('many')).toBe(false)
    expect(again.has('few')).toBe(true)
  })

  it('no two of a crowd overlap once they are laid out', () => {
    const crowd: SignAsk[] = []
    for (let i = 0; i < 6; i++) crowd.push(ask(`w${i}`, { x: 200 + i * 6, y: 200 + (i % 2) * 5, count: 10 - i }))
    crowd.push(ask('h', { holds: true, x: 215, y: 203, reach: 11.5, count: 60 }))
    const moved = signsApart(crowd)
    const laid = crowd.map((entry) => ({ ...entry, ...(moved.get(entry.id) ?? {}) }))
    for (let a = 0; a < laid.length; a++) for (let b = a + 1; b < laid.length; b++) expect(apartEnough(laid[a], laid[b]), `${laid[a].id} and ${laid[b].id}`).toBe(true)
  })

  it('a sign that is moved off another still covers no more than half of its own shape', () => {
    // The first candidate, straight away from the other, would put it right over its own small shape.
    const own = { x: 280, y: 190, width: 20, height: 20 }
    const waits = ask('waits', { x: 300, y: 200, count: 2, shape: own })
    const holds = ask('holds', { holds: true, x: 310, y: 200, reach: 11.5, count: 9 })
    const moved = signsApart([waits, holds])
    const at = moved.get('waits')
    expect(at).toBeDefined()
    if (!at) return
    expect(apartEnough({ ...waits, ...at }, holds)).toBe(true)
    const wide = Math.min(at.x + waits.reach, own.x + own.width) - Math.max(at.x - waits.reach, own.x)
    const high = Math.min(at.y + waits.reach, own.y + own.height) - Math.max(at.y - waits.reach, own.y)
    expect(wide > 0 && high > 0 ? wide * high : 0).toBeLessThanOrEqual(own.width * own.height * SIGN_COVERS_MOST)
    expect(Number.isInteger(at.x) && Number.isInteger(at.y)).toBe(true)
  })

  it('a text stands away from its shape; where a sign or a text stands there, on the other side, then under', () => {
    const text = (id: string, over: Partial<SignTextAsk> = {}): SignTextAsk => ({ id, x: 100, y: 100, reach: 11.5, width: 90, height: 18, side: 'east', ...over })
    // Alone: on its side, beside the sign at the height of its middle.
    expect(signTexts([text('a')], [{ id: 'a', x: 100, y: 100, reach: 11.5 }]).get('a')).toBe('east')
    expect(signTextBox(text('a'), 'east')).toEqual({ x: 113, y: 91, width: 90, height: 18 })
    expect(signTextBox(text('a'), 'west')).toEqual({ x: -2, y: 91, width: 90, height: 18 })
    expect(signTextBox(text('a'), 'under')).toEqual({ x: 55, y: 113, width: 90, height: 18 })
    // With a second line under it ("sets the pace"): the FIRST line stays at the height of the sign's middle.
    expect(signTextBox(text('a', { height: 36, first: 18 }), 'east')).toEqual({ x: 113, y: 91, width: 90, height: 36 })
    expect(signTextBox(text('a', { height: 36, first: 18 }), 'under')).toEqual({ x: 55, y: 113, width: 90, height: 36 })
    expect(signTextBox(text('a', { height: 36, first: 18 }), 'over')).toEqual({ x: 55, y: 52, width: 90, height: 36 })
    // A neighbour's sign stands where the text would: the other side.
    const signs = [
      { id: 'a', x: 100, y: 100, reach: 11.5 },
      { id: 'b', x: 150, y: 102, reach: 9.5 },
    ]
    expect(signTexts([text('a')], signs).get('a')).toBe('west')
    // Signs on both sides: under its own.
    expect(signTexts([text('a')], [...signs, { id: 'c', x: 40, y: 100, reach: 9.5 }]).get('a')).toBe('under')
    // A sign under it too: over its own sign, on its own shape.
    const round = [...signs, { id: 'c', x: 40, y: 100, reach: 9.5 }, { id: 'd', x: 100, y: 124, reach: 9.5 }]
    expect(signTexts([text('a')], round).get('a')).toBe('over')
    expect(signTextBox(text('a'), 'over')).toEqual({ x: 55, y: 70, width: 90, height: 18 })
    // And over it: a row further under, past the sign that stands there; then a row further over.
    expect(signTextBox(text('a'), 'lower')).toEqual({ x: 55, y: 132, width: 90, height: 18 })
    expect(signTextBox(text('a'), 'higher')).toEqual({ x: 55, y: 51, width: 90, height: 18 })
    const crowded = [...round, { id: 'e', x: 100, y: 76, reach: 9.5 }]
    expect(signTexts([text('a')], crowded).get('a')).toBe('lower')
    // No room at all: where it lies on least, the earlier of equals; a text is never left out.
    const full = [...crowded, { id: 'f', x: 100, y: 143, reach: 9.5 }, { id: 'g', x: 100, y: 57, reach: 9.5 }, { id: 'h', x: 146, y: 143, reach: 9.5 }]
    const last = signTexts([text('a')], full).get('a')
    expect(last).toBeDefined()
    const liesOn = (place: 'east' | 'west' | 'under' | 'over' | 'lower' | 'higher'): number => {
      const box = signTextBox(text('a'), place)
      let lies = 0
      for (const other of full) {
        if (other.id === 'a') continue
        const wide = Math.min(box.x + box.width, other.x + other.reach) - Math.max(box.x, other.x - other.reach)
        const high = Math.min(box.y + box.height, other.y + other.reach) - Math.max(box.y, other.y - other.reach)
        if (wide > 0 && high > 0) lies += wide * high
      }
      return lies
    }
    for (const place of ['east', 'west', 'under', 'over', 'lower', 'higher'] as const) expect(liesOn(last ?? 'east'), place).toBeLessThanOrEqual(liesOn(place) + 1e-6)
    // The text of the one that keeps its place first stays; the next one's makes way for it.
    const two = signTexts([text('a'), text('b', { x: 130, y: 104, reach: 9.5, width: 50 })], [
      { id: 'a', x: 100, y: 100, reach: 11.5 },
      { id: 'b', x: 130, y: 104, reach: 9.5 },
    ])
    expect(two.get('a')).toBe('west')
    expect(two.get('b')).toBe('east')
  })

  it('three signs in a row, each with a text: no text lies on a neighbour`s sign or on its text', () => {
    // As the first check found it on the small example: 57 px apart, the third 2 px lower, texts of 90, 135 and 85 px.
    const row = [
      { id: 'c', x: 245, y: 27, reach: 11.5 },
      { id: 'a', x: 302, y: 27, reach: 11.5 },
      { id: 'b', x: 359, y: 29, reach: 11.5 },
    ]
    const widths: Record<string, number> = { c: 90, a: 135, b: 85 }
    const asks = row.map((at): SignTextAsk => ({ ...at, width: widths[at.id], height: 18, side: 'east' }))
    const places = signTexts(asks, row)
    // The middle one has a neighbour on each side, and the one to its east reaches half a pixel into the row under it: over its own sign.
    expect(Object.fromEntries(places)).toEqual({ c: 'west', a: 'over', b: 'east' })
    const boxes = asks.map((ask) => ({ id: ask.id, box: signTextBox(ask, places.get(ask.id) ?? 'east') }))
    for (const { id, box } of boxes) {
      for (const other of row) {
        if (other.id === id) continue
        const nearX = Math.max(box.x, Math.min(other.x, box.x + box.width))
        const nearY = Math.max(box.y, Math.min(other.y, box.y + box.height))
        expect(Math.hypot(nearX - other.x, nearY - other.y), `the text of ${id} on the sign of ${other.id}`).toBeGreaterThanOrEqual(other.reach)
      }
      for (const { id: otherId, box: before } of boxes) {
        if (otherId === id) continue
        const wide = Math.min(box.x + box.width, before.x + before.width) - Math.max(box.x, before.x)
        const high = Math.min(box.y + box.height, before.y + before.height) - Math.max(box.y, before.y)
        expect(wide > 0 && high > 0, `the text of ${id} on the text of ${otherId}`).toBe(false)
      }
    }
  })

  it('two on one spot: the second stands under the first', () => {
    const moved = signsApart([ask('a', { x: 50, y: 50, count: 2 }), ask('b', { x: 50, y: 50 })])
    expect(moved.get('b')).toEqual({ x: 50, y: 50 + 9.5 + 9.5 + SIGNS_APART })
  })

  it('signs that stand clear of each other stay where they are', () => {
    expect(signsApart([ask('a', { x: 0, y: 0 }), ask('b', { x: 40, y: 0 })]).size).toBe(0)
  })
})

describe('off the ties', () => {
  const leg = (ax: number, ay: number, bx: number, by: number, over: Partial<TieLegAt> = {}): TieLegAt => ({ ax, ay, bx, by, half: 5, last: false, mark: null, ...over })
  const ask = (id: string, over: Partial<SignAsk> = {}): SignAsk => ({ id, holds: false, pace: false, count: 1, depth: 10, x: 0, y: 0, reach: 9.5, ...over })
  /** The case that was reported: the shape's middle, its own south corner and the other. */
  const middle = { x: 80, y: 80 }
  const corners = [
    { x: 100, y: 100 },
    { x: 60, y: 100 },
  ]

  it('a sign lies on a tie where it is nearer than a pixel to the leg as wide as it is drawn', () => {
    const legs = [leg(0, 0, 100, 0)]
    // A sign that reaches 9.5 px stands clear of a tie of 10 px from 15.5 px off its middle line.
    expect(signOnTie(50, 15, 9.5, legs)).toBe(true)
    expect(signOnTie(50, 15.5, 9.5, legs)).toBe(false)
    expect(signOnTie(50, -15.5, 9.5, legs)).toBe(false)
    // Past the leg's end it is as far as that end.
    expect(signOnTie(115, 0, 9.5, legs)).toBe(true)
    expect(signOnTie(115.5, 0, 9.5, legs)).toBe(false)
    // A wider tie keeps it further off, and a larger sign stands further off.
    expect(signOnTie(50, 15.5, 9.5, [leg(0, 0, 100, 0, { half: 6 })])).toBe(true)
    expect(signOnTie(50, 15.5, 13.8, legs)).toBe(true)
    expect(signOnTie(50, 0, 9.5, [])).toBe(false)
  })

  it('the room of the mark at the end of a tie is kept clear as the leg is', () => {
    // A bar of 19 px across the end of a tie that runs east to (100, 0).
    const legs = [leg(0, 0, 100, 0, { last: true, mark: { x: 90.5, y: -9.5, width: 19, height: 19 } })]
    // Beside the bar, past the leg's end: clear of the leg (20 px from its end), not of the bar's room.
    expect(signOnTie(119.5, 0, 9.5, legs)).toBe(true)
    expect(signOnTie(120, 0, 9.5, legs)).toBe(false)
    // A room that grows (the arrowhead against the bar) is read as it is said.
    expect(signOnTie(120, 0, 9.5, [leg(0, 0, 100, 0, { last: true, mark: { x: 86, y: -14, width: 28, height: 28 } })])).toBe(true)
  })

  it('a stub is told by its one leg, which is its last and has no mark; no sign moves for it', () => {
    expect(isStubLeg(leg(0, 0, 24, 0, { last: true }))).toBe(true)
    expect(isStubLeg(leg(0, 0, 24, 0, { last: true, mark: { x: 14.5, y: -9.5, width: 19, height: 19 } }))).toBe(false)
    expect(isStubLeg(leg(0, 0, 24, 0))).toBe(false)
    const through = legsSeen([leg(0, 0, 24, 0, { last: true }), leg(0, 50, 100, 50), leg(100, 50, 100, 90, { last: true, mark: { x: 90.5, y: 80.5, width: 19, height: 19 } })], SAME_FRAME)
    expect(through).toHaveLength(2)
    expect(through.every((seen) => !isStubLeg(seen))).toBe(true)
  })

  it('words lie on a tie by as much of it as runs under them, and on none where they are clear of it', () => {
    const words = { x: 20, y: 10, width: 60, height: 18 }
    expect(wordsOnTie(words, [])).toBe(0)
    // Across the words; more of a tie under them is more.
    expect(wordsOnTie(words, [leg(0, 19, 100, 19)])).toBeGreaterThan(wordsOnTie(words, [leg(0, 19, 30, 19)]))
    expect(wordsOnTie(words, [leg(0, 19, 30, 19)])).toBeGreaterThan(0)
    // Over them: clear from a pixel past half its width.
    expect(wordsOnTie(words, [leg(0, 4.5, 100, 4.5)])).toBeGreaterThan(0)
    expect(wordsOnTie(words, [leg(0, 4, 100, 4)])).toBe(0)
    // Beside them, and one that ends before them.
    expect(wordsOnTie(words, [leg(86, -50, 86, 90)])).toBe(0)
    expect(wordsOnTie(words, [leg(85, -50, 85, 90)])).toBeGreaterThan(0)
    expect(wordsOnTie(words, [leg(-100, 19, 14, 19)])).toBe(0)
    // The room of a mark: a tie that ends under the words, clear of them, with its bar across.
    const ends = leg(50, 100, 50, 40, { last: true, mark: { x: 40.5, y: 30.5, width: 19, height: 19 } })
    expect(wordsOnTie(words, [ends])).toBe(0)
    expect(wordsOnTie({ ...words, height: 22 }, [ends])).toBeGreaterThan(0)
  })

  it('a sign stands by its own corner while no tie runs there', () => {
    expect(signOffTies(corners, 9.5, null, middle, [])).toEqual({ x: 100, y: 100, spot: 0 })
    expect(signOffTies(corners, 9.5, null, middle, [leg(0, 0, 300, 0)])).toEqual({ x: 100, y: 100, spot: 0 })
    expect(signOffTies([corners[0]], 9.5, null, middle, [leg(0, 0, 300, 0)])).toEqual({ x: 100, y: 100, spot: 0 })
  })

  it('where a tie runs by its own corner it takes its shape\'s other side', () => {
    // The tie sets out by the corner the sign would stand at, as under Lead agent in the case that was reported.
    const legs = [leg(95, 90, 160, 150)]
    expect(signOnTie(100, 100, 9.5, legs)).toBe(true)
    expect(signOffTies(corners, 9.5, null, middle, legs)).toEqual({ x: 60, y: 100, spot: 1 })
  })

  it('with a tie by both corners it takes the nearest place beside them that is clear, round its own corner first', () => {
    const shape = { x: 60, y: 60, width: 40, height: 40 }
    // One tie along the whole south side of the shape.
    const legs = [leg(0, 100, 200, 100)]
    const at = signOffTies(corners, 9.5, shape, middle, legs)
    expect(at).toEqual({ x: 100, y: 116, spot: 0 })
    expect(signOnTie(at.x, at.y, 9.5, legs)).toBe(false)
    // With its own corner alone it finds the same place.
    expect(signOffTies([corners[0]], 9.5, shape, middle, legs)).toEqual({ x: 100, y: 116, spot: 0 })
  })

  it('a place over more than half of its shape is no place for it', () => {
    // A small shape: the sign covers more than half of it anywhere over it.
    const shape = { x: 88, y: 88, width: 12, height: 12 }
    const legs = [leg(0, 104, 200, 104), leg(104, 0, 104, 200)]
    const at = signOffTies([{ x: 100, y: 100 }], 9.5, shape, { x: 94, y: 94 }, legs)
    expect(signOnTie(at.x, at.y, 9.5, legs)).toBe(false)
    const covered = Math.max(0, Math.min(at.x + 9.5, 100) - Math.max(at.x - 9.5, 88)) * Math.max(0, Math.min(at.y + 9.5, 100) - Math.max(at.y - 9.5, 88))
    expect(covered).toBeLessThanOrEqual(12 * 12 * SIGN_COVERS_MOST)
  })

  it('with no clear place within reach it stands by its own corner: a sign is never left out', () => {
    const legs: TieLegAt[] = []
    for (let y = 0; y <= 220; y += 12) legs.push(leg(-100, y, 300, y))
    expect(signOffTies(corners, 9.5, null, middle, legs)).toEqual({ x: 100, y: 100, spot: 0 })
    expect(TIE_FAR).toBe(48)
  })

  it('a sign that is moved off another is moved to no place on a tie', () => {
    const two = [ask('a', { x: 50, y: 50, count: 2 }), ask('b', { x: 50, y: 50 })]
    // With no tie the second stands straight under the first; a tie runs there.
    const legs = [leg(0, 71, 100, 71)]
    expect(signOnTie(50, 71, 9.5, legs)).toBe(true)
    const at = signsApart(two, legs).get('b')
    expect(at).toBeDefined()
    if (!at) return
    expect(signOnTie(at.x, at.y, 9.5, legs)).toBe(false)
    expect(Math.hypot(at.x - 50, at.y - 50)).toBeGreaterThanOrEqual(9.5 + 9.5 + SIGNS_APART - 1e-6)
    // And as ever with none.
    expect(signsApart(two, []).get('b')).toEqual({ x: 50, y: 50 + 9.5 + 9.5 + SIGNS_APART })
  })

  it('its words take the first of their places that no tie runs under', () => {
    const text: SignTextAsk = { id: 'a', x: 100, y: 100, reach: 9.5, width: 60, height: 18, side: 'east' }
    const discs = [{ id: 'a', x: 100, y: 100, reach: 9.5 }]
    expect(signTexts([text], discs).get('a')).toBe('east')
    expect(signTexts([text], discs, [leg(0, 300, 300, 300)]).get('a')).toBe('east')
    // A tie that runs east from beside the sign: on the other side.
    const east = leg(116, 100, 300, 100)
    expect(signTexts([text], discs, [east]).get('a')).toBe('west')
    // One on each side: under the sign; and one under it too: over it.
    const west = leg(84, 100, -100, 100)
    expect(signTexts([text], discs, [east, west]).get('a')).toBe('under')
    expect(signTexts([text], discs, [east, west, leg(100, 116, 100, 300)]).get('a')).toBe('over')
    for (const [legs, place] of [
      [[east], 'west'],
      [[east, west], 'under'],
    ] as const) {
      expect(wordsOnTie(signTextBox(text, place), legs)).toBe(0)
    }
  })

  it('with a tie under every place its words stand where least of one runs under them: they are never left out', () => {
    const text: SignTextAsk = { id: 'a', x: 100, y: 100, reach: 9.5, width: 60, height: 18, side: 'east' }
    const discs = [{ id: 'a', x: 100, y: 100, reach: 9.5 }]
    // Ties across the whole stage, and one short piece of a tie under the place over the sign.
    const legs = [leg(-100, 100, 300, 100), leg(-100, 120, 300, 120), leg(-100, 140, 300, 140), leg(-100, 62, 300, 62), leg(95, 80, 105, 80)]
    const place = signTexts([text], discs, legs).get('a')
    expect(place).toBe('over')
    const least = wordsOnTie(signTextBox(text, 'over'), legs)
    expect(least).toBeGreaterThan(0)
    for (const other of ['east', 'west', 'under', 'lower', 'higher'] as const) expect(wordsOnTie(signTextBox(text, other), legs)).toBeGreaterThan(least)
  })

  it('of the places clear of the ties its words take the one that covers least of another shape\'s picture, and never weigh their own shape', () => {
    // The case that was reported: the sign took its shape's west corner, and its words would stand over the neighbour there.
    const text: SignTextAsk = { id: 'lead', x: 313, y: 286, reach: 13.6, width: 73, height: 18, side: 'west' }
    const discs = [{ id: 'lead', x: 313, y: 286, reach: 13.6 }]
    const own = { id: 'lead', box: { x: 311, y: 265, width: 22, height: 23 } }
    const session = { id: 'session', box: { x: 252, y: 265, width: 29, height: 22 } }
    // East of the sign a tie sets out.
    const ties = [leg(330, 286, 500, 286)]
    // With no shapes given, as ever: on its side, the first place no tie runs under.
    expect(signTexts([text], discs, ties).get('lead')).toBe('west')
    expect(signTexts([text], discs, ties, []).get('lead')).toBe('west')
    // Its own shape's picture is no reason to leave a place: the words stand at their own shape.
    expect(signTexts([text], discs, ties, [own]).get('lead')).toBe('west')
    // The neighbour's picture is: under the sign the words cover nothing of it.
    const places = signTexts([text], discs, ties, [own, session])
    expect(places.get('lead')).toBe('under')
    const cover = (place: 'west' | 'under' | 'over' | 'higher'): number => {
      const box = signTextBox(text, place)
      const wide = Math.min(box.x + box.width, session.box.x + session.box.width) - Math.max(box.x, session.box.x)
      const high = Math.min(box.y + box.height, session.box.y + session.box.height) - Math.max(box.y, session.box.y)
      return wide > 0 && high > 0 ? wide * high : 0
    }
    expect(cover('west')).toBeGreaterThan(cover('over'))
    expect(cover('under')).toBe(0)
    expect(cover('higher')).toBe(0)
    // A shape under that place as well: where least of one is covered, and where that is its own place it stays.
    expect(signTexts([text], discs, ties, [own, session, { id: 'below', box: { x: 270, y: 300, width: 90, height: 30 } }]).get('lead')).toBe('west')
    expect(signTexts([text], discs, ties, [own, session, { id: 'below', box: { x: 340, y: 300, width: 20, height: 10 } }]).get('lead')).toBe('under')
    // The case that was reported has a tie under the sign too. Over the sign the words would cover less of the
    // neighbour and a row further up nothing, but there the name of their own shape stands: they stay.
    expect(signTexts([text], discs, [...ties, leg(200, 310, 500, 310)], [own, session]).get('lead')).toBe('west')
  })

  it('a tie weighs before a shape: its words go to no place on a tie to be clear of a neighbour, and a shape that holds their own is ground', () => {
    const text: SignTextAsk = { id: 'a', x: 100, y: 100, reach: 9.5, width: 60, height: 18, side: 'east' }
    const discs = [{ id: 'a', x: 100, y: 100, reach: 9.5 }]
    const own = { id: 'a', box: { x: 70, y: 70, width: 30, height: 30 } }
    // A neighbour under the words on their side, and a tie under every other place.
    const neighbour = { id: 'b', box: { x: 120, y: 90, width: 30, height: 30 } }
    const legs = [leg(84, 100, -100, 100), leg(-100, 120, 300, 120), leg(-100, 140, 300, 140), leg(-100, 80, 300, 80), leg(-100, 62, 300, 62)]
    expect(wordsOnTie(signTextBox(text, 'east'), legs)).toBe(0)
    expect(signTexts([text], discs, legs, [own, neighbour]).get('a')).toBe('east')
    // A shape drawn round its own (a doorway that stands open, a frame) moves nothing, though more of it lies
    // under the words on their side than on the other.
    const round = { id: 'round', box: { x: 60, y: 60, width: 110, height: 60 } }
    expect(signTexts([text], discs, [], [own, round]).get('a')).toBe('east')
    // (The same box where it holds no shape of the sign's is a neighbour like any other: the words leave it.)
    expect(signTexts([text], discs, [], [round]).get('a')).toBe('west')
    // Free of ties, the neighbour sends the words to the other side.
    expect(signTexts([text], discs, [], [own, round, neighbour]).get('a')).toBe('west')
  })

  it('no text takes the place of another to be clear of a shape: the texts after it are taken where they stand', () => {
    // Two signs in a row. The second's words stand under it (the first sign east of it, a tie west of it).
    const first: SignTextAsk = { id: 'a', x: 100, y: 100, reach: 9.5, width: 80, height: 18, side: 'east' }
    const second: SignTextAsk = { id: 'b', x: 40, y: 100, reach: 9.5, width: 60, height: 18, side: 'east' }
    const discs = [
      { id: 'a', x: 100, y: 100, reach: 9.5 },
      { id: 'b', x: 40, y: 100, reach: 9.5 },
    ]
    const legs = [leg(24, 100, -100, 100)]
    const plain = signTexts([first, second], discs, legs)
    expect(plain.get('a')).toBe('east')
    expect(plain.get('b')).toBe('under')
    // A neighbour under the first one's words. Under its sign they would lie on the second one's, and on its
    // other side on the second sign: they stay, and so does the second text.
    const neighbour = { id: 'n', box: { x: 120, y: 90, width: 30, height: 30 } }
    const places = signTexts([first, second], discs, legs, [neighbour])
    expect(places.get('a')).toBe('east')
    expect(places.get('b')).toBe('under')
    // Where the second sign has no words the place under the first is free, and its words take it.
    expect(signTexts([first], discs, legs, [neighbour]).get('a')).toBe('under')
    // Never over their sign or a row away from it, though both are clear here: the name of their shape stands there.
    for (const place of ['over', 'lower', 'higher'] as const) expect(wordsOnTie(signTextBox(first, place), legs)).toBe(0)
    expect(TEXT_NEAR).toEqual(['under'])
  })

  it('its words stand off a plate of the stage as off a text placed before them', () => {
    const text: SignTextAsk = { id: 'a', x: 100, y: 100, reach: 9.5, width: 60, height: 18, side: 'east' }
    const discs = [{ id: 'a', x: 100, y: 100, reach: 9.5 }]
    expect(signTexts([text], discs, [], [], []).get('a')).toBe('east')
    // Story's tag over the words on their side: on the other side; one there too: under their sign.
    const tag = { x: 120, y: 80, width: 200, height: 24 }
    expect(signTexts([text], discs, [], [], [tag]).get('a')).toBe('west')
    expect(signTexts([text], discs, [], [], [tag, { x: 0, y: 80, width: 80, height: 24 }]).get('a')).toBe('under')
    // A plate that only stands near moves nothing; and no text goes onto a plate to be clear of a shape.
    expect(signTexts([text], discs, [], [], [{ x: 120, y: 60, width: 200, height: 24 }]).get('a')).toBe('east')
    const neighbour = { id: 'n', box: { x: 120, y: 90, width: 30, height: 30 } }
    expect(signTexts([text], discs, [], [neighbour], []).get('a')).toBe('west')
    expect(signTexts([text], discs, [], [neighbour], [{ x: 0, y: 80, width: 80, height: 24 }]).get('a')).toBe('under')
    expect(signTexts([text], discs, [], [neighbour], [{ x: 0, y: 80, width: 80, height: 24 }, { x: 60, y: 112, width: 80, height: 24 }]).get('a')).toBe('east')
  })

  it('a tie that is named and has said no leg yet is awaited: the drawing it is first handed over in (a sign keeps off the ties in every drawing)', () => {
    const said = [{ edge: 'e1' }, { edge: 'e1' }, { edge: 'arc:a>b' }]
    expect(tiesAwaited([], [])).toBe(false)
    expect(tiesAwaited([], said)).toBe(false)
    expect(tiesAwaited(['e1', 'arc:a>b'], said)).toBe(false)
    // A connector that carries a tie of which no leg is said, and a tie no connector carries.
    expect(tiesAwaited(['e1', 'e2'], said)).toBe(true)
    expect(tiesAwaited(['stub:c'], said)).toBe(true)
    expect(tiesAwaited(['e1'], [])).toBe(true)
  })

  it('the shape\'s other south corner is the mirror of its own', () => {
    const node = shape()
    const own = waitSpot(node, null)
    expect(own.side).toBe('east')
    expect(waitSpotOn(node, 'east')).toEqual(own)
    expect(waitSpotOn(node, 'west')).toEqual({ x: -own.x, z: own.z, side: 'west' })
  })

  it('reads the legs through the frame of a picture that is framed its own way', () => {
    const perspective = new PerspectiveCamera(40, 930 / 640, 1, 5000)
    perspective.position.set(300, 400, 500)
    perspective.lookAt(0, 0, 0)
    const flat = new OrthographicCamera(-465, 465, 320, -320, 1, 5000)
    flat.position.set(0, 500, 0)
    flat.lookAt(0, 0, 0)
    for (const camera of [perspective, flat]) {
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      const said = { projection: camera.projectionMatrix.toArray(), width: 930, height: 640 }
      // On the stage the two frames are one.
      expect(frameChange(said, { ...said, projection: camera.projectionMatrix.toArray() })).toEqual(SAME_FRAME)
      // The exporter squeezes the projection for the picture's shape, zooms it and centres it: every x and y of
      // the frame times one number, plus a share of the depth a point is divided by (export/capture.ts).
      const squeezed = camera.projectionMatrix.clone()
      const e = squeezed.elements
      for (let column = 0; column < 4; column++) {
        e[column * 4] = e[column * 4] * 0.6 + 0.2 * e[column * 4 + 3]
        e[column * 4 + 1] = e[column * 4 + 1] * 0.8 - 0.1 * e[column * 4 + 3]
      }
      const through = frameChange(said, { projection: squeezed.toArray(), width: 1400, height: 900 })
      expect(through).not.toBeNull()
      if (!through) return
      expect(through.same).toBe(false)
      // A point of the diagram, where each of the two cameras sees it.
      for (const [x, y, z] of [
        [0, 0, 0],
        [-200, 15, 120],
        [140, 0, -260],
      ]) {
        const onStage = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        const inPicture = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(squeezed)
        const at = { x: (onStage.x * 0.5 + 0.5) * 930, y: (0.5 - onStage.y * 0.5) * 640 }
        const [seen] = legsSeen([leg(at.x, at.y, at.x + 10, at.y, { half: 5 })], through)
        expect(seen.ax).toBeCloseTo((inPicture.x * 0.5 + 0.5) * 1400, 6)
        expect(seen.ay).toBeCloseTo((0.5 - inPicture.y * 0.5) * 900, 6)
        // A tie is as wide as the picture's zoom makes it: here the frame is 1.125 times as high.
        expect(seen.half).toBeCloseTo(5 * Math.max((0.6 * 1400) / 930, (0.8 * 900) / 640), 9)
      }
    }
    // Two cameras that differ in more than their frame: the legs are of no use to the drawing.
    perspective.updateProjectionMatrix()
    flat.updateProjectionMatrix()
    expect(frameChange({ projection: perspective.projectionMatrix.toArray(), width: 930, height: 640 }, { projection: flat.projectionMatrix.toArray(), width: 930, height: 640 })).toBeNull()
    const wider = new PerspectiveCamera(40, 930 / 640, 10, 9000)
    wider.updateProjectionMatrix()
    expect(frameChange({ projection: perspective.projectionMatrix.toArray(), width: 930, height: 640 }, { projection: wider.projectionMatrix.toArray(), width: 930, height: 640 })).toBeNull()
  })

  it('a mark goes through the change of frame round its own middle, as large as the picture\'s zoom makes it', () => {
    const through = { kx: 0.5, ox: 100, ky: 0.5, oy: 40, wide: 0.5, same: false }
    const [seen] = legsSeen([leg(0, 0, 100, 0, { last: true, mark: { x: 90.5, y: -9.5, width: 19, height: 19 } })], through)
    expect(seen).toEqual({ ax: 100, ay: 40, bx: 150, by: 40, half: 2.5, last: true, mark: { x: 145.25, y: 35.25, width: 9.5, height: 9.5 } })
  })
})

describe('what gives way (T2.7)', () => {
  const ask = (id: string, over: Partial<SignAsk> = {}): SignAsk => ({ id, holds: false, pace: false, count: 1, depth: 10, x: 0, y: 0, reach: 9.5, ...over })

  it('twenty-four "waits" signs stay; past them the farthest from the camera go', () => {
    expect(THRESHOLDS.signs).toBe(24)
    const signs: SignAsk[] = []
    for (let i = 0; i < 30; i++) signs.push(ask(`w${i}`, { depth: 100 - i }))
    const drawn = signsToDraw(signs)
    expect(drawn.size).toBe(24)
    // The six farthest are w0 to w5.
    for (let i = 0; i < 6; i++) expect(drawn.has(`w${i}`)).toBe(false)
    for (let i = 6; i < 30; i++) expect(drawn.has(`w${i}`)).toBe(true)
  })

  it('a "holds work up" sign never gives way, however many there are and however far it is', () => {
    const signs: SignAsk[] = []
    for (let i = 0; i < 40; i++) signs.push(ask(`h${i}`, { holds: true, depth: 1000 + i }))
    for (let i = 0; i < 30; i++) signs.push(ask(`w${i}`, { depth: i }))
    const drawn = signsToDraw(signs)
    for (let i = 0; i < 40; i++) expect(drawn.has(`h${i}`)).toBe(true)
    expect([...drawn].filter((id) => id.startsWith('w')).length).toBe(24)
  })

  it('at one distance (the flat view) the signs with the most work stay, then the first given', () => {
    const signs: SignAsk[] = []
    for (let i = 0; i < 26; i++) signs.push(ask(`w${i}`, { count: i === 25 ? 500 : 1 }))
    const drawn = signsToDraw(signs)
    expect(drawn.has('w25')).toBe(true)
    expect(drawn.has('w23')).toBe(false)
    expect(drawn.has('w24')).toBe(false)
    expect(drawn.has('w0')).toBe(true)
  })

  it('forty shapes waiting for one reviewer: with all in sight, twenty-four still signs and the one that holds them up', () => {
    const signs: SignAsk[] = [ask('reviewer', { holds: true, count: 40, depth: 500 })]
    for (let i = 0; i < 40; i++) signs.push(ask(`w${i}`, { depth: i }))
    const drawn = signsToDraw(signs)
    expect(drawn.has('reviewer')).toBe(true)
    expect(drawn.size).toBe(25)
  })
})

describe('the beat (T2.2)', () => {
  it('grows by a fifth and is back within a quarter of the beat: 0.4 s of 1.6', () => {
    expect(beatLook(0).grows).toBe(1)
    expect(beatLook(0.125).grows).toBeCloseTo(1 + BEAT_GROWS, 6)
    expect(beatLook(0.0625).grows).toBeGreaterThan(1)
    expect(beatLook(0.0625).grows).toBeLessThan(1.2)
    expect(beatLook(0.25).grows).toBe(1)
    expect(beatLook(0.6).grows).toBe(1)
    expect(beatLook(1).grows).toBe(1)
    let most = 0
    for (let at = 0; at <= 1; at += 0.001) most = Math.max(most, beatLook(at).grows)
    expect(most).toBeCloseTo(1.2, 3)
  })

  it('a ring leaves it at its fullest, widening to one and a half times the disc and fading', () => {
    expect(beatLook(0.05).ring).toBeNull()
    const leaves = beatLook(0.125).ring
    expect(leaves).toEqual({ across: RING_FROM, strength: 0.75 })
    const half = beatLook(0.5625).ring
    expect(half?.across).toBeCloseTo(1.35, 6)
    const ends = beatLook(1).ring
    expect(ends?.across).toBeCloseTo(RING_TO, 6)
    expect(ends?.strength).toBeCloseTo(0, 6)
    expect(RING_TO).toBe(1.5)
    // It only widens and only fades.
    let before = beatLook(0.125).ring
    for (let at = 0.13; at <= 1; at += 0.01) {
      const ring = beatLook(at).ring
      expect(ring).not.toBeNull()
      if (!ring || !before) continue
      expect(ring.across).toBeGreaterThanOrEqual(before.across)
      expect(ring.strength).toBeLessThanOrEqual(before.strength)
      before = ring
    }
  })

  it('at rest the one that beats stands at its fullest with one still ring; every other sign is still', () => {
    expect(FULLEST.grows).toBeCloseTo(1.2, 6)
    expect(FULLEST.ring).not.toBeNull()
    expect(FULLEST.ring?.strength).toBeGreaterThan(0.3)
    expect(STILL).toEqual({ grows: 1, ring: null })
    expect(beatNow(1, null)).toBe(FULLEST)
  })

  it('while the scenario plays the beat is the runtime`s, whatever the wall clock says', () => {
    expect(beatNow(0.125, null).grows).toBeCloseTo(1.2, 6)
    expect(beatNow(0.125, STILL).grows).toBeCloseTo(1.2, 6)
    expect(beatNow(0.5, FULLEST).grows).toBe(1)
    expect(beatNow(1, STILL)).toBe(STILL)
  })

  it('at rest it plays three beats by the wall clock from the moment the runtime names, then stands', () => {
    expect([REST_BEAT_MS, REST_BEATS]).toEqual([1600, 3])
    const from = 10_000
    expect(restLook(from - 1, from)).toBeNull()
    expect(restLook(from + 4800, from)).toBeNull()
    expect(restLook(from + 60_000, from)).toBeNull()
    expect(restLook(from + 100, null)).toBeNull()
    expect(beatNow(1, restLook(from + 5000, from))).toBe(FULLEST)
    // Each beat: the disc comes back to its own size and grows to its fullest again. Three of them, 1.6 s apart.
    const dips: number[] = []
    let down = false
    for (let ms = 0; ms < 6000; ms += 5) {
      const small = beatNow(1, restLook(from + ms, from)).grows < 1.02
      if (small && !down) dips.push(ms)
      down = small
    }
    expect(dips).toHaveLength(3)
    expect(dips[1] - dips[0]).toBe(1600)
    expect(dips[2] - dips[1]).toBe(1600)
    // And three rings leave it, one at the head of each beat.
    for (const beat of [0, 1, 2]) {
      const leaves = restLook(from + beat * 1600, from)
      expect(leaves?.grows).toBeCloseTo(1.2, 6)
      expect(leaves?.ring).toEqual({ across: RING_FROM, strength: 0.75 })
    }
  })

  it('nothing jumps when the beats at rest begin, while they go, or when they end', () => {
    const from = 500
    // The stage stands at its fullest before them and after them.
    expect(restLook(from, from)?.grows).toBeCloseTo(FULLEST.grows, 6)
    const last = restLook(from + 4799.9, from)
    expect(last?.grows).toBeCloseTo(FULLEST.grows, 3)
    expect(last?.ring).toEqual(FULLEST.ring)
    // The disc never changes by more than a twentieth of itself in a hundredth of a second.
    let before = FULLEST.grows
    for (let ms = 0; ms <= 5200; ms += 10) {
      const grows = beatNow(1, restLook(from + ms, from)).grows
      expect(Math.abs(grows - before), `at ${ms} ms`).toBeLessThan(0.05)
      before = grows
    }
    // The third ring stops half way and stays: it is the one still ring.
    const third = from + 3200
    expect(restLook(third + 600, from)?.ring?.across).toBeLessThan(FULLEST.ring?.across ?? 0)
    expect(restLook(third + 700, from)?.ring).toEqual(FULLEST.ring)
    expect(restLook(third + 1500, from)?.ring).toEqual(FULLEST.ring)
    // The first two fade out before the next leaves.
    expect(restLook(from + 1390, from)?.ring?.strength ?? 0).toBeLessThan(0.02)
    expect(restLook(from + 1500, from)?.ring).toBeNull()
  })

  it('where the playback stops or starts in the middle of a beat the sign goes to its new look over a fifth of a second, never in one frame', () => {
    expect(BEAT_EASE_MS).toBe(200)
    // Paused at 0.79 of a beat: its own size, the ring far out. It goes to its fullest.
    const from = beatLook(0.79)
    expect(from.grows).toBe(1)
    expect(easedLook(from, FULLEST, 0)).toEqual(from)
    expect(easedLook(from, FULLEST, 1)).toEqual(FULLEST)
    expect(easedLook(from, FULLEST, 2)).toEqual(FULLEST)
    expect(easedLook(from, FULLEST, -1)).toEqual(from)
    // Sixty frames a second: no frame grows the disc by more than a fiftieth, and none takes it back.
    let last = from
    for (let ms = 0; ms <= BEAT_EASE_MS; ms += 1000 / 60) {
      const look = easedLook(from, FULLEST, ms / BEAT_EASE_MS)
      expect(look.grows - last.grows).toBeGreaterThanOrEqual(0)
      expect(look.grows - last.grows).toBeLessThan(BEAT_GROWS / 8)
      expect(Math.abs((look.ring?.strength ?? 0) - (last.ring?.strength ?? 0))).toBeLessThan(0.05)
      last = look
    }
    // A start: from the fullest back to where the runtime's beat is, the same way.
    const back = easedLook(FULLEST, beatLook(0.5), 0.5)
    expect(back.grows).toBeCloseTo(1 + BEAT_GROWS / 2, 9)
    // A ring that only one of the two has stays where it is and fades: in, and out to nothing.
    const none = beatLook(0.05)
    expect(none.ring).toBeNull()
    expect(easedLook(none, FULLEST, 0.5).ring).toEqual({ across: FULLEST.ring?.across, strength: (FULLEST.ring?.strength ?? 0) / 2 })
    expect(easedLook(FULLEST, none, 0.5).ring).toEqual({ across: FULLEST.ring?.across, strength: (FULLEST.ring?.strength ?? 0) / 2 })
    expect(easedLook(FULLEST, none, 1).ring).toBeNull()
    expect(easedLook(STILL, STILL, 0.3)).toEqual(STILL)
  })

  it('at most one sign beats: the one whose beat is under way', () => {
    const signs = [
      { id: 'a', sign: sign({ sign: 'holds', count: 900 }) },
      { id: 'b', sign: sign({ sign: 'holds', count: 3, beat: 0.4 }) },
      { id: 'c', sign: sign({ sign: 'waits', count: 5000, beat: 0.2 }) },
    ]
    expect(whichBeats(signs)).toBe('b')
  })

  it('at rest: the one that sets the pace; with none, the one that holds most work up', () => {
    const coding = { id: 'coding', sign: sign({ sign: 'holds', cause: 'full', count: 186 }) }
    const reviewers = { id: 'reviewers', sign: sign({ sign: 'holds', cause: 'closed', count: 403 }) }
    const small = { id: 'small', sign: sign({ sign: 'holds', cause: 'closed', count: 3, pace: true }) }
    expect(whichBeats([coding, reviewers])).toBe('reviewers')
    expect(whichBeats([reviewers, coding])).toBe('reviewers')
    expect(whichBeats([coding, reviewers, small])).toBe('small')
    // Of two that hold as much, the first given.
    expect(whichBeats([coding, { id: 'twin', sign: sign({ sign: 'holds', count: 186 }) }])).toBe('coding')
  })

  it('a "waits" sign never beats, nor one the lead has passed; with none left nothing beats', () => {
    expect(whichBeats([{ id: 'w', sign: sign({ sign: 'waits', count: 733, beat: 0.3 }) }])).toBeNull()
    expect(whichBeats([{ id: 'p', sign: sign({ sign: 'holds', past: true, beat: 0.3 }) }])).toBeNull()
    expect(whichBeats([])).toBeNull()
    expect(
      whichBeats([
        { id: 'p', sign: sign({ sign: 'holds', past: true, count: 9 }) },
        { id: 'now', sign: sign({ sign: 'holds', count: 1 }) },
      ]),
    ).toBe('now')
  })
})

describe('the card (T2.5)', () => {
  const state = { hoveredNodeId: null as string | null, hoveredEdgeId: null as string | null, tool: 'select', exporting: false, busy: false, onWork: false }

  it('is wanted for the shape or the connector the pointer is on', () => {
    expect(cardWanted({ ...state, hoveredNodeId: 'n' })).toEqual({ node: 'n' })
    expect(cardWanted({ ...state, hoveredEdgeId: 'e' })).toEqual({ edge: 'e' })
    expect(cardWanted({ ...state, hoveredNodeId: 'n', hoveredEdgeId: 'e' })).toEqual({ node: 'n' })
    expect(cardWanted(state)).toBeNull()
  })

  it('never during a drag or another gesture, with the Connect tool in hand, over a piece of work or in a capture', () => {
    const on = { ...state, hoveredNodeId: 'n' }
    expect(cardWanted({ ...on, busy: true })).toBeNull()
    expect(cardWanted({ ...on, tool: 'connect' })).toBeNull()
    expect(cardWanted({ ...on, onWork: true })).toBeNull()
    expect(cardWanted({ ...on, exporting: true })).toBeNull()
    expect(cardWanted({ ...on, tool: 'hand' })).toEqual({ node: 'n' })
  })

  it('shows after the dwell of the interface`s own tooltips', () => {
    expect(CARD_DWELL).toBe(0.45)
  })

  it('gives its title a second row where it does not fit one, and no more', () => {
    expect(CARD_TITLE_ROWS).toBe(2)
  })

  it('only what carries a sign or a tie has a card', () => {
    const has = (at: { node: string } | { edge: string }): boolean => ('node' in at ? at.node === 'worn' : at.edge === 'tied')
    expect(cardWanted({ ...state, hoveredNodeId: 'worn', has })).toEqual({ node: 'worn' })
    expect(cardWanted({ ...state, hoveredNodeId: 'bare', has })).toBeNull()
    expect(cardWanted({ ...state, hoveredEdgeId: 'tied', has })).toEqual({ edge: 'tied' })
    expect(cardWanted({ ...state, hoveredEdgeId: 'plain', has })).toBeNull()
    // A shape with no sign over a connector with a tie: the shape is what is pointed at, and it has no card.
    expect(cardWanted({ ...state, hoveredNodeId: 'bare', hoveredEdgeId: 'tied', has })).toBeNull()
  })

  it('a sign that stands off its shape answers for it: pointing at the sign itself shows its shape`s card (T1)', () => {
    const has = (at: { node: string } | { edge: string }): boolean => ('node' in at ? at.node === 'worn' || at.node === 'small' : at.edge === 'tied')
    // Nothing under the pointer but the sign; and a shape with no sign of its own behind it.
    expect(cardWanted({ ...state, onSign: 'small', has })).toEqual({ node: 'small' })
    expect(cardWanted({ ...state, hoveredNodeId: 'bare', onSign: 'small', has })).toEqual({ node: 'small' })
    expect(cardWanted({ ...state, hoveredEdgeId: 'plain', onSign: 'small', has })).toEqual({ node: 'small' })
    // T2.5's letter stays: a shape that carries a sign, and a connector that carries a tie, say their own.
    expect(cardWanted({ ...state, hoveredNodeId: 'worn', onSign: 'small', has })).toEqual({ node: 'worn' })
    expect(cardWanted({ ...state, hoveredEdgeId: 'tied', onSign: 'small', has })).toEqual({ edge: 'tied' })
    // And never where no card is wanted at all.
    expect(cardWanted({ ...state, onSign: 'small', busy: true })).toBeNull()
    expect(cardWanted({ ...state, onSign: 'small', tool: 'connect' })).toBeNull()
    expect(cardWanted({ ...state, onSign: 'small', onWork: true })).toBeNull()
    expect(cardWanted({ ...state, onSign: 'small', exporting: true })).toBeNull()
    expect(cardWanted({ ...state, onSign: null })).toBeNull()
  })

  it('the disc of a sign answers first, whatever lies under it: it is drawn over everything', () => {
    const has = (at: { node: string } | { edge: string }): boolean => ('node' in at ? at.node === 'worn' || at.node === 'small' : at.edge === 'tied')
    const disc = { ...state, onSign: 'small', onDisc: 'small', has }
    // Over a piece of work that the disc hides: the sign's card, not the work's.
    expect(cardWanted({ ...disc, onWork: true })).toEqual({ node: 'small' })
    // Over another shape that wears a sign, and over a tied connector: the disc is what is pointed at.
    expect(cardWanted({ ...disc, hoveredNodeId: 'worn' })).toEqual({ node: 'small' })
    expect(cardWanted({ ...disc, hoveredEdgeId: 'tied' })).toEqual({ node: 'small' })
    expect(cardWanted({ ...disc, hoveredNodeId: 'bare' })).toEqual({ node: 'small' })
    expect(cardWanted(disc)).toEqual({ node: 'small' })
    // Its words answer last, as before: beside the disc the work's own card speaks, and a shape or a tie with a card says its own.
    const words = { ...state, onSign: 'small', onDisc: null, has }
    expect(cardWanted({ ...words, onWork: true })).toBeNull()
    expect(cardWanted({ ...words, hoveredNodeId: 'worn' })).toEqual({ node: 'worn' })
    expect(cardWanted({ ...words, hoveredEdgeId: 'tied' })).toEqual({ edge: 'tied' })
    expect(cardWanted(words)).toEqual({ node: 'small' })
    // Never during a gesture, with the Connect tool in hand or in a capture.
    expect(cardWanted({ ...disc, busy: true })).toBeNull()
    expect(cardWanted({ ...disc, tool: 'connect' })).toBeNull()
    expect(cardWanted({ ...disc, exporting: true })).toBeNull()
  })

  it('says which part of a sign a point is on: its disc before any words', () => {
    const laid = new Map([
      ['a', { x: 100, y: 100, reach: 11.5, text: { x: 113, y: 91, width: 90, height: 18 } }],
      ['b', { x: 120, y: 100, reach: 9.5, text: null }],
    ])
    expect(signPartUnder(100, 100, laid)).toEqual({ id: 'a', part: 'disc' })
    expect(signPartUnder(111, 100, laid)).toEqual({ id: 'b', part: 'disc' })
    // On b's disc and on a's words: the disc.
    expect(signPartUnder(125, 100, laid)).toEqual({ id: 'b', part: 'disc' })
    expect(signPartUnder(180, 100, laid)).toEqual({ id: 'a', part: 'words' })
    expect(signPartUnder(180, 120, laid)).toBeNull()
    expect(signPartUnder(0, 0, new Map())).toBeNull()
  })

  it('a press on a disc is the sign`s where the disc does not lie on its own shape (T2.5: a tap selects)', () => {
    // Off its shape, over a neighbour: the neighbour is hovered, and the press is the sign's.
    expect(pressIsSigns({ id: 'computers', part: 'disc' }, 'pool')).toBe(true)
    // Over a piece of work or over nothing: no shape is hovered.
    expect(pressIsSigns({ id: 'swarm', part: 'disc' }, null)).toBe(true)
    // On its own shape the shape is enough: it selects itself and can be dragged.
    expect(pressIsSigns({ id: 'swarm', part: 'disc' }, 'swarm')).toBe(false)
    // The words take no press, and nothing does off every sign.
    expect(pressIsSigns({ id: 'computers', part: 'words' }, 'pool')).toBe(false)
    expect(pressIsSigns(null, 'pool')).toBe(false)
  })

  it('the sign a point is on: the disc whose middle is nearest, else the words beside a sign', () => {
    const laid = new Map([
      ['a', { x: 100, y: 100, reach: 11.5, text: { x: 113, y: 91, width: 90, height: 18 } }],
      ['b', { x: 120, y: 100, reach: 9.5, text: null }],
    ])
    expect(signUnder(100, 100, laid)).toBe('a')
    expect(signUnder(92, 108, laid)).toBe('a')
    // On both discs: the nearer middle.
    expect(signUnder(111, 100, laid)).toBe('b')
    expect(signUnder(109, 100, laid)).toBe('a')
    // On b's disc and on a's words: the disc.
    expect(signUnder(125, 100, laid)).toBe('b')
    // On the words alone, and on nothing.
    expect(signUnder(180, 100, laid)).toBe('a')
    expect(signUnder(180, 120, laid)).toBeNull()
    expect(signUnder(100, 112, laid)).toBeNull()
    expect(signUnder(0, 0, new Map())).toBeNull()
  })

  it('tells one thing pointed at from another', () => {
    expect(sameCard({ node: 'a' }, { node: 'a' })).toBe(true)
    expect(sameCard({ node: 'a' }, { node: 'b' })).toBe(false)
    expect(sameCard({ node: 'a' }, { edge: 'a' })).toBe(false)
    expect(sameCard({ edge: 'a' }, { edge: 'a' })).toBe(true)
    expect(sameCard(null, null)).toBe(true)
    expect(sameCard(null, { node: 'a' })).toBe(false)
  })
})
