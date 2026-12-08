import { describe, expect, it, vi } from 'vitest'
import type { Box } from './plateLayout'
import { gapReckoning, gapWithin, keepGaps, lineGap, strikes, TAG_GAP, TAG_HEIGHT, TAG_OFF, TAG_PAD, TAG_WIDEST, tagBox, tagsToDraw, tagsWidth } from './tagRules'

function box(x: number, y: number, width = 60, height = TAG_HEIGHT): Box {
  return { x, y, width, height }
}

/** A line through the given corners, as x, y pairs. */
function lineOf(...corners: Array<[number, number]>): { line: number[]; points: number } {
  return { line: corners.flat(), points: corners.length }
}

/** How far a box is from a stretch of a line that runs level or upright: 0 when the stretch passes through it. */
function gapTo(b: Box, x0: number, y0: number, x1: number, y1: number): number {
  if (y0 === y1) {
    const inX = Math.min(x0, x1) < b.x + b.width && Math.max(x0, x1) > b.x
    if (!inX) return Infinity
    return y0 < b.y ? b.y - y0 : y0 > b.y + b.height ? y0 - (b.y + b.height) : 0
  }
  const inY = Math.min(y0, y1) < b.y + b.height && Math.max(y0, y1) > b.y
  if (!inY) return Infinity
  return x0 < b.x ? b.x - x0 : x0 > b.x + b.width ? x0 - (b.x + b.width) : 0
}

describe('which tags are drawn', () => {
  it('draws the tags of every connector that lie on nothing', () => {
    const drawn = tagsToDraw(
      [
        { id: 'a', box: box(0, 0) },
        { id: 'b', box: box(100, 0) },
        { id: 'c', box: box(0, 40) },
      ],
      [],
    )
    expect([...drawn]).toEqual(['a', 'b', 'c'])
  })

  it('leaves out tags that would lie on a taken box: the caption, a plate, the legend plate, the line of a shape', () => {
    const taken = [box(90, -4, 200, 40)]
    const drawn = tagsToDraw(
      [
        { id: 'clear', box: box(0, 0) },
        { id: 'under', box: box(100, 10) },
        { id: 'edge', box: box(260, 30) },
      ],
      taken,
    )
    expect(drawn.has('clear')).toBe(true)
    expect(drawn.has('under')).toBe(false)
    // Six pixels of it are under the plate: that is on it.
    expect(drawn.has('edge')).toBe(false)
  })

  it('leaves out tags that would lie on tags already kept: the first in the list keeps the place', () => {
    const drawn = tagsToDraw(
      [
        { id: 'first', box: box(0, 0) },
        { id: 'second', box: box(30, 6) },
        { id: 'third', box: box(70, 0) },
      ],
      [],
    )
    expect([...drawn]).toEqual(['first', 'third'])
    // The other way round the other one stays: the order of the list is the order of keeping.
    const turned = tagsToDraw(
      [
        { id: 'second', box: box(30, 6) },
        { id: 'first', box: box(0, 0) },
      ],
      [],
    )
    expect([...turned]).toEqual(['second'])
  })

  it('counts tags that only touch as free, and tags that gave way as no obstacle', () => {
    const drawn = tagsToDraw(
      [
        { id: 'a', box: box(0, 0) },
        { id: 'beside', box: box(60, 0) },
        { id: 'under', box: box(0, TAG_HEIGHT) },
      ],
      [],
    )
    expect([...drawn]).toEqual(['a', 'beside', 'under'])
    // 'b' lies on the plate and goes; 'c' lies only where 'b' would have been, so it stays.
    const after = tagsToDraw(
      [
        { id: 'b', box: box(0, 0) },
        { id: 'c', box: box(40, 4) },
      ],
      [box(-20, 0, 30, 30)],
    )
    expect([...after]).toEqual(['c'])
  })

  it('answers nothing for nothing', () => {
    expect(tagsToDraw([], [box(0, 0)]).size).toBe(0)
  })
})

describe('how wide two tags are together', () => {
  it('is the words of each with the wash either side, and the gap between the two', () => {
    expect(tagsWidth([40])).toBe(40 + TAG_PAD * 2)
    expect(tagsWidth([40, 22])).toBe(40 + 22 + TAG_PAD * 4 + TAG_GAP)
    expect(TAG_GAP).toBe(6)
  })

  it('never lets one tag be a sentence', () => {
    expect(tagsWidth([900])).toBe(TAG_WIDEST + TAG_PAD * 2)
  })
})

describe('where the tags of a connector stand', () => {
  it('stands above a level line, centred on the point a third of the way along, 8 px off the line', () => {
    const { line, points } = lineOf([100, 300], [400, 300])
    const at = { x: 200, y: 300 }
    for (const along of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
    ]) {
      const b = tagBox(line, points, at, along, 70, TAG_HEIGHT)
      expect(b.x + b.width / 2).toBeCloseTo(200)
      // Its lower edge is 8 px above the line, whichever way the connector runs.
      expect(b.y + b.height).toBeCloseTo(300 - TAG_OFF)
      expect(TAG_OFF).toBe(8)
    }
  })

  it('stands to the right of an upright line, 8 px off it, whichever way it runs', () => {
    const { line, points } = lineOf([300, 100], [300, 400])
    for (const along of [
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      const b = tagBox(line, points, { x: 300, y: 200 }, along, 70, TAG_HEIGHT)
      expect(b.x).toBeCloseTo(300 + TAG_OFF)
      expect(b.y + b.height / 2).toBeCloseTo(200)
    }
  })

  it('keeps clear of a line that leans: no corner of the box is nearer to it than the gap', () => {
    for (const degrees of [15, 30, 45, 60, 75, 105, 135, 165, 200, 250, 290, 340]) {
      const angle = (degrees * Math.PI) / 180
      const along = { x: Math.cos(angle), y: Math.sin(angle) }
      const at = { x: 500, y: 400 }
      const line = [at.x - along.x * 300, at.y - along.y * 300, at.x + along.x * 300, at.y + along.y * 300]
      const b = tagBox(line, 2, at, along, 80, TAG_HEIGHT)
      // The distance of each corner from the line, on the side the box is on.
      const corners = [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x, b.y + b.height],
        [b.x + b.width, b.y + b.height],
      ].map(([x, y]) => (x - at.x) * along.y - (y - at.y) * along.x)
      const side = Math.sign(corners[0])
      expect(corners.every((d) => Math.sign(d) === side)).toBe(true)
      expect(Math.min(...corners.map(Math.abs))).toBeCloseTo(TAG_OFF, 5)
      // Above the line, or to its right when it is upright: never under it.
      expect(b.y + b.height / 2 < at.y || Math.abs(along.x) < 0.25).toBe(true)
    }
  })

  it('goes to the other side where the connector itself turns up through the place above it', () => {
    // East, then north at x = 240: the point a third along is 20 px before the corner.
    const { line, points } = lineOf([100, 300], [240, 300], [240, 100])
    const b = tagBox(line, points, { x: 220, y: 300 }, { x: 1, y: 0 }, 70, TAG_HEIGHT)
    expect(b.y).toBeCloseTo(300 + TAG_OFF)
    expect(gapTo(b, 100, 300, 240, 300)).toBeCloseTo(TAG_OFF)
    expect(gapTo(b, 240, 300, 240, 100)).toBe(Infinity)
  })

  it('goes to the other side where the connector turns up close beside the place above it', () => {
    // East, then north at x = 260: the upright stretch would pass 5 px beside tags that stand above the line.
    const { line, points } = lineOf([100, 300], [260, 300], [260, 100])
    const above = { x: 185, y: 300 - TAG_OFF - TAG_HEIGHT, width: 70, height: TAG_HEIGHT }
    expect(lineGap(line, points, above)).toBeCloseTo(5)
    const b = tagBox(line, points, { x: 220, y: 300 }, { x: 1, y: 0 }, 70, TAG_HEIGHT)
    // Under the line, where the whole connector is as far off as the stretch the tags stand beside.
    expect(b.y).toBeCloseTo(300 + TAG_OFF)
    expect(b.x + b.width / 2).toBeCloseTo(220)
    expect(lineGap(line, points, b)).toBeCloseTo(TAG_OFF)
  })

  it('stays on the first side where the connector comes close on both, and through neither', () => {
    // A stretch of 20 px between a turn up and a turn down: 5 px beside the tags, whichever side they stand on.
    const { line, points } = lineOf([180, 100], [180, 300], [260, 300], [260, 500])
    const b = tagBox(line, points, { x: 220, y: 300 }, { x: 1, y: 0 }, 70, TAG_HEIGHT)
    expect(b.y + b.height).toBeCloseTo(300 - TAG_OFF)
    expect(lineGap(line, points, b)).toBeCloseTo(5)
  })

  it('stands a line further out where the connector comes through the place on both sides', () => {
    // The connector doubles back 14 px above itself and again 14 px below.
    const { line, points } = lineOf([100, 300], [400, 300], [400, 286], [100, 286], [100, 314], [400, 314])
    const b = tagBox(line, points, { x: 250, y: 300 }, { x: 1, y: 0 }, 70, TAG_HEIGHT)
    // Above the stretch that doubles back above, clear of it.
    expect(b.y + b.height).toBeLessThan(286 - 2)
    expect(b.x + b.width / 2).toBeCloseTo(250)
    for (let i = 0; i + 1 < points; i++) expect(strikes(line[i * 2], line[i * 2 + 1], line[i * 2 + 2], line[i * 2 + 3], b)).toBe(false)
  })

  it('is not struck through beside a short jog of the connector', () => {
    // East, 16 px north, east again: the point is on the jog.
    const { line, points } = lineOf([100, 300], [200, 300], [200, 284], [300, 284])
    const b = tagBox(line, points, { x: 200, y: 292 }, { x: 0, y: -1 }, 70, TAG_HEIGHT)
    for (let i = 0; i + 1 < points; i++) expect(strikes(line[i * 2], line[i * 2 + 1], line[i * 2 + 2], line[i * 2 + 3], b, 0)).toBe(false)
  })

  it('stands where it would have stood first when the connector leaves no place free', () => {
    // A knot of line all round the point.
    const knot: Array<[number, number]> = []
    for (let i = 0; i <= 40; i++) knot.push([200 + (i % 2 === 0 ? -200 : 200), 200 + i * 4])
    const { line, points } = lineOf(...knot)
    const b = tagBox(line, points, { x: 200, y: 280 }, { x: 1, y: 0 }, 70, TAG_HEIGHT)
    expect(b.y + b.height).toBeCloseTo(280 - TAG_OFF)
  })

  it('takes a point for a line that has no length as seen, and stands above it', () => {
    const b = tagBox([50, 50], 1, { x: 50, y: 50 }, { x: 0, y: 0 }, 40, TAG_HEIGHT)
    expect(b.x + b.width / 2).toBeCloseTo(50)
    expect(b.y + b.height).toBeCloseTo(50 - TAG_OFF)
  })
})

describe('tags keep off the pictures of shapes and the names under them', () => {
  const { line, points } = lineOf([100, 300], [400, 300])
  const at = { x: 200, y: 300 }
  const along = { x: 1, y: 0 }
  const lies = (a: Box, b: Box): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  /** Above the line, where the tags stand with no shapes about. */
  const above = tagBox(line, points, at, along, 70, TAG_HEIGHT)

  it('stands where it always did where no shape is near', () => {
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [])).toEqual(above)
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [box(600, 100, 80, 80), box(150, 400, 100, 20)])).toEqual(above)
  })

  it('goes to the other side of its line where the picture of a shape the line passes lies above it', () => {
    // A shape the line passes behind, seen just above the line (the 3D view): its picture reaches down to it.
    const picture = box(170, 236, 90, 60)
    expect(lies(above, picture)).toBe(true)
    const b = tagBox(line, points, at, along, 70, TAG_HEIGHT, [picture])
    expect(lies(b, picture)).toBe(false)
    // Under the line, as near to it as above, and still centred on its point.
    expect(b.y).toBeCloseTo(300 + TAG_OFF)
    expect(b.x + b.width / 2).toBeCloseTo(200)
  })

  it('goes to the other side for the name under a shape as for its picture, and keeps a little clear of it', () => {
    // A name that ends a pixel above the place: not on it, and too near to read apart.
    const name = box(180, 262, 80, 15)
    expect(lies(above, name)).toBe(false)
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [name]).y).toBeCloseTo(300 + TAG_OFF)
    // Four pixels of ground between the two: the tags stay.
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [box(180, 259, 80, 15)])).toEqual(above)
  })

  it('stands a line further out where a shape lies on both sides close by, and the ground beyond one is free', () => {
    // The name of a shape just above the line, the picture of another just under it.
    const over = box(170, 277, 90, 14)
    const under = box(170, 304, 90, 60)
    expect(lies(above, over)).toBe(true)
    const b = tagBox(line, points, at, along, 70, TAG_HEIGHT, [over, under])
    expect(lies(b, over)).toBe(false)
    expect(lies(b, under)).toBe(false)
    // Above its line still, beyond the name there.
    expect(b.y + b.height).toBeLessThan(over.y)
    expect(b.x + b.width / 2).toBeCloseTo(200)
  })

  it('is never left out for a shape: where every place lies on one it stands where it would with none about', () => {
    const everywhere = box(0, 0, 800, 600)
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [everywhere])).toEqual(above)
    // Between two shapes that stand close side by side, a short connector's tags have nowhere else to go.
    expect(tagBox(line, points, at, along, 70, TAG_HEIGHT, [box(60, 240, 120, 120), box(220, 240, 120, 120)])).toEqual(above)
  })

  it('keeps off its own line first: it does not cross to a side the connector comes through to get off a shape', () => {
    // The connector turns down just after the point: under the line the tags would be struck through.
    const bent = lineOf([100, 300], [230, 300], [230, 420])
    const usual = tagBox(bent.line, bent.points, at, along, 70, TAG_HEIGHT)
    expect(usual.y + usual.height).toBeCloseTo(300 - TAG_OFF)
    // A tall picture above the line: a line's height further out is on it as well.
    const b = tagBox(bent.line, bent.points, at, along, 70, TAG_HEIGHT, [box(170, 236, 90, 60)])
    for (let i = 0; i + 1 < bent.points; i++) {
      expect(strikes(bent.line[i * 2], bent.line[i * 2 + 1], bent.line[i * 2 + 2], bent.line[i * 2 + 3], b, 0)).toBe(false)
    }
    expect(b).toEqual(usual)
    // A low one (a name): beyond it, above the line, where the connector keeps away.
    const name = box(170, 277, 90, 14)
    const beyond = tagBox(bent.line, bent.points, at, along, 70, TAG_HEIGHT, [name])
    expect(lies(beyond, name)).toBe(false)
    expect(beyond.y + beyond.height).toBeLessThan(name.y)
  })

  it('takes the other side where the connector only comes close there, rather than lie on a shape', () => {
    // The connector turns down 5 px beyond where the tags would end under the line: near, not through.
    const bent = lineOf([100, 300], [240, 300], [240, 420])
    const usual = tagBox(bent.line, bent.points, at, along, 70, TAG_HEIGHT)
    expect(usual.y + usual.height).toBeCloseTo(300 - TAG_OFF)
    const picture = box(120, 200, 200, 96)
    expect(lies(usual, picture)).toBe(true)
    const b = tagBox(bent.line, bent.points, at, along, 70, TAG_HEIGHT, [picture])
    expect(lies(b, picture)).toBe(false)
    expect(b.y).toBeCloseTo(300 + TAG_OFF)
    for (let i = 0; i + 1 < bent.points; i++) {
      expect(strikes(bent.line[i * 2], bent.line[i * 2 + 1], bent.line[i * 2 + 2], bent.line[i * 2 + 3], b, 0)).toBe(false)
    }
  })
})

describe('how near a line comes to a box', () => {
  it('is nothing for a line that passes through the box or touches it', () => {
    const b = box(100, 100, 60, 14)
    expect(lineGap([0, 107, 300, 107], 2, b)).toBe(0)
    expect(lineGap([0, 100, 300, 100], 2, b)).toBe(0)
    expect(lineGap([120, 105, 125, 108], 2, b)).toBe(0)
  })

  it('is the least distance of any of its stretches, measured to the edge or the corner that is nearest', () => {
    const b = box(100, 100, 60, 14)
    // A level stretch 8 px above; an upright one 5 px to the right; both: the nearer.
    expect(lineGap([0, 92, 300, 92], 2, b)).toBeCloseTo(8)
    expect(lineGap([165, 0, 165, 300], 2, b)).toBeCloseTo(5)
    expect(lineGap([0, 92, 165, 92, 165, 300], 3, b)).toBeCloseTo(5)
    // A stretch that ends 3 px short of the box, and one that passes a corner at a slant.
    expect(lineGap([0, 107, 97, 107], 2, b)).toBeCloseTo(3)
    expect(lineGap([150, 80, 180, 110], 2, b)).toBeCloseTo(Math.hypot(5, 5))
    // A line that is a single point as it is seen; and one of which nothing is seen.
    expect(lineGap([100, 90], 1, b)).toBeCloseTo(10)
    expect(lineGap([], 0, b)).toBe(Infinity)
  })
})

describe('a line through a box', () => {
  it('strikes when it passes through, touches, or ends inside', () => {
    const b = box(100, 100, 60, 14)
    expect(strikes(0, 107, 300, 107, b, 0)).toBe(true)
    expect(strikes(130, 0, 130, 300, b, 0)).toBe(true)
    expect(strikes(0, 0, 130, 107, b, 0)).toBe(true)
    expect(strikes(120, 105, 125, 108, b, 0)).toBe(true)
  })

  it('passes by when it stays outside, and keeps the clearance it is asked for', () => {
    const b = box(100, 100, 60, 14)
    expect(strikes(0, 90, 300, 90, b, 0)).toBe(false)
    expect(strikes(0, 99, 300, 99, b, 0)).toBe(false)
    // One pixel above the box is nearer than two.
    expect(strikes(0, 99, 300, 99, b, 2)).toBe(true)
    expect(strikes(0, 97, 300, 97, b, 2)).toBe(false)
    expect(strikes(170, 0, 170, 300, b, 0)).toBe(false)
    // A stretch that stops short of the box.
    expect(strikes(0, 107, 90, 107, b, 0)).toBe(false)
  })
})

describe('the gaps of a line that is seen where it was are kept by its route', () => {
  /** A connector as a drawing sees it: its line, and the route it is drawn from. */
  interface Seen {
    route: object
    line: Float32Array
    points: number
  }

  /** Numbers that come the same every time, so that a generated case that fails can be run again. */
  function numbers(seed: number): () => number {
    let state = seed
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0
      return state / 0x100000000
    }
  }

  /** A connector of a route of its own: a line of one to five stretches somewhere on a stage of 1280 x 720. */
  function seenLine(next: () => number): Seen {
    const points = 2 + Math.floor(next() * 5)
    const line = new Float32Array(points * 2)
    for (let i = 0; i < line.length; i++) line[i] = Math.round(next() * (i % 2 === 0 ? 1280 : 720))
    return { route: {}, line, points }
  }

  /** The same routes as the next drawing sees them: every line another array, as a look at the stage makes them. */
  const seenAgain = (lines: readonly Seen[]): Seen[] => lines.map(({ route, line, points }) => ({ route, line: line.slice(), points }))

  /** The same drawing with nothing kept: no route and no line that a gap was ever reckoned for. */
  const fromNothing = (lines: readonly Seen[]): Seen[] => lines.map(({ line, points }) => ({ route: {}, line: line.slice(), points }))

  /** The numbers 0 to `count` - 1 in an order of chance. */
  function shuffled(count: number, next: () => number): number[] {
    const order = Array.from({ length: count }, (_, i) => i)
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    return order
  }

  /**
   * Lays a drawing as the stage does: says how every route is seen, places the tags of each connector beside
   * the first stretch of its line (in `order`), then asks, as a sign does, how near every line comes to every
   * connector's tags. Answers the places and those gaps, by connector.
   */
  function lay(lines: readonly Seen[], order: readonly number[] = lines.map((_, i) => i)): { places: Box[]; gaps: number[][] } {
    for (const { route, line, points } of lines) keepGaps(route, line, points)
    const places: Box[] = []
    const gaps: number[][] = []
    for (const i of order) {
      const { line, points } = lines[i]
      const along = { x: line[2] - line[0], y: line[3] - line[1] }
      places[i] = tagBox(line, points, { x: line[0] + along.x / 3, y: line[1] + along.y / 3 }, along, 60, TAG_HEIGHT)
    }
    for (const i of order) gaps[i] = lines.map(({ line, points }) => lineGap(line, points, places[i]))
    return { places, gaps }
  }

  it('reckons no gap of the forty-nine routes again where one route of fifty is another object, and every tag stands as from nothing', () => {
    const next = numbers(836)
    const first = Array.from({ length: 50 }, () => seenLine(next))
    const reckon = vi.spyOn(gapReckoning, 'of')
    try {
      const before = lay(first)
      const all = reckon.mock.calls.length
      // Fifty tags, each asked of fifty lines, and what placing each asked of its own line.
      expect(all).toBeGreaterThanOrEqual(50 * 50)

      const second = seenAgain(first)
      second[17] = seenLine(next)
      reckon.mockClear()
      const after = lay(second)
      // What is reckoned is a gap of the changed line, or the gap of a line to the tags the changed line moved:
      // nothing that was reckoned before.
      expect(reckon.mock.calls.length).toBeGreaterThan(0)
      expect(reckon.mock.calls.length).toBeLessThan(all / 10)
      for (const [line, , box] of reckon.mock.calls) expect(line === second[17].line || box === after.places[17]).toBe(true)
      after.places.forEach((place, i) => i !== 17 && expect(place).toEqual(before.places[i]))

      expect(after).toEqual(lay(fromNothing(second)))
    } finally {
      reckon.mockRestore()
    }
  })

  it('lays any drawing in which any one route changed or is seen elsewhere, in any order, as from nothing', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = numbers(seed)
      const count = 2 + Math.floor(next() * 24)
      let lines = Array.from({ length: count }, () => seenLine(next))
      lay(lines, shuffled(count, next))
      // Four drawings on, in each of which one line is not what it was: its route is another object and it is seen
      // where it was (one time in four), THE SAME ROUTE IS SEEN ELSEWHERE (one in three: what a camera that moved
      // does to a route, and the one thing that keeps a stale gap out of a drawing), or it is another route elsewhere.
      for (let drawing = 0; drawing < 4; drawing++) {
        const changed = Math.floor(next() * count)
        lines = seenAgain(lines)
        const how = next()
        lines[changed] = how < 0.25 ? { ...lines[changed], route: {} } : how < 0.6 ? { ...seenLine(next), route: lines[changed].route } : seenLine(next)
        expect(lay(lines, shuffled(count, next)), `seed ${seed}, drawing ${drawing}, route ${changed} of ${count}`).toEqual(lay(fromNothing(lines)))
      }
    }
  })

  it('reckons anew for a route that is seen elsewhere: the camera moved, the stage is another size', () => {
    const route = {}
    const b = box(100, 100, 60, 14)
    keepGaps(route, new Float32Array([0, 92, 300, 92]), 2)
    const moved = new Float32Array([0, 80, 300, 80])
    keepGaps(route, moved, 2)
    expect(lineGap(moved, 2, b)).toBeCloseTo(20)
    // And for as many of its points as are asked for, where that is not all of them.
    const bent = new Float32Array([0, 92, 165, 92, 165, 300])
    keepGaps(route, bent, 3)
    expect(lineGap(bent, 3, b)).toBeCloseTo(5)
    expect(lineGap(bent, 2, b)).toBeCloseTo(8)
  })

  it('reckons anew for a box of the same corner and another size: a gap is kept under the whole box', () => {
    // Down at x 170, then left at y 130: the box's right side is 10 from the one stretch, its foot 16 from the other.
    const line = new Float32Array([170, 0, 170, 130, 0, 130])
    keepGaps({}, line, 3)
    expect(lineGap(line, 3, box(100, 100, 60, 14))).toBeCloseTo(10)
    expect(lineGap(line, 3, box(100, 100, 66, 14))).toBeCloseTo(4)
    expect(lineGap(line, 3, box(100, 100, 60, 24))).toBeCloseTo(6)
    expect(lineGap(line, 3, box(100, 100, 60, 40))).toBe(0)
  })

  it('keeps nothing for a line that nobody said is seen: one that is written over is reckoned as it reads', () => {
    const b = box(100, 100, 60, 14)
    const written = new Float32Array([0, 92, 300, 92])
    expect(lineGap(written, 2, b)).toBeCloseTo(8)
    written[1] = written[3] = 80
    expect(lineGap(written, 2, b)).toBeCloseTo(20)
  })

  it('keeps a gap for the drawing after the one that asked it, and no longer', () => {
    const reckon = vi.spyOn(gapReckoning, 'of')
    try {
      const route = {}
      const b = box(100, 100, 60, 14)
      const drawn = (asks: boolean): number => {
        const line = new Float32Array([0, 92, 300, 92])
        keepGaps(route, line, 2)
        reckon.mockClear()
        if (asks) expect(lineGap(line, 2, b)).toBeCloseTo(8)
        return reckon.mock.calls.length
      }
      expect(drawn(true)).toBe(1)
      expect(drawn(true)).toBe(0)
      expect(drawn(true)).toBe(0)
      // A drawing that does not ask for it lets it go.
      expect(drawn(false)).toBe(0)
      expect(drawn(true)).toBe(1)
    } finally {
      reckon.mockRestore()
    }
  })
})

describe('a gap asked only as far as it is within a reach', () => {
  /** A line of five stretches that turns back on itself. */
  const ZIGZAG = [0, 0, 120, 40, 60, 200, 300, 180, 280, 20, 420, 90]
  /** A line of a hundred stretches that passes 200 px under the box at (100, 100). */
  const FAR = Array.from({ length: 101 }, (_, i) => [i * 10, 314 + (i % 2)]).flat()

  it('is the very gap of the whole reckoning where the line comes within the reach, and a number past the reach where it does not', () => {
    for (let x = -40; x <= 440; x += 37) {
      for (let y = -40; y <= 240; y += 29) {
        for (const reach of [0, 6, 25, 90]) {
          const b = box(x, y, 26, 26)
          const whole = lineGap(ZIGZAG, 6, b)
          const within = gapWithin(ZIGZAG, 6, b, reach)
          if (whole <= reach) expect(within, `${x}, ${y} within ${reach}`).toBe(whole)
          else expect(within, `${x}, ${y} within ${reach}`).toBeGreaterThan(reach)
        }
      }
    }
  })

  it('measures no stretch that is out of reach of the box: none of a line of a hundred stretches that passes 200 px off', () => {
    const measure = vi.spyOn(gapReckoning, 'ofStretch')
    try {
      expect(gapWithin(FAR, 101, box(100, 100), 0)).toBeGreaterThan(0)
      expect(measure).not.toHaveBeenCalled()
      // The whole reckoning measures the stretches that are no further off than the nearest so far: none of the 63 that begin more than 200 px to the right of the box.
      expect(lineGap(FAR, 101, box(100, 100))).toBeCloseTo(200)
      expect(measure).toHaveBeenCalledTimes(37)
    } finally {
      measure.mockRestore()
    }
  })

  it('measures the stretches that reach the box, and they alone', () => {
    const measure = vi.spyOn(gapReckoning, 'ofStretch')
    try {
      // The same line 20 px under the box, asked within 25 px: the stretches under the box and those within 25 px either side of it.
      const close = FAR.map((at, i) => (i % 2 === 1 ? at - 180 : at))
      expect(gapWithin(close, 101, box(100, 100), 25)).toBeCloseTo(20)
      expect(measure).toHaveBeenCalledTimes(12)
    } finally {
      measure.mockRestore()
    }
  })
})
