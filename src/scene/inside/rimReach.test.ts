import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { PLATE_AHEAD, rimAhead } from './rimHit'
import { LINE_REACH, lineUnder } from './rimLayout'
import { atItsShape, pastItsShape, SHAPE_KEEPS, tieEntries } from './rimReach'

/**
 * Where the line from a rim arrow on to its shape takes the pointer and the press: along the connector that is
 * drawn fading from the shape (its reach, each point at its own height) but for its first six pixels at the
 * shape, which are the shape's; and where none is drawn, along the rim's own straight line, as on main.
 */

/** A stage seen from the side, so that a height shows: x as it is, a unit of height ten pixels up. */
const onStage = (point: Vec3) => ({ x: point.x, y: 500 - point.y * 10 + point.z })

const ARROW = { key: 'e1.target', inner: { x: 0, z: 0 }, tie: { x: 50, z: 0 } }
/** The reach of a line that leaves a LOW shape at x 50 and fades out at x 25, from the shape: it lies at 8, under its arrow's 12. */
const REACH: Vec3[] = [
  { x: 50, y: 8, z: 0 },
  { x: 40, y: 8, z: 0 },
  { x: 25, y: 8, z: 0 },
]
const SAYS = 'Go to Source control, outside this diagram. The app chooses.'
const along = (...xs: number[]) => xs.map((x) => ({ x, y: 420 }))
/** The entries of a line that answer: all but its kept stretch at its shape. */
const answering = (entries: ReturnType<typeof tieEntries>) => entries.filter((entry) => !entry.kept)

describe('a fading line’s first pixels at its own shape are the shape’s', () => {
  it('six of them', () => {
    expect(SHAPE_KEEPS).toBe(6)
  })

  it('a first pair cut in its middle: the line begins six pixels along it', () => {
    expect(pastItsShape(along(50, 40, 25), 6)).toEqual(along(44, 40, 25))
  })

  it('a first pair cut whole and the second cut: the line begins where six pixels have been walked', () => {
    expect(pastItsShape(along(50, 47, 40, 25), 6)).toEqual(along(44, 40, 25))
    // Round a corner: three pixels down, then three along.
    expect(pastItsShape([{ x: 50, y: 420 }, { x: 50, y: 423 }, { x: 40, y: 423 }], 6)).toEqual([{ x: 47, y: 423 }, { x: 40, y: 423 }])
  })

  it('a line no longer than the cut is left nothing', () => {
    expect(pastItsShape(along(50, 46), 6)).toEqual([])
    expect(pastItsShape(along(50, 44), 6)).toEqual([])
    expect(pastItsShape(along(50), 6)).toEqual([])
    expect(pastItsShape([], 6)).toEqual([])
  })

  it('the far end is untouched', () => {
    expect(pastItsShape(along(50, 40, 25), 6).at(-1)).toEqual({ x: 25, y: 420 })
    expect(pastItsShape(along(50, 43.9), 6)).toEqual([{ x: 44, y: 420 }, { x: 43.9, y: 420 }])
  })

  it('what is taken off is the line’s first six pixels, to the point where the rest begins: in the middle of a pair, round a corner', () => {
    expect(atItsShape(along(50, 40, 25), 6)).toEqual(along(50, 44))
    expect(atItsShape(along(50, 47, 40, 25), 6)).toEqual(along(50, 47, 44))
    expect(atItsShape([{ x: 50, y: 420 }, { x: 50, y: 423 }, { x: 40, y: 423 }], 6)).toEqual([{ x: 50, y: 420 }, { x: 50, y: 423 }, { x: 47, y: 423 }])
  })

  it('a line no longer than six pixels is kept whole', () => {
    expect(atItsShape(along(50, 46), 6)).toEqual(along(50, 46))
    expect(atItsShape(along(50, 44), 6)).toEqual(along(50, 44))
    expect(atItsShape(along(50), 6)).toEqual(along(50))
    expect(atItsShape([], 6)).toEqual([])
  })
})

describe('where a rim arrow’s line on to its shape answers', () => {
  it('along the reach of the connector that is drawn fading, from six pixels off its shape: one entry for each two points that follow each other, each point at its own height, each saying how far along the line it begins', () => {
    expect(answering(tieEntries(ARROW, REACH, 12, onStage, SAYS))).toEqual([
      { key: 'e1.target', part: 'tie', ax: 44, ay: 420, bx: 40, by: 420, along: 6, words: SAYS },
      { key: 'e1.target', part: 'tie', ax: 40, ay: 420, bx: 25, by: 420, along: 10, words: SAYS },
    ])
  })

  it('a fading connector of six pixels or less on the page takes no entry: its arrow’s shaft and plate are the press', () => {
    expect(answering(tieEntries(ARROW, [REACH[0], { x: 45, y: 8, z: 0 }], 12, onStage, SAYS))).toEqual([])
  })

  it('its first six pixels at its shape are laid as a kept stretch, said from the shape: seen, and answering nothing', () => {
    const kept = { key: 'e1.target', part: 'tie', ax: 50, ay: 420, bx: 44, by: 420, along: 0, kept: true, words: SAYS }
    expect(tieEntries(ARROW, REACH, 12, onStage, SAYS)[0]).toEqual(kept)
    expect(tieEntries(ARROW, REACH, 12, onStage, SAYS).filter((entry) => entry.kept)).toEqual([kept])
    // A connector of six pixels or less is one kept stretch and nothing more.
    expect(tieEntries(ARROW, [REACH[0], { x: 45, y: 8, z: 0 }], 12, onStage, SAYS)).toEqual([{ ...kept, bx: 45 }])
    // On it, and beside it, the line's own press object does not report.
    const seen = { plates: [], lines: tieEntries(ARROW, REACH, 12, onStage, SAYS), heads: [] }
    expect(rimAhead(seen, ARROW.key, { x: 48, y: 420 })).toBeNull()
    expect(rimAhead(seen, ARROW.key, { x: 46, y: 423 })).toBeNull()
    expect(rimAhead(seen, ARROW.key, { x: 44, y: 420 })).toBe(PLATE_AHEAD)
  })

  it('nowhere between the faded end and the arrow: no entry reaches the arrow’s inner end', () => {
    const entries = tieEntries(ARROW, REACH, 12, onStage, SAYS)
    expect(Math.min(...entries.flatMap((entry) => [entry.ax, entry.bx]))).toBe(25)
    // Half way between the faded end and the arrow, more than five pixels from both: nothing answers.
    expect(lineUnder(entries, 12, 420)).toBeNull()
    expect(rimAhead({ plates: [], lines: entries, heads: [] }, ARROW.key, { x: 12, y: 420 })).toBeNull()
  })

  it('with no connector drawn fading nothing is cut: the rim’s one straight line between the arrow’s inner end and the shape, at the arrow’s height, said from its shape as every line is', () => {
    expect(tieEntries(ARROW, undefined, 12, onStage, SAYS)).toEqual([{ key: 'e1.target', part: 'tie', ax: 50, ay: 380, bx: 0, by: 380, along: 0, words: SAYS }])
    expect(tieEntries({ ...ARROW, tie: null }, undefined, 12, onStage, SAYS)).toEqual([])
  })

  it('takes the press in front of every shape and connector within five pixels of what is left of it, and of its last point; at the shape’s side the shape has it', () => {
    const seen = { plates: [], lines: tieEntries(ARROW, REACH, 12, onStage, SAYS), heads: [] }
    // Beside the stretch that answers.
    expect(rimAhead(seen, ARROW.key, { x: 42, y: 420 + LINE_REACH })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, ARROW.key, { x: 42, y: 420 + LINE_REACH + 1 })).toBeNull()
    // Round its faded end: five pixels on toward the arrow still go, a sixth does not.
    expect(rimAhead(seen, ARROW.key, { x: 25 - LINE_REACH, y: 420 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, ARROW.key, { x: 25 - LINE_REACH - 1, y: 420 })).toBeNull()
    // Three pixels inside the shape's side, where the line arrives: the shape's own press.
    expect(rimAhead(seen, ARROW.key, { x: 53, y: 420 })).toBeNull()
    // It is this arrow's own: another arrow's press object does not answer for it.
    expect(rimAhead(seen, 'e2.source', { x: 42, y: 420 })).toBeNull()
  })

  it('where the lines of two arrows run within reach of each other, the press is the nearer line’s arrow’s alone, whichever was laid first', () => {
    const other = { key: 'e2.target', inner: { x: 0, z: 0 }, tie: { x: 50, z: 0 } }
    /** The second arrow's line, three pixels under the first on the stage. */
    const lower = REACH.map((point) => ({ ...point, z: 3 }))
    const seen = { plates: [], lines: [...tieEntries(ARROW, REACH, 12, onStage, SAYS), ...tieEntries(other, lower, 12, onStage, 'Go to Unit tests')], heads: [] }
    const onTheSecond = { x: 35, y: 423 }
    expect(rimAhead(seen, other.key, onTheSecond)).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, ARROW.key, onTheSecond)).toBeNull()
    const onTheFirst = { x: 35, y: 420 }
    expect(rimAhead(seen, ARROW.key, onTheFirst)).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, other.key, onTheFirst)).toBeNull()
  })
})

describe('two lines that leave one shape three pixels apart, the second begun six pixels further along, as a slanted side shows them in 3D', () => {
  const other = { key: 'e2.target', inner: { x: 0, z: 0 }, tie: { x: 44, z: 0 } }
  const second = REACH.map((point) => ({ ...point, x: point.x - 6, z: 3 }))
  const seen = { plates: [], lines: [...tieEntries(ARROW, REACH, 12, onStage, SAYS), ...tieEntries(other, second, 12, onStage, 'Go to Unit tests')], heads: [] }

  it('two pixels along the second, four from where it answers and three from the first: the first does not answer for it, and neither does the second', () => {
    const twoAlong = { x: 42, y: 423 }
    expect(rimAhead(seen, ARROW.key, twoAlong)).toBeNull()
    expect(rimAhead(seen, other.key, twoAlong)).toBeNull()
    expect(lineUnder(seen.lines, twoAlong.x, twoAlong.y)).toBeNull()
  })

  it('from six pixels along it the second answers, and the first on its own line beside the second’s kept stretch', () => {
    expect(rimAhead(seen, other.key, { x: 38, y: 423 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, other.key, { x: 36, y: 423 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, ARROW.key, { x: 42, y: 420 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, other.key, { x: 42, y: 420 })).toBeNull()
  })
})
