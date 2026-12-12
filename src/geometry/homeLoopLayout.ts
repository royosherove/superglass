import { unrotateLocal } from '../model/geometry'
import { homeLoopsOf, whyNoHomeLoop } from '../model/homeLoop'
import type { ArchDocument, DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { LIMITS } from '../model/validate'
import { nameRoom } from '../scene/nodes/labelLayout'
import { nodeFootprint, outlineExit, pointInOutline } from './outline'

/**
 * Where the loops of a diagram lie (`HomeLoop`): each an ellipse from its home to its end, on the layer's plane
 * (x east, z south). The one place for it: whoever draws a loop draws what this file lays.
 *
 * Two shapes of two layers may lie over each other in the flat view, so that nothing of the ellipse between them
 * would show. Their loop lies beside the pair instead: a ring that begins under the two, comes out on one side
 * and goes back.
 *
 * Loops that share a shape give way to each other, and a loop only ever gets thinner for it. The longest loop is
 * sized first and each loop is as wide as it may be: no wider than it is by itself, not outside a longer loop it
 * lies inside (less a gap), and not across the line half-way between it and a loop beside it at a shape the two
 * share. One that would have to be thinner than the least width lies at the least width over its neighbour and is
 * `crowded`. So of two loops from one shape in one direction, the one whose end is further away is the bigger,
 * whichever was made first. Loops that share no shape are not held apart: they may cross, and nothing says so.
 */
export const HOME_LOOP_RULES = {
  /** Half a loop's width over half its length, where nothing is in its way. */
  aspect: 0.58,
  /** No loop is wider than this (half its width), however long it is. */
  maxHalfWidth: 300,
  /** No loop is thinner than this (half its width): its two arrowheads still stand apart. */
  minHalfWidth: 12,
  /** A loop's tips lie under its two shapes, this share of the way from the shape's middle to its outline ... */
  tipInset: 0.6,
  /** ... and never further in than this share of the way from one middle to the other. A ring beside its pair begins this share of its length under the pair. */
  tipShare: 0.25,
  /** Half the length of a ring beside its pair: the shortest on which both arrowheads stand clear of the two shapes. */
  besideHalfLength: 32,
  /** The least room between a loop and the longer loop it lies inside ... */
  gap: 20,
  /** ... inside a thin loop no more than this share of that loop's half width ... */
  gapShare: 0.4,
  /** ... and none this near a shape the two share (a share of the inner loop's length): there they run in together. */
  clearShare: 0.3,
  /** A loop is held against other loops only outside its shapes, this far from their outlines. */
  bodyMargin: 6,
  /** Two loops side by side at a shape each keep this far (an angle, seen from the shape) from the line between them. */
  sectorMargin: (3 * Math.PI) / 180,
  /** A loop that had to be made thinner to fit is made this much thinner again, so that it does not touch. */
  backOff: 0.95,
  /** How many points a loop's outline is held at, and how often its width is halved to find the widest that fits. */
  samples: 96,
  halvings: 14,
  /**
   * At a shape with more loops than this, only this many, the longest, are sized against each other; the others
   * lie at the least width. Asking every pair at such a shape would make a drag of it stutter, and nearly all of
   * so many loops at one shape have no room by the rules above either.
   */
  sizedAtShape: 128,
} as const

/** A loop that is being drawn out and is in no diagram yet: from a shape of the diagram to one of its shapes, to a new shape or to a place. */
export interface HomeLoopDraft {
  home: ID
  end: { nodeId: ID } | { node: NodeItem } | { at: Vec2 }
}

/** The draft's id among the laid loops, and its end's where the end is a place. No id of a file can hold a star. */
export const HOME_LOOP_DRAFT = '*draft'

/** A loop as it lies. An angle `a` of `ringPoint` runs along it. Every number is finite. */
export interface LaidHomeLoop {
  id: ID
  home: ID
  end: ID
  /** The middle between its two tips. */
  centre: Vec2
  /** The unit direction from the home to the end (of a ring beside its pair: the way it comes out), and the one across it: a quarter turn clockwise on the screen. */
  along: Vec2
  across: Vec2
  /** Half its length, tip to tip, and half its width. */
  rx: number
  ry: number
  /** From the middle of its home to the middle of its end; of a ring beside its pair, from tip to tip. */
  length: number
  /** Half the width it has where nothing is in its way. */
  natural: number
  /** Its two ends, each under its shape. Of a ring beside its pair the first is under the pair and the second out beside it. */
  homeTip: Vec2
  endTip: Vec2
  /** True where it could not be thin enough: it lies at the least width over `crowdedBy`, a loop it shares the shape `crowdedAt` with. */
  crowded: boolean
  crowdedBy: ID | null
  crowdedAt: ID | null
  /** True where nothing of it can be drawn: its two shapes stand on one layer and it has no direction (their middles are one place) or neither half of it comes out from under them. */
  unseen: boolean
}

/** A stretch of a loop between two angles of `ringPoint`, `from` before `to` on the way the loop runs. */
export interface HomeLoopSpan {
  from: number
  to: number
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

/** What a loop starts or ends at, as the rules ask of it: a shape, or the bare place a draft is drawn out to. */
interface Body {
  id: ID
  middle: Vec2
  /** From the middle to the outline along a direction of the layer's plane. */
  border(direction: Vec2): number
  /** Whether a point of the plane lies within the outline, grown by `margin` on every side. */
  holds(point: Vec2, margin: number): boolean
}

/** A shape's body is asked once for each shape object: a shape that changed is another object. */
const bodies = new WeakMap<NodeItem, Body>()

function bodyOf(shape: NodeItem): Body {
  const known = bodies.get(shape)
  if (known) return known
  const outline = nodeFootprint(shape)
  const middle = shape.position
  const { width, depth } = shape.size
  // The plane's east and south in the shape's own frame: whichever way the shape is turned, by the one rule of a turn.
  const east = unrotateLocal(shape, 1, 0)
  const south = unrotateLocal(shape, 0, 1)
  const own = (dx: number, dz: number): Vec2 => ({ x: dx * east.x + dz * south.x, z: dx * east.z + dz * south.z })
  const reach = Math.max(0, ...outline.map((corner) => Math.hypot(corner.x, corner.z)))
  const body: Body = {
    id: shape.id,
    middle,
    border(direction) {
      const { x, z } = own(direction.x, direction.z)
      const exit = outlineExit(outline, x, z)
      return Math.hypot(exit.x, exit.z)
    },
    holds(point, margin) {
      const dx = point.x - middle.x
      const dz = point.z - middle.z
      const wider = 1 + (2 * margin) / width
      const deeper = 1 + (2 * margin) / depth
      // Most points that are asked lie far from the shape: no outline is walked for them.
      const far = reach * Math.max(wider, deeper)
      if (dx * dx + dz * dz > far * far) return false
      const { x, z } = own(dx, dz)
      return pointInOutline(outline, { x: x / wider, z: z / deeper })
    },
  }
  bodies.set(shape, body)
  return body
}

/** A place has no outline: a loop's tip is the place itself, and no point lies under it. */
const placeBody = (at: Vec2): Body => ({ id: HOME_LOOP_DRAFT, middle: at, border: () => 0, holds: () => false })

/** Everything about a loop that its width does not change. */
type Frame = Pick<LaidHomeLoop, 'centre' | 'along' | 'across' | 'rx' | 'length' | 'natural' | 'homeTip' | 'endTip'>

/**
 * The frame of a loop between two bodies, or null where it has no direction: their middles are less than 1 apart,
 * or a place or a turn of a shape is no finite number. Nothing that is laid holds NaN.
 */
function frameBetween(home: Body, end: Body): Frame | null {
  const dx = end.middle.x - home.middle.x
  const dz = end.middle.z - home.middle.z
  const length = Math.hypot(dx, dz)
  if (!(length >= 1)) return null
  const along = { x: dx / length, z: dz / length }
  const most = HOME_LOOP_RULES.tipShare * length
  const insetHome = Math.min(HOME_LOOP_RULES.tipInset * home.border(along), most)
  const insetEnd = Math.min(HOME_LOOP_RULES.tipInset * end.border({ x: -along.x, z: -along.z }), most)
  const homeTip = { x: home.middle.x + along.x * insetHome, z: home.middle.z + along.z * insetHome }
  const endTip = { x: end.middle.x - along.x * insetEnd, z: end.middle.z - along.z * insetEnd }
  return frameOfTips(along, homeTip, endTip, Math.max(1, (length - insetHome - insetEnd) / 2), length)
}

/** The frame of a ring this long (half its length) that runs this way from tip to tip, or null where a number of it is not finite. */
function frameOfTips(along: Vec2, homeTip: Vec2, endTip: Vec2, rx: number, length: number): Frame | null {
  const centre = { x: (homeTip.x + endTip.x) / 2, z: (homeTip.z + endTip.z) / 2 }
  if (![homeTip.x, homeTip.z, endTip.x, endTip.z, centre.x, centre.z, rx].every(Number.isFinite)) return null
  const natural = clamp(HOME_LOOP_RULES.aspect * rx, HOME_LOOP_RULES.minHalfWidth, HOME_LOOP_RULES.maxHalfWidth)
  return { centre, along, across: { x: -along.z, z: along.x }, rx, length, natural, homeTip, endTip }
}

/** Up the screen: a name stands under its shape. */
const NORTH: Vec2 = { x: 0, z: -1 }

/**
 * The frame of a ring beside two bodies that lie over each other: it comes out on the side of the end as the home
 * sees it (north where their middles are one place), past whichever outline reaches further that way.
 */
function frameBeside(home: Body, end: Body): Frame | null {
  const dx = end.middle.x - home.middle.x
  const dz = end.middle.z - home.middle.z
  const apart = Math.hypot(dx, dz)
  const along = apart >= 1 ? { x: dx / apart, z: dz / apart } : NORTH
  const outline = Math.max(home.border(along), dx * along.x + dz * along.z + end.border(along))
  const rx = HOME_LOOP_RULES.besideHalfLength
  const tipAt = (far: number): Vec2 => ({ x: home.middle.x + along.x * far, z: home.middle.z + along.z * far })
  const under = 2 * rx * HOME_LOOP_RULES.tipShare
  return frameOfTips(along, tipAt(outline - under), tipAt(outline - under + 2 * rx), rx, 2 * rx)
}

/** The numbers of a loop that has no direction: all at its home's middle, so that whoever reads them reads numbers. */
function frameOfNone(home: Body): Frame {
  const at = Number.isFinite(home.middle.x) && Number.isFinite(home.middle.z) ? home.middle : { x: 0, z: 0 }
  const least = HOME_LOOP_RULES.minHalfWidth
  return { centre: at, along: { x: 1, z: 0 }, across: { x: 0, z: 1 }, rx: 1, length: 0, natural: least, homeTip: at, endTip: at }
}

/** What a loop was last sized against, and the entry that came of it. */
interface Kept {
  id: ID
  beside: readonly (string | null)[]
  inside: readonly LaidHomeLoop[]
  entry: LaidHomeLoop
}

/** A home and an end with what is known of the loop between them. */
interface Pair {
  home: Body
  end: Body
  frame: Frame | null
  /** True where the loop lies beside the two and not between them. */
  beside: boolean
  kept: Kept | null
}

const newPair = (home: Body, end: Body): Pair => ({ home, end, frame: frameBetween(home, end), beside: false, kept: null })

/** The one place that asks it: two shapes of two layers may lie over each other in the flat view. */
const onTwoLayers = (home: NodeItem, end: NodeItem): boolean => home.layerId !== end.layerId

/**
 * What is known of the loop between two shapes is kept by the two shape objects, so whoever lays a diagram again
 * (the view at every move, with whatever shapes are shown) is handed the very entry of a loop that lies as it lay.
 * A shape that moved, turned or was renamed is another object: its loops are laid anew, and nothing has to be cleared.
 */
const pairs = new WeakMap<NodeItem, WeakMap<NodeItem, Pair>>()

function pairOf(home: NodeItem, end: NodeItem): Pair {
  const ofHome = pairs.get(home) ?? new WeakMap<NodeItem, Pair>()
  pairs.set(home, ofHome)
  const known = ofHome.get(end)
  if (known) return known
  const pair = newPair(bodyOf(home), bodyOf(end))
  // Where nothing of the loop between two shapes of two layers would show by itself, it lies beside the pair. Asked of the two shapes alone: no neighbour changes which of the two it is.
  if (onTwoLayers(home, end) && (!pair.frame || nothingShows({ ...pair.frame, ry: pair.frame.natural }, pair))) {
    const frame = frameBeside(pair.home, pair.end)
    if (frame) {
      pair.frame = frame
      pair.beside = true
    }
  }
  ofHome.set(end, pair)
  return pair
}

/** A loop on its way through one layout. */
interface Sized {
  id: ID
  /** Its place among the loops as they were made. */
  order: number
  pair: Pair
  frame: Frame
  /** The nearest loop beside it at its home, and at its end: the two it may not lean over. */
  beside: [Sector | null, Sector | null]
  /** The longer loops it lies inside. */
  inside: Sized[]
  /** Where it is one of too many loops at a shape (`sizedAtShape`): that shape, and the sized loop there nearest in direction. */
  spare: { at: Body; by: Sized } | null
  laid: LaidHomeLoop | null
}

/** The room a loop has beside a neighbour at a shape the two share: it keeps within `half` of its own direction, seen from that shape. */
interface Sector {
  at: Body
  by: Sized
  direction: Vec2
  half: number
}

/** The longer of two loops comes first; of two as long as each other, the one that was made first. */
const longerFirst = (a: Sized, b: Sized) => b.frame.rx - a.frame.rx || a.order - b.order

/** True when the point lies inside a ring at this half width. */
function within(ring: Frame, ry: number, point: Vec2): boolean {
  const dx = point.x - ring.centre.x
  const dz = point.z - ring.centre.z
  const along = (dx * ring.along.x + dz * ring.along.z) / ring.rx
  const across = (dx * ring.across.x + dz * ring.across.z) / Math.max(0.001, ry)
  return along * along + across * across <= 1
}

/** The direction of a loop as one of its shapes sees it: towards its other shape. A ring beside its pair leaves both the same way. */
const towards = (loop: Sized, at: Body): Vec2 => (loop.pair.home === at || loop.pair.beside ? loop.frame.along : { x: -loop.frame.along.x, z: -loop.frame.along.z })

/** Says how two loops at the shape `at` stand to each other: the shorter inside the longer, or the two beside each other. */
function meet(a: Sized, b: Sized, at: Body): void {
  const [longer, shorter] = longerFirst(a, b) < 0 ? [a, b] : [b, a]
  const both = (shorter.pair.home === longer.pair.home || shorter.pair.home === longer.pair.end) && (shorter.pair.end === longer.pair.home || shorter.pair.end === longer.pair.end)
  // Two loops between the same two shapes meet at both: once is enough.
  if (both && at !== shorter.pair.home) return
  const other = shorter.pair.home === at ? shorter.pair.end : shorter.pair.home
  // Of two loops between the same two shapes the shorter lies inside the longer; two rings beside the pair lie side by side, as each leaves.
  if ((both && !shorter.pair.beside) || within(longer.frame, longer.frame.natural, other.middle)) {
    shorter.inside.push(longer)
    return
  }
  const [mine, theirs] = [towards(a, at), towards(b, at)]
  const half = Math.acos(clamp(mine.x * theirs.x + mine.z * theirs.z, -1, 1)) / 2 - HOME_LOOP_RULES.sectorMargin
  // Loops that leave a shape nearly opposite each other have the whole side to themselves.
  if (half >= Math.PI / 2 - 0.02) return
  for (const [loop, direction, by] of [[a, mine, b], [b, theirs, a]] as const) {
    const slot = loop.pair.home === at ? 0 : 1
    // Of the loops beside one only the nearest in angle binds: it holds the loop within every wider angle too.
    if (!loop.beside[slot] || half < loop.beside[slot].half) loop.beside[slot] = { at, by, direction, half: Math.max(0, half) }
  }
}

/** Of too many loops at the shape `at`, marks all but the longest as spare, each with the longest loop nearest to it in direction. A home's word holds over an end's. */
function setSpare(all: readonly Sized[], at: Body): void {
  const byLength = [...all].sort(longerFirst)
  const longest = byLength.slice(0, HOME_LOOP_RULES.sizedAtShape)
  for (const loop of byLength.slice(HOME_LOOP_RULES.sizedAtShape)) {
    if (loop.spare && loop.pair.home !== at) continue
    const mine = towards(loop, at)
    const turnedTo = (other: Sized) => mine.x * towards(other, at).x + mine.z * towards(other, at).z
    loop.spare = { at, by: longest.reduce((nearest, other) => (turnedTo(other) > turnedTo(nearest) ? other : nearest)) }
  }
}

/** The points a loop's outline is held at, as the cosine and sine of their angles: from the home's tip round to it. */
const SAMPLES = Array.from({ length: HOME_LOOP_RULES.samples + 1 }, (_, at) => {
  const a = Math.PI + (2 * Math.PI * at) / HOME_LOOP_RULES.samples
  return { cos: Math.cos(a), sin: Math.sin(a) }
})

/** The neighbour that a loop of this half width does not fit beside or inside, with the shape the two share; null when it fits. */
function inTheWay(loop: Sized, ry: number): { by: Sized; at: Body } | null {
  const { home, end } = loop.pair
  const { centre, along, across, rx, length } = loop.frame
  const inside = loop.inside.map((outer) => ({ outer, laid: outer.laid as LaidHomeLoop, shared: [home, end].filter((body) => body === outer.pair.home || body === outer.pair.end) }))
  const sectors = loop.beside.filter((sector) => sector !== null)
  // Whether a point lies under the home or the end is asked only where a neighbour at that shape is.
  const asked = (body: Body) => sectors.some((sector) => sector.at === body) || inside.some(({ shared }) => shared.includes(body))
  const [askHome, askEnd] = [asked(home), asked(end)]
  if (!askHome && !askEnd) return null
  const margin = HOME_LOOP_RULES.bodyMargin
  const points = SAMPLES.map(({ cos, sin }) => {
    const point = { x: centre.x + along.x * rx * cos + across.x * ry * sin, z: centre.z + along.z * rx * cos + across.z * ry * sin }
    return { point, underHome: askHome && home.holds(point, margin), underEnd: askEnd && end.holds(point, margin) }
  })
  for (const sector of sectors) {
    const least = Math.cos(sector.half)
    for (const { point, underHome, underEnd } of points) {
      if (sector.at === home ? underHome : underEnd) continue
      const dx = point.x - sector.at.middle.x
      const dz = point.z - sector.at.middle.z
      const far = Math.hypot(dx, dz)
      if (far > 0 && (dx * sector.direction.x + dz * sector.direction.z) / far < least) return sector
    }
  }
  const clear = HOME_LOOP_RULES.clearShare * length
  for (const { outer, laid, shared } of inside) {
    const gap = Math.min(HOME_LOOP_RULES.gap, HOME_LOOP_RULES.gapShare * laid.ry)
    for (const { point, underHome, underEnd } of points) {
      if (shared.some((body) => (body === home ? underHome : underEnd))) continue
      const away = shared.every((body) => Math.hypot(point.x - body.middle.x, point.z - body.middle.z) > clear)
      if (!within(laid, away ? laid.ry - gap : laid.ry, point)) return { by: outer, at: shared[0] }
    }
  }
  return null
}

/** How wide a loop is among its neighbours, and which of them left it no room. */
function widthOf(loop: Sized): Pick<LaidHomeLoop, 'ry' | 'crowded' | 'crowdedBy' | 'crowdedAt'> {
  const least = HOME_LOOP_RULES.minHalfWidth
  const { natural } = loop.frame
  const free = (ry: number) => ({ ry, crowded: false, crowdedBy: null, crowdedAt: null })
  const crowded = ({ by, at }: { by: Sized; at: Body }) => ({ ry: least, crowded: true, crowdedBy: by.id, crowdedAt: at.id })
  if (loop.spare) return crowded(loop.spare)
  if (!inTheWay(loop, natural)) return free(natural)
  const crowding = inTheWay(loop, least)
  if (crowding) return crowded(crowding)
  let fits: number = least
  let tooWide = natural
  for (let halving = 0; halving < HOME_LOOP_RULES.halvings; halving++) {
    const between = (fits + tooWide) / 2
    if (inTheWay(loop, between)) tooWide = between
    else fits = between
  }
  // The widest that fits just touches what holds it in. A little thinner, and it stands clear.
  return free(Math.max(least, fits * HOME_LOOP_RULES.backOff))
}

/** What a loop is sized against beside it, as text: two layouts that say the same found the same neighbours at the same angles. */
const besideSaid = (loop: Sized): (string | null)[] => [...loop.beside, loop.spare].map((beside) => beside && `${beside.by.id} ${'half' in beside ? beside.half : beside.at.id}`)

const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((one, at) => one === b[at])

/** The entry of a loop among its neighbours: the very entry it had, where it lies as it lay. */
function entryOf(loop: Sized): LaidHomeLoop {
  const { pair, id } = loop
  const kept = pair.kept?.id === id ? pair.kept : null
  const beside = besideSaid(loop)
  // The longer loops it lies inside from the nearest in length outward: the first that leaves it no room is the one it lies over.
  loop.inside.sort((a, b) => longerFirst(b, a))
  const inside = loop.inside.map((outer) => outer.laid as LaidHomeLoop)
  if (kept && sameList(kept.beside, beside) && sameList(kept.inside, inside)) return kept.entry
  const width = widthOf(loop)
  const ring = { ...loop.frame, ry: width.ry }
  const unseen = nothingShows(ring, pair)
  const same = kept && kept.entry.ry === width.ry && kept.entry.crowdedBy === width.crowdedBy && kept.entry.crowdedAt === width.crowdedAt && kept.entry.unseen === unseen
  const entry = same ? kept.entry : { id, home: pair.home.id, end: pair.end.id, ...ring, ...width, unseen }
  pair.kept = { id, beside, inside, entry }
  return entry
}

/** The entry of a loop that has no direction. */
function entryOfNone(id: ID, pair: Pair): LaidHomeLoop {
  if (pair.kept?.id === id) return pair.kept.entry
  const entry = { id, home: pair.home.id, end: pair.end.id, ...frameOfNone(pair.home), ry: HOME_LOOP_RULES.minHalfWidth, crowded: false, crowdedBy: null, crowdedAt: null, unseen: true }
  pair.kept = { id, beside: [], inside: [], entry }
  return entry
}

/** No more loops of a diagram are laid than a diagram keeps, however many memory holds: so nobody draws more. */
const { loops: MOST_LOOPS } = LIMITS

/** The home and the end of a draft, where it can be laid: from a shape of the diagram to another shape or to a place. */
function draftPair(content: Pick<DiagramContent, 'nodes'>, draft: HomeLoopDraft, shown: ReadonlySet<ID> | undefined): Pair | null {
  const isShape = (id: ID) => Object.hasOwn(content.nodes, id) && (!shown || shown.has(id))
  if (!isShape(draft.home)) return null
  const home = content.nodes[draft.home]
  if ('at' in draft.end) return newPair(bodyOf(home), placeBody(draft.end.at))
  if ('node' in draft.end) return pairOf(home, draft.end.node)
  return isShape(draft.end.nodeId) && draft.end.nodeId !== draft.home ? pairOf(home, content.nodes[draft.end.nodeId]) : null
}

/**
 * Every loop of the diagram whose two shapes are shown (all shapes, where `shown` is not given), by its id, in the
 * order the loops were made; a draft last, as `HOME_LOOP_DRAFT`. Of more loops than a diagram keeps only the first
 * are laid. A loop of which nothing can be drawn has an entry too, `unseen`.
 */
export function layoutHomeLoops(content: Pick<DiagramContent, 'nodes' | 'loops'>, opts: { shown?: ReadonlySet<ID>; draft?: HomeLoopDraft } = {}): ReadonlyMap<ID, LaidHomeLoop> {
  const { shown, draft } = opts
  const asked: { id: ID; pair: Pair }[] = []
  for (const loop of homeLoopsOf(content).slice(0, MOST_LOOPS)) {
    if (!shown || (shown.has(loop.home) && shown.has(loop.end))) asked.push({ id: loop.id, pair: pairOf(content.nodes[loop.home], content.nodes[loop.end]) })
  }
  const drafted = draft && draftPair(content, draft, shown)
  if (drafted) asked.push({ id: HOME_LOOP_DRAFT, pair: drafted })

  const sized: Sized[] = []
  const atShape = new Map<Body, Sized[]>()
  asked.forEach(({ id, pair }, order) => {
    if (!pair.frame) return
    const loop: Sized = { id, order, pair, frame: pair.frame, beside: [null, null], inside: [], spare: null, laid: null }
    sized.push(loop)
    for (const body of [pair.home, pair.end]) {
      if (!atShape.has(body)) atShape.set(body, [])
      atShape.get(body)?.push(loop)
    }
  })
  for (const [at, loops] of atShape) {
    if (loops.length > HOME_LOOP_RULES.sizedAtShape) setSpare(loops, at)
  }
  // Loops meet only through a shape they share.
  for (const [at, loops] of atShape) {
    const met = loops.filter((loop) => !loop.spare)
    for (let first = 0; first < met.length; first++) for (let second = first + 1; second < met.length; second++) meet(met[first], met[second], at)
  }
  // The longest first: a loop that lies inside another is sized against that one as it is laid.
  for (const loop of [...sized].sort(longerFirst)) loop.laid = entryOf(loop)

  const withFrame = new Map(sized.map((loop) => [loop.order, loop.laid as LaidHomeLoop]))
  return new Map(asked.map(({ id, pair }, order) => [id, withFrame.get(order) ?? entryOfNone(id, pair)]))
}

/** The loops of a layout that could not be thin enough, by their ids. */
export function crowdedHomeLoops(laid: ReadonlyMap<ID, LaidHomeLoop>): ReadonlySet<ID> {
  return new Set([...laid.values()].flatMap((loop) => (loop.crowded ? [loop.id] : [])))
}

/**
 * Why a hand lays no loop between two shapes: the two have their loop (`taken`), the diagram or its document
 * holds as many loops as a file keeps (`full`), the two shapes lie on each other on one layer and nothing of the
 * loop could be seen (`onEachOther`), or the loop would overlap another (`noRoom`).
 */
export type HomeLoopRefused = 'taken' | 'full' | 'onEachOther' | 'noRoom'

/** What a hand that would lay a loop is answered: the loop as it would lie, or why it is not laid. */
export type HomeLoopByHand = { why: null; laid: LaidHomeLoop } | { why: HomeLoopRefused }

/**
 * Whether a hand may lay a loop from this shape of the open diagram to that one, among the shapes that are shown,
 * whatever layers the two stand on.
 * An agent or a file may lay a loop that overlaps another; a hand is free to go elsewhere, so by hand none is
 * laid that would: not the new loop, and no loop that had room before it. `crowdedBefore` is the loops that had no
 * room already, for an asker that asks about many ends (`crowdedHomeLoops`); without it they are worked out here.
 * The first reason that holds is the answer, in the order of `HomeLoopRefused`. Of two ids that are not two shown
 * shapes of the diagram nothing could be seen either.
 */
export function homeLoopByHand(doc: ArchDocument, home: ID, end: ID, shown: ReadonlySet<ID>, crowdedBefore?: ReadonlySet<ID>): HomeLoopByHand {
  const why = whyNoHomeLoop(doc, home, end, undefined, doc)?.why
  if (why === 'taken' || why === 'full') return { why }
  const withIt = layoutHomeLoops(doc, { shown, draft: { home, end: { nodeId: end } } })
  const laid = withIt.get(HOME_LOOP_DRAFT)
  if (!laid) return { why: 'onEachOther' }
  // Between two layers only neighbours can leave nothing of a loop to see.
  if (laid.unseen) return { why: onTwoLayers(doc.nodes[home], doc.nodes[end]) ? 'noRoom' : 'onEachOther' }
  const before = crowdedBefore ?? crowdedHomeLoops(layoutHomeLoops(doc, { shown }))
  for (const id of crowdedHomeLoops(withIt)) if (!before.has(id)) return { why: 'noRoom' }
  return { why: null, laid }
}

/**
 * The point of a loop at an angle. PI is the home's tip and 2 PI the end's; from PI to 2 PI is the way out, from
 * 2 PI to 3 PI the way back. Every loop turns clockwise on the screen: one that runs east goes out along the north.
 */
export function ringPoint(laid: Pick<LaidHomeLoop, 'centre' | 'along' | 'across' | 'rx' | 'ry'>, a: number): Vec2 {
  const along = Math.cos(a) * laid.rx
  const across = Math.sin(a) * laid.ry
  return { x: laid.centre.x + laid.along.x * along + laid.across.x * across, z: laid.centre.z + laid.along.z * along + laid.across.z * across }
}

type Ring = Parameters<typeof ringPoint>[0]

/** The two halves of a loop: the angle of the tip each starts at, with the tip it ends at half a turn on. */
const WAY_OUT = Math.PI
const WAY_BACK = 2 * Math.PI

/** How often an angle is halved to find where the line crosses an outline: to a millionth of a half turn. */
const OUTLINE_HALVINGS = 20

/** The angle at which a ring comes out from under a body: between the tip under the body and the ring's other tip. Null when it never does. */
function leaves(ring: Ring, body: Body, tip: number, otherTip: number): number | null {
  if (!body.holds(ringPoint(ring, tip), 0)) return tip
  if (body.holds(ringPoint(ring, otherTip), 0)) return null
  let under = tip
  let out = otherTip
  for (let halving = 0; halving < OUTLINE_HALVINGS; halving++) {
    const between = (under + out) / 2
    if (body.holds(ringPoint(ring, between), 0)) under = between
    else out = between
  }
  return out
}

/** The two bodies of a loop, and whether it lies beside them. */
type Ends = Pick<Pair, 'home' | 'end' | 'beside'>

/** Into how many steps a half of a ring beside its pair is cut to find where it goes under the pair. */
const BESIDE_STEPS = 24

/**
 * Of a ring beside its pair, the angle nearest its outer tip at which it goes under either body, on the way from
 * that tip (2 PI) to `inner`: what lies between the two angles is outside both. Null when the outer tip is under one.
 */
function outsideBoth(ring: Ring, { home, end }: Ends, inner: number): number | null {
  const both: Body = { ...home, holds: (point, margin) => home.holds(point, margin) || end.holds(point, margin) }
  if (both.holds(ringPoint(ring, WAY_BACK), 0)) return null
  let out = WAY_BACK
  for (let step = 1; step <= BESIDE_STEPS; step++) {
    const a = WAY_BACK + ((inner - WAY_BACK) * step) / BESIDE_STEPS
    if (both.holds(ringPoint(ring, a), 0)) return leaves(ring, both, a, out)
    out = a
  }
  return inner
}

/** Of the half of a ring that starts at this tip, the stretch outside both bodies; null when the half never leaves them. */
function bodySpan(ring: Ring, ends: Ends, half: number): HomeLoopSpan | null {
  if (ends.beside) {
    const under = outsideBoth(ring, ends, half === WAY_OUT ? WAY_OUT : WAY_BACK + Math.PI)
    if (under === null) return null
    return half === WAY_OUT ? { from: under, to: WAY_BACK } : { from: WAY_BACK, to: under }
  }
  const [first, second] = half === WAY_OUT ? [ends.home, ends.end] : [ends.end, ends.home]
  const from = leaves(ring, first, half, half + Math.PI)
  const to = leaves(ring, second, half + Math.PI, half)
  return from !== null && to !== null && from < to ? { from, to } : null
}

/** True where neither half of a ring comes out from under its two bodies. */
const nothingShows = (ring: Ring, ends: Ends): boolean => bodySpan(ring, ends, WAY_OUT) === null && bodySpan(ring, ends, WAY_BACK) === null

/** The room of the name under a shape with a little air round it, asked once for each shape object. */
const NAME_AIR = 4
const rooms = new WeakMap<NodeItem, ReturnType<typeof nameRoom>>()

function roomOf(shape: NodeItem): ReturnType<typeof nameRoom> {
  if (!rooms.has(shape)) rooms.set(shape, nameRoom(shape, NAME_AIR))
  return rooms.get(shape) ?? null
}

/** The angles of a turn, from PI on, at which `swing * cos(a - lead)` is `level`: none, or two. */
function anglesAt(swing: number, lead: number, level: number): number[] {
  if (!(Math.abs(level) < swing)) return []
  const off = Math.acos(level / swing)
  return [lead + off, lead - off].map((a) => a - 2 * Math.PI * Math.floor((a - Math.PI) / (2 * Math.PI)))
}

/** The spans less where the ring would cross the room of the name under this shape. */
function withoutName(spans: HomeLoopSpan[], ring: Ring, shape: NodeItem): HomeLoopSpan[] {
  const room = roomOf(shape)
  if (!room) return spans
  // The ring in the shape's own frame: `middle + east * cos a + south * sin a`, each of x and z one swing of the angle.
  const middle = unrotateLocal(shape, ring.centre.x - shape.position.x, ring.centre.z - shape.position.z)
  const cos = unrotateLocal(shape, ring.along.x * ring.rx, ring.along.z * ring.rx)
  const sin = unrotateLocal(shape, ring.across.x * ring.ry, ring.across.z * ring.ry)
  const inRoom = (a: number) => {
    const x = middle.x + cos.x * Math.cos(a) + sin.x * Math.sin(a)
    const z = middle.z + cos.z * Math.cos(a) + sin.z * Math.sin(a)
    return Math.abs(x) < room.halfWidth && z > room.top && z < room.bottom
  }
  // Where the ring crosses the lines of the room's four sides, a stretch of it may enter or leave the room.
  const sides = [
    ...[-room.halfWidth, room.halfWidth].flatMap((x) => anglesAt(Math.hypot(cos.x, sin.x), Math.atan2(sin.x, cos.x), x - middle.x)),
    ...[room.top, room.bottom].flatMap((z) => anglesAt(Math.hypot(cos.z, sin.z), Math.atan2(sin.z, cos.z), z - middle.z)),
  ].sort((a, b) => a - b)
  return spans.flatMap(({ from, to }) => {
    const stops = [from, ...sides.filter((a) => a > from && a < to), to]
    const outside: HomeLoopSpan[] = []
    for (let at = 1; at < stops.length; at++) {
      if (inRoom((stops[at - 1] + stops[at]) / 2)) continue
      const last = outside.at(-1)
      if (last?.to === stops[at - 1]) last.to = stops[at]
      else outside.push({ from: stops[at - 1], to: stops[at] })
    }
    return outside
  })
}

/**
 * What of a laid loop is drawn, as stretches of each half in the order the loop runs: the line outside its two
 * shapes, from the home's outline to the end's and back, less where it would cross the name under either. So the
 * shapes lie over the line whatever they are made of, and no name is struck through by its own loop. A half that
 * never comes out from under the shapes has no stretch. A loop that is drawn out to a place has no shape at its
 * end (`end` is null): its line runs to its end's tip. Of a ring beside its pair each half is drawn from where
 * it comes out from under both shapes to its outer tip.
 */
export function shownSpans(laid: LaidHomeLoop, home: NodeItem, end: NodeItem | null): { wayOut: HomeLoopSpan[]; wayBack: HomeLoopSpan[] } {
  const ends: Ends = end ? pairOf(home, end) : { home: bodyOf(home), end: placeBody(laid.endTip), beside: false }
  const [wayOut, wayBack] = [WAY_OUT, WAY_BACK].map((half) => {
    const span = bodySpan(laid, ends, half)
    const outside = span ? withoutName([span], laid, home) : []
    return end ? withoutName(outside, laid, end) : outside
  })
  return { wayOut, wayBack }
}

/** The way back of a laid loop outside its two shapes, from the end's outline to the home's, whatever name it crosses; null where it never comes out from under them. */
export function wayBackOutside(laid: LaidHomeLoop, home: NodeItem, end: NodeItem): HomeLoopSpan | null {
  return bodySpan(laid, pairOf(home, end), WAY_BACK)
}

/** Where two straight pieces cross, or null. */
function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const turn = r.x * s.z - r.z * s.x
  if (Math.abs(turn) < 1e-12) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / turn
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / turn
  return t < 0 || t > 1 || u < 0 || u > 1 ? null : { x: a.x + t * r.x, z: a.z + t * r.z }
}

/**
 * A check, for tests: the pairs of laid loops that share a shape and cross each other away from the shapes they
 * share. Loops that share a shape all run in under it, so a crossing within 14 of its outline is not counted.
 */
export function homeLoopCrossings(content: Pick<DiagramContent, 'nodes'>, laid: ReadonlyMap<ID, LaidHomeLoop>): { a: ID; b: ID; at: Vec2 }[] {
  const POINTS = 144
  const NEAR = 14
  const loops = [...laid.values()].filter((loop) => !loop.unseen)
  const rings = loops.map((loop) => Array.from({ length: POINTS + 1 }, (_, at) => ringPoint(loop, Math.PI + (2 * Math.PI * at) / POINTS)))
  const found: { a: ID; b: ID; at: Vec2 }[] = []
  for (let first = 0; first < loops.length; first++) {
    for (let second = first + 1; second < loops.length; second++) {
      const [a, b] = [loops[first], loops[second]]
      const shared = [a.home, a.end].filter((id) => id === b.home || id === b.end).map((id) => bodyOf(content.nodes[id]))
      if (shared.length === 0) continue
      const at = rings[first].slice(1).flatMap((to, m) => rings[second].slice(1).flatMap((end, n) => crossing(rings[first][m], to, rings[second][n], end) ?? [])).find((point) => !shared.some((body) => body.holds(point, NEAR)))
      if (at) found.push({ a: a.id, b: b.id, at })
    }
  }
  return found
}
