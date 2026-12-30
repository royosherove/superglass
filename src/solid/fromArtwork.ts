/**
 * A PICTURE THAT STANDS: the fills and the lines of an artwork as raised outlines, the form a figure is kept in
 * (./parts.ts). A line with a width is a band as wide as it is (./band.ts), over the fill that it runs round.
 * Whoever calls it has read the picture already; nothing of its text comes this far.
 *
 * One outline for each region that is painted, with its own holes. The picture is measured by what it draws and not by its
 * frame: it is fitted into the width and the height that were asked for, never stretched, and stood about its
 * middle. A colour drawn over another begins a step further out and ends a step further out, so that no two colours
 * share a face, seen from the front, from behind or in the flat view.
 *
 * SAFETY. The picture may be hostile. The lines and the points it draws are counted before they are held against
 * each other, whatever they can multiply draws on `work`, and a picture past a bound is refused with its numbers.
 */
import { flattenElement, flattenPath, pointInRing, ringArea, toRegions } from '../art/flatten'
import type { Point, Region, Ring } from '../art/flatten'
import type { ArtElement, Artwork } from '../art/parse'
import { simplifyRing } from '../art/relief'
import { APART, asPainted, united } from '../art/unite'
import type { Color } from '../model/types'
import { bandOf } from './band'
import { turner } from './build'
import { crosses, turnOf } from './crossing'
import { PARTS_LIMITS } from './parts'
import type { ShapePart, Triple } from './parts'
import * as words from './words'

/** How a picture is to stand, each as it was asked for; what is left out is the picture's own to say. */
export interface Stance {
  /** Width, height and thickness, standing. */
  size?: Triple
  /** The middle of the picture. */
  at?: Triple
  /** Degrees about x, y and z, about that middle; none stands it upright, facing the reader. */
  turn?: Triple
  /** One colour for all of it. */
  colour?: Color
  /** How solid all of it is seen, on top of what the picture says of each shape. */
  opacity?: number
  /** How far the edges of all of it are rounded. */
  bevel?: number
}

export type StoodUp =
  /** `drawn`: how wide and how deep what stands is drawn in the picture, its lines with their width: the frame may be wider. */
  | { ok: true; parts: ShapePart[]; colours: Color[]; said: string[]; drawn: { width: number; depth: number } }
  | { ok: false; problem: string }

/** The longer side of a picture that nobody gave a size, and how thick it is for that. */
const USUAL_SIDE = 240
const THICKNESS = 0.1

/** How far a colour stands out over the one it is drawn on, as a share of the thickness; all the steps take half of it at the most. */
const STEP = 0.1
const ALL_STEPS = 0.5

/** Closed lines and points of one picture. A figure of `PARTS_LIMITS` holds fewer of both. */
const MOST_LINES = 1000
const MOST_POINTS = 100_000
/** Points held against each other for one step of the work of a batch. */
const HELD_A_STEP = 256
/** Points of rings that are sorted into one another for one step. */
const NESTED_A_STEP = 64
/** Points of curves that are drawn for one step. */
const POINTS_DRAWN_A_STEP = 1

/** A loop that an outline makes by crossing itself is said where it is this share of the picture: a smaller one is a rounded number's. */
const LOOP_SAID = 0.001

/** How far a round corner or end of a line is drawn from the true circle, for a picture that stands in its usual size. */
const ROUND = 0.2

/** What of a picture is fainter than this is not seen, and what is no fainter than the other is solid. */
const LEAST_SEEN = 0.005
const LEAST_SOLID = 0.995

/** How little of a picture faces the reader, as a share of all of it, where the answer says so. */
const EDGE_ON = 0.35

/** How far an outline may be moved to be written shorter, as a share of the picture's longer side: the least that lets it fit. */
const TOLERANCES = [0.0004, 0.001, 0.002, 0.004] as const
/** Characters of path that all the outlines of a picture may have: what is left of the form is for what stands around them. */
const ALL_PATHS = PARTS_LIMITS.text * 0.8

/** What one fill or one line paints: its regions, its colour, how solid it is seen and how many colours it lies over. */
interface Fill {
  regions: Region[]
  colour: Color
  opacity: number
  box: Extent
  level: number
}

interface Extent {
  left: number
  top: number
  right: number
  bottom: number
}

/** Stands a picture up, or says why it cannot stand. `work` is what is left of the steps of a batch. */
export function standUp(art: Artwork, stance: Stance, work: { left: number }): StoodUp {
  const stood = standing(art.elements, art, stance, work)
  const fills = art.elements.filter((e) => e.fill !== null).map((e): ArtElement => ({ ...e, stroke: null }))
  const lines = art.elements.filter((e) => e.stroke !== null).length
  if (stood.ok || work.left <= 0 || lines === 0 || fills.length === 0) return stood
  // With its lines it is more than a figure takes: its fills may stand alone, as the answer then says.
  const alone = standing(fills, art, stance, work)
  return alone.ok ? { ...alone, said: [words.svgLinesLeftOut(lines), ...alone.said] } : stood
}

function standing(elements: readonly ArtElement[], art: Artwork, stance: Stance, work: { left: number }): StoodUp {
  const refused = (problem: string): StoodUp => ({ ok: false, problem })
  // An icon counts in 24 units and stands ten times as large: its curves are drawn for the size at which it stands.
  const side = Math.max(art.width, art.depth)
  const closer = Math.max(1, USUAL_SIDE / side)
  const drawn = elements.filter((e) => e.opacity >= LEAST_SEEN).map((e) => ({ e, rings: flattenElement(e.tag, e.geometry, closer) }))
  const rings = drawn.reduce((sum, { rings: own }) => sum + own.length, 0)
  const points = drawn.reduce((sum, { rings: own }) => sum + pointsOf(own), 0)
  work.left -= Math.ceil(points / POINTS_DRAWN_A_STEP)
  if (rings > MOST_LINES) return refused(words.svgOutlines(rings, PARTS_LIMITS.parts))
  if (points > MOST_POINTS) return refused(words.svgPoints(points, MOST_POINTS))
  work.left -= drawn.reduce((sum, { rings: own }) => sum + Math.ceil(((own.length + 1) * pointsOf(own)) / HELD_A_STEP), 0)
  if (work.left <= 0) return refused(words.SVG_SPENT)

  // The outlines that no region stands for: they cross themselves so that their halves run against each other.
  let lost = 0
  // The lines that no band stands for: they cross themselves too often to be taken apart.
  let tangled = 0
  const fills = drawn.flatMap(({ e, rings: own }): Fill[] => {
    const painted: Fill[] = []
    if (work.left <= 0) return painted
    const paint = (regions: Region[], colour: Color): void => {
      if (regions.length > 0) painted.push({ regions, colour, opacity: e.opacity * (stance.opacity ?? 1), box: extentOf(regions.flatMap(({ outer }) => outer)), level: 0 })
    }
    if (e.fill !== null) {
      const { regions, lost: some } = regionsOf(own.filter((ring) => ring.points.length >= 3), e.fillRule, side, work)
      lost += some
      paint(regions, e.fill)
    }
    if (e.stroke !== null) {
      const band = bandOf(own.map((ring) => plain(ring, side * TOLERANCES[0], work)), { width: e.strokeWidth, cap: e.lineCap, join: e.lineJoin, tolerance: ROUND / closer }, work)
      if (!band) tangled++
      else paint(toRegions(band.map((points) => ({ points, closed: true }))), e.stroke)
    }
    return painted
  })
  if (work.left <= 0) return refused(words.SVG_SPENT)
  if (fills.length === 0) return refused(lost > 0 ? words.svgCrossed(lost) : tangled > 0 ? words.svgLinesLeftOut(tangled) : words.SVG_STANDS_NOT)
  const count = fills.reduce((sum, { regions }) => sum + regions.length, 0)
  if (count > PARTS_LIMITS.parts) return refused(words.svgOutlines(count, PARTS_LIMITS.parts))

  const ink = extentOf(fills.flatMap(({ box }) => [{ x: box.left, y: box.top }, { x: box.right, y: box.bottom }]))
  const [wide, tall] = [ink.right - ink.left, ink.bottom - ink.top]
  const scale = stance.size ? Math.min(stance.size[0] / wide, stance.size[1] / tall) : USUAL_SIDE / Math.max(wide, tall)
  const longer = Math.max(wide, tall) * scale
  const thick = stance.size ? stance.size[2] : longer * THICKNESS
  const middle: Point = { x: (ink.left + ink.right) / 2, y: (ink.top + ink.bottom) / 2 }
  const written = pathsOf(fills, (p) => ({ x: (p.x - middle.x) * scale, y: (p.y - middle.y) * scale }), longer, work)
  if ('problem' in written) return refused(written.problem)

  const highest = levelled(fills)
  const step = highest > 0 ? Math.min(thick * STEP, (thick * ALL_STEPS) / highest) : 0
  // As the outlines keep it: the bevel is held to half of this.
  const height = Math.round((thick - highest * step) * 1000) / 1000
  if (stance.bevel !== undefined && stance.bevel > thick / 2) return refused(words.svgBevel(thick / 2))
  const bevel = stance.bevel && Math.min(stance.bevel, height / 2)
  const place = placing(stance, [wide * scale, tall * scale, thick])
  const said = notKept(elements, tangled, written.simplified, lost + crossed(written.paths.flat(), wide * tall * scale * scale, work))
  if (place.edgeOn) said.push(words.SVG_EDGE_ON)
  if (stance.bevel && bevel && bevel < stance.bevel) said.push(words.svgBevelLess(Math.round(bevel * 100) / 100))
  const parts = fills.flatMap(({ colour, opacity, level }, index): ShapePart[] =>
    written.paths[index].map((path) => ({
      is: 'outline',
      at: place.foot(level * step),
      path,
      height,
      ...(place.turn && { turn: place.turn }),
      colour: stance.colour ?? colour,
      ...(opacity < LEAST_SOLID && { opacity: Math.max(opacity, LEAST_SEEN) }),
      ...(bevel && { bevel }),
    })),
  )
  return { ok: true, parts, colours: [...new Set(parts.map((part) => part.colour as Color))], said, drawn: { width: wide, depth: tall } }
}

const pointsIn = (rings: ReadonlyArray<readonly Point[]>): number => rings.reduce((sum, ring) => sum + ring.length, 0)
const pointsOf = (rings: readonly Ring[]): number => pointsIn(rings.map((ring) => ring.points))

function extentOf(points: readonly Point[]): Extent {
  const box: Extent = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const { x, y } of points) {
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
  }
  return box
}

/** What of a picture does not stand, or not as it is painted: a sentence each. */
function notKept(elements: readonly ArtElement[], tangled: number, simplified: boolean, crossing: number): string[] {
  return [
    ...(tangled > 0 ? [words.svgLinesLeftOut(tangled)] : []),
    ...(elements.some((e) => e.run) ? [words.SVG_GRADIENTS] : []),
    ...(crossing > 0 ? [words.svgCrossed(crossing)] : []),
    ...(simplified ? [words.SVG_SIMPLIFIED] : []),
  ]
}

/**
 * The filled regions of an element. Rings that cross or touch are united first, so that a door on the bottom edge of
 * a house is cut out of it. Of others `toRegions` asks of each ring where its first point lies, and takes a ring that
 * begins inside another and runs the same way for a part of that one. Here such a ring that reaches out of all the
 * others is a region of its own, with the holes that lie in it: what it paints beyond them would be missing.
 * `lost`: how many rings have no area by which they could be one.
 */
function regionsOf(rings: readonly Ring[], rule: ArtElement['fillRule'], side: number, work: { left: number }): { regions: Region[]; lost: number } {
  const meeting = united(rings.map((ring) => ring.points), asPainted(rule, side), work)
  if (meeting !== null && meeting !== APART) return { regions: toRegions(meeting.map((points) => ({ points, closed: true }))), lost: 0 }
  const flat = rings.filter((ring) => Math.abs(ringArea(ring.points)) < 1e-9)
  const lost = flat.filter((ring) => ring.points.some((p, i) => i > 1 && Math.abs(turnOf(ring.points[0], ring.points[1], p)) > 1e-9)).length
  const regions = toRegions(rings.filter((ring) => !flat.includes(ring)), rule)
  if (rule === 'evenodd' || rings.length < 2) return { regions, lost }
  const taken = new Set(regions.flatMap(({ outer, holes }) => [outer, ...holes]))
  for (const ring of rings) {
    if (taken.has(ring.points) || flat.includes(ring)) continue
    // Every point of it may be held against every other of the element.
    work.left -= Math.ceil((ring.points.length * pointsOf(rings)) / HELD_A_STEP)
    if (work.left <= 0) break
    const others = rings.filter((other) => other !== ring)
    if (ring.points.every((p) => others.some((other) => pointInRing(other.points, p)))) continue
    const way = Math.sign(ringArea(ring.points))
    const inIt = others.filter((other) => Math.sign(ringArea(other.points)) === -way && pointInRing(ring.points, other.points[0]))
    // Each of these is asked for a dozen of its corners which of the others it lies in.
    work.left -= Math.ceil(((inIt.length + 1) * (ring.points.length + pointsOf(inIt))) / NESTED_A_STEP)
    if (work.left <= 0) break
    regions.push(...toRegions([ring, ...inIt], rule))
  }
  return { regions, lost }
}

/** How many of the outlines cross themselves and make a loop that is seen: what lies in one may stand full where it is painted empty, or the other way round. */
function crossed(paths: readonly string[], area: number, work: { left: number }): number {
  return paths.filter((path) =>
    flattenPath(path).some(({ points }) => {
      work.left -= Math.ceil((points.length * points.length) / HELD_A_STEP)
      // Twice the area under the outline as far as each point: a loop is what stands between two of them, and its close.
      const under = [0]
      points.forEach((p, i) => under.push(under[i] + (i + 1 < points.length ? p.x * points[i + 1].y - points[i + 1].x * p.y : 0)))
      const whole = Math.abs(ringArea(points))
      return points.some((a, i) =>
        points.some((c, j) => {
          if (j < i + 2 || !crosses(a, points[i + 1], c, points[(j + 1) % points.length])) return false
          const loop = Math.abs(under[j] - under[i + 1] + c.x * points[i + 1].y - points[i + 1].x * c.y) / 2
          return Math.min(loop, Math.abs(whole - loop)) > area * LOOP_SAID
        }),
      )
    }),
  ).length
}

/** Gives each fill its level, one more than the highest of another colour that it is drawn over, and answers the highest. */
function levelled(fills: Fill[]): number {
  fills.forEach((fill, i) => {
    for (const under of fills.slice(0, i)) {
      if (overlap(fill.box, under.box)) fill.level = Math.max(fill.level, under.level + (alike(under, fill) ? 0 : 1))
    }
  })
  return Math.max(...fills.map(({ level }) => level))
}

/** Whether one of two fills would not be seen on the other. */
const alike = (a: Fill, b: Fill): boolean => a.colour === b.colour && a.opacity >= LEAST_SOLID && b.opacity >= LEAST_SOLID

const overlap = (a: Extent, b: Extent): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/* ----------------------------------------------------------------- the outlines as paths */

type Paths = { paths: string[][]; simplified: boolean } | { problem: string }

/** The path of every region of every fill, about the middle of the picture: at the least tolerance at which each fits its outline and all fit the form. */
function pathsOf(fills: readonly Fill[], place: (p: Point) => Point, longer: number, work: { left: number }): Paths {
  const placed = fills.map(({ regions }) => regions.map(({ outer, holes }) => ({ outer: outer.map(place), holes: holes.map((hole) => hole.map(place)) })))
  let longest = 0
  let all = 0
  for (const [index, tolerance] of TOLERANCES.entries()) {
    const paths = placed.map((regions) => regions.map((region) => pathOf(region, tolerance * longer, work)))
    if (work.left <= 0) return { problem: words.SVG_SPENT }
    const lengths = paths.flat().map((path) => path.length)
    longest = Math.max(...lengths)
    all = lengths.reduce((sum, length) => sum + length, 0)
    if (longest <= PARTS_LIMITS.pathChars && all <= ALL_PATHS) return { paths, simplified: index > 0 }
  }
  return { problem: longest > PARTS_LIMITS.pathChars ? words.svgPathTooLong(longest, PARTS_LIMITS.pathChars) : words.svgPathsTooLong(all, ALL_PATHS) }
}

/** A region as path data: its outer ring, then its holes. As it was drawn where a shorter form would not be read back as the same region and there is room for it. */
function pathOf({ outer, holes }: Region, tolerance: number, work: { left: number }): string {
  const shorter = (ring: Point[]): Point[] => {
    const near = thinned(ring, tolerance)
    // Simplifying goes through a ring by the square of its points at the most.
    work.left -= Math.ceil((near.length * near.length) / HELD_A_STEP)
    return work.left <= 0 ? near : simplifyRing(near, tolerance)
  }
  const least = tolerance * tolerance
  const kept = holes.map(shorter).filter((hole) => hole.length >= 3 && Math.abs(ringArea(hole)) > least)
  const path = [shorter(outer), ...kept].map(written).join('')
  work.left -= Math.ceil((kept.length * (outer.length + pointsIn(kept))) / HELD_A_STEP)
  const back = toRegions(flattenPath(path))
  if (back.length === 1 && back[0].holes.length === kept.length) return path
  const whole = [outer, ...holes].map(written).join('')
  return whole.length <= PARTS_LIMITS.pathChars ? whole : path
}

/** A line with no more points than it needs to be drawn: a curve comes in more stretches than its band shows. */
function plain({ points, closed }: Ring, tolerance: number, work: { left: number }): Ring {
  const near = points.length > 3 ? thinned(points, tolerance) : points
  // An open line keeps its end.
  if (!closed && near !== points && near[near.length - 1] !== points[points.length - 1]) near.push(points[points.length - 1])
  work.left -= Math.ceil((near.length * near.length) / HELD_A_STEP)
  return { points: work.left <= 0 ? near : simplifyRing(near, tolerance, near.map((_, i) => !closed && i === near.length - 1)), closed }
}

/** A ring without the points that stand closer than the tolerance to the one kept before them. */
function thinned(ring: Point[], tolerance: number): Point[] {
  let last = ring[0]
  const kept = ring.filter((p, i) => {
    if (i > 0 && Math.hypot(p.x - last.x, p.y - last.y) < tolerance) return false
    last = p
    return true
  })
  return kept.length >= 3 ? kept : ring
}

/** A closed ring as path data: a move, straight lines and a close. */
const written = (ring: readonly Point[]): string => `M${ring.map(({ x, y }) => `${short(x)} ${short(y)}`).join(' ')}Z`.replace(/ -/g, '-')
/** A number as a path of a figure writes it: to a hundredth, and closer where the figure is written small. */
const short = (n: number): number => (Math.abs(n) < 10 ? Math.round(n * 1000) / 1000 : Math.round(n * 100) / 100) || 0

/* ------------------------------------------------------------------------ where it stands */

type Turned = (p: Triple) => Triple

/**
 * Where the outlines of a picture go. An outline is drawn as seen from above and rises from its foot: turned about x
 * by a quarter it stands and faces the reader. The turn that was asked for comes on top of that, about the middle.
 * `edgeOn`: seen from the front, as the flat view sees a figure, the picture is no more than a bar.
 */
function placing({ at, turn }: Stance, [wide, tall, thick]: Triple): { turn: Triple | undefined; edgeOn: boolean; foot: (out: number) => Triple } {
  const asked = turner(turn)
  const upright = turner([90, 0, 0])
  const whole = anglesOf((p) => asked(upright(p)))
  // How far the turned picture reaches above its middle: with no place asked for, it stands on the base by that much.
  const [across, up, out] = [asked([1, 0, 0]), asked([0, 1, 0]), asked([0, 0, 1])]
  const half = (Math.abs(across[1]) * wide + Math.abs(up[1]) * tall + Math.abs(out[1]) * thick) / 2
  const [x, y, z] = at ?? [0, half, 0]
  return {
    turn: whole.some((degrees) => degrees !== 0) ? whole : undefined,
    edgeOn: Math.abs(out[2]) < EDGE_ON,
    foot: (level) => {
      const moved = asked([0, 0, level - thick / 2])
      return [x + moved[0], y + moved[1], z + moved[2]]
    },
  }
}

/** A turn as degrees about x, y and z, the way `turner` reads them: the matrix Rx · Ry · Rz taken apart. */
function anglesOf(turned: Turned): Triple {
  const [ex, ey, ez] = [turned([1, 0, 0]), turned([0, 1, 0]), turned([0, 0, 1])]
  const degrees = (radians: number): number => Math.round((radians * 180_000) / Math.PI) / 1000 || 0
  const level = Math.hypot(ex[0], ey[0])
  // Turned about y by a quarter, a turn about z is one about x: the whole of it is said about x.
  if (level < 1e-9) return [degrees(Math.atan2(ey[2], ey[1])), degrees(Math.atan2(ez[0], level)), 0]
  return [degrees(Math.atan2(-ez[1], ez[2])), degrees(Math.atan2(ez[0], level)), degrees(Math.atan2(-ey[0], ex[0]))]
}
