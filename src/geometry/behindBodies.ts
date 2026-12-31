import { artworkFor } from '../art/registry'
import { standsSolid } from '../art/standsSolid'
import { leastAndMost } from '../model/geometry'
import type { NodeItem, Vec2, Vec3 } from '../model/types'
import { standing, standsBefore } from './lineOfSight'
import type { Standing } from './lineOfSight'
import { pointInOutline, standingOutline } from './outline'
import { SOLID_FROM } from './standingBody'

/**
 * What of a drawing is behind the body of a shape, as an eye over it sees it: the letters of a name that lies flat,
 * and a shape itself. The stage asks which names it shows on a plate, and the check which ones nobody can read: both
 * by this one rule.
 */

/** The part of a shape, or of the words of a connector, that has to be behind other shapes. */
export const HIDDEN = 0.5
/** The part of the letters of one line of a name that has to be behind them: a name of six letters that lacks two is not read, nor one of three lines that lacks a word. */
export const NAME_HIDDEN = 0.25
/**
 * The part of a line of a name that its own shape has to be before. A shape lies along its name and takes the foot of
 * every letter first, which leaves none of them read: the foot of four letters in seven is enough.
 */
export const NAME_CUT = 0.15
/** Each line of a name is looked at in this many places along it and across it; one of several lines at each step along it once, at two heights in turn. */
const ALONG = 7
const ACROSS = 3
const ACROSS_ONE_OF_SEVERAL = 2
/** The part of a line of a name, from its top and from its foot, that the line of a connector may touch: the room over and under its letters. */
export const AIR = 0.2
/** A shape is looked at in this many places each way over the ground, and at these heights of its body. */
const OVER_THE_GROUND = 4
const AT_HEIGHTS = [0.15, 0.55, 0.95]
/**
 * How much of its height a shape fills for certain: a body with a round edge nearly all of it. A figure that narrows
 * upward, and a picture with gaps in it, or one that is not known here, less: the ground that they stand on is
 * mostly bare, so that rather too little is called hidden than too much.
 */
const FILLS = 0.95
const FILLS_NARROW = 0.6

/** A shape as what it hides. */
export interface Body extends Standing {
  node: NodeItem
  /** Its whole height, of which it fills the part up to `top` for certain. */
  height: number
}

/** How much of its height a shape fills for certain. */
function filledOf(node: NodeItem): number {
  if (node.kind === 'actor') return FILLS_NARROW
  if (node.kind !== 'art') return FILLS
  const art = artworkFor(node)
  return art && standsSolid(art) ? 1 : FILLS_NARROW
}

/** The body of a shape that stands at the height `base`; null for one that hides nothing for certain: flat, of parts, or seen through. */
export function bodyOnStage(node: NodeItem, base: number): Body | null {
  const { height } = node.size
  if (node.kind === 'zone' || node.kind === 'text' || node.parts || !(height > 2) || node.style.opacity < SOLID_FROM) return null
  return { node, height, ...standing(outlineOn(node).map((p) => ({ x: p.x + node.position.x, z: p.z + node.position.z })), base, base + height * filledOf(node)) }
}

/** The outline that each shape stands on, about its own middle: worked out once for a shape as it is, and asked about from every side. */
const outlines = new WeakMap<NodeItem, readonly Vec2[]>()
function outlineOn(node: NodeItem): readonly Vec2[] {
  let outline = outlines.get(node)
  if (!outline) outlines.set(node, (outline = standingOutline(node)))
  return outline
}

/** So far over the top of another shape a shape stands on it still, in units. */
const RESTS = 2

/** Whether a shape stands on or in another one, each at the height of its base: what is under its name is then the ground that it stands on. */
export function standsIn(own: NodeItem, base: number, other: NodeItem, under: number): boolean {
  return base >= under && base <= under + other.size.height + RESTS && pointInOutline(outlineOn(other), { x: own.position.x - other.position.x, z: own.position.z - other.position.z })
}

/** The corners of a name that lies level at the height `y`: north-west, north-east, south-east, south-west; and its lines. */
export interface NameLies {
  corners: readonly [Vec2, Vec2, Vec2, Vec2]
  y: number
  lines: readonly string[]
  /** How wide each line is, where that is known: the widest is as wide as the name, and a shorter one stands in the middle of it. */
  widths?: readonly number[]
}

/** The places of a name that are looked at, line by line: on its letters, not on the room over and under them, nor beside a short line. */
export function placesOnName({ corners: [nw, ne, , sw], y, lines, widths }: NameLies): Vec3[][] {
  const count = Math.max(lines.length, 1)
  const across = count > 1 ? ACROSS_ONE_OF_SEVERAL : ACROSS
  const widest = widths ? leastAndMost(widths).most : 0
  return Array.from({ length: count }, (_, line) => {
    const wide = widest > 0 ? widths![line] / widest : 1
    const places: Vec3[] = []
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < across; j++) {
        if (count > 1 && j !== i % across) continue
        const right = 0.5 + ((i + 0.5) / ALONG - 0.5) * wide
        const down = (line + AIR + ((j + 0.5) / across) * (1 - 2 * AIR)) / count
        places.push({ x: nw.x + (ne.x - nw.x) * right + (sw.x - nw.x) * down, y, z: nw.z + (ne.z - nw.z) * right + (sw.z - nw.z) * down })
      }
    }
    return places
  })
}

/** The shape that is before the most of some places, and the share of them that any shape is before. */
export interface Hider {
  by: NodeItem
  share: number
}

/** Of the shapes before each of these places, the one that is before the most of them, where some are before `least` or more of the places; else null. */
export function hiderOf(places: readonly Vec3[], least: number, before: (at: Vec3) => readonly NodeItem[]): Hider | null {
  const times = new Map<NodeItem, number>()
  let open = 0
  for (const at of places) {
    const hiders = before(at)
    // Most have nothing before them: no place more is asked than it takes to know that.
    if (hiders.length === 0 && ++open > places.length * (1 - least)) return null
    for (const node of hiders) times.set(node, (times.get(node) ?? 0) + 1)
  }
  if (times.size === 0) return null
  return { by: [...times].reduce((most, one) => (one[1] > most[1] ? one : most))[0], share: 1 - open / places.length }
}

/** What hides a name, where some are before `least` or more of the places of any one of its lines: the shape that is before the most of the whole name, and the share of all of it. */
export function hiderOfName(lines: readonly (readonly Vec3[])[], least: number, before: (at: Vec3) => readonly NodeItem[]): Hider | null {
  for (const places of lines) {
    const hider = hiderOf(places, least, before)
    if (hider) return lines.length === 1 ? hider : hiderOf(lines.flat(), 0, before)
  }
  return null
}

/** `hiderOfName` where the shape of the name itself is asked about too: that one hides it from `NAME_CUT` on. */
export function hiderWithOwn(own: NodeItem, lines: readonly (readonly Vec3[])[], least: number, before: (at: Vec3) => readonly NodeItem[]): Hider | null {
  const asked = new Map<Vec3, readonly NodeItem[]>()
  const once = (at: Vec3): readonly NodeItem[] => {
    let hiders = asked.get(at)
    if (!hiders) asked.set(at, (hiders = before(at)))
    return hiders
  }
  const hider = hiderOfName(lines, Math.min(least, NAME_CUT), once)
  return hider && (hider.by.id === own.id || hiderOfName(lines, least, once)) ? hider : null
}

/** Whether two bodies stand in one another: they are drawn so, or it is a finding of the flat view. */
const inOneAnother = (a: Body, b: Body): boolean =>
  a.around[0] < b.around[2] && b.around[0] < a.around[2] && a.around[1] < b.around[3] && b.around[1] < a.around[3] && a.base < b.base + b.height && b.base < a.base + a.height

const groundOf = ({ around: [west, north, east, south] }: Body): number => (east - west) * (south - north)

/**
 * What hides a shape, where more than `least` of its body is behind others. Null for one that shows more of itself
 * all the same than the whole of the shape before it: it is large. `before`: the bodies before a place.
 */
export function shapeBehind(body: Body, before: (at: Vec3) => readonly Body[], least: number): Hider | null {
  const { node, base, height, outline, around: [west, north, east, south] } = body
  const place = (right: number, under: number, over: number): Vec3 => ({ x: west + (east - west) * right, y: base + height * over, z: north + (south - north) * under })
  const bodies = new Map<NodeItem, Body>()
  const others = (at: Vec3): NodeItem[] =>
    before(at).flatMap((one) => {
      if (one.node === node || inOneAnother(body, one)) return []
      bodies.set(one.node, one)
      return [one.node]
    })
  // Most shapes have nothing before them: a few places tell that one is not mostly behind.
  if (least >= HIDDEN && ![[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].some(([right, under]) => others(place(right, under, AT_HEIGHTS[1])).length > 0)) return null
  const steps = Array.from({ length: OVER_THE_GROUND }, (_, i) => (i + 0.5) / OVER_THE_GROUND)
  const places = AT_HEIGHTS.flatMap((over) => steps.flatMap((right) => steps.map((under) => place(right, under, over)))).filter((at) => pointInOutline(outline, at))
  const hider = hiderOf(places, least, others)
  if (!hider || hider.share <= least) return null
  return (1 - hider.share) * groundOf(body) > groundOf(bodies.get(hider.by)!) ? null : hider
}

/** The bodies of a drawing lie in cells of the ground this wide, in units: a name is held against those near it alone. */
const CELL = 240
/** A body that lies in more cells than this, or reaches higher over the lowest than so many are wide, is held against every name. */
const CELLS_WIDE = 16
/**
 * So many looks are taken at the bodies of one drawing: a cell that is walked, a body that is found near, and a body
 * that is asked about one place of a name count as one each. A grid of 3,000 shapes takes a third of them. Past them
 * a name counts as one that nothing hides.
 */
export const LOOKS_AT_MOST = 400_000

type Way = (at: Vec3) => Vec3
type Level = Pick<NameLies, 'corners' | 'y'>

/** The bodies of a drawing, for asking about many names. */
export interface Bodies {
  of: ReadonlyMap<NodeItem['id'], Body>
  /** Those that stand near the ways from a level place of these corners up to the eye. */
  near: (from: Level, toward: Way) => Body[]
  /** Takes so many looks more: false once there are too many. */
  look: (more: number) => boolean
  /** How many were taken. */
  looks: () => number
}

/** The rectangle over which the ways from a level place of these corners to the eye pass on their way up to the height `top`; null where one leads down. */
function passed({ corners, y }: Level, toward: Way, top: number): Body['around'] | null {
  const around: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, z } of corners) {
    const way = toward({ x, y, z })
    if (way.y <= 0) return null
    const share = Math.min(1, (top - y) / way.y)
    around[0] = Math.min(around[0], x, x + way.x * share)
    around[1] = Math.min(around[1], z, z + way.z * share)
    around[2] = Math.max(around[2], x, x + way.x * share)
    around[3] = Math.max(around[3], z, z + way.z * share)
  }
  return around
}

const apart = (a: Body['around'], b: Body['around']): boolean => a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]

const cellsOf = (around: Body['around']): Body['around'] => [Math.floor(around[0] / CELL), Math.floor(around[1] / CELL), Math.floor(around[2] / CELL), Math.floor(around[3] / CELL)]
/** One number for a cell. Two that are further apart than any drawing reaches may share one: what is found there is held against the way all the same. */
const keyOf = (x: number, z: number): number => x * 0x4000000 + z
const cellsIn = ([west, north, east, south]: Body['around']): number => (east - west + 1) * (south - north + 1)

/** The bodies of a drawing by where they stand. `most`: the looks that may be taken at them. */
export function bodiesTogether(all: readonly Body[], most = LOOKS_AT_MOST): Bodies {
  const cells = new Map<number, Body[]>()
  const wide: Body[] = []
  const { least: lowest } = leastAndMost(all.map(({ base }) => base))
  let top = -Infinity
  for (const body of all) {
    const over = cellsOf(body.around)
    // One that is no number anywhere stands before nothing.
    if (!Number.isFinite(cellsIn(over) + body.top)) continue
    if (cellsIn(over) > CELLS_WIDE || body.top - lowest > CELL * CELLS_WIDE) {
      wide.push(body)
      continue
    }
    top = Math.max(top, body.top)
    for (let x = over[0]; x <= over[2]; x++) {
      for (let z = over[1]; z <= over[3]; z++) {
        const cell = keyOf(x, z)
        const there = cells.get(cell)
        if (there) there.push(body)
        else cells.set(cell, [body])
      }
    }
  }
  let looks = 0
  const look = (more: number): boolean => (looks += more) <= most
  const near = (from: Level, toward: Way): Body[] => {
    const found = new Set<Body>()
    const hold = (bodies: readonly Body[], around: Body['around']): void => {
      if (look(bodies.length)) for (const body of bodies) if (body.top > from.y && !apart(body.around, around)) found.add(body)
    }
    const over = top > from.y ? passed(from, toward, top) : null
    if (over) {
      const reach = cellsOf(over)
      // A long way passes over more cells than the drawing has: then each that holds a body is looked at.
      if (!(cellsIn(reach) < cells.size)) {
        if (look(cells.size)) for (const there of cells.values()) hold(there, over)
      } else if (look(cellsIn(reach))) {
        for (let x = reach[0]; x <= reach[2]; x++) {
          for (let z = reach[1]; z <= reach[3]; z++) {
            const there = cells.get(keyOf(x, z))
            if (there) hold(there, over)
          }
        }
      }
    }
    for (const body of wide) {
      const around = passed(from, toward, body.top)
      if (around) hold([body], around)
    }
    return [...found]
  }
  return { of: new Map(all.map((body) => [body.node.id, body])), near, look, looks: () => looks }
}

/**
 * What hides a name that lies flat, where `least` of the letters of a line of it or more are behind shapes, for an eye that is
 * `toward` a place: another shape, or its own, which hides a name under it from an eye on its far side. Null as well
 * where its own shape is mostly behind another: a name for a shape that is not seen would be read as the name of the
 * shape before it.
 */
export function nameBehind(own: NodeItem, name: NameLies, { near, of, look }: Bodies, toward: Way, least: number = NAME_HIDDEN): Hider | null {
  // Most names have no body near the ways from them to the eye: that is told before any place is asked.
  const around = near(name, toward)
  if (around.length === 0) return null
  const standBefore = (among: readonly Body[]) => (at: Vec3): Body[] => {
    if (!look(among.length)) return []
    const way = toward(at)
    return among.filter((body) => standsBefore(body, at, way))
  }
  const before = standBefore(around)
  const hider = hiderWithOwn(own, placesOnName(name), least, (at) => before(at).map(({ node }) => node))
  const body = hider && of.get(own.id)
  if (!body) return hider
  const [west, north, east, south] = body.around
  const ground = near({ corners: [{ x: west, z: north }, { x: east, z: north }, { x: east, z: south }, { x: west, z: south }], y: body.base }, toward)
  return shapeBehind(body, standBefore(ground), HIDDEN) ? null : hider
}
