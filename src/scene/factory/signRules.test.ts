import { describe, expect, it, vi } from 'vitest'
import { loadedWith } from '../../testing/imports'
import type { Box } from './plateLayout'
import { blockLayout, CARRIES_ALONG, END_KEPT, keptRoom, leftSmaller, lineScale, namesSettled, ONLY_ALONG, placeBlock as blockOrNone, placeSign as ringOrNone, scaledLayout, SIGN_SMALL, signAcross, signBox, signForm, signPx, START_KEPT } from './signRules'
import type { SeenLine, SignAsk, SignGround } from './signRules'
import { gapReckoning, lineGap, overlaps, tagBox } from './tagRules'

/**
 * Where the sign of a connector stands, on lines given in pixels of the stage. A ring of 22 px has a box of
 * 26; with nothing at the line's ends 5 px of its start and 12 px of its end are kept.
 */

/** What the place of a kind's block is asked with. */
type BlockAsk = Parameters<typeof blockOrNone>[0]

/** The place of a sign that is drawn: what the tests of WHERE a sign stands ask for. */
function drawn<Place>(place: Place | null): Place {
  if (place === null) throw new Error('the sign is not drawn')
  return place
}
const placeSign = (...asked: Parameters<typeof ringOrNone>) => drawn(ringOrNone(...asked))
const placeBlock = (...asked: Parameters<typeof blockOrNone>) => drawn(blockOrNone(...asked))

const NOTHING: SignGround = { shapes: [], taken: [], names: [], signs: [], discs: [], lines: [], texts: [] }
/** A block whose word no tag says in the drawing in hand, on a lane no other block stands on. */
const UNSAID = { word: null, says: 'request', drawn: [] } as const

function seen(...points: Array<[number, number]>): SeenLine {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const box = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  return { line: points.flat(), points: points.length, box }
}

function ask(line: SeenLine, over: Partial<SignAsk> = {}): SignAsk {
  return { own: line, size: 22, startRoom: START_KEPT, endRoom: END_KEPT, text: null, last: null, left: [], ...over }
}

const ground = (over: Partial<SignGround>): SignGround => ({ ...NOTHING, ...over })
const middle = (box: Box): { x: number; y: number } => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

/** A level line of 300 px that leaves its shape at (100, 100). */
const LEVEL = seen([100, 100], [400, 100])

describe('how large a sign is', () => {
  it.each([
    [414, 22],
    [614, 22],
    [720, 26],
    [974, 30],
    [1080, 30],
  ])('on a stage %i px tall it is %i px across', (height, size) => {
    expect(signPx(height)).toBe(size)
  })

  it('is a whole even number of pixels at every height between', () => {
    for (let height = 300; height <= 1400; height += 7) expect(signPx(height) % 2, String(height)).toBe(0)
  })

  it('at 100 per cent and nearer it is that size, its most; zoomed out it shrinks with the shapes', () => {
    expect([1, 1.6, 16].map(lineScale)).toEqual([1, 1, 1])
    expect([0.45, 0.25, 0.15, 0].map(lineScale)).toEqual([0.45, 0.25, 0.15, 0])
    expect([1, 2, 0.5, 0.45, 0.25, 0.2].map((unit) => signAcross(22, unit))).toEqual([22, 22, 11, 10, 6, 4])
  })

  it('against a shape it is, down to 20 per cent, what it is at 100 per cent, to the pixel it is rounded to', () => {
    for (const most of [22, 26, 30]) for (let unit = 0.2; unit <= 1; unit += 0.01) expect(Math.abs(signAcross(most, unit) / unit - most) * unit, `${most} at ${unit}`).toBeLessThanOrEqual(0.5)
  })

  it('never goes: however far out the drawing is seen it is 4 px across, and is not left smaller than that', () => {
    for (const most of [22, 26, 30]) expect([0.13, 0.1, 0.02, 0].map((unit) => signAcross(most, unit)), String(most)).toEqual([4, 4, 4, 4])
    expect([5, 4].map(leftSmaller)).toEqual([4, 4])
  })

  it.each([
    [22, 'drawing'],
    [7, 'drawing'],
    [6, 'dot'],
    [4, 'dot'],
  ] as const)('%i px across it is drawn as %s', (across, form) => {
    expect(signForm(across)).toBe(form)
  })

  it('is left smaller at 14 px at every usual size, and smaller than itself where it is asked smaller', () => {
    for (let height = 300; height <= 1400; height += 7) expect(leftSmaller(signPx(height)), String(height)).toBe(SIGN_SMALL)
    expect([14, 11, 10, 6].map(leftSmaller)).toEqual([9, 7, 6, 4])
  })

  it('a block drawn smaller keeps its form: its words and its tile shrink together', () => {
    const painted = blockLayout(22, 42)
    expect(scaledLayout(painted, 1)).toEqual(painted)
    expect(scaledLayout(painted, 0.5)).toEqual({ width: 25, height: 20, tile: { x: 7, y: 8, width: 11, height: 11 }, words: { x: 0, y: 0, width: 25, height: 7 } })
    expect(scaledLayout(blockLayout(22, null), 0.5).words).toBeNull()
  })

  it('its box is the ring and two pixels of paper all round', () => {
    expect(signBox(22)).toBe(26)
  })
})

describe('what is kept of a line’s two ends', () => {
  it('5 px of the start and 12 px of the end where nothing stands there', () => {
    expect(keptRoom(START_KEPT, [])).toBe(5)
    expect(keptRoom(END_KEPT, [])).toBe(12)
  })

  it('2 px more than what stands at that end where that is further: a head, an end mark, the end of a tie', () => {
    expect(keptRoom(END_KEPT, [6])).toBe(12)
    expect(keptRoom(END_KEPT, [16])).toBe(18)
    expect(keptRoom(START_KEPT, [6, 17, 11])).toBe(19)
  })
})

/** A lane between two walls of print: no side of a line in it is free. */
const WALLS: Box[] = [
  { x: 90, y: 0, width: 400, height: 86 },
  { x: 90, y: 114, width: 400, height: 86 },
]

describe('a sign stands on its own line, where the line leaves its shape', () => {
  it('the first place: its box begins where the start’s kept room ends, its middle 18 px along', () => {
    const place = placeSign(ask(LEVEL), NOTHING)
    expect(place).toMatchObject({ stands: 'line', along: 18, crossed: 0, at: { x: 118, y: 100 } })
    expect(place.box).toEqual({ x: 105, y: 87, width: 26, height: 26 })
  })

  it('a head at the start: the box begins 2 px past it', () => {
    const place = placeSign(ask(LEVEL, { startRoom: keptRoom(START_KEPT, [12]) }), NOTHING)
    expect(place.box.x).toBe(114)
  })

  it('a picture of a shape in the way: the next place that lies on none, half a ring and 3 px further each time', () => {
    const place = placeSign(ask(LEVEL), ground({ shapes: [{ x: 60, y: 60, width: 80, height: 80 }] }))
    expect(place).toMatchObject({ stands: 'line', along: 18 + 3 * 14 })
    expect(place.box.x).toBeGreaterThanOrEqual(140)
  })

  it('a text of the run, the words and the disc of a sign of waiting work, another connector’s sign: off each', () => {
    const text = placeSign(ask(LEVEL), ground({ taken: [{ x: 110, y: 90, width: 30, height: 12 }] }))
    expect(text.box.x).toBeGreaterThanOrEqual(140)
    const disc = placeSign(ask(LEVEL), ground({ discs: [{ x: 118, y: 100, reach: 12 }] }))
    expect(disc).toMatchObject({ stands: 'line', along: 46 })
    const earlier = placeSign(ask(LEVEL), NOTHING)
    const later = placeSign(ask(LEVEL), ground({ signs: [earlier.box] }))
    expect(later.box.x).toBeGreaterThanOrEqual(earlier.box.x + earlier.box.width)
  })

  it('another connector’s line that crosses: the sign stands where that line does not pass through its box', () => {
    const crossing = seen([118, 0], [118, 300])
    const place = placeSign(ask(LEVEL), ground({ lines: [crossing] }))
    expect(place).toMatchObject({ stands: 'line', along: 32, crossed: 0 })
  })

  it('two lines that leave one dot share their first stretch: each sign stands after the place where they part, on its own line alone', () => {
    const down = seen([100, 100], [200, 100], [200, 300])
    const up = seen([100, 100], [200, 100], [200, -100])
    const onDown = placeSign(ask(down), ground({ lines: [up] }))
    const onUp = placeSign(ask(up), ground({ lines: [down], signs: [onDown.box] }))
    expect(onDown).toMatchObject({ stands: 'line', crossed: 0, at: { x: 200, y: 116 } })
    expect(onUp).toMatchObject({ stands: 'line', crossed: 0, at: { x: 200, y: 84 } })
    // Past the corner where they part, 100 px along: and neither lies on the other.
    expect(onDown.along).toBeGreaterThan(100)
    expect(onUp.along).toBeGreaterThan(100)
    expect(onDown.box.y).toBeGreaterThanOrEqual(onUp.box.y + onUp.box.height)
  })

  it('two ways out by one long stem (the look’s fork): each icon stands on its own way after the parting, whichever is placed first', () => {
    // The stem is half of each line: no place in the lines' first two fifths is either line's alone.
    const down = seen([100, 100], [300, 100], [300, 300])
    const up = seen([100, 100], [300, 100], [300, -100])
    for (const [first, second] of [
      [down, up],
      [up, down],
    ]) {
      const one = placeSign(ask(first), ground({ lines: [second] }))
      const other = placeSign(ask(second), ground({ lines: [first], signs: [one.box] }))
      for (const [place, line] of [
        [one, first],
        [other, second],
      ] as const) {
        expect(place).toMatchObject({ stands: 'line', crossed: 0 })
        expect(place.at.x).toBe(300)
        // On the way down below the stem, on the way up above it.
        expect(Math.sign(place.at.y - 100)).toBe(line === down ? 1 : -1)
      }
    }
  })

  it('is tried along the whole line, the nearest place to its shape first, and never in the room kept at its end', () => {
    // 100 px: what is printed over its first 46 px leaves the place 60 px along free.
    const hundred = seen([100, 100], [200, 100])
    const taken = [{ x: 100, y: 80, width: 46, height: 40 }]
    expect(placeSign(ask(hundred), ground({ taken }))).toMatchObject({ stands: 'line', along: 60, crossed: 0 })
    // Names all along its first two fifths, as on the drawing the app opens with: past them, on no letter.
    const names = [{ x: 100, y: 88, width: 130, height: 24 }]
    const past = placeSign(ask(LEVEL), ground({ taken: names }))
    expect(past).toMatchObject({ stands: 'line', crossed: 0 })
    expect(past.box.x).toBeGreaterThanOrEqual(230)
    // 60 px with a tie's end of 28 px at its end: the first place would reach into the 30 px kept there.
    const sixty = seen([100, 100], [160, 100])
    expect(placeSign(ask(sixty), NOTHING).stands).toBe('line')
    expect(placeSign(ask(sixty, { endRoom: keptRoom(END_KEPT, [28]) }), NOTHING).stands).toBe('beside')
  })
})

describe('a sign stands beside its line where the line cannot carry it', () => {
  it('a line shorter than two rings and 8 px: beside its middle, the ring’s edge 4 px off the line', () => {
    const short = seen([100, 100], [143, 100])
    const place = placeSign(ask(short), NOTHING)
    expect(place).toMatchObject({ stands: 'beside', along: 21.5, crossed: 0, at: { x: 121.5, y: 100 } })
    // Above a level line: the box's lower edge 2 px over the line, and the ring 2 px inside its box.
    expect(place.box).toEqual({ x: 108.5, y: 72, width: 26, height: 26 })
  })

  it('a short line between two shapes 30 px apart: the sign stands right beside it, between them, on neither picture', () => {
    const short = seen([100, 100], [130, 100])
    const shapes = [
      { x: 40, y: 80, width: 60, height: 40 },
      { x: 130, y: 80, width: 40, height: 40 },
    ]
    const place = placeSign(ask(short), ground({ shapes }))
    expect(place).toMatchObject({ stands: 'beside', crossed: 0 })
    expect(place.box).toEqual({ x: 102, y: 72, width: 26, height: 26 })
  })

  it('a line of 52 px carries its sign', () => {
    expect(placeSign(ask(seen([100, 100], [152, 100])), NOTHING).stands).toBe('line')
    expect(placeSign(ask(seen([100, 100], [151, 100])), NOTHING).stands).toBe('beside')
  })

  it('where the side that comes first is taken, the same place on the line’s other side', () => {
    const short = seen([100, 100], [143, 100])
    const above = placeSign(ask(short), NOTHING)
    const below = placeSign(ask(short), ground({ lines: [seen([90, 85], [150, 85])] }))
    expect(below.stands).toBe('beside')
    expect(middle(below.box).y - 100).toBe(100 - middle(above.box).y)
    expect(below.crossed).toBe(0)
  })

  it('nothing free on the line or beside it: on its line again, where the fewest other lines run under it', () => {
    const lines = [seen([0, 105], [500, 105]), seen([118, 0], [118, 300])]
    const place = placeSign(ask(LEVEL), ground({ lines, taken: WALLS }))
    expect(place).toMatchObject({ stands: 'line', along: 32, crossed: 1 })
  })

  it('nothing free: where the fewest letters lie under it, before a place with fewer lines', () => {
    // A name across the line's first 60 px and another connector's line all along it: past the name, on the other line.
    const lines = [seen([0, 105], [500, 105])]
    const name = { x: 100, y: 92, width: 60, height: 16 }
    const place = placeSign(ask(LEVEL), ground({ lines, taken: [...WALLS, name] }))
    expect(place).toMatchObject({ stands: 'line', crossed: 1 })
    expect(place.box.x).toBeGreaterThanOrEqual(160)
  })

  it('nothing free: a zone’s title is a word as a shape’s name is: the fewest letters decide between them', () => {
    // A short line with a zone's title over it and a shape's name under it, at both sizes.
    const short = seen([100, 100], [126, 100])
    const title = { x: 80, y: 70, width: 80, height: 28 }
    const name = { x: 80, y: 102, width: 80, height: 28 }
    expect(middle(placeSign(ask(short), ground({ taken: [{ ...title, y: 60 }, name] })).box).y).toBeLessThan(100)
    expect(middle(placeSign(ask(short), ground({ taken: [title, { ...name, y: 116 }] })).box).y).toBeGreaterThan(100)
  })

  it('nothing free: on its own line where the line can carry it, before a place beside it in the middle of another shape’s picture (the ticket in Observe in 3D)', () => {
    // Another connector's line and a hairline of print all along the line; a shape's picture on both of its sides.
    const lines = [seen([0, 101], [500, 101])]
    const print = { x: 90, y: 99, width: 400, height: 2 }
    const shapes = [
      { x: 90, y: 60, width: 400, height: 38 },
      { x: 90, y: 102, width: 400, height: 60 },
    ]
    const place = placeSign(ask(LEVEL), ground({ lines, taken: [print], shapes }))
    expect(place).toMatchObject({ stands: 'line', at: { y: 100 } })
  })

  it('nothing free: a picture it would lie on by more than half weighs as a word: under the edge of a name rather than in the middle of a shape', () => {
    const short = seen([100, 100], [130, 100])
    // Over the line the picture of a shape; under it, 18 px off, a name.
    const shapes = [{ x: 60, y: 40, width: 120, height: 59 }]
    const name = { x: 60, y: 118, width: 120, height: 30 }
    const place = placeSign(ask(short), ground({ shapes, taken: [name] }))
    expect(place.stands).toBe('beside')
    expect(middle(place.box).y).toBeGreaterThan(100)
  })

  it('nothing free: it is not left smaller where the smaller ring would lie more than half under a name (the tick at "Batch" in the first picture the app shows)', () => {
    const short = seen([100, 100], [130, 100])
    // A name right over the line: 46 per cent of a box of 26 lies under it, 67 per cent of a box of 18. Under the line another sign.
    const name = { x: 60, y: 86, width: 120, height: 14 }
    const place = placeSign(ask(short), ground({ taken: [name], signs: [{ x: 60, y: 101, width: 120, height: 60 }] }))
    expect(place).toMatchObject({ stands: 'beside', size: 22 })
    expect(middle(place.box).y).toBeLessThan(100)
  })

  it('a line that can carry none, a word over its middle on both sides: beside the end where it leaves its shape, then beside its other end, never on its own arrowhead', () => {
    const short = seen([100, 100], [130, 100])
    // Print from 14 px along the line on, on both of its sides.
    const print = { x: 114, y: 40, width: 80, height: 120 }
    const atStart = placeSign(ask(short), ground({ taken: [print] }))
    expect(atStart).toMatchObject({ stands: 'beside', along: 0, size: 22, at: { x: 100, y: 100 } })
    expect(atStart.box).toEqual({ x: 87, y: 72, width: 26, height: 26 })
    // The same print over the line's first 16 px instead: beside its end, on the side where its own head does not reach.
    const head = { x: 118, y: 90, width: 12, height: 11 }
    const atEnd = placeSign(ask({ ...short, heads: [head] }), ground({ taken: [{ ...print, x: 36 }] }))
    expect(atEnd).toMatchObject({ stands: 'beside', along: 30, size: 22 })
    expect(atEnd.box.y).toBe(102)
  })

  it('three lines in one lane, as many lines under every place: the signs stand one after the other along it', () => {
    // Every place of each has the two others' lines under it.
    const lane = [seen([100, 100], [400, 100]), seen([100, 101], [400, 101]), seen([100, 99], [400, 99])]
    const kept: Box[] = []
    for (const own of lane) {
      const place = placeSign(ask(own), ground({ lines: lane, taken: WALLS, signs: kept }))
      expect(place).toMatchObject({ stands: 'line', crossed: 2 })
      kept.push(place.box)
    }
    expect(kept.map((box) => box.x)).toEqual([105, 133, 161])
  })

  it('no sign is laid on another: a place with more lines under it comes before a place on a sign', () => {
    // A third line runs beside the first 50 px of the lane: past it a place has one line under it, not two.
    const lane = [seen([100, 100], [400, 100]), seen([100, 101], [400, 101]), seen([100, 99], [150, 99])]
    const first = placeSign(ask(lane[0]), ground({ lines: lane, taken: WALLS }))
    expect(first).toMatchObject({ stands: 'line', along: 74, crossed: 1 })
    // Signs on every place past the third line but the first one's: the second stands where two lines run under it, on no sign.
    const crowd: Box[] = [first.box, { x: first.box.x + first.box.width, y: 80, width: 300, height: 40 }]
    const second = placeSign(ask(lane[1]), ground({ lines: lane, taken: WALLS, signs: crowd }))
    expect(second).toMatchObject({ stands: 'line', along: 18, crossed: 2 })
    expect(second.box.x + second.box.width).toBeLessThanOrEqual(first.box.x)
  })

  it('a short line with no side free at either size: beside it on the side that lies on no other sign', () => {
    const short = seen([100, 100], [130, 100])
    // Above the line stands another connector's sign; below it the picture of a shape: left smaller, on the least of the picture.
    const place = placeSign(ask(short), ground({ shapes: [{ x: 0, y: 108, width: 500, height: 40 }], signs: [{ x: 90, y: 60, width: 60, height: 30 }] }))
    expect(place).toMatchObject({ stands: 'beside', crossed: 0, size: SIGN_SMALL })
    expect(place.box).toEqual({ x: 106, y: 102, width: 18, height: 18 })
  })

  it('a short line with another sign above it and another connector’s line under it wears no ring: under that line it would be that line’s, and it is not laid on the other sign instead', () => {
    const short = seen([100, 100], [130, 100])
    expect(ringOrNone(ask(short), ground({ lines: [seen([0, 115], [500, 115])], signs: [{ x: 90, y: 60, width: 60, height: 30 }] }))).toBeNull()
  })

  it('every place where the line leaves its shape and both sides lie on other signs: further along the line, on none', () => {
    // Signs crowd the first 140 px of the line, on it and on both of its sides.
    const signs: Box[] = [{ x: 100, y: 60, width: 140, height: 80 }]
    const place = placeSign(ask(LEVEL), ground({ signs }))
    expect(place).toMatchObject({ stands: 'line', crossed: 0 })
    expect(place.along).toBeGreaterThan(120)
    expect(place.box.x).toBeGreaterThanOrEqual(240)
    expect(place.box.x).toBeLessThan(240 + 14)
  })

  it('a short line with nothing free: left smaller, where the fewest letters are under it; a sign is never left out', () => {
    const short = seen([100, 100], [143, 100])
    const place = placeSign(ask(short), ground({ taken: [{ x: 0, y: 0, width: 400, height: 400 }] }))
    expect(place).toMatchObject({ stands: 'line', size: SIGN_SMALL })
    expect(place.box.width).toBe(18)
  })

  it('never a line’s height from its line: with a shape’s picture on both sides it is left smaller on the side that comes first, its edge 4 px off', () => {
    // As a short line is seen in 3D: the picture of the shape it leaves lies on both of its sides.
    const short = seen([100, 100], [124, 100])
    const place = placeSign(ask(short), ground({ shapes: [{ x: 60, y: 40, width: 120, height: 120 }] }))
    expect(place).toMatchObject({ stands: 'beside', at: { x: 112, y: 100 }, size: SIGN_SMALL })
    expect(place.box).toEqual({ x: 103, y: 80, width: 18, height: 18 })
  })

  it('a longer line with a picture on both sides of its start stands on its line past the picture, never further out', () => {
    const place = placeSign(ask(LEVEL), ground({ shapes: [{ x: 60, y: 40, width: 170, height: 120 }] }))
    expect(place).toMatchObject({ stands: 'line', along: 144, crossed: 0 })
  })
})

describe('beside its line a sign stands on its own branch’s side', () => {
  /** A stem of 40 px that two ways share and part from by 10 px: too short to carry a sign, and neither way runs through the place beside the stem. */
  const down = seen([100, 100], [140, 100], [140, 110])
  const up = seen([100, 100], [140, 100], [140, 90])

  it('below a way that goes down, above a way that goes up, whichever is placed first: never the first side that is free', () => {
    for (const [first, second] of [
      [down, up],
      [up, down],
    ]) {
      const one = placeSign(ask(first), ground({ lines: [second] }))
      const other = placeSign(ask(second), ground({ lines: [first], signs: [one.box] }))
      for (const [place, line] of [
        [one, first],
        [other, second],
      ] as const) {
        expect(place.stands).toBe('beside')
        expect(Math.sign(middle(place.box).y - 100)).toBe(line === down ? 1 : -1)
      }
    }
  })

  it('a way that runs straight on stands away from the way that leaves it', () => {
    const straight = seen([100, 100], [140, 100])
    expect(middle(placeSign(ask(straight), ground({ lines: [seen([100, 100], [120, 100], [120, 60])] })).box).y).toBeGreaterThan(100)
    expect(middle(placeSign(ask(straight), ground({ lines: [seen([100, 100], [120, 100], [120, 140])] })).box).y).toBeLessThan(100)
  })

  it('its own side taken: it stays on that side, under what is there, and never crosses to the other branch’s', () => {
    const print = [{ x: 90, y: 88, width: 60, height: 54 }]
    const place = placeSign(ask(down), ground({ lines: [up], taken: print }))
    expect(place.stands).toBe('beside')
    expect(middle(place.box).y).toBeGreaterThan(100)
  })

  it('a line that no other shares has either side: the first that is free', () => {
    const short = seen([100, 100], [143, 100])
    expect(middle(placeSign(ask(short), NOTHING).box).y).toBeLessThan(100)
    expect(middle(placeSign(ask(short), ground({ taken: [{ x: 100, y: 60, width: 40, height: 30 }] })).box).y).toBeGreaterThan(100)
  })
})

describe('a sign that has no free place at its usual size is left smaller', () => {
  /** Two shapes 26 px apart, as the drawing the app opens with has them at 1280 x 720, and their names under them. */
  const gap = seen([100, 100], [126, 100])
  const crowd = {
    shapes: [
      { x: 60, y: 80, width: 40, height: 40 },
      { x: 126, y: 80, width: 40, height: 40 },
    ],
    taken: [
      { x: 50, y: 124, width: 60, height: 12 },
      { x: 116, y: 124, width: 60, height: 12 },
    ],
  }

  it('a ring of 22 px has no room between them once a word stands over the gap: it stands there 14 px across, on no letter and no picture', () => {
    // A line of the run printed over the gap: the box of 26 beside the line reaches into it, the box of 18 does not.
    const print = { x: 90, y: 60, width: 50, height: 16 }
    const place = placeSign(ask(gap), ground({ ...crowd, taken: [...crowd.taken, print] }))
    expect(place).toMatchObject({ stands: 'beside', size: SIGN_SMALL, crossed: 0 })
    expect(place.box).toEqual({ x: 104, y: 80, width: 18, height: 18 })
  })

  it('with room for its usual size it keeps it', () => {
    expect(placeSign(ask(gap), ground(crowd))).toMatchObject({ stands: 'beside', size: 22 })
    expect(placeSign(ask(LEVEL), NOTHING).size).toBe(22)
  })

  it('a line too short to carry 22 px carries 14: on its line, where its side is taken', () => {
    // 40 px of line with print on both of its sides.
    const forty = seen([100, 100], [140, 100])
    const sides = [
      { x: 90, y: 60, width: 70, height: 30 },
      { x: 90, y: 110, width: 70, height: 30 },
    ]
    const place = placeSign(ask(forty), ground({ taken: sides }))
    expect(place).toMatchObject({ stands: 'line', size: SIGN_SMALL, along: 14 })
    expect(place.box).toEqual({ x: 105, y: 91, width: 18, height: 18 })
  })

  it('where nothing is free at either size it is left smaller only where that saves a letter, a picture or a line', () => {
    // Print all over: the smaller box has less of it under it.
    const everywhere = [{ x: 0, y: 0, width: 600, height: 300 }]
    expect(placeSign(ask(LEVEL), ground({ taken: everywhere })).size).toBe(SIGN_SMALL)
    // Zoomed out it is asked smaller, and left smaller than that.
    expect(placeSign(ask(LEVEL, { size: 10 }), ground({ taken: everywhere })).size).toBe(leftSmaller(10))
    // At its least it is placed all the same, a dot of 4 px: with print all over, and with nothing in its way.
    expect(placeSign(ask(LEVEL, { size: 4 }), ground({ taken: everywhere })).size).toBe(4)
    expect(placeSign(ask(LEVEL, { size: 4 }), ground({}))).toMatchObject({ stands: 'line', size: 4, box: { width: 8, height: 8 } })
    // Another line under every place, and no word: nothing is saved, and it keeps its size.
    expect(placeSign(ask(LEVEL), ground({ lines: [seen([0, 101], [500, 101])], taken: WALLS })).size).toBe(22)
  })

  it('the tile of a kind of work likewise: alone and 14 px across where its usual size lies on a word at every place', () => {
    const only: BlockAsk = { own: LEVEL, share: ONLY_ALONG, width: 48, height: 40, tile: 26, text: null, last: null, left: [], ownTags: null, ...UNSAID }
    // Bands of print 20 px from the line on both sides: a tile of 22 on its paper reaches into them, one of 14 does not.
    const bands = [
      { x: 0, y: 60, width: 600, height: 20 },
      { x: 0, y: 120, width: 600, height: 20 },
    ]
    // Its word is a tag, above the line a third of the way along: the tile stands beside it.
    const place = placeBlock({ ...only, word: { x: 180, y: 82, width: 40, height: 14 } }, ground({ taken: bands }))
    expect(place).toMatchObject({ alone: true, size: SIGN_SMALL, crossed: 0 })
    expect(place.box).toMatchObject({ width: 18, height: 18 })
    expect(place.box.y).toBe(106)
  })
})

describe('every arrowhead is kept clear', () => {
  it('a sign stands on no head of another connector’s line', () => {
    // Another line ends beside this one's first place: its head reaches where the line itself does not.
    const other: SeenLine = { ...seen([118, 60], [118, 84]), heads: [{ x: 112, y: 80, width: 12, height: 12 }] }
    const place = placeSign(ask(LEVEL), ground({ lines: [other] }))
    expect(place).toMatchObject({ stands: 'line', crossed: 0 })
    expect(place.box.x).toBeGreaterThanOrEqual(124)
    // Its own line's heads are kept by the room at its ends, and are not asked of again.
    const own: SeenLine = { ...LEVEL, heads: [{ x: 100, y: 94, width: 30, height: 12 }] }
    expect(placeSign(ask(own), ground({ lines: [own] })).along).toBe(18)
  })
})

describe('beside a line is the tags’ one rule, without its places further out', () => {
  const level = seen([100, 100], [400, 100])
  const at = { x: 250, y: 100 }
  const onBothSides: Box[] = [{ x: 200, y: 70, width: 100, height: 60 }]

  it('a tag whose two places beside the line lie on a shape stands a line’s height further out', () => {
    const box = tagBox(level.line, level.points, at, { x: 1, y: 0 }, 26, 26, onBothSides, 2)
    expect(100 - (box.y + box.height)).toBeGreaterThan(26)
  })

  it('a sign does not: it is handed the place right beside the line', () => {
    const box = tagBox(level.line, level.points, at, { x: 1, y: 0 }, 26, 26, onBothSides, 2, false)
    expect(box).toEqual({ x: 237, y: 72, width: 26, height: 26 })
  })
})

describe('the tags of the drawing are words a sign keeps off', () => {
  /** Where a connector's tags stand with no sign about: above the line, a third of the way along. */
  const TAG: Box = { x: 180, y: 78, width: 40, height: 14 }

  it('a ring stands on its line clear of its own connector’s tags, and of another’s', () => {
    // The tags reach down to 8 px over the line: the places under them are theirs.
    const place = placeSign(ask(LEVEL), ground({ taken: [{ x: 100, y: 78, width: 60, height: 14 }] }))
    expect(place).toMatchObject({ stands: 'line', crossed: 0 })
    expect(place.box.x).toBeGreaterThanOrEqual(160)
  })

  it('a block keeps off the tags as off every word: it stands on the line’s other side', () => {
    const only = { own: LEVEL, share: ONLY_ALONG, width: 48, height: 40, tile: 26, text: null, last: null, left: [], ownTags: null, ...UNSAID }
    expect(placeBlock(only, ground({ taken: [TAG] })).box).toEqual({ x: 176, y: 106, width: 48, height: 40 })
  })

  it('where its blocks print every word of its connector’s tags the tags are not drawn: the block stands where they stood', () => {
    const only = { own: LEVEL, share: ONLY_ALONG, width: 48, height: 40, tile: 26, text: null, last: null, left: [], ownTags: TAG, ...UNSAID }
    expect(placeBlock(only, ground({ taken: [TAG] }))).toMatchObject({ alone: false, box: { x: 176, y: 54, width: 48, height: 40 } })
  })
})

describe('the connector’s own text', () => {
  /** A line of 100 px whose every place lies on a text that stands on its middle. */
  const hundred = seen([100, 100], [200, 100])
  const word = (letters: number): { box: Box } => ({ box: { x: 110, y: 100 - letters * 0.7, width: 80, height: letters * 1.4 } })

  it('the sign first looks for a place clear of it', () => {
    const narrow = { box: { x: 140, y: 95, width: 20, height: 10 } }
    const place = placeSign(ask(hundred, { text: narrow }), NOTHING)
    expect(place).toMatchObject({ stands: 'line', along: 18 })
    expect(place.box.x + place.box.width).toBeLessThanOrEqual(140)
  })

  it.each([7, 9, 12])('a word drawn %i px tall is never stood on, whatever it says (the look’s "passed" that read "ed"): the sign stands beside the line, 2 px clear of the word', (letters) => {
    const text = word(letters)
    const place = placeSign(ask(hundred, { text }), NOTHING)
    expect(place.stands).toBe('beside')
    expect(place.box.y + place.box.height).toBeCloseTo(text.box.y - 2, 6)
  })

  it('a word on a longer line: the sign stands on the line before the word, or past it, never on it', () => {
    const text = { box: { x: 105, y: 94, width: 120, height: 12 } }
    const place = placeSign(ask(LEVEL, { text }), NOTHING)
    expect(place).toMatchObject({ stands: 'line', crossed: 0 })
    expect(place.box.x).toBeGreaterThanOrEqual(225)
  })
})

describe('a sign keeps its place while it is free', () => {
  const print: Box = { x: 100, y: 90, width: 40, height: 12 }

  it('a place that has become free again before it is not taken back: the sign stays where it stands', () => {
    const aside = placeSign(ask(LEVEL), ground({ taken: [print] }))
    expect(aside.along).toBeGreaterThan(18)
    // What a run printed there is gone: the first place is free again, and the sign does not hop back.
    expect(placeSign(ask(LEVEL, { last: aside }), NOTHING)).toBe(aside)
  })

  it('it looks for another place only when its own is taken, from the first place on', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const aside = placeSign(ask(LEVEL, { last: first }), ground({ taken: [print] }))
    expect(aside).not.toBe(first)
    expect(aside.box.x).toBeGreaterThanOrEqual(print.x + print.width)
    expect(placeSign(ask(LEVEL, { last: aside }), ground({ taken: [print] }))).toBe(aside)
  })

  it('a tie that comes to the line’s start takes its room: the sign steps past it once', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const tied = ask(LEVEL, { last: first, startRoom: keptRoom(START_KEPT, [16]) })
    const past = placeSign(tied, NOTHING)
    expect(past.box.x).toBe(118)
    expect(placeSign(ask(LEVEL, { last: past }), NOTHING)).toBe(past)
  })

  it('steps aside once at the most: where a run prints on its second place too it stays, and never goes back', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const second = placeSign(ask(LEVEL, { last: first }), ground({ taken: [print] }))
    expect(second.box.x).not.toBe(first.box.x)
    // What a run printed on the first place is gone and it now prints on the second: the sign stays under it.
    const there: Box = { x: second.box.x, y: 90, width: 20, height: 12 }
    expect(placeSign(ask(LEVEL, { last: second, left: [first.box] }), ground({ taken: [there] }))).toBe(second)
    // Drawing after drawing, whatever is printed: a place taken three times in a row is left once.
    const places = [first]
    const left: Box[] = []
    for (let drawing = 0; drawing < 3; drawing++) {
      const last = places[places.length - 1]
      const next = placeSign(ask(LEVEL, { last, left }), ground({ taken: [{ ...last.box }] }))
      if (next !== last) left.push(last.box)
      places.push(next)
    }
    expect(places.map((place) => place.along)).toEqual([18, 46, 46, 46])
  })

  it('its place taken before it has stepped aside, and no other free: it stays where it stands', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const wide: Box = { x: 0, y: 0, width: 600, height: 300 }
    expect(placeSign(ask(LEVEL, { last: first }), ground({ taken: [wide] }))).toBe(first)
  })

  it('another sign that comes to stand on its place moves a sign that has stepped aside: no two icons on each other', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const second = placeSign(ask(LEVEL, { last: first }), ground({ taken: [print] }))
    const steppedAside = ask(LEVEL, { last: second, left: [first.box] })
    // What a run prints on its second place leaves it there…
    expect(placeSign(steppedAside, ground({ taken: [{ ...second.box }] }))).toBe(second)
    // …another connector's sign on that place does not: it moves on, and not back to the place it left.
    const other: Box = { ...second.box }
    const third = placeSign(steppedAside, ground({ signs: [other] }))
    expect(third).not.toBe(second)
    expect(third.box.x >= other.x + other.width || third.box.x + third.box.width <= other.x || third.box.y >= other.y + other.height || third.box.y + third.box.height <= other.y).toBe(true)
    expect(third.box.x).not.toBe(first.box.x)
  })

  it('the end of a tie is never covered: it too moves a sign that has stepped aside, and not back to a place it left', () => {
    const first = placeSign(ask(LEVEL), NOTHING)
    const second = placeSign(ask(LEVEL, { last: first }), ground({ taken: [print] }))
    // A tie comes to the line's start and reaches under the sign's second place.
    const tied = ask(LEVEL, { last: second, left: [first.box], startRoom: second.box.x - LEVEL.line[0] + 4 })
    const third = placeSign(tied, NOTHING)
    expect(third.box.x).toBeGreaterThan(second.box.x)
    expect(third.box.x - LEVEL.line[0]).toBeGreaterThanOrEqual(tied.startRoom)
  })

  it('the other signs’ places are kept off, its own of the last drawing is not counted: every sign rests where it stands', () => {
    const lower = seen([100, 126], [400, 126])
    const mine = placeSign(ask(LEVEL), NOTHING)
    const theirs = placeSign(ask(lower), ground({ signs: [mine.box] }))
    const standing = [mine.box, theirs.box]
    expect(placeSign(ask(LEVEL, { last: mine }), ground({ signs: standing }))).toBe(mine)
    expect(placeSign(ask(lower, { last: theirs }), ground({ signs: standing }))).toBe(theirs)
    // A sign that has to look for a place takes none on a sign that is placed after it in the drawing.
    const moved = placeSign(ask(LEVEL, { last: mine }), ground({ signs: standing, taken: [print] }))
    expect(moved.box.x).toBeGreaterThanOrEqual(print.x + print.width)
    expect(moved.box.x >= theirs.box.x + theirs.box.width || moved.box.y + moved.box.height <= theirs.box.y).toBe(true)
  })

  it('with nothing handed in it is placed anew from its first place', () => {
    expect(placeSign(ask(LEVEL), NOTHING).along).toBe(18)
  })
})

describe('the kind’s block: how large it is', () => {
  it('the tile on its 2 px of paper, and over it its words on a tag’s wash, 14 px tall and 4 px wider either side than the letters', () => {
    expect(blockLayout(22, 40)).toEqual({ width: 48, height: 40, tile: { x: 13, y: 16, width: 22, height: 22 }, words: { x: 0, y: 0, width: 48, height: 14 } })
  })

  it('under short words the block is as wide as the tile’s paper, the wash centred over it', () => {
    expect(blockLayout(22, 10)).toEqual({ width: 26, height: 40, tile: { x: 2, y: 16, width: 22, height: 22 }, words: { x: 4, y: 0, width: 18, height: 14 } })
  })

  it('letters an odd number of pixels wide stand on an even wash: the tile under its middle is on whole pixels', () => {
    const { width, tile } = blockLayout(22, 41)
    expect(width).toBe(50)
    expect(tile.x).toBe(14)
  })

  it('with no words it is the tile alone on its paper: the box of a sign', () => {
    expect(blockLayout(22, null)).toEqual({ width: 26, height: 26, tile: { x: 2, y: 2, width: 22, height: 22 }, words: null })
    expect(blockLayout(30, null).width).toBe(signBox(30))
  })
})

describe('the kind’s block stands beside its line', () => {
  /** The block of "request" at 22 px: 48 x 40, its tile alone 26. */
  function block(line: SeenLine, over: Partial<BlockAsk> = {}): BlockAsk {
    return { own: line, share: CARRIES_ALONG, width: 48, height: 40, tile: 26, text: null, last: null, left: [], ownTags: null, ...UNSAID, ...over }
  }
  const ABOVE = { x: 276, y: 54, width: 48, height: 40 }
  const BELOW = { x: 276, y: 106, width: 48, height: 40 }
  /** Something every 40 px along both sides of the level line, where the words of a block would stand: no room for words 48 px wide anywhere, room for a tile of 26 between two of them. */
  const NO_ROOM_FOR_WORDS = [50, 106].flatMap((y) => Array.from({ length: 9 }, (_, nth) => ({ x: 80 + nth * 40, y, width: 2, height: y === 50 ? 18 : 14 })))
  /** A line that runs level for 200 px and then turns down: two thirds of the way along is its bend. */
  const BENT = seen([100, 100], [300, 100], [300, 200])
  /** The tag that says a block's word where the tests of a tile that stands alone need one: above the level stretch, where the block is asked for. */
  const SAID = { x: 280, y: 78, width: 40, height: 14 }

  it('what a connector carries: two thirds of the way along, above a level line, its nearest edge 6 px off it', () => {
    const place = placeBlock(block(LEVEL), NOTHING)
    expect(place).toMatchObject({ stands: 'beside', alone: false, crossed: 0, along: 200, at: { x: 300, y: 100 } })
    expect(place.box).toEqual(ABOVE)
  })

  it('what alone it takes: a third of the way along, where its tag stood', () => {
    const place = placeBlock(block(LEVEL, { share: ONLY_ALONG }), NOTHING)
    expect(place.at).toEqual({ x: 200, y: 100 })
    expect(place.box).toEqual({ x: 176, y: 54, width: 48, height: 40 })
  })

  it('to the right of a line that runs upright', () => {
    const place = placeBlock(block(seen([100, 100], [100, 400])), NOTHING)
    expect(place.box).toEqual({ x: 106, y: 280, width: 48, height: 40 })
  })

  it.each([
    ['a picture of a shape', { shapes: [{ x: 290, y: 40, width: 60, height: 50 }] }],
    ['a text of the run', { taken: [{ x: 290, y: 60, width: 60, height: 12 }] }],
    ['another connector’s text', { texts: [{ x: 290, y: 60, width: 60, height: 12 }] }],
    ['another connector’s sign', { signs: [{ x: 300, y: 70, width: 26, height: 26 }] }],
    ['the disc of a sign of waiting work', { discs: [{ x: 300, y: 70, reach: 14 }] }],
    ['another connector’s line', { lines: [seen([310, 0], [310, 95])] }],
  ] as const)('%s on the side that comes first: the same block on the line’s other side', (_what, over) => {
    const place = placeBlock(block(LEVEL), ground(over))
    expect(place.box).toEqual(BELOW)
    expect(place).toMatchObject({ alone: false, crossed: 0 })
  })

  it('is free where its two parts are: its words may reach over a thing its tile stands clear of', () => {
    // A picture under the far end of the words, beside the tile: on neither part.
    const place = placeBlock(block(LEVEL), ground({ shapes: [{ x: 316, y: 72, width: 60, height: 40 }] }))
    expect(place.box).toEqual(ABOVE)
    expect(place.alone).toBe(false)
    // The same picture under the words themselves: the other side.
    expect(placeBlock(block(LEVEL), ground({ shapes: [{ x: 316, y: 60, width: 60, height: 40 }] })).box).toEqual(BELOW)
  })

  it('with room for the whole block nowhere its words keep off by their letters: the wash round them is paper and may touch a picture', () => {
    // 44 px between two pictures and a block 48 wide, its letters 40: it stands between them, beside the line's middle.
    const between = seen([100, 100], [144, 100])
    const shapes = [
      { x: 20, y: 60, width: 80, height: 80 },
      { x: 144, y: 60, width: 80, height: 80 },
    ]
    expect(placeBlock(block(between), ground({ shapes }))).toMatchObject({ alone: false, box: { x: 98, y: 54, width: 48, height: 40 } })
    // 38 px between them: the letters do not fit, and the tile stands alone, beside the tag that says its word.
    const nearer = seen([100, 100], [138, 100])
    expect(placeBlock(block(nearer, { word: { x: 104, y: 78, width: 30, height: 14 } }), ground({ shapes: [shapes[0], { ...shapes[1], x: 138 }] })).alone).toBe(true)
  })

  it('of another sign it keeps off as a whole: no tile stands under another tile’s words', () => {
    // Another connector's tile beside this one's place, where only the words would reach over it.
    const place = placeBlock(block(LEVEL), ground({ signs: [{ x: 316, y: 72, width: 26, height: 26 }] }))
    expect(place.box).toEqual(BELOW)
  })

  it('a short line between two shapes: the whole block beside the line’s middle, where it has room', () => {
    const between = seen([100, 100], [160, 100])
    const shapes = [
      { x: 20, y: 60, width: 80, height: 80 },
      { x: 160, y: 60, width: 80, height: 80 },
    ]
    const place = placeBlock(block(between), ground({ shapes }))
    expect(place).toMatchObject({ alone: false, along: 30, at: { x: 130, y: 100 }, crossed: 0 })
    expect(place.box).toEqual({ x: 106, y: 54, width: 48, height: 40 })
  })

  it('free at neither place it is asked for: the whole block at the nearest place along the line that has the room', () => {
    // Something on both sides where the words would reach to, at two thirds of the line and at its middle.
    const taken = [
      { x: 200, y: 50, width: 130, height: 18 },
      { x: 200, y: 106, width: 130, height: 14 },
    ]
    const place = placeBlock(block(LEVEL), ground({ taken }))
    // Five half tiles further along: at the nearer places, either way, the words still reach over it.
    expect(place).toMatchObject({ alone: false, crossed: 0, along: 265, at: { x: 365, y: 100 } })
    expect(place.box).toEqual({ x: 341, y: 54, width: 48, height: 40 })
  })

  it('the whole block free nowhere along the line: the tile alone, by the same rule, on the side its word’s tag does not stand on', () => {
    const taken = NO_ROOM_FOR_WORDS
    const place = placeBlock(block(LEVEL, { word: SAID }), ground({ taken }))
    expect(place).toMatchObject({ alone: true, stands: 'beside', crossed: 0 })
    // Under a level line: its word is a tag again, above the line.
    expect(place.box).toEqual({ x: 287, y: 106, width: 26, height: 26 })
    // With that side taken: above the line.
    const above = placeBlock(block(LEVEL, { word: SAID }), ground({ taken: [...taken, { x: 290, y: 110, width: 20, height: 10 }] }))
    expect(above.box).toEqual({ x: 287, y: 68, width: 26, height: 26 })
  })

  it('the tile free on neither side where it was asked for: a little further along the line, where it is free', () => {
    // The words find no room; a narrow picture stands across the tile's place on both sides of the line.
    const place = placeBlock(block(LEVEL, { word: SAID }), ground({ taken: NO_ROOM_FOR_WORDS, shapes: [{ x: 290, y: 70, width: 20, height: 60 }] }))
    expect(place).toMatchObject({ alone: true, crossed: 0, along: 226, at: { x: 326, y: 100 } })
    expect(place.box).toEqual({ x: 313, y: 68, width: 26, height: 26 })
  })

  it('with no place of its own at its usual size a tile stands alone and smaller, where nothing is in its way and its own line is the nearest', () => {
    // A picture all along above; another connector's line 36 px below: a tile of 22 there is nearer to that line than to its own, one of 14 is not.
    const place = placeBlock(block(LEVEL, { word: SAID }), ground({ shapes: [{ x: 100, y: 40, width: 300, height: 56 }], lines: [seen([100, 136], [400, 136])] }))
    expect(place).toMatchObject({ alone: true, crossed: 0, size: SIGN_SMALL })
    expect(place.box).toEqual({ x: 291, y: 106, width: 18, height: 18 })
  })

  it.each([
    ['26 px below, clear of a tile of 14 and nearer to it than its own line', 126],
    ['16 px below, through every tile there', 116],
  ])('a tile with a picture all along above and another connector’s line %s is not drawn: it is not put on the picture instead', (_where, y) => {
    expect(blockOrNone(block(LEVEL, { word: SAID }), ground({ shapes: [{ x: 100, y: 40, width: 300, height: 56 }], lines: [seen([100, y], [400, y])] }))).toBeNull()
  })

  it('a line too short for a second place, a name over its middle: the tile stands beside the end where the line leaves its shape, seen (the tile at "Lead agent" in the first picture the app shows)', () => {
    // 18 px of line, and print from 10 px along it on, on both of its sides: more than half of a tile at the place it is asked for.
    const short = seen([100, 100], [118, 100])
    const place = placeBlock(block(short, { word: { x: 90, y: 78, width: 20, height: 14 } }), ground({ taken: [{ x: 110, y: 40, width: 80, height: 120 }] }))
    expect(place).toMatchObject({ alone: true, along: 0, size: SIGN_SMALL })
    expect(place.box.x + place.box.width).toBeLessThanOrEqual(110)
  })

  it('never on another sign while a place a little further along the line lies on none', () => {
    // Other signs on both sides, at two thirds of the line and at its middle.
    const signs = [
      { x: 220, y: 60, width: 100, height: 40 },
      { x: 220, y: 100, width: 100, height: 40 },
    ]
    const place = placeBlock(block(LEVEL, { word: SAID }), ground({ signs, taken: NO_ROOM_FOR_WORDS }))
    expect(place.alone).toBe(true)
    for (const sign of signs) {
      const apart = place.box.x >= sign.x + sign.width || place.box.x + place.box.width <= sign.x || place.box.y >= sign.y + sign.height || place.box.y + place.box.height <= sign.y
      expect(apart).toBe(true)
    }
    // Three places further along the line, half a tile apart, where the nearer ones still touched a sign.
    expect(place.at.x).toBe(339)
  })

  it('where its line bends the block does not stand inside the bend, on its own line: at the nearest place along the line instead, before the line’s middle', () => {
    // Something above the bend, where the block would stand first; the same box below has the line's next stretch through it.
    const place = placeBlock(block(BENT), ground({ taken: [{ x: 290, y: 60, width: 60, height: 12 }] }))
    // Half a tile on, beside the upright stretch: the middle is one of the places, and 50 px away comes later.
    expect(place).toMatchObject({ alone: false, at: { x: 300, y: 113 } })
    expect(place.box).toEqual({ x: 306, y: 93, width: 48, height: 40 })
  })

  it('the line’s middle is one of its places, taken in the order of its distance from where the block was asked for', () => {
    // Words on both sides of a level line everywhere but round its middle: the block stands beside the middle.
    const taken = [
      { x: 100, y: 50, width: 120, height: 70 },
      { x: 280, y: 50, width: 120, height: 70 },
    ]
    const place = placeBlock(block(LEVEL), ground({ taken }))
    expect(place).toMatchObject({ alone: false, along: 150, at: { x: 250, y: 100 } })
    // With room at a nearer place it stands there, three half tiles back, and does not jump a sixth of the line to its middle.
    expect(placeBlock(block(LEVEL), ground({ taken: [{ x: 290, y: 60, width: 60, height: 12 }, { x: 290, y: 110, width: 60, height: 12 }] })).along).toBe(161)
  })

  it('nor does a tile that stands alone: at the bend it stands outside it, 6 px off the line', () => {
    // No room for the words anywhere: along the level stretch, and on either side of the upright one.
    const taken = [...NO_ROOM_FOR_WORDS, { x: 246, y: 100, width: 40, height: 120 }, { x: 314, y: 100, width: 40, height: 120 }]
    const place = placeBlock(block(BENT, { word: SAID }), ground({ taken }))
    expect(place).toMatchObject({ alone: true, stands: 'beside', crossed: 0, at: { x: 300, y: 100 } })
    expect(place.box).toEqual({ x: 287, y: 68, width: 26, height: 26 })
  })

  it('beside a bend a tile stands under the level stretch, clear of the upright one; under another connector’s line it is not drawn rather than laid on its own line', () => {
    // A picture all along above and one beside the upright stretch; another connector's line under the level stretch and inside the bend.
    const shapes = [
      { x: 100, y: 40, width: 300, height: 56 },
      { x: 314, y: 96, width: 60, height: 110 },
    ]
    // That line 36 px off: a tile of 14 stands clear of it and nearer to its own line. Under the level stretch,
    // 6 px off it: not below the bend, where its own line turns down through the tile, nor left of the upright
    // stretch, on the side the other connector turns to.
    const place = placeBlock(block(BENT, { word: SAID }), ground({ shapes, lines: [seen([100, 136], [290, 136], [290, 220])] }))
    expect(place).toMatchObject({ alone: true, crossed: 0, size: SIGN_SMALL, at: { x: 274, y: 100 } })
    expect(place.box).toEqual({ x: 265, y: 106, width: 18, height: 18 })
    // That line 16 px off, through every tile there: no place is the tile's own line's.
    expect(blockOrNone(block(BENT, { word: SAID }), ground({ shapes, lines: [seen([100, 116], [290, 116], [290, 220])] }))).toBeNull()
  })

  describe('a tile that stands alone and the tags', () => {
    /** No room for the words, and something under the line where the tile of "takes only" would stand first: it stands above the line. */
    const crowded = { taken: [...NO_ROOM_FOR_WORDS, { x: 190, y: 110, width: 20, height: 10 }] }
    /** Where the connector's tags stand: above the line, a third of the way along. */
    const TAG = { x: 181, y: 78, width: 38, height: 14 }
    const only = block(LEVEL, { share: ONLY_ALONG, word: TAG })
    const ABOVE_A_THIRD = { x: 187, y: 68, width: 26, height: 26 }

    it('a tile that stands alone keeps its place while it is free; once it is taken its words are tried again', () => {
      const last = placeBlock(only, ground(crowded))
      expect(placeBlock({ ...only, last }, NOTHING)).toBe(last)
      const taken = [{ x: 190, y: 70, width: 20, height: 10 }]
      expect(placeBlock({ ...only, last }, ground({ taken }))).toMatchObject({ alone: false, box: { x: 176, y: 106, width: 48, height: 40 } })
    })

    it('with nothing where its word’s tag is said to stand it stands where it is free first', () => {
      expect(placeBlock(only, ground(crowded))).toMatchObject({ alone: true, box: ABOVE_A_THIRD })
    })

    it('it keeps off where the tags stand, its own word’s too: a tile alone prints no word, and its word is theirs to say', () => {
      // Also where its connector's blocks were to print every word of the tags (`ownTags`).
      const place = placeBlock({ ...only, ownTags: TAG }, ground({ taken: [...crowded.taken, TAG] }))
      // Two places further along the line, under it: the nearer ones lie on the tag or on what is under the line.
      expect(place).toMatchObject({ alone: true, crossed: 0, at: { x: 226, y: 100 } })
      expect(place.box).toEqual({ x: 213, y: 106, width: 26, height: 26 })
    })

    it('where every place lies on a word or on a picture it stands where the fewest letters are under it: beside its word a tile is not left out', () => {
      // The tags of the drawing all along above the line, a picture all along under it: on the picture, on no word.
      const everywhere = { x: 100, y: 78, width: 300, height: 14 }
      const place = placeBlock(only, ground({ taken: [...NO_ROOM_FOR_WORDS, everywhere], shapes: [{ x: 100, y: 104, width: 300, height: 60 }] }))
      expect(place).toMatchObject({ alone: true, crossed: 0 })
      expect(place.box.y).toBe(106)
      for (const word of [...NO_ROOM_FOR_WORDS, everywhere]) {
        expect(place.box.x >= word.x + word.width || place.box.x + place.box.width <= word.x || place.box.y >= word.y + word.height || place.box.y + place.box.height <= word.y).toBe(true)
      }
    })

    it('a tag that comes to stand on its place moves it once; with words on every place it moves only where fewer letters are under it', () => {
      const last = placeBlock(only, ground(crowded))
      const moved = placeBlock({ ...only, last }, ground({ taken: [...crowded.taken, TAG] }))
      expect(moved.box).toEqual({ x: 213, y: 106, width: 26, height: 26 })
      // Words all along both sides of the line: left smaller where it stood, on fewer letters.
      const everywhere = [{ x: 100, y: 78, width: 300, height: 14 }, { x: 100, y: 106, width: 300, height: 14 }]
      expect(placeBlock({ ...only, last }, ground({ taken: [...crowded.taken, ...everywhere] }))).toMatchObject({ alone: true, size: SIGN_SMALL, box: { x: 191, y: 76, width: 18, height: 18 } })
      // Words over everything, as deep as any tile: no place has fewer, and it stays.
      const deep = [{ x: 0, y: 0, width: 600, height: 300 }]
      const small = placeBlock(only, ground({ taken: deep }))
      expect(placeBlock({ ...only, last: small }, ground({ taken: deep }))).toBe(small)
    })
  })

  it('beside its connector’s own text it stands 2 px clear of the text: the word stays whole beside the tile', () => {
    // A text dragged to two thirds of the line, 20 px tall on the line: it reaches 10 px from it.
    const text = { box: { x: 270, y: 90, width: 60, height: 20 } }
    const place = placeBlock(block(LEVEL, { text }), ground({ texts: [text.box] }))
    expect(place.alone).toBe(false)
    expect(place.box).toEqual({ x: 276, y: 48, width: 48, height: 40 })
  })

  describe('keeps its place while it is free', () => {
    const first = placeBlock(block(LEVEL), NOTHING)
    const printed = { taken: [{ x: 290, y: 60, width: 60, height: 12 }] }

    it('the place of the last drawing is its own to keep', () => {
      expect(placeBlock(block(LEVEL, { last: first }), NOTHING)).toBe(first)
    })

    it('a run prints on its place: it steps to the line’s other side, once', () => {
      const second = placeBlock(block(LEVEL, { last: first }), ground(printed))
      expect(second.box).toEqual(BELOW)
      // The run prints there too: it has stepped aside once and stays, and never goes back.
      const there = { taken: [...printed.taken, { x: 290, y: 110, width: 60, height: 12 }] }
      expect(placeBlock(block(LEVEL, { last: second, left: [first.box] }), ground(there))).toBe(second)
      expect(placeBlock(block(LEVEL, { last: second, left: [first.box] }), NOTHING)).toBe(second)
    })

    it('another sign on its place moves it, also after it has stepped aside', () => {
      const second = placeBlock(block(LEVEL, { last: first }), ground(printed))
      const moved = placeBlock(block(LEVEL, { last: second, left: [first.box] }), ground({ signs: [{ x: 290, y: 110, width: 26, height: 26 }] }))
      expect(moved).not.toBe(second)
      expect(moved.box).not.toEqual(first.box)
    })

    it('its own place of the last drawing among the signs is not counted', () => {
      expect(placeBlock(block(LEVEL, { last: first }), ground({ signs: [first.box] }))).toBe(first)
    })
  })
})

describe('a sign says something of its own line and of no other', () => {
  const SIZE = 22
  const WORDS = blockLayout(SIZE, 40)
  const blockAsk = (own: SeenLine, over: Partial<BlockAsk> = {}): BlockAsk => ({ own, share: CARRIES_ALONG, width: WORDS.width, height: WORDS.height, tile: signBox(SIZE), text: null, last: null, left: [], ownTags: null, ...UNSAID, ...over })
  const inset = (box: Box, by: number): Box => ({ x: box.x + by, y: box.y + by, width: box.width - by * 2, height: box.height - by * 2 })
  const within = (box: Box, part: Box): Box => ({ x: Math.round(box.x) + part.x, y: Math.round(box.y) + part.y, width: part.width, height: part.height })
  const round = (a: Box, b: Box): Box => {
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
  }
  const gap = (line: SeenLine, box: Box): number => lineGap(line.line, line.points, box)
  const toMiddle = (line: SeenLine, box: Box): number => gap(line, { ...middle(box), width: 0, height: 0 })
  /** The ring or the tile of a place as it is drawn, and all that is drawn of the sign: the ring, or the tile with its words. */
  const ringDrawn = (box: Box): { mark: Box; all: Box } => {
    const mark = inset({ ...box, x: Math.round(box.x), y: Math.round(box.y) }, 2)
    return { mark, all: mark }
  }
  const blockDrawn = (place: { box: Box; alone: boolean }): { mark: Box; all: Box } => {
    if (place.alone) return ringDrawn(place.box)
    const mark = within(place.box, WORDS.tile)
    return { mark, all: round(mark, within(place.box, WORDS.words!)) }
  }
  /** The other lines that are nearer to what is drawn than its own line is, by its middle or by its edge. */
  const nearer = (drawnAs: { mark: Box; all: Box }, own: SeenLine, others: readonly SeenLine[]): SeenLine[] =>
    others.filter((other) => toMiddle(other, drawnAs.mark) + 0.5 < toMiddle(own, drawnAs.mark) || gap(other, drawnAs.all) + 0.5 < gap(own, drawnAs.all))

  /** Lanes: a level line of every length, with a neighbour that many pixels above it and one that many below, each level or slanting towards it. */
  const LANES = [40, 70, 160, 300].flatMap((length) =>
    [8, 14, 20, 28, 36, 48, 70].flatMap((above) =>
      [10, 24, 44, 90].flatMap((below) => [0, 12].map((slant) => ({ length, above, below, slant }))),
    ),
  )

  it('in every lane a ring, a block and a lone tile are drawn only where no other line is nearer than their own, by the middle and by the edge; where no neighbour is near they are drawn', () => {
    for (const lane of LANES) {
      const own = seen([100, 200], [100 + lane.length, 200])
      const others = [seen([60, 200 - lane.above], [140 + lane.length, 200 - lane.above + lane.slant]), seen([60, 200 + lane.below + lane.slant], [140 + lane.length, 200 + lane.below])]
      const among = ground({ lines: [own, ...others] })
      const said = JSON.stringify(lane)
      const ring = ringOrNone(ask(own), among)
      if (ring) expect(nearer(ringDrawn(ring.box), own, others), `ring ${said}`).toEqual([])
      const block = blockOrNone(blockAsk(own), among)
      if (block) expect(nearer(blockDrawn(block), own, others), `block ${said}`).toEqual([])
      if (lane.above >= 70 && lane.below >= 90) {
        expect(ring, `ring ${said}`).not.toBeNull()
        expect(block?.alone, `block ${said}`).toBe(false)
      }
    }
  })

  it('a line too short to carry a ring, with another line nearer on either side of it, wears no ring', () => {
    const own = seen([100, 200], [130, 200])
    const others = [seen([60, 192], [180, 192]), seen([60, 208], [180, 208])]
    expect(ringOrNone(ask(own), ground({ lines: [own, ...others] }))).toBeNull()
    expect(ringOrNone(ask(own), ground({ lines: [own] }))).not.toBeNull()
  })

  it('a block whose words reach nearer to another line stands as its tile alone; where the tile is nearer to that line too it is not drawn', () => {
    const own = seen([100, 200], [400, 200])
    const lane = (off: number): SignGround => ground({ lines: [own, seen([60, 200 - off], [440, 200 - off]), seen([60, 200 + off], [440, 200 + off])] })
    expect(blockOrNone(blockAsk(own), lane(120))?.alone).toBe(false)
    expect(blockOrNone(blockAsk(own, { word: { x: 280, y: 178, width: 40, height: 14 } }), lane(44))?.alone).toBe(true)
    // With no tag that says its word there is no tile alone.
    expect(blockOrNone(blockAsk(own), lane(44))).toBeNull()
    expect(blockOrNone(blockAsk(own), lane(12))).toBeNull()
  })

  it('a line on the same stretch is as near as a line’s own, and no nearer: the first line of a lane wears its block there', () => {
    const own = seen([100, 200], [400, 200])
    const shares = seen([40, 200], [400, 200])
    expect(blockOrNone(blockAsk(own), ground({ lines: [own, shares] }))?.alone).toBe(false)
  })

  describe('lines that run together on one lane and say the same wear one tile there', () => {
    /** Lines that come down into one lane, 40 px apart, and run together to its end at (500, 200); the first comes along the lane itself. */
    const laneOf = (count: number): SeenLine[] => Array.from({ length: count }, (_, nth) => (nth === 0 ? seen([100, 200], [500, 200]) : seen([100 + nth * 40, 80], [100 + nth * 40, 200], [500, 200])))
    /** Places the block of every line in turn, as a drawing does: each off those that stand, with those that are drawn before it. */
    const placeAll = (lines: readonly SeenLine[], says: readonly string[]): Array<ReturnType<typeof blockOrNone>> => {
      const signs: Box[] = []
      const blocks: Array<{ says: string; place: NonNullable<ReturnType<typeof blockOrNone>> }> = []
      return lines.map((own, nth) => {
        const place = blockOrNone(blockAsk(own, { says: says[nth], drawn: [...blocks] }), ground({ lines, signs }))
        if (place) {
          signs.push(place.box)
          blocks.push({ says: says[nth], place })
        }
        return place
      })
    }

    it.each([2, 3, 4, 5])('a lane of %i lines that all say the same: one block, the first line’s, its word over its tile', (count) => {
      const places = placeAll(laneOf(count), Array.from({ length: count }, () => 'pull request'))
      expect(places[0]).toMatchObject({ alone: false })
      expect(places.slice(1)).toEqual(Array.from({ length: count - 1 }, () => null))
    })

    it.each([2, 3, 4, 5])('a lane of %i lines that say two things in turn: two blocks, each under its own word, and no third', (count) => {
      const says = Array.from({ length: count }, (_, nth) => (nth % 2 === 0 ? 'pull request' : 'request'))
      const places = placeAll(laneOf(count), says)
      expect(places.slice(0, 2)).toMatchObject([{ alone: false }, { alone: false }])
      expect(overlaps(places[0]!.box, places[1]!.box)).toBe(false)
      expect(places.slice(2)).toEqual(Array.from({ length: count - 2 }, () => null))
    })

    it('a block that says the same on a stretch that is not this line’s leaves it its own', () => {
      const own = seen([100, 200], [400, 200])
      const other = seen([100, 400], [400, 400])
      const lines = [own, other]
      const theirs = drawn(blockOrNone(blockAsk(other), ground({ lines })))
      expect(blockOrNone(blockAsk(own, { drawn: [{ says: 'request', place: theirs }] }), ground({ lines, signs: [theirs.box] }))).toMatchObject({ alone: false })
    })

    it('a line that wore its own block gives it up once a line before it wears one on the lane they share', () => {
      const [first, second] = laneOf(2)
      const lines = [first, second]
      const stood = drawn(blockOrNone(blockAsk(second), ground({ lines })))
      const theirs = drawn(blockOrNone(blockAsk(first), ground({ lines })))
      expect(blockOrNone(blockAsk(second, { last: stood, drawn: [{ says: 'request', place: theirs }] }), ground({ lines, signs: [theirs.box] }))).toBeNull()
    })
  })

  describe('a tile and its word are one thing', () => {
    const own = seen([100, 200], [400, 200])
    /** No room for the words anywhere along the line: a thin mark every 40 px, over the line and under it. */
    const marks = [150, 206].flatMap((y) => Array.from({ length: 9 }, (_, nth) => ({ x: 80 + nth * 40, y, width: 2, height: y === 150 ? 18 : 14 })))
    /** The tag that says the block's word: above the line, a third of the way along, as the tags stand. */
    const tag = { x: 180, y: 178, width: 40, height: 14 }

    it('a tile that stands alone stands beside the tag that says its word, wherever along the line the block was asked for', () => {
      for (const share of [CARRIES_ALONG, ONLY_ALONG]) {
        const place = drawn(blockOrNone(blockAsk(own, { share, word: tag }), ground({ lines: [own], taken: [...marks, tag] })))
        expect(place.alone, String(share)).toBe(true)
        // Across the line from its word, or beside it: no further than the tag's 8 px, the tile's 6 and their rounding.
        const across = Math.max(tag.x - (place.box.x + place.box.width), 0, place.box.x - (tag.x + tag.width))
        const down = Math.max(tag.y - (place.box.y + place.box.height), 0, place.box.y - (tag.y + tag.height))
        expect(Math.hypot(across, down), String(share)).toBeLessThan(16)
        for (const word of [...marks, tag]) expect(overlaps(place.box, word), String(share)).toBe(false)
      }
    })

    it('a tile off a corner of its tag, 15 px past its end and 14 px under it, is further from it than 16 px: not beside its word, and not drawn', () => {
      // Another connector's line 12 px over the line as far as a tile's width past the tag, one 12 px under it to the tag's end:
      // the one tile that is its own line's stands under the line, past the tag's end.
      const lines = [own, seen([100, 188], [270, 188]), seen([100, 212], [226, 212])]
      expect(blockOrNone(blockAsk(own, { word: tag }), ground({ lines, taken: [...marks, tag] }))).toBeNull()
    })

    it('with no tag that says its word (it is in none of the tags, or the tag gave way) there is no tile alone', () => {
      expect(blockOrNone(blockAsk(own), ground({ lines: [own], taken: marks }))).toBeNull()
    })

    it('with no place beside its word a tile is not drawn: not further along the line, where it would stand alone', () => {
      // Two other connectors' lines 12 px from the line, either side of it, as far as the tag reaches and a tile's width more: every tile beside the tag is nearer to one of them.
      const lines = [own, seen([100, 188], [290, 188]), seen([100, 212], [290, 212])]
      expect(blockOrNone(blockAsk(own, { word: tag }), ground({ lines, taken: [...marks, tag] }))).toBeNull()
      // The line is free further on: a tile whose word stood there would stand beside it.
      const further = { x: 330, y: 178, width: 40, height: 14 }
      expect(blockOrNone(blockAsk(own, { word: further }), ground({ lines, taken: [...marks, further] }))).toMatchObject({ alone: true })
    })

    it('a tile that stood beside a tag that has gone goes with it', () => {
      const stood = drawn(blockOrNone(blockAsk(own, { word: tag }), ground({ lines: [own], taken: [...marks, tag] })))
      expect(blockOrNone(blockAsk(own, { last: stood }), ground({ lines: [own], taken: marks }))).toBeNull()
    })
  })

  it('a sign that stood where another line has come nearer since is placed anew', () => {
    const own = seen([100, 200], [130, 200])
    const stood = placeSign(ask(own), ground({ lines: [own] }))
    expect(stood.stands).toBe('beside')
    // A pixel past its far edge: through no part of its box, and a pixel nearer to the ring than its own line.
    const past = stood.box.y < 200 ? stood.box.y - 1 : stood.box.y + stood.box.height + 1
    const came = seen([60, past], [180, past])
    const now = ringOrNone(ask(own, { last: stood }), ground({ lines: [own, came] }))
    expect(now?.box).not.toEqual(stood.box)
  })
})

describe('a line whose "When" is set wears its ring wherever it is read as that line’s', () => {
  const apart = (a: Box, b: Box): number => Math.hypot(Math.max(a.x - (b.x + b.width), 0, b.x - (a.x + a.width)), Math.max(a.y - (b.y + b.height), 0, b.y - (a.y + a.height)))
  const gap = (line: SeenLine, box: Box): number => lineGap(line.line, line.points, box)
  /** The ring as it is drawn in its box: on whole pixels, less its paper. */
  const ring = (box: Box): Box => ({ x: Math.round(box.x) + 2, y: Math.round(box.y) + 2, width: box.width - 4, height: box.height - 4 })
  const point = (box: Box): Box => ({ ...middle(box), width: 0, height: 0 })
  /** How far the ring of a place is from what is its own (its line, or its word where that is nearer) less how far it is from the nearest other line: by its middle, and by its edge. Never over half a pixel. */
  const furtherThanAnother = (box: Box, own: SeenLine, word: Box, others: readonly SeenLine[]): number => {
    const drawnAs = ring(box)
    const byMiddle = Math.min(gap(own, point(drawnAs)), apart(point(drawnAs), word)) - Math.min(...others.map((other) => gap(other, point(drawnAs))))
    const byEdge = Math.min(gap(own, drawnAs), apart(drawnAs, word)) - Math.min(...others.map((other) => gap(other, drawnAs)))
    return Math.max(byMiddle, byEdge)
  }

  /**
   * "Ticket to merged pull request" as it opens in 3D at 1280 x 720, the line CI pipeline -> Reviewer agent as
   * the stage hands it to the rule: 28 px of line aslant, 8 of them between its two shapes, its word "passed"
   * 16 x 7 px on its middle, the line Reviewer -> Coding agent 34 px above it, that line's ring to its right.
   */
  const OWN: SeenLine = { ...seen([483.2, 265.5], [509.8, 275.8]), heads: [{ x: 506, y: 272.6, width: 5.4, height: 5.4 }] }
  const WORD: Box = { x: 488.5, y: 267.3, width: 15.7, height: 6.7 }
  const ABOVE = seen([536.2, 272.7], [545.2, 265.2], [553.8, 257.8], [542.4, 251.8], [528.2, 246.8], [514.3, 242], [500.6, 237.2], [487.1, 232.5], [473.8, 227.8], [460.7, 223.2], [447.8, 218.7])
  const TICKET = ground({
    shapes: [{ x: 418.8, y: 235.5, width: 71.8, height: 39.4 }, { x: 498.7, y: 262.6, width: 53.9, height: 37.9 }],
    taken: [{ x: 432, y: 278, width: 46, height: 16 }, { x: 492, y: 304, width: 68, height: 16 }, { x: 431.3, y: 261.4, width: 24.1, height: 10.8 }, { x: 493, y: 289.5, width: 36.4, height: 15.9 }],
    signs: [{ x: 520.5, y: 235.7, width: 26, height: 26 }],
    lines: [OWN, ABOVE],
    texts: [WORD],
  })

  it('a line a few pixels long between its two shapes: its ring is drawn, left smaller, right over its word', () => {
    const place = ringOrNone(ask(OWN, { text: { box: WORD } }), TICKET)
    expect(place).not.toBeNull()
    const { box, size } = drawn(place)
    expect(size).toBe(SIGN_SMALL)
    // Over its word, within a ring's width of it; on no letter of it, on no arrowhead, on no other ring.
    expect(apart(ring(box), WORD)).toBeLessThan(SIGN_SMALL / 2)
    expect(overlaps(box, WORD)).toBe(false)
    expect(overlaps(box, OWN.heads![0])).toBe(false)
    expect(overlaps(box, TICKET.signs[0])).toBe(false)
    // Its own word is nearer to it than the line that runs over it: the ring is read with that word.
    expect(furtherThanAnother(box, OWN, WORD, [ABOVE])).toBeLessThanOrEqual(0.5)
    // And it is on its shapes' pictures by a corner at the most.
    for (const shape of TICKET.shapes) expect(overlaps(inset(box, 3), shape)).toBe(false)
  })

  it('with another kind of work’s tag over that word the ring stands as it stood before: under its line', () => {
    const tagged = { ...TICKET, taken: [...TICKET.taken, { x: 481, y: 242, width: 38, height: 14 }] }
    const { box } = placeSign(ask(OWN, { text: { box: WORD } }), tagged)
    expect(box.y).toBeGreaterThan(WORD.y + WORD.height)
    expect(furtherThanAnother(box, OWN, WORD, [ABOVE])).toBeLessThanOrEqual(0.5)
  })

  /** Short lines between two shapes, level and aslant, a word on their middle, and a neighbour that runs alongside over them. */
  const SHORT = [11, 20, 27, 34].flatMap((length) => [0, 0.39, -0.6].flatMap((slope) => [9, 12, 16, 22, 30, 44].map((above) => ({ length, slope, above }))))

  it('on every short line a ring that is drawn is nearer to its own line or its own word than to its neighbour, by its middle and by its edge, and on no letter of that word', () => {
    let rings = 0
    for (const { length, slope, above } of SHORT) {
      const run = Math.hypot(1, slope)
      const [dx, dy] = [length / run, (length * slope) / run]
      const own = seen([300, 300], [300 + dx, 300 + dy])
      const word: Box = { x: 300 + dx / 2 - 8, y: 300 + dy / 2 - 3.5, width: 16, height: 7 }
      const neighbour = seen([240 + (above * slope) / run, 300 - 60 * slope - above / run], [360 + dx + (above * slope) / run, 300 + (60 + dx) * slope - above / run])
      const among = ground({
        shapes: [{ x: 240, y: 280 - Math.abs(dy), width: 60, height: 40 + Math.abs(dy) }, { x: 300 + dx, y: 280 + Math.min(dy, 0), width: 60, height: 40 + Math.abs(dy) }],
        lines: [own, neighbour],
        texts: [word],
      })
      const place = ringOrNone(ask(own, { text: { box: word } }), among)
      const lane = JSON.stringify({ length, slope, above })
      if (place === null) continue
      rings++
      expect(furtherThanAnother(place.box, own, word, [neighbour]), lane).toBeLessThanOrEqual(0.5)
      expect(overlaps(place.box, word), lane).toBe(false)
    }
    // A ring for every such line whose neighbour leaves a ring's room and more over its word.
    expect(rings).toBeGreaterThanOrEqual(SHORT.filter(({ above }) => above >= 30).length)
  })
})

describe('a ring on its own line may cover its own line’s word where that word is too small to be read', () => {
  /**
   * "Ticket to merged pull request" in 3D at 1280 x 720, the line Coding agent -> Pull request set to "gave up",
   * as the stage hands it to the rule: 36 px of line, its word 6 px tall on its middle; four lines leave Coding
   * agent's dot with it and turn down under it (STEM), two more run over it (OVER), the names of its two shapes
   * stand under it, and the ring of one of the lines over it stands at its far end.
   */
  const OWN: SeenLine = { ...seen([340.8, 213.7], [374.8, 227]), heads: [{ x: 371.3, y: 224.1, width: 5, height: 5 }] }
  const WORD: Box = { x: 349.4, y: 217.2, width: 16.4, height: 6.1 }
  const STEM = [
    seen([340.8, 213.7], [354.8, 219], [356.1, 220], [355.9, 221.3], [333, 235.6], [330.4, 236], [328, 235.4], [304, 226], [302.1, 225.7], [301, 226.8], [305.9, 273.3]),
    seen([340.8, 213.7], [354.7, 218.9], [356.1, 220], [355.9, 221.2], [333.1, 235.6], [330.5, 236], [328.1, 235.5], [326.4, 235.7], [325.7, 237.4], [329.2, 273.4]),
    seen([340.8, 213.7], [354.7, 218.9], [356.1, 220], [355.9, 221.2], [354.3, 222.4], [333.5, 235.7], [333.4, 237.1], [336.8, 239.8], [337.9, 242.2], [340.7, 274]),
    seen([340.8, 213.7], [355.6, 219.4], [355.9, 221.3], [335, 234.6], [333.2, 236.5], [335, 238.1], [392.3, 260.6], [395.4, 262.8], [396.5, 266.4], [396.9, 273.5]),
  ]
  const OVER = [seen([340.8, 207.3], [382.6, 182.3], [386.2, 182.4], [421.6, 194.5]), seen([328.5, 202.8], [364.7, 181.1], [366, 179.2], [366.4, 176.9], [365.8, 168])]
  const OTHER_WORD: Box = { x: 390.8, y: 206, width: 14.2, height: 6 }
  const among = (word: Box): SignGround =>
    ground({
      shapes: [{ x: 303.1, y: 194.6, width: 49.6, height: 28.5 }, { x: 363.8, y: 219.3, width: 50.2, height: 26.5 }],
      taken: [{ x: 299, y: 226, width: 57, height: 16 }, { x: 363, y: 249, width: 52, height: 16 }, { x: 299.3, y: 215.2, width: 26, height: 11 }, { x: 364.1, y: 236.4, width: 25.4, height: 11 }],
      signs: [{ x: 369.1, y: 193, width: 18, height: 18 }],
      lines: [OWN, ...STEM, ...OVER],
      texts: [word, OTHER_WORD],
    })

  it('the one line for which nothing else read: its ring stands on the middle of its own line, over its own word of 6 px, and on nothing else that is never covered', () => {
    const place = ringOrNone(ask(OWN, { text: { box: WORD } }), among(WORD))
    expect(place).not.toBeNull()
    const { box, stands, size, along } = drawn(place)
    expect(stands).toBe('line')
    expect(size).toBe(SIGN_SMALL)
    // On the middle of its line: the middle of the line lies within the ring.
    expect(Math.abs(along - Math.hypot(374.8 - 340.8, 227 - 213.7) / 2)).toBeLessThan(SIGN_SMALL / 2)
    expect(overlaps(box, WORD)).toBe(true)
    expect(overlaps(box, OTHER_WORD)).toBe(false)
    expect(overlaps(box, OWN.heads![0])).toBe(false)
    expect(overlaps(box, among(WORD).signs[0])).toBe(false)
  })

  it('a word of 8 px is read: the same line with its word printed that tall wears no ring rather than one on a letter', () => {
    const read: Box = { ...WORD, y: WORD.y - 1, height: 8 }
    expect(ringOrNone(ask(OWN, { text: { box: read } }), among(read))).toBeNull()
  })

  it('another line’s word is never covered, however small: with such a word where its own stood the line wears no ring', () => {
    expect(ringOrNone(ask(OWN), among(WORD))).toBeNull()
  })
})

function inset(box: Box, by: number): Box {
  return { x: box.x + by, y: box.y + by, width: box.width - by * 2, height: box.height - by * 2 }
}

describe('the readable names of a stage that has just been seen anew', () => {
  it('have arrived in the drawing in which some stand where none stood: every sign is then placed anew', () => {
    expect(namesSettled(0, 8, true, 30)).toBe(true)
    expect(namesSettled(8, 8, false, 30)).toBe(false)
    expect(namesSettled(0, 0, false, 0)).toBe(false)
    expect(namesSettled(8, 0, true, 30)).toBe(false)
  })

  it('come to rest a moment after the camera: a drawing in which they stand elsewhere within a second of the stage being seen anew places every sign anew (a fresh load left an icon past a place a name had only passed)', () => {
    expect(namesSettled(8, 8, true, 0.2)).toBe(true)
    expect(namesSettled(8, 9, true, 1)).toBe(true)
    expect(namesSettled(8, 8, false, 0.2)).toBe(false)
  })

  it('later they move for what a run prints, and a sign keeps its place', () => {
    expect(namesSettled(8, 8, true, 1.01)).toBe(false)
    expect(namesSettled(8, 9, true, 30)).toBe(false)
  })
})

describe('a ring keeps off every shape’s name', () => {
  /** What is drawn of a ring: its box on whole pixels, less its paper. */
  const drawnOf = (box: Box): Box => ({ x: Math.round(box.x) + 2, y: Math.round(box.y) + 2, width: box.width - 4, height: box.height - 4 })
  const onRowOf = (ring: Box, name: Box): boolean => ring.y < name.y + name.height && ring.y + ring.height > name.y

  it('beside a short line it does not stand right after a name’s last letter, nearer to the name than to its line: it takes the line’s other side', () => {
    const short = seen([100, 100], [130, 100])
    // The name ends half a pixel before the ring's box over the line: on no word, and 2.5 px from the ring, which is 4 px from its line.
    const name = { x: 56, y: 76, width: 45.5, height: 14 }
    const before = placeSign(ask(short), ground({ taken: [name] }))
    expect(before.box).toEqual({ x: 102, y: 72, width: 26, height: 26 })
    expect(onRowOf(drawnOf(before.box), name)).toBe(true)
    const place = placeSign(ask(short), ground({ taken: [name], names: [name] }))
    expect(place).toMatchObject({ stands: 'beside', size: 22 })
    expect(middle(place.box).y).toBeGreaterThan(100)
    // A name as far from the ring as its own line is takes nothing from it.
    expect(placeSign(ask(short), ground({ taken: [{ ...name, width: 44 }], names: [{ ...name, width: 44 }] })).box).toEqual(before.box)
  })

  // The stage's own figures (measured in the app, cut to what stands within 45 px of the line,
  // every fifth point of each other line): "Ticket to merged pull request", 1280 x 720, 3D, the way "escalated" typed
  // on Pull request -> CI pipeline: a line of 30 px between its two shapes, its word 6.4 px tall.
  const line: SeenLine = { ...seen([403.2, 237.6], [417.9, 242.1], [431.8, 246.3]), heads: [{ x: 428.1, y: 243.4, width: 5.2, height: 5.2 }] }
  const word = { x: 406.8, y: 238.8, width: 21.2, height: 6.4 }
  const names = [{ x: 363, y: 249, width: 52, height: 16 }, { x: 432, y: 278, width: 46, height: 16 }]
  const stage = {
    shapes: [{ x: 363.8, y: 219.3, width: 50.2, height: 26.5 }, { x: 418.8, y: 235.5, width: 71.8, height: 39.4 }],
    taken: [...names, { x: 364.1, y: 236.4, width: 25.4, height: 11 }, { x: 431.3, y: 261.4, width: 24.1, height: 10.8 }, { x: 364, y: 265, width: 17, height: 14 }],
    signs: [{ x: 369.1, y: 193, width: 18, height: 18 }, { x: 456.5, y: 192.2, width: 26, height: 26 }],
    lines: [
      line,
      seen([372.8, 226.2], [374.8, 227]),
      seen([462.4, 231.7], [451.5, 227.8], [440.8, 224], [430.1, 220.3], [419.6, 216.6], [409.3, 212.9], [399, 209.3], [388.9, 205.8], [379, 202.3], [373, 200.2]),
      seen([460.7, 223.2], [444.6, 217.6], [428.8, 212.1], [413.3, 206.7], [398.1, 201.4], [386.2, 197.2]),
      seen([430.7, 197.7], [446.1, 203], [461.7, 208.4]),
      seen([372.7, 252.9], [389, 259.3], [396.9, 273.5], [397.4, 284]),
    ],
    texts: [word, { x: 390.8, y: 206, width: 14.2, height: 6 }, { x: 428.8, y: 211.9, width: 16.3, height: 6.1 }],
  }
  const typed = ask(line, { text: { box: word }, startRoom: 5, endRoom: keptRoom(END_KEPT, [5.2]) })

  it('a short line whose ring would hang under a name wears it on the line’s middle, over its own line and the edges of its own two shapes', () => {
    const place = placeSign(typed, ground({ ...stage, names }))
    expect(place).toMatchObject({ stands: 'line', size: SIGN_SMALL, crossed: 0 })
    expect(middle(place.box)).toEqual({ x: expect.closeTo(417.5, 1), y: expect.closeTo(241.95, 1) })
    for (const name of names) expect(overlaps(drawnOf(place.box), name)).toBe(false)
    for (const shape of stage.shapes) expect(overlaps(place.box, shape)).toBe(true)
  })

  it('and where another connector’s line runs through that middle, or its word there is tall enough to be read, it keeps the place it had at the name: no line loses its ring to a name', () => {
    const through = seen([417, 200], [418, 290])
    const crossed = { ...stage, lines: [...stage.lines, through] }
    expect(ringOrNone(typed, ground({ ...crossed, names }))).toEqual(ringOrNone(typed, ground(crossed)))
    const read = { ...word, height: 8 }
    const tall = { ...stage, texts: [read, ...stage.texts.slice(1)] }
    expect(ringOrNone({ ...typed, text: { box: read } }, ground({ ...tall, names }))).toEqual(ringOrNone({ ...typed, text: { box: read } }, ground(tall)))
    expect(ringOrNone({ ...typed, text: { box: read } }, ground({ ...tall, names }))?.stands).not.toBe('line')
  })
})

describe('a ring that stands is moved by no name', () => {
  const short = seen([100, 100], [130, 100])
  /** Where the ring of the short line stands with no name about: beside it, above. */
  const stood = placeSign(ask(short), NOTHING)

  it('a name that comes onto its row, right before it, does not move it: names are asked when it is placed, not while it stands', () => {
    const name = { x: 56, y: 76, width: 45.5, height: 14 }
    expect(stood.box).toEqual({ x: 102, y: 72, width: 26, height: 26 })
    // Placed anew it keeps off that name…
    expect(middle(placeSign(ask(short), ground({ taken: [name], names: [name] })).box).y).toBeGreaterThan(100)
    // …and where it stood before the name came it stays, and stays once the name has gone.
    expect(placeSign(ask(short, { last: stood }), ground({ taken: [name], names: [name] }))).toBe(stood)
    expect(placeSign(ask(short, { last: stood }), NOTHING)).toBe(stood)
  })

  it('a name that comes to lie on it does not move it either (the name is drawn over it), while a word a run prints there makes it step aside as before', () => {
    const name = { x: 90, y: 80, width: 60, height: 14 }
    expect(overlaps(stood.box, name)).toBe(true)
    expect(placeSign(ask(short, { last: stood }), ground({ taken: [name], names: [name] }))).toBe(stood)
    expect(placeSign(ask(short, { last: stood }), ground({ taken: [name] })).box).not.toEqual(stood.box)
    // What is never covered moves it all the same, with a name on it or without: another connector's sign.
    expect(placeSign(ask(short, { last: stood }), ground({ taken: [name], names: [name], signs: [{ x: 110, y: 70, width: 26, height: 26 }] })).box).not.toEqual(stood.box)
  })
})

describe('what the rules load', () => {
  it('nothing but the tags’ rule: no three.js and no window, so that an exporter can be handed the same rule', () => {
    const loaded = loadedWith('src/scene/factory/signRules.ts')
    expect(loaded.files).toEqual(['src/scene/factory/signRules.ts', 'src/scene/factory/tagRules.ts'])
    expect([...loaded.packages.keys()]).toEqual([])
    expect([...loaded.others.keys()]).toEqual([])
  })
})

describe('what placing a ring asks of the lines of a drawing', () => {
  /** Twenty lines that run round a level line at y = 100, 47 px off it and further: the box of each holds that whole line, none passes through a place on it. */
  const ROUND_IT: SeenLine[] = Array.from({ length: 20 }, (_, i) => seen([40 - i, 0], [40 - i, 160 + i * 5], [3000, 160 + i * 5]))

  /** How often something of `gapReckoning` ran while a ring was placed on `line`, on its first place, among `others`. */
  const ran = (what: 'of' | 'ofStretch', line: SeenLine, others: readonly SeenLine[]): number => {
    const counted = vi.spyOn(gapReckoning, what)
    try {
      expect(placeSign(ask(line), ground({ lines: [line, ...others] }))).toMatchObject({ stands: 'line', along: START_KEPT + 13 })
      return counted.mock.calls.length
    } finally {
      counted.mockRestore()
    }
  }

  it('a ring that fits on its line asks nothing of the places beside it: as many gaps on a line four times as long', () => {
    expect(ran('of', seen([100, 100], [1300, 100]), ROUND_IT)).toBe(ran('of', LEVEL, ROUND_IT))
  })

  it('a ring that fits on its first place makes no place further along its line: the points of its line are read as often on a line four times as long', () => {
    const reads = (line: SeenLine): number => {
      let count = 0
      const points = new Proxy(line.line as number[], {
        get: (target, key, receiver) => {
          count++
          return Reflect.get(target, key, receiver)
        },
      })
      const counted = { ...line, line: points }
      expect(placeSign(ask(counted), ground({ lines: [counted, ...ROUND_IT] }))).toMatchObject({ stands: 'line', along: START_KEPT + 13 })
      return count
    }
    expect(reads(seen([100, 100], [1300, 100]))).toBe(reads(LEVEL))
  })

  it('of the lines that pass a place out of reach no stretch is measured: as many as with no other line on the stage', () => {
    expect(ran('ofStretch', LEVEL, ROUND_IT)).toBe(ran('ofStretch', LEVEL, []))
  })
})
