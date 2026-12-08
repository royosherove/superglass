import { describe, expect, it } from 'vitest'
import { givesPx, heldAt, pullAt, RELEASE_MS, RELEASE_SPEED_MOST, releaseAhead, swingOf } from './feel'
import { ladderOf, letsGoAt, rungAt } from './rungs'
import type { Ladder } from './rungs'

/**
 * A stack of three layers with one more sheet beyond each end, as the carry hands it over: five places along the
 * stack's direction on the screen, the shape's own in the middle (index 2), the sheets `gap` px apart.
 */
const OWN = 2
const stackOf = (gap: number): Ladder => ladderOf([-2 * gap, -gap, 0, gap, 2 * gap], OWN)
/** The same sheets as their heights, 240 units apart. */
const HEIGHTS = [-480, -240, 0, 240, 480]

/** How far from the rung that holds it the shape is drawn, in px of the ladder, toward the hand (below 0: down the stack). */
const give = (ladder: Ladder, travel: number, rung: number): number => givesPx(ladder, rung, pullAt(ladder, travel, rung))
/** Where on the ladder the shape is drawn. */
const shapeAt = (ladder: Ladder, travel: number, rung: number): number => ladder.rungs[rung] + give(ladder, travel, rung)

/** A slow walk away from the press: at each px the rung that holds the shape and where the shape is drawn. */
function walk(ladder: Ladder, to: number): Array<{ travel: number; rung: number; at: number }> {
  const way = to < 0 ? -1 : 1
  const rows: Array<{ travel: number; rung: number; at: number }> = []
  let rung = OWN
  for (let px = 0; px <= Math.abs(to); px++) {
    rung = rungAt(ladder, px * way, rung)
    rows.push({ travel: px * way, rung, at: shapeAt(ladder, px * way, rung) })
  }
  return rows
}

describe('the pull of the hand on a shape that a layer holds', () => {
  it('is nothing on the rung, from both sides, and whole where the layer lets go', () => {
    const ladder = stackOf(72)
    expect(pullAt(ladder, 0, OWN)).toEqual({ toward: 1, share: 0, pastEnd: false })
    expect(pullAt(ladder, -0.001, OWN)).toMatchObject({ toward: -1, pastEnd: false })
    expect(pullAt(ladder, -0.001, OWN).share).toBeCloseTo(0, 4)
    expect(pullAt(ladder, 43.75, OWN)).toEqual({ toward: 1, share: 1, pastEnd: false })
    expect(pullAt(ladder, -43.75, OWN)).toEqual({ toward: -1, share: 1, pastEnd: false })
  })

  it('is past the end beyond the last rung of a side, where no layer lets go: whole 60 px on', () => {
    const ladder = stackOf(72)
    expect(letsGoAt(ladder, 4, 1)).toBeNull()
    expect(pullAt(ladder, 144 + 30, 4)).toEqual({ toward: 1, share: 0.5, pastEnd: true })
    expect(pullAt(ladder, 144 + 600, 4)).toEqual({ toward: 1, share: 1, pastEnd: true })
    expect(pullAt(ladder, -144 - 60, 0)).toEqual({ toward: -1, share: 1, pastEnd: true })
    // Back toward the stack from a layer to be a layer lets go again.
    expect(pullAt(ladder, 144 - 10, 4)).toMatchObject({ toward: -1, pastEnd: false })
  })
})

describe('how far the jelly gives', () => {
  it('is nothing on the rung and never falls as the hand goes on within one held layer', () => {
    for (const gap of [30, 48, 72, 200, 300, 600]) {
      for (const way of [1, -1]) {
        const rows = walk(stackOf(gap), way * (2 * Math.max(gap, 48) + 120))
        expect(rows[0].at).toBe(0)
        rows.slice(1).forEach((row, index) => {
          if (row.rung === rows[index].rung) expect((row.at - rows[index].at) * way).toBeGreaterThanOrEqual(0)
        })
      }
    }
  })

  it('moves the shape three quarters of a px of the ladder for a px of the hand at the most', () => {
    for (const gap of [30, 48, 72, 200, 600]) {
      const rows = walk(stackOf(gap), 2 * Math.max(gap, 48) + 120)
      rows.slice(1).forEach((row, index) => {
        if (row.rung === rows[index].rung) expect(row.at - rows[index].at).toBeLessThanOrEqual(0.75 + 1e-9)
      })
    }
    // At rest three quarters of the hand's speed, a quarter where the layer lets go.
    const ladder = stackOf(48)
    expect(give(ladder, 1, OWN) - give(ladder, 0, OWN)).toBeCloseTo(0.75, 1)
    expect(give(ladder, 31.75, OWN) - give(ladder, 30.75, OWN)).toBeCloseTo(0.25, 1)
  })

  it('answers a mirrored ladder with mirrored answers', () => {
    const ladder = ladderOf([-150, -70, 0, 88, 186], OWN)
    const mirrored = ladderOf([-186, -88, 0, 70, 150], OWN)
    for (const travel of [3, 12, 40, 51, 90, 200, -30, -100]) {
      const rung = rungAt(ladder, travel, OWN)
      expect(shapeAt(mirrored, -travel, 4 - rung)).toBeCloseTo(-shapeAt(ladder, travel, rung), 9)
    }
  })

  it.each([
    // The gap; how far the shape has given where its own layer lets go; how far short of the next it rests just after.
    [48, 15.875, 10.1],
    [72, 21.875, 16.6],
    [96, 24, 19.7],
    [200, 24, 22.6],
    [300, 24, 23.2],
    [600, 24, 23.7],
  ])('sheets %i px apart: gives %f px before the layer lets go, and rests %f px short of the next one just after', (gap, given, short) => {
    for (const way of [1, -1] as const) {
      const ladder = stackOf(gap)
      const letsGo = letsGoAt(ladder, OWN, way)!
      // Just before: held by its own layer still.
      expect(give(ladder, letsGo - way * 1e-9, OWN) * way).toBeCloseTo(given, 3)
      // Just after: the next layer holds it, from its far side.
      const next = OWN + way
      expect(rungAt(ladder, letsGo, OWN)).toBe(next)
      const rests = (ladder.rungs[next] - shapeAt(ladder, letsGo, next)) * way
      expect(rests).toBeCloseTo(short, 1)
      for (const px of [given, rests]) {
        expect(px).toBeLessThanOrEqual(24)
        expect(px).toBeLessThanOrEqual(gap / 3 + 1e-9)
      }
    }
  })

  it('carries the shape far ahead of the hand where the sheets stand far apart: free at 68 px of the hand, the shape then at 277', () => {
    const ladder = stackOf(300)
    expect(letsGoAt(ladder, OWN, 1)).toBe(67.75)
    expect(shapeAt(ladder, 67.75, OWN + 1)).toBeCloseTo(276.8, 1)
  })

  it('stands on the layer when the hand reaches its rung, and holds from a layer to be as from any other', () => {
    const ladder = stackOf(72)
    expect(shapeAt(ladder, 72, 3)).toBe(72)
    expect(shapeAt(ladder, 144, 4)).toBe(144)
    // The step back from the layer to be: toward the stack, by the same rule.
    const back = letsGoAt(ladder, 4, -1)!
    expect(144 - shapeAt(ladder, back + 1e-9, 4)).toBeGreaterThan(8)
    expect(144 - shapeAt(ladder, back + 1e-9, 4)).toBeLessThanOrEqual(24)
  })

  it('gives 12 px past an end at the most, slower and slower: the last px of the hand moves it under a tenth of a px', () => {
    const ladder = stackOf(72)
    for (const [rung, way] of [
      [4, 1],
      [0, -1],
    ] as const) {
      const end = ladder.rungs[rung]
      expect(give(ladder, end + way * 60, rung) * way).toBe(12)
      expect(give(ladder, end + way * 900, rung) * way).toBe(12)
      expect((give(ladder, end + way * 60, rung) - give(ladder, end + way * 59, rung)) * way).toBeLessThan(0.1)
      expect(give(ladder, end + way * 1, rung) * way).toBeCloseTo(0.4, 1)
    }
  })
})

describe('the height the shape is held at, by the sheets', () => {
  it('is the give as a share of the ladder step, times the step between the two sheets', () => {
    const ladder = stackOf(72)
    // At 30 px of the hand the shape has given 17.4 px of the 72 to the next rung: that share of 240 units.
    const pull = pullAt(ladder, 30, OWN)
    expect(givesPx(ladder, OWN, pull)).toBeCloseTo(17.4, 1)
    const held = heldAt(HEIGHTS, ladder, OWN, pull)
    expect(held.layers).toBeCloseTo(17.357 / 72, 4)
    expect(held.units).toBeCloseTo((17.357 / 72) * 240, 2)
    const down = heldAt(HEIGHTS, ladder, OWN, pullAt(ladder, -30, OWN))
    expect([down.units, down.layers]).toEqual([-held.units, -held.layers])
  })

  it('moves the shape less on the screen where the sheets crowd, in the proportion of the sheets to the rungs', () => {
    // Sheets 30 px apart: the rungs stand 48 apart, and 15.875 px of the ladder are 9.9 px of the screen.
    const ladder = stackOf(30)
    expect(ladder.rungs).toEqual([-96, -48, 0, 48, 96])
    const held = heldAt(HEIGHTS, ladder, OWN, pullAt(ladder, 31.74, OWN))
    expect(held.layers).toBeCloseTo(15.875 / 48, 2)
    expect(held.layers * 30).toBeCloseTo(9.9, 1)
  })

  it('goes on past an end by the last step, mirrored', () => {
    const ladder = stackOf(72)
    const held = heldAt(HEIGHTS, ladder, 4, pullAt(ladder, 144 + 60, 4))
    expect(held.layers).toBeCloseTo(12 / 72, 9)
    expect(held.units).toBeCloseTo((12 / 72) * 240, 9)
    const under = heldAt(HEIGHTS, ladder, 0, pullAt(ladder, -144 - 60, 0))
    expect(under.units).toBeCloseTo(-(12 / 72) * 240, 9)
  })

  it('holds another carried shape by the same pull over its own sheets', () => {
    const ladder = stackOf(72)
    const uneven = [-480, -240, 0, 240, 600]
    const pull = pullAt(ladder, 30, OWN)
    // A shape one layer up gives toward the sheet above ITS layer, 360 units away.
    expect(heldAt(uneven, ladder, OWN, pull, 3).units).toBeCloseTo(heldAt(uneven, ladder, OWN, pull).units * 1.5, 9)
  })

  it('answers layers alone at a Spread of 0', () => {
    const ladder = stackOf(0)
    const held = heldAt([0, 0, 0, 0, 0], ladder, OWN, pullAt(ladder, 20, OWN))
    expect(held.units).toBe(0)
    expect(held.layers).toBeGreaterThan(0.2)
  })
})

describe('how far a long flight swings past its place', () => {
  /** The furthest a flight of so many px is drawn past its place, in px. */
  const past = (flightPx: number): number => -Math.min(...Array.from({ length: 201 }, (_, index) => releaseAhead(index / 200, swingOf(flightPx)))) * flightPx

  it('is an eighth of the flight where that is 12 px or less: 4 px of 35, 10 px of 80', () => {
    expect([swingOf(35), swingOf(80), swingOf(0)]).toEqual([1, 1, 1])
    expect(past(35)).toBeCloseTo(4.4, 1)
    expect(past(80)).toBeCloseTo(10, 1)
  })

  it('is never more than 12 px, however long the flight, up or down', () => {
    for (const flight of [96, 250, 600, -250]) expect(Math.abs(past(flight))).toBeCloseTo(12, 1)
    expect(swingOf(-250)).toBe(swingOf(250))
  })
})

describe('the flight of a shape whose layer let go', () => {
  it('begins with the whole jump before it and ends on its place', () => {
    expect(releaseAhead(0)).toBe(1)
    expect(releaseAhead(1)).toBeCloseTo(0, 12)
    expect(releaseAhead(2)).toBeCloseTo(0, 12)
  })

  it('goes past its place by an eighth of the jump, and comes back', () => {
    const shares = Array.from({ length: 101 }, (_, index) => releaseAhead(index / 100))
    const past = -Math.min(...shares)
    expect(past).toBeCloseTo(0.125, 2)
    // Toward its place until it is past it, then back: one turn.
    const turns = shares.slice(2).filter((share, index) => (share - shares[index + 1]) * (shares[index + 1] - shares[index]) < 0)
    expect(turns).toHaveLength(1)
  })

  it('is never faster than as it sets off: the bound a film holds a release to', () => {
    expect(RELEASE_SPEED_MOST).toBeCloseTo(4.94 / RELEASE_MS, 12)
    for (let ms = 0; ms < RELEASE_MS; ms++) {
      expect(Math.abs(releaseAhead((ms + 1) / RELEASE_MS) - releaseAhead(ms / RELEASE_MS))).toBeLessThanOrEqual(RELEASE_SPEED_MOST + 1e-12)
    }
  })
})
