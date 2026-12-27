import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { conceptById, conceptLook, createNode } from '../model/defaults'
import { flattenElement, type Point, type Ring } from './flatten'
import { paintedArtwork } from './painted'
import { parseArtwork, type ArtElement, type Artwork } from './parse'
import { CLASSIC_THEME, packArtwork, shapeThemes } from './registry'
import { buildRelief } from './relief'
import { fallbackTile, tileLine } from './tile'

/**
 * The tiles of Icon tiles whose mark is a drawing of our own that recalls a logo and that stand on the tile the app
 * made for their shape: everything but the mark is that tile, and the mark is a few plain strokes in its one ink.
 * Under them, in a table of its own, a tile that was drawn with its shape and bore a general sign: the tile is what
 * it was and its last element alone, the sign, gave way to the mark. Last, in a third table, the marks that were drawn
 * bolder so that each is told where its tile is small: the same drawing in a heavier line and a wider room, each
 * with a room and floors of its own. Under those, in a table of its own, the iceberg of Iceberg table, drawn anew
 * as solid forms: a peak, the water line and a larger mass under it, the three apart, its line and its fill one ink.
 */
interface DrawnMark {
  id: string
  /** The fill of the body, from the file of the shape. */
  body: string
  /** How many plain forms the mark is. */
  forms: number
}

const MARKS: readonly DrawnMark[] = [
  // A ring and one slanted stroke from the lower left to the upper right, through the ring and past it at both ends.
  { id: 'grok-bot', body: '#646d83', forms: 2 },
  // A lying eight of two closed loops that meet in one point, the left loop plainly larger than the right.
  { id: 'meta-muse', body: '#0668e1', forms: 2 },
]

/** The square of the sign of a cloud tile: 44 units about the point 55, 49. */
const ROOM = { left: 33, top: 27, right: 77, bottom: 71 }
/** The thinnest line that a mark may have, in the units of the tile. */
const THINNEST = 4

/** A fill and a mark colour that no tile of the app has. */
const MOSS = '#3d5a34'
const PEACH = '#ffd3b0'

const fileOf = (id: string): string => readFileSync(new URL(`../../builtin/tiles/iconSet/${id}.svg`, import.meta.url), 'utf8')
const madeTile = (id: string): string => fallbackTile(conceptById(id)!) as string
const read = (text: string): Artwork => parseArtwork(text).artwork as Artwork
const marksOf = (artwork: Artwork): ArtElement[] => artwork.elements.filter((element) => element.role === 'mark')
const withoutMark = (text: string): string => text.split('\n').filter((line) => !line.includes('data-role="mark"')).join('\n')
const pointsOf = (element: ArtElement): Point[] => flattenElement(element.tag, element.geometry).flatMap((ring) => ring.points)
const boxOf = (points: readonly Point[]) => {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}
const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

describe('a tile whose mark recalls a logo, on the tile the app made for its shape', () => {
  it.each(MARKS)('$id: the file is read with nothing wrong, and before its mark stand the body in its fill and the inner line of the made tile', ({ id, body }) => {
    const { artwork, problems } = parseArtwork(fileOf(id))
    expect(problems).toEqual([])
    const made = read(madeTile(id))
    const before = (artwork as Artwork).elements.filter((element) => element.role !== 'mark')
    expect(before).toEqual(made.elements.filter((element) => element.role !== 'mark'))
    expect(before.map((element) => element.role)).toEqual(['body', 'detail'])
    expect((artwork as Artwork).elements.slice(0, before.length)).toEqual(before)
    expect(before[0].fill).toBe(body)
    expect((artwork as Artwork).bodyFill).toBe(body)
  })

  it.each(MARKS)('$id: the mark is $forms plain forms in the one ink of the made sign, none thinner than 4 units, painted inside the square of the sign', ({ id, forms }) => {
    const marks = marksOf(read(fileOf(id)))
    const [madeSign] = marksOf(read(madeTile(id)))
    expect(marks).toHaveLength(forms)
    expect(forms).toBeGreaterThanOrEqual(1)
    expect(forms).toBeLessThanOrEqual(6)
    for (const mark of marks) {
      expect(mark).toMatchObject({ fill: null, stroke: madeSign.stroke, lineCap: 'round', lineJoin: 'round', opacity: 1 })
      expect(mark.strokeWidth).toBeGreaterThanOrEqual(THINNEST)
      const box = boxOf(pointsOf(mark))
      const reach = mark.strokeWidth / 2
      expect(box.left - reach).toBeGreaterThanOrEqual(ROOM.left)
      expect(box.top - reach).toBeGreaterThanOrEqual(ROOM.top)
      expect(box.right + reach).toBeLessThanOrEqual(ROOM.right)
      expect(box.bottom + reach).toBeLessThanOrEqual(ROOM.bottom)
    }
  })

  it.each(MARKS)('$id: the tile has the size of the made tile, so a laid shape keeps its size', ({ id }) => {
    const drawn = read(fileOf(id))
    const made = read(madeTile(id))
    expect([drawn.width, drawn.depth, drawn.height]).toEqual([made.width, made.depth, made.height])
  })

  it.each(MARKS)('$id: with a fill and a mark colour of a person the body is painted in the fill and every form of the mark in the mark colour', ({ id, forms }) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: 'tiles', layerId: 'a-layer', style: { fill: MOSS, markColor: PEACH } })) as Artwork
    expect(painted.bodyFill).toBe(MOSS)
    expect(painted.elements.find((element) => element.role === 'body')).toMatchObject({ fill: MOSS })
    expect(marksOf(painted).map((mark) => mark.stroke)).toEqual(Array.from({ length: forms }, () => PEACH))
  })

  it.each(MARKS)('$id: but for the lines of its mark the file is the text of the made tile', ({ id }) => {
    expect(withoutMark(fileOf(id))).toBe(withoutMark(madeTile(id)))
    expect(fileOf(id)).not.toBe(madeTile(id))
  })

  it.each(MARKS)('$id: every icon set but Classic shapes shows a picture that holds the mark', ({ id, forms }) => {
    const sets = shapeThemes().filter((set) => set.id !== CLASSIC_THEME)
    expect(sets.length).toBeGreaterThan(1)
    const ofIconTiles = marksOf(read(fileOf(id))).map((mark) => mark.geometry)
    for (const set of sets) {
      const marks = marksOf(packArtwork(`${set.id}/${id}`) as Artwork)
      expect(marks, set.id).toHaveLength(forms)
      expect(marks.map((mark) => mark.geometry), set.id).toEqual(ofIconTiles)
    }
  })
})

describe('what makes each mark the drawing that it is', () => {
  it('Grok Bot: one ring and one straight stroke whose two ends lie outside the ring and whose middle lies inside it', () => {
    const [ring, stroke] = marksOf(read(fileOf('grok-bot')))
    expect(ring.tag).toBe('circle')
    const middle = { x: Number(ring.geometry.cx), y: Number(ring.geometry.cy) }
    const outer = Number(ring.geometry.r) + ring.strokeWidth / 2
    const inner = Number(ring.geometry.r) - ring.strokeWidth / 2
    const [line] = flattenElement(stroke.tag, stroke.geometry)
    expect(flattenElement(stroke.tag, stroke.geometry)).toHaveLength(1)
    expect(line.closed).toBe(false)
    expect(line.points).toHaveLength(2)
    const [from, to] = line.points
    // From the lower left to the upper right.
    expect(from.x).toBeLessThan(to.x)
    expect(from.y).toBeGreaterThan(to.y)
    expect(far(from, middle) - stroke.strokeWidth / 2).toBeGreaterThan(outer)
    expect(far(to, middle) - stroke.strokeWidth / 2).toBeGreaterThan(outer)
    expect(far({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, middle)).toBeLessThan(inner)
  })

  it('Meta Muse: two closed loops that share one point, the left loop at least a third wider and a third taller than the right', () => {
    const loops = marksOf(read(fileOf('meta-muse'))).map((mark) => flattenElement(mark.tag, mark.geometry))
    expect(loops.map((rings) => rings.length)).toEqual([1, 1])
    const [left, right] = loops.map(([ring]) => ring)
    expect([left.closed, right.closed]).toEqual([true, true])
    const shared = left.points[0]
    expect(right.points[0]).toEqual(shared)
    const [leftBox, rightBox] = [boxOf(left.points), boxOf(right.points)]
    expect(leftBox.right).toBeCloseTo(shared.x, 5)
    expect(rightBox.left).toBeCloseTo(shared.x, 5)
    expect(leftBox.width).toBeGreaterThanOrEqual((rightBox.width * 4) / 3)
    expect(leftBox.height).toBeGreaterThanOrEqual((rightBox.height * 4) / 3)
  })
})

/** A tile drawn with its shape whose sign alone gave way to a mark: everything before the mark is the tile as it was. */
interface TurnedSign {
  id: string
  /** The fill of the body, from the file of the shape. */
  body: string
  /** A tile of the same outline: the two share every element before the mark but for its colours. */
  like: string
  /** Where the mark stands, in the units of the tile. */
  room: { left: number; top: number; right: number; bottom: number }
  /** How many plain forms the mark is. */
  forms: number
}

const SIGNS_TURNED: readonly TurnedSign[] = [
  // A block seen from a corner: a six-sided outline, and its right face filled so that it stands as a wedge.
  { id: 'cursor', body: '#2b313c', like: 'chatgpt-desktop', room: { left: 48, top: 28.5, right: 102, bottom: 76.5 }, forms: 2 },
]

/** A fill and a mark colour that no tile of the app has. */
const BARK = '#5b3a1e'
const FROST = '#bfe8ff'

const ICON_TILES = 'tiles'
const tileOf = (id: string): Artwork => packArtwork(`${ICON_TILES}/${id}`) as Artwork
const beforeMark = (artwork: Artwork): ArtElement[] => artwork.elements.filter((element) => element.role !== 'mark')
const same = (a: Point, b: Point): boolean => far(a, b) < 1e-6
/** The corners of a closed form, its first point said once. */
const cornersOf = (element: ArtElement): Point[] => {
  const [ring] = flattenElement(element.tag, element.geometry)
  return ring.points.filter((point, at) => at === 0 || !same(point, ring.points[0]))
}

describe('a tile drawn with its shape whose sign gave way to a mark that recalls a logo', () => {
  it.each(SIGNS_TURNED)('$id: the file is read with nothing wrong, and before its mark stands the window that $like has, with the body in its own fill', ({ id, body, like }) => {
    const { artwork, problems } = parseArtwork(fileOf(id))
    expect(problems).toEqual([])
    const before = beforeMark(artwork as Artwork)
    expect((artwork as Artwork).elements.slice(0, before.length)).toEqual(before)
    expect(before.map((element) => element.role)).toEqual(['body', 'detail', 'detail'])
    expect(before.map((element) => [element.tag, element.geometry])).toEqual(beforeMark(tileOf(like)).map((element) => [element.tag, element.geometry]))
    expect(before[0].fill).toBe(body)
    expect((artwork as Artwork).bodyFill).toBe(body)
  })

  it.each(SIGNS_TURNED)('$id: the mark is $forms plain forms in the ink of the lines of its window, a line none thinner than 4 units and a filled form with no line, inside a room of half the tile at the most', ({ id, room, forms }) => {
    const tile = tileOf(id)
    const marks = marksOf(tile)
    const ink = beforeMark(tile)[1].stroke
    expect(marks).toHaveLength(forms)
    expect(forms).toBeGreaterThanOrEqual(1)
    expect(forms).toBeLessThanOrEqual(6)
    expect(tile.elements.slice(-forms)).toEqual(marks)
    expect(room.right - room.left).toBeLessThanOrEqual(tile.width / 2)
    expect(room.bottom - room.top).toBeLessThanOrEqual(tile.depth / 2)
    for (const mark of marks) {
      expect(mark.opacity).toBe(1)
      if (mark.stroke === null) expect(mark.fill).toBe(ink)
      else {
        expect(mark).toMatchObject({ fill: null, stroke: ink, lineCap: 'round', lineJoin: 'round' })
        expect(mark.strokeWidth).toBeGreaterThanOrEqual(THINNEST)
      }
      const box = boxOf(pointsOf(mark))
      const reach = mark.stroke === null ? 0 : mark.strokeWidth / 2
      expect(box.left - reach).toBeGreaterThanOrEqual(room.left)
      expect(box.top - reach).toBeGreaterThanOrEqual(room.top)
      expect(box.right + reach).toBeLessThanOrEqual(room.right)
      expect(box.bottom + reach).toBeLessThanOrEqual(room.bottom)
    }
  })

  it.each(SIGNS_TURNED)('$id: the tile has the size of $like and of a new shape, so a laid shape keeps its size', ({ id, like }) => {
    const [drawn, alike] = [tileOf(id), tileOf(like)]
    expect([drawn.width, drawn.depth, drawn.height]).toEqual([alike.width, alike.depth, alike.height])
    expect(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer' }).size).toEqual({ width: drawn.width, depth: drawn.depth, height: drawn.height })
  })

  it.each(SIGNS_TURNED)('$id: with a fill and a mark colour of a person the body is painted in the fill, every form of the mark in the mark colour, and the lines of the window in the line of the fill', ({ id, forms }) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer', style: { fill: BARK, markColor: FROST } })) as Artwork
    expect(painted.bodyFill).toBe(BARK)
    expect(beforeMark(painted).map((element) => [element.role, element.fill, element.stroke])).toEqual([
      ['body', BARK, tileLine(BARK)],
      ['detail', null, tileLine(BARK)],
      ['detail', null, tileLine(BARK)],
    ])
    const source = marksOf(tileOf(id))
    expect(marksOf(painted).map((mark) => [mark.fill, mark.stroke])).toEqual(source.map((mark) => (mark.stroke === null ? [FROST, null] : [null, FROST])))
    expect(marksOf(painted)).toHaveLength(forms)
  })

  it.each(SIGNS_TURNED)('$id: every icon set but Icon tiles and Classic shapes shows a picture of its own that holds no form of the mark', ({ id }) => {
    const sets = shapeThemes().filter((set) => set.id !== CLASSIC_THEME && set.id !== ICON_TILES)
    expect(sets.length).toBeGreaterThan(1)
    const ofIconTiles = marksOf(tileOf(id)).map((mark) => mark.geometry)
    expect(ofIconTiles.length).toBeGreaterThan(0)
    for (const set of sets) {
      const picture = packArtwork(`${set.id}/${id}`)
      expect(picture, set.id).not.toBeNull()
      for (const element of (picture as Artwork).elements) expect(ofIconTiles, set.id).not.toContainEqual(element.geometry)
    }
  })
})

describe('what makes the mark of a turned sign the drawing that it is', () => {
  it('Cursor: a closed outline of six corners with a point at its top and at its foot, and one filled face of four corners: the middle of the outline and its three corners to the right', () => {
    const [outline, face] = marksOf(tileOf('cursor'))
    expect([outline.stroke === null, face.stroke === null]).toEqual([false, true])
    expect(flattenElement(outline.tag, outline.geometry).map((ring) => ring.closed)).toEqual([true])
    expect(flattenElement(face.tag, face.geometry).map((ring) => ring.closed)).toEqual([true])
    const corners = cornersOf(outline)
    expect(corners).toHaveLength(6)
    const box = boxOf(corners)
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    // One corner alone at the top and one alone at the foot, both over the middle: the block is seen from a corner.
    expect(corners.filter((corner) => corner.y === box.top)).toEqual([{ x: middle.x, y: box.top }])
    expect(corners.filter((corner) => corner.y === box.bottom)).toEqual([{ x: middle.x, y: box.bottom }])
    const toTheRight = corners.filter((corner) => corner.x > middle.x)
    expect(toTheRight).toHaveLength(2)
    const faceCorners = cornersOf(face)
    expect(faceCorners).toHaveLength(4)
    const wanted = [...toTheRight, { x: middle.x, y: box.bottom }, middle]
    for (const corner of wanted) expect(faceCorners.some((point) => same(point, corner)), JSON.stringify(corner)).toBe(true)
    // The two other faces stay open: nothing of the mark is filled left of the middle or above the upper right corner.
    expect(Math.min(...faceCorners.map((corner) => corner.x))).toBe(middle.x)
    expect(Math.min(...faceCorners.map((corner) => corner.y))).toBe(Math.min(...toTheRight.map((corner) => corner.y)))
  })
})

/** A mark of Icon tiles drawn bolder: the drawing that it was, in a heavier line and a wider room. */
interface BolderMark {
  id: string
  /** The fill of the body, as the tile had it before. */
  body: string
  /** A tile of the same outline, which has every element before the mark but for its colours. */
  like: string
  /** Where the mark stands, in the units of the tile. */
  room: { left: number; top: number; right: number; bottom: number }
  /** The thinnest line of a stroked form and the narrowest side of a filled form. */
  thinnest: number
  /** The least clear gap between two forms; null where the forms meet in one middle. */
  gap: number | null
  /** How wide and how high the mark was before, with half its line: the bolder mark is no smaller. */
  was: { width: number; height: number }
}

const BOLDER: readonly BolderMark[] = [
  // A burst: rays from one middle, long and short in turn, uneven like a spark drawn by hand.
  { id: 'claude-code', body: '#d97757', like: 'gemini-cli', room: { left: 17, top: 13, right: 127, bottom: 69 }, thinnest: 9, gap: null, was: { width: 53.5, height: 51.13 } },
  // The same drawing on the screen of Claude Platform.
  { id: 'claude-platform', body: '#d97757', like: 'gemini-cli', room: { left: 17, top: 13, right: 127, bottom: 69 }, thinnest: 9, gap: null, was: { width: 53.5, height: 51.13 } },
  // A pinwheel: four pills round an open middle, two upright and two level, each with a dot beside its outer end.
  { id: 'slack', body: '#7b2a86', like: 'teams', room: { left: 20, top: 20, right: 80, bottom: 80 }, thinnest: 10, gap: 5, was: { width: 48, height: 48 } },
  // Four upright bars of one height and, right of them at half height, one short bar.
  { id: 'clickhouse', body: '#faff69', like: 'databricks', room: { left: 13, top: 36, right: 75, bottom: 90 }, thinnest: 6.5, gap: 5.5, was: { width: 44, height: 38 } },
]

/** A fill and a mark colour that no tile of the app has. */
const WINE = '#6a1f4b'
const LIME = '#c9f27b'

/** One form of a mark: a ring of its element, and how far its line reaches past it. */
interface MarkForm {
  ring: Ring
  reach: number
  stroked: boolean
}
const formsOf = (tile: Artwork): MarkForm[] =>
  marksOf(tile).flatMap((mark) => flattenElement(mark.tag, mark.geometry).map((ring) => ({ ring, reach: mark.stroke === null ? 0 : mark.strokeWidth / 2, stroked: mark.stroke !== null })))
const toSegment = (point: Point, from: Point, to: Point): number => {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const along = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy)))
  return far(point, { x: from.x + along * dx, y: from.y + along * dy })
}
const segmentsOf = ({ points, closed }: Ring): [Point, Point][] => points.map((point, at): [Point, Point] => [point, points[(at + 1) % points.length]]).slice(0, closed ? points.length : -1)
const pointsToRing = (points: readonly Point[], ring: Ring): number => Math.min(...points.flatMap((point) => segmentsOf(ring).map(([from, to]) => toSegment(point, from, to))))
/** The clear room between two forms that do not cross, each with half its line. */
const clearBetween = (a: MarkForm, b: MarkForm): number => Math.min(pointsToRing(a.ring.points, b.ring), pointsToRing(b.ring.points, a.ring)) - a.reach - b.reach
/** Where the lines through two strokes cross. */
const crossing = ([a, b]: Point[], [c, d]: Point[]): Point => {
  const along = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / ((b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x))
  return { x: a.x + along * (b.x - a.x), y: a.y + along * (b.y - a.y) }
}
/** How far a point lies off the line through two others. */
const offLine = (point: Point, from: Point, to: Point): number => Math.abs((to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x)) / far(from, to)


describe('a mark of Icon tiles drawn bolder so that it is told where its tile is small', () => {
  it.each(BOLDER)('$id: the file is read with nothing wrong, and before its one mark stands the tile that it was, with the body in its fill', ({ id, body, like }) => {
    const { artwork, problems } = parseArtwork(fileOf(id))
    expect(problems).toEqual([])
    const tile = artwork as Artwork
    const before = beforeMark(tile)
    expect(marksOf(tile)).toHaveLength(1)
    expect(tile.elements.slice(0, before.length)).toEqual(before)
    expect(before.map((element) => [element.tag, element.geometry])).toEqual(beforeMark(tileOf(like)).map((element) => [element.tag, element.geometry]))
    expect(before[0]).toMatchObject({ role: 'body', fill: body })
    expect(tile.bodyFill).toBe(body)
  })

  it.each(BOLDER)('$id: a stroked form has a line of $thinnest units or more with round ends and joins, and a filled form is that much or more across its narrow side', ({ id, thinnest }) => {
    const tile = tileOf(id)
    for (const mark of marksOf(tile)) {
      expect(mark.opacity).toBe(1)
      if (mark.stroke === null) continue
      expect(mark).toMatchObject({ fill: null, lineCap: 'round', lineJoin: 'round' })
      expect(mark.strokeWidth).toBeGreaterThanOrEqual(thinnest)
    }
    for (const { ring, stroked } of formsOf(tile)) {
      if (stroked) continue
      const box = boxOf(ring.points)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(thinnest)
    }
  })

  it.each(BOLDER.filter(({ gap }) => gap !== null))('$id: between any two forms of the mark stand $gap clear units or more', ({ id, gap }) => {
    const forms = formsOf(tileOf(id))
    expect(forms.length).toBeGreaterThan(1)
    forms.forEach((form, at) => {
      for (const other of forms.slice(at + 1)) expect(clearBetween(form, other)).toBeGreaterThanOrEqual(gap as number)
    })
  })

  it.each(BOLDER)('$id: every point of the mark with half its line lies inside its room, and the mark is no smaller across or down than it was', ({ id, room, was }) => {
    const forms = formsOf(tileOf(id))
    const boxes = forms.map(({ ring, reach }) => {
      const box = boxOf(ring.points)
      return { left: box.left - reach, top: box.top - reach, right: box.right + reach, bottom: box.bottom + reach }
    })
    const whole = { left: Math.min(...boxes.map((box) => box.left)), top: Math.min(...boxes.map((box) => box.top)), right: Math.max(...boxes.map((box) => box.right)), bottom: Math.max(...boxes.map((box) => box.bottom)) }
    expect(whole.left).toBeGreaterThanOrEqual(room.left)
    expect(whole.top).toBeGreaterThanOrEqual(room.top)
    expect(whole.right).toBeLessThanOrEqual(room.right)
    expect(whole.bottom).toBeLessThanOrEqual(room.bottom)
    expect(whole.right - whole.left).toBeGreaterThanOrEqual(was.width)
    expect(whole.bottom - whole.top).toBeGreaterThanOrEqual(was.height)
  })

  it.each(BOLDER)('$id: with a fill and a mark colour of a person the body is painted in the fill and every form of the mark, as it is drawn, in the mark colour', ({ id }) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer', style: { fill: WINE, markColor: LIME } })) as Artwork
    expect(painted.bodyFill).toBe(WINE)
    expect(painted.elements.find((element) => element.role === 'body')).toMatchObject({ fill: WINE })
    const source = marksOf(tileOf(id))
    expect(marksOf(painted).map((mark) => [mark.fill, mark.stroke])).toEqual(source.map((mark) => (mark.stroke === null ? [LIME, null] : [null, LIME])))
    expect(marksOf(painted).map((mark) => mark.geometry)).toEqual(source.map((mark) => mark.geometry))
  })

  it.each(BOLDER)('$id: the tile has the size of a new shape of its product, so a laid shape keeps its size', ({ id }) => {
    const drawn = tileOf(id)
    expect(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer' }).size).toEqual({ width: drawn.width, depth: drawn.depth, height: drawn.height })
  })

  it.each(BOLDER)('$id: every icon set but Icon tiles and Classic shapes shows a picture that holds no form of the mark', ({ id }) => {
    const sets = shapeThemes().filter((set) => set.id !== CLASSIC_THEME && set.id !== ICON_TILES)
    expect(sets.length).toBeGreaterThan(1)
    const ofIconTiles = marksOf(tileOf(id)).map((mark) => mark.geometry)
    expect(ofIconTiles.length).toBeGreaterThan(0)
    for (const set of sets) {
      const look = conceptLook(conceptById(id)!, set.id)
      const picture = look.kind === 'art' ? packArtwork(look.art) : null
      expect(picture, set.id).not.toBeNull()
      for (const element of (picture as Artwork).elements) expect(ofIconTiles, set.id).not.toContainEqual(element.geometry)
    }
  })
})

/** A mark drawn anew as solid forms: every form of its one element is filled and lined in one ink. */
const SOLID_AND_APART: readonly BolderMark[] = [
  // An iceberg at its water line: a peak over a level stroke and, under the stroke, a wider and higher mass.
  { id: 'iceberg-table', body: '#8fd3f4', like: 'delta-table', room: { left: 16, top: 16, right: 80, bottom: 80 }, thinnest: 6, gap: 5, was: { width: 60, height: 61 } },
]

/** A fill and a mark colour that no tile of the app has. */
const SLATE = '#2f4858'
const CORAL = '#ff8a65'

describe('a mark of Icon tiles drawn anew as solid forms that stand apart', () => {
  it.each(SOLID_AND_APART)('$id: the file is read with nothing wrong, and before its one mark stands the tile that it was, with the body in its fill', ({ id, body, like }) => {
    const { artwork, problems } = parseArtwork(fileOf(id))
    expect(problems).toEqual([])
    const tile = artwork as Artwork
    const before = beforeMark(tile)
    expect(marksOf(tile)).toHaveLength(1)
    expect(tile.elements.slice(0, before.length)).toEqual(before)
    expect(before.map((element) => [element.tag, element.geometry])).toEqual(beforeMark(tileOf(like)).map((element) => [element.tag, element.geometry]))
    expect(before[0]).toMatchObject({ role: 'body', fill: body })
    expect(tile.bodyFill).toBe(body)
  })

  it.each(SOLID_AND_APART)('$id: the mark is filled and lined in one ink, in a line of $thinnest units or more with round ends and joins', ({ id, thinnest }) => {
    const [mark] = marksOf(tileOf(id))
    expect(mark.stroke).not.toBeNull()
    expect(mark).toMatchObject({ opacity: 1, fill: mark.stroke, lineCap: 'round', lineJoin: 'round' })
    expect(mark.strokeWidth).toBeGreaterThanOrEqual(thinnest)
  })

  it.each(SOLID_AND_APART)('$id: every form of the mark is closed, so that in 3D each one stands on the tile, in the one slab of the mark with its line', ({ id }) => {
    const tile = tileOf(id)
    const forms = formsOf(tile)
    expect(forms.map(({ ring }) => ring.closed)).toEqual(forms.map(() => true))
    const slabs = buildRelief(tile, createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer' }).size).layers.filter((layer) => layer.role === 'mark')
    expect(slabs).toHaveLength(1)
    expect(slabs[0].regions).toHaveLength(forms.length)
    expect(slabs[0].outline).not.toBeNull()
  })

  it.each(SOLID_AND_APART)('$id: between any two forms of the mark stand $gap clear units or more', ({ id, gap }) => {
    const forms = formsOf(tileOf(id))
    expect(forms.length).toBeGreaterThan(1)
    forms.forEach((form, at) => {
      for (const other of forms.slice(at + 1)) expect(clearBetween(form, other)).toBeGreaterThanOrEqual(gap as number)
    })
  })

  it.each(SOLID_AND_APART)('$id: every point of the mark with half its line lies inside its room, and the mark is no smaller across or down than it was', ({ id, room, was }) => {
    const reached = formsOf(tileOf(id)).flatMap(({ ring, reach }) => ring.points.flatMap((point) => [{ x: point.x - reach, y: point.y - reach }, { x: point.x + reach, y: point.y + reach }]))
    const whole = boxOf(reached)
    expect(whole.left).toBeGreaterThanOrEqual(room.left)
    expect(whole.top).toBeGreaterThanOrEqual(room.top)
    expect(whole.right).toBeLessThanOrEqual(room.right)
    expect(whole.bottom).toBeLessThanOrEqual(room.bottom)
    expect(whole.width).toBeGreaterThanOrEqual(was.width)
    expect(whole.height).toBeGreaterThanOrEqual(was.height)
  })

  it.each(SOLID_AND_APART)('$id: with a fill and a mark colour of a person the body is painted in the fill, and the line and the fill of the mark both in the mark colour', ({ id }) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer', style: { fill: SLATE, markColor: CORAL } })) as Artwork
    expect(painted.bodyFill).toBe(SLATE)
    expect(painted.elements.find((element) => element.role === 'body')).toMatchObject({ fill: SLATE })
    expect(marksOf(painted).map((mark) => [mark.fill, mark.stroke])).toEqual([[CORAL, CORAL]])
    expect(marksOf(painted).map((mark) => mark.geometry)).toEqual(marksOf(tileOf(id)).map((mark) => mark.geometry))
  })

  it.each(SOLID_AND_APART)('$id: the tile has the size of a new shape of its product, so a laid shape keeps its size', ({ id }) => {
    const drawn = tileOf(id)
    expect(createNode({ concept: id, theme: ICON_TILES, layerId: 'a-layer' }).size).toEqual({ width: drawn.width, depth: drawn.depth, height: drawn.height })
  })

  it.each(SOLID_AND_APART)('$id: every icon set but Icon tiles and Classic shapes shows a picture that holds no form of the mark', ({ id }) => {
    const sets = shapeThemes().filter((set) => set.id !== CLASSIC_THEME && set.id !== ICON_TILES)
    expect(sets.length).toBeGreaterThan(1)
    const ofIconTiles = marksOf(tileOf(id)).map((mark) => mark.geometry)
    expect(ofIconTiles.length).toBeGreaterThan(0)
    for (const set of sets) {
      const look = conceptLook(conceptById(id)!, set.id)
      const picture = look.kind === 'art' ? packArtwork(look.art) : null
      expect(picture, set.id).not.toBeNull()
      for (const element of (picture as Artwork).elements) expect(ofIconTiles, set.id).not.toContainEqual(element.geometry)
    }
  })
})

describe('what makes each bolder mark the drawing that it is', () => {
  it.each([
    { id: 'claude-code', rays: 6 },
    { id: 'claude-platform', rays: 6 },
  ])('$id: $rays rays, each one straight stroke that begins at the hub and points away from one middle, long and short in turn', ({ id, rays }) => {
    const [mark] = marksOf(tileOf(id))
    const strokes = flattenElement(mark.tag, mark.geometry)
    expect(strokes).toHaveLength(rays)
    for (const stroke of strokes) expect([stroke.closed, stroke.points.length]).toEqual([false, 2])
    const middle = crossing(strokes[0].points, strokes[1].points)
    const reaches = strokes.map(({ points: [from, to] }) => {
      expect(offLine(middle, from, to)).toBeLessThan(0.05)
      expect(far(from, middle)).toBeLessThan(mark.strokeWidth / 2)
      expect(far(to, middle)).toBeGreaterThan(mark.strokeWidth)
      return far(to, middle)
    })
    reaches.forEach((reach, at) => {
      const beside = [reaches[(at + 1) % rays], reaches[(at + rays - 1) % rays]]
      if (at % 2 === 0) expect(reach).toBeGreaterThan(Math.max(...beside))
      else expect(reach).toBeLessThan(Math.min(...beside))
    })
  })

  it('Slack: four forms at least twice as long as across, two upright and two level, and four round forms, none on the middle of the room, each long form with a round form beside it the same way round', () => {
    const { room } = BOLDER.find(({ id }) => id === 'slack')!
    const [mark] = marksOf(tileOf('slack'))
    expect(mark.stroke).toBeNull()
    const rings = flattenElement(mark.tag, mark.geometry)
    expect(rings.map((ring) => ring.closed)).toEqual(Array.from({ length: 8 }, () => true))
    const boxes = rings.map((ring) => boxOf(ring.points))
    const upright = boxes.filter((box) => box.height >= 2 * box.width)
    const level = boxes.filter((box) => box.width >= 2 * box.height)
    const round = boxes.filter((box) => Math.abs(box.width - box.height) < 0.1)
    expect([upright.length, level.length, round.length]).toEqual([2, 2, 4])
    const middle = { x: (room.left + room.right) / 2, y: (room.top + room.bottom) / 2 }
    for (const box of boxes) expect(box.left <= middle.x && middle.x <= box.right && box.top <= middle.y && middle.y <= box.bottom).toBe(false)
    const centre = (box: (typeof boxes)[number]): Point => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 })
    const dots = round.map(centre)
    const turns = [...upright, ...level].map(centre).map((arm) => {
      const [dot] = [...dots].sort((a, b) => far(a, arm) - far(b, arm))
      return Math.sign((arm.x - middle.x) * (dot.y - middle.y) - (arm.y - middle.y) * (dot.x - middle.x))
    })
    expect(turns).toEqual([turns[0], turns[0], turns[0], turns[0]])
    expect(turns[0]).not.toBe(0)
  })

  it('ClickHouse: four upright strokes of one height at one pitch and, right of them at the same pitch and at half their height, one stroke a third as high at the most', () => {
    const [mark] = marksOf(tileOf('clickhouse'))
    const strokes = flattenElement(mark.tag, mark.geometry)
    expect(strokes).toHaveLength(5)
    for (const stroke of strokes) expect([stroke.closed, stroke.points.length, stroke.points[0].x]).toEqual([false, 2, stroke.points[1].x])
    const bars = strokes.map(({ points: [from, to] }) => ({ x: from.x, top: Math.min(from.y, to.y), foot: Math.max(from.y, to.y) }))
    const [first, short] = [bars[0], bars[4]]
    for (const bar of bars.slice(0, 4)) expect([bar.top, bar.foot]).toEqual([first.top, first.foot])
    const pitch = bars[1].x - first.x
    expect(pitch).toBeGreaterThan(0)
    bars.slice(1).forEach((bar, at) => expect(bar.x - bars[at].x).toBeCloseTo(pitch, 6))
    expect(short.foot - short.top).toBeLessThanOrEqual((first.foot - first.top) / 3)
    expect((short.top + short.foot) / 2).toBeCloseTo((first.top + first.foot) / 2, 6)
  })

  it('Iceberg table: three closed forms one over the other: a form with one point at its top, a level bar that reaches past both others on both sides, and under it a form wider and higher than the upper', () => {
    const [{ gap }] = SOLID_AND_APART
    const [peak, water, mass] = formsOf(tileOf('iceberg-table')).sort((a, b) => boxOf(a.ring.points).top - boxOf(b.ring.points).top)
    const [upper, stroke, lower] = [peak, water, mass].map(({ ring }) => boxOf(ring.points))
    expect(peak.ring.points.filter((point) => point.y === upper.top)).toHaveLength(1)
    // The water line is a bar of four corners, thinner than its own line and far wider than high.
    expect(water.ring.points).toHaveLength(4)
    expect(stroke.height).toBeLessThan(water.reach)
    expect(stroke.width).toBeGreaterThan(8 * (stroke.height + 2 * water.reach))
    // The peak ends over the bar and the mass begins under it, each with half its line: neither touches the water.
    expect(stroke.top - water.reach - (upper.bottom + peak.reach)).toBeGreaterThanOrEqual(gap as number)
    expect(lower.top - mass.reach - (stroke.bottom + water.reach)).toBeGreaterThanOrEqual(gap as number)
    expect(lower.width).toBeGreaterThan(upper.width)
    expect(lower.height).toBeGreaterThan(upper.height)
    for (const form of [upper, lower]) {
      expect(stroke.left).toBeLessThan(form.left)
      expect(stroke.right).toBeGreaterThan(form.right)
    }
  })
})
