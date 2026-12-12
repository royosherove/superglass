import { homeLoopsOf } from '../model/homeLoop'
import { unrotateLocal } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { nodeFootprint, outlineExit } from './outline'

/**
 * Where the loops of a diagram lie (`HomeLoop`): each an ellipse from its home to its end, on the layer's plane
 * (x east, z south). The one place for it: whoever draws a loop draws what this file lays.
 *
 * Every loop is as wide as it is by itself here. Nothing is made thinner for a neighbour yet.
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
  /** ... and never further in than this share of the way from one middle to the other. */
  tipShare: 0.25,
} as const

/** A loop as it lies. An angle `a` of `ringPoint` runs along it. */
export interface LaidHomeLoop {
  id: ID
  home: ID
  end: ID
  /** The middle between its two tips. */
  centre: Vec2
  /** The unit direction from the home to the end, and the one across it: a quarter turn clockwise on the screen. */
  along: Vec2
  across: Vec2
  /** Half its length, tip to tip, and half its width. */
  rx: number
  ry: number
  /** Its two ends, each under its shape. */
  homeTip: Vec2
  endTip: Vec2
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

/** From the middle of a shape to its outline along a direction of the layer's plane, whichever way the shape is turned. */
function border(shape: NodeItem, direction: Vec2): number {
  const own = unrotateLocal(shape, direction.x, direction.z)
  const exit = outlineExit(nodeFootprint(shape), own.x, own.z)
  return Math.hypot(exit.x, exit.z)
}

/**
 * One loop between two shapes, or null where their middles are less than 1 apart: such a loop has no direction.
 * Null too where a place or a turn of a shape is no finite number: nothing that is laid holds NaN.
 */
function laidBetween(id: ID, home: NodeItem, end: NodeItem): LaidHomeLoop | null {
  const dx = end.position.x - home.position.x
  const dz = end.position.z - home.position.z
  const distance = Math.hypot(dx, dz)
  if (!(distance >= 1)) return null
  const along = { x: dx / distance, z: dz / distance }
  const most = HOME_LOOP_RULES.tipShare * distance
  const insetHome = Math.min(HOME_LOOP_RULES.tipInset * border(home, along), most)
  const insetEnd = Math.min(HOME_LOOP_RULES.tipInset * border(end, { x: -along.x, z: -along.z }), most)
  const homeTip = { x: home.position.x + along.x * insetHome, z: home.position.z + along.z * insetHome }
  const endTip = { x: end.position.x - along.x * insetEnd, z: end.position.z - along.z * insetEnd }
  const rx = Math.max(1, (distance - insetHome - insetEnd) / 2)
  if (![homeTip.x, homeTip.z, endTip.x, endTip.z, rx].every(Number.isFinite)) return null
  return {
    id,
    home: home.id,
    end: end.id,
    centre: { x: (homeTip.x + endTip.x) / 2, z: (homeTip.z + endTip.z) / 2 },
    along,
    across: { x: -along.z, z: along.x },
    rx,
    ry: clamp(HOME_LOOP_RULES.aspect * rx, HOME_LOOP_RULES.minHalfWidth, HOME_LOOP_RULES.maxHalfWidth),
    homeTip,
    endTip,
  }
}

/** Every loop of the diagram that can be laid, by its id, in the order the loops were made. */
export function layoutHomeLoops(content: Pick<DiagramContent, 'nodes' | 'loops'>): ReadonlyMap<ID, LaidHomeLoop> {
  const laid = new Map<ID, LaidHomeLoop>()
  for (const loop of homeLoopsOf(content)) {
    const one = laidBetween(loop.id, content.nodes[loop.home], content.nodes[loop.end])
    if (one) laid.set(loop.id, one)
  }
  return laid
}

/**
 * The point of a loop at an angle. PI is the home's tip and 2 PI the end's; from PI to 2 PI is the way out, from
 * 2 PI to 3 PI the way back. Every loop turns clockwise on the screen: one that runs east goes out along the north.
 */
export function ringPoint(laid: LaidHomeLoop, a: number): Vec2 {
  const along = Math.cos(a) * laid.rx
  const across = Math.sin(a) * laid.ry
  return { x: laid.centre.x + laid.along.x * along + laid.across.x * across, z: laid.centre.z + laid.along.z * along + laid.across.z * across }
}

/** True when two laid loops are one ellipse at one place: whoever drew the first has nothing to draw anew. */
export function sameRing(a: LaidHomeLoop, b: LaidHomeLoop): boolean {
  const same = (p: Vec2, q: Vec2) => p.x === q.x && p.z === q.z
  return same(a.homeTip, b.homeTip) && same(a.endTip, b.endTip) && a.ry === b.ry
}
