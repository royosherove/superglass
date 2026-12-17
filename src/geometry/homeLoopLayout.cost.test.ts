import { describe, expect, it } from 'vitest'
import { unrotateLocal } from '../model/geometry'
import type { ArchDocument, NodeItem, ShapeKind, Vec2 } from '../model/types'
import { LIMITS } from '../model/validate'
import { quickestOf } from '../testing/time'
import { HOME_LOOP_RULES as RULES, layoutHomeLoops } from './homeLoopLayout'
import { nodeFootprint, outlineExit, pointInOutline } from './outline'
import { drawingOf, movedTo, sameNumbers } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/**
 * The plain rule of how wide each loop is, as the sample geometry says it: every loop asked against every loop,
 * and every point of a loop against every longer loop round it. Nothing is kept and nothing is left out, so it is
 * slow; it stands here alone, and the layout must give its widths.
 */
interface PlainFrame {
  id: string
  home: NodeItem
  end: NodeItem
  order: number
  u: Vec2
  v: Vec2
  c: Vec2
  rx: number
  length: number
  natural: number
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

function border(shape: NodeItem, direction: Vec2): number {
  const own = unrotateLocal(shape, direction.x, direction.z)
  const exit = outlineExit(nodeFootprint(shape), own.x, own.z)
  return Math.hypot(exit.x, exit.z)
}

function inBody(shape: NodeItem, point: Vec2, margin: number): boolean {
  const own = unrotateLocal(shape, point.x - shape.position.x, point.z - shape.position.z)
  const { width, depth } = shape.size
  return pointInOutline(nodeFootprint(shape), { x: (own.x * width) / (width + 2 * margin), z: (own.z * depth) / (depth + 2 * margin) })
}

function within(f: PlainFrame, ry: number, point: Vec2): boolean {
  const dx = point.x - f.c.x
  const dz = point.z - f.c.z
  const along = (dx * f.u.x + dz * f.u.z) / f.rx
  const across = (dx * f.v.x + dz * f.v.z) / Math.max(0.001, ry)
  return along * along + across * across <= 1
}

function plainWidths(doc: ArchDocument): Map<string, { ry: number; crowded: boolean }> {
  const frames: PlainFrame[] = []
  Object.values(doc.loops ?? {}).forEach((loop, order) => {
    const home = doc.nodes[loop.home]
    const end = doc.nodes[loop.end]
    const d = Math.hypot(end.position.x - home.position.x, end.position.z - home.position.z)
    if (d < 1) return
    const u = { x: (end.position.x - home.position.x) / d, z: (end.position.z - home.position.z) / d }
    const insetHome = Math.min(RULES.tipInset * border(home, u), RULES.tipShare * d)
    const insetEnd = Math.min(RULES.tipInset * border(end, { x: -u.x, z: -u.z }), RULES.tipShare * d)
    const rx = Math.max(1, (d - insetHome - insetEnd) / 2)
    const middle = insetHome + rx
    frames.push({ id: loop.id, home, end, order, u, v: { x: -u.z, z: u.x }, c: { x: home.position.x + u.x * middle, z: home.position.z + u.z * middle }, rx, length: d, natural: clamp(RULES.aspect * rx, RULES.minHalfWidth, RULES.maxHalfWidth) })
  })
  const before = (a: PlainFrame, b: PlainFrame) => b.rx - a.rx || a.order - b.order
  const sharedOf = (p: PlainFrame, q: PlainFrame) => [p.home, p.end].filter((shape) => shape === q.home || shape === q.end)
  const placed = new Map<string, { ry: number; crowded: boolean }>()
  for (const p of [...frames].sort(before)) {
    const insideOf: { q: PlainFrame; shared: NodeItem[] }[] = []
    const sectors: { at: NodeItem; direction: Vec2; half: number }[] = []
    for (const q of frames) {
      if (q === p) continue
      const shared = sharedOf(p, q)
      if (shared.length === 0) continue
      const pIsShorter = before(q, p) < 0
      const [shorter, longer] = pIsShorter ? [p, q] : [q, p]
      const other = shorter.home === shared[0] ? shorter.end : shorter.home
      if (shared.length === 2 || within(longer, longer.natural, other.position)) {
        if (pIsShorter) insideOf.push({ q, shared })
        continue
      }
      const at = shared[0]
      const towards = (f: PlainFrame) => (f.home === at ? f.u : { x: -f.u.x, z: -f.u.z })
      const half = Math.acos(clamp(towards(p).x * towards(q).x + towards(p).z * towards(q).z, -1, 1)) / 2 - RULES.sectorMargin
      if (half < Math.PI / 2 - 0.02) sectors.push({ at, direction: towards(p), half: Math.max(0, half) })
    }
    const fits = (ry: number): boolean => {
      const points = Array.from({ length: RULES.samples + 1 }, (_, at) => {
        const a = Math.PI + (2 * Math.PI * at) / RULES.samples
        return { x: p.c.x + p.u.x * p.rx * Math.cos(a) + p.v.x * ry * Math.sin(a), z: p.c.z + p.u.z * p.rx * Math.cos(a) + p.v.z * ry * Math.sin(a) }
      })
      for (const { at, direction, half } of sectors) {
        for (const point of points) {
          if (inBody(at, point, RULES.bodyMargin)) continue
          const x = point.x - at.position.x
          const z = point.z - at.position.z
          const r = Math.hypot(x, z)
          if (r > 0 && (x * direction.x + z * direction.z) / r < Math.cos(half)) return false
        }
      }
      for (const { q, shared } of insideOf) {
        const outer = placed.get(q.id)!.ry
        const gap = Math.min(RULES.gap, RULES.gapShare * outer)
        for (const point of points) {
          if (shared.some((shape) => inBody(shape, point, RULES.bodyMargin))) continue
          if (!within(q, outer, point)) return false
          const away = shared.every((shape) => Math.hypot(point.x - shape.position.x, point.z - shape.position.z) > RULES.clearShare * p.length)
          if (away && !within(q, outer - gap, point)) return false
        }
      }
      return true
    }
    let ry = p.natural
    let crowded = false
    if (!fits(ry)) {
      let lo: number = RULES.minHalfWidth
      let hi = ry
      if (!fits(lo)) {
        ry = lo
        crowded = true
      } else {
        for (let at = 0; at < RULES.halvings; at++) {
          const mid = (lo + hi) / 2
          if (fits(mid)) lo = mid
          else hi = mid
        }
        ry = Math.max(RULES.minHalfWidth, lo * RULES.backOff)
      }
    }
    placed.set(p.id, { ry, crowded })
  }
  return placed
}

const KINDS: ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'cylinder']

/** A drawing made from numbers: a few shapes of several kinds, sizes and turns, well apart, and loops between them at random. */
function scattered(next: () => number): ArchDocument {
  const shapes: Placed[] = []
  const want = 3 + Math.floor(next() * 6)
  for (let tries = 0; shapes.length < want && tries < 400; tries++) {
    const one: Placed = { id: `s${shapes.length}`, x: next() * 1800, z: next() * 1200, width: 60 + next() * 160, depth: 50 + next() * 110, kind: KINDS[Math.floor(next() * KINDS.length)], rotation: Math.floor(next() * 8) * 15 }
    if (shapes.every((other) => Math.hypot(other.x - one.x, other.z - one.z) > 240)) shapes.push(one)
  }
  const pairs: [string, string][] = []
  const count = 2 + Math.floor(next() * 9)
  for (let at = 0; at < count; at++) {
    const home = shapes[Math.floor(next() * shapes.length)].id
    const end = shapes[Math.floor(next() * shapes.length)].id
    if (home !== end && !pairs.some(([h, e]) => h === home && e === end)) pairs.push([home, end])
  }
  return drawingOf(shapes, pairs)
}

/** One shape with ends round it at random, near and far, each with a loop: many loops at one shape, beside and inside each other. */
function hub(next: () => number): ArchDocument {
  const ends: Placed[] = Array.from({ length: 4 + Math.floor(next() * 9) }, (_, at) => {
    const angle = next() * 2 * Math.PI
    const reach = 200 + next() * 900
    return { id: `e${at}`, x: Math.cos(angle) * reach, z: Math.sin(angle) * reach, width: 80 + next() * 60, depth: 60 + next() * 40 }
  })
  const pairs = ends.map(({ id }, at): [string, string] => (at % 4 === 3 ? [id, 'h'] : ['h', id]))
  return drawingOf([{ id: 'h', x: 0, z: 0 }, ...ends], pairs)
}

describe('the widths of loops', () => {
  it('the widths are those of the plain rule, loop for loop, on drawings made from numbers', () => {
    const next = sameNumbers(996)
    const tally = { loops: 0, thinner: 0, crowded: 0 }
    for (let at = 0; at < 240; at++) {
      const doc = at % 2 ? hub(next) : scattered(next)
      const plain = plainWidths(doc)
      const laid = layoutHomeLoops(doc)
      expect([...laid.keys()]).toEqual([...Object.keys(doc.loops ?? {})])
      for (const [id, { ry, crowded }] of plain) {
        const one = laid.get(id)!
        expect([id, one.ry, one.crowded]).toEqual([id, ry, crowded])
        tally.loops++
        if (ry < one.natural) tally.thinner++
        if (crowded) tally.crowded++
      }
    }
    // The drawings ask the rule: hundreds of loops are thinner than they would be alone, and many have no room.
    expect(tally.loops).toBeGreaterThan(1200)
    expect(tally.thinner).toBeGreaterThan(400)
    expect(tally.crowded).toBeGreaterThan(100)
  })
})

/** How long the layout takes: the quickest of these runs in ms on the wall's clock, each on a drawing of its own that was made before the clock began. */
const quickest = (drawings: ArchDocument[]): number => quickestOf(drawings.length, (run) => void layoutHomeLoops(drawings[run]))

/** How long the layout takes after one shape moved: the drawing laid once, then the quickest of five moves, each to a place of its own. */
function quickestMove(doc: ArchDocument, shape: string): number {
  layoutHomeLoops(doc)
  const { x, z } = doc.nodes[shape].position
  return quickest(Array.from({ length: 5 }, (_, run) => movedTo(doc, shape, x + 7 * (run + 1), z - 5 * (run + 1))))
}

/** A place behind a counter: `read` is told once for each read of its x or of its z. */
function placeAsked({ x, z }: Vec2, read: () => void): Vec2 {
  return {
    get x() {
      read()
      return x
    },
    get z() {
      read()
      return z
    },
  }
}

/**
 * What laying the loops of a drawing costs, by a count and not by the clock: how often the layout reads where a
 * shape stands, which it does for each loop that it frames, for each two loops that it holds against each other
 * and for each point of a loop that it asks a shape about. Every shape is a new object with a counter behind its
 * place, so nothing that was kept answers; the layout itself counts nothing. `moved`: the drawing is laid first
 * and the reads are those of laying it again with that shape at another place. The same figures on every machine.
 */
function placesRead(doc: ArchDocument, moved?: string): number {
  let reads = 0
  const read = (): void => void (reads += 1)
  const asked = (node: NodeItem, { x, z }: Vec2 = node.position): NodeItem => ({ ...node, position: placeAsked({ x, z }, read) })
  const watched: ArchDocument = { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, asked(node)])) }
  layoutHomeLoops(watched)
  if (moved === undefined) return reads
  const { x, z } = doc.nodes[moved].position
  reads = 0
  layoutHomeLoops({ ...watched, nodes: { ...watched.nodes, [moved]: asked(doc.nodes[moved], { x: x + 7, z: z - 5 }) } })
  return reads
}

/** One home with this many ends round it, a loop to each. */
function fan(loops: number): ArchDocument {
  const ends = Array.from({ length: loops }, (_, at): Placed => {
    const angle = (2 * Math.PI * at) / loops
    const reach = 500 + (at % 7) * 90
    return { id: `e${at}`, x: Math.cos(angle) * reach, z: Math.sin(angle) * reach }
  })
  return drawingOf([{ id: 'h', x: 0, z: 0 }, ...ends], ends.map(({ id }) => ['h', id] as const))
}

/** One home with this many ends in a row to its east, a loop to each. */
function row(loops: number): ArchDocument {
  const ends = Array.from({ length: loops }, (_, at): Placed => ({ id: `e${at}`, x: 300 + 150 * at, z: 0 }))
  return drawingOf([{ id: 'h', x: 0, z: 0 }, ...ends], ends.map(({ id }) => ['h', id] as const))
}

/** Homes with twenty ends each round them, near and far, a loop to each: this many loops in all. */
function hubs(loops: number): ArchDocument {
  const shapes: Placed[] = []
  const pairs: [string, string][] = []
  for (let home = 0; home < loops / 20; home++) {
    const middle = { x: (home % 10) * 3000, z: Math.floor(home / 10) * 3000 }
    shapes.push({ id: `h${home}`, ...middle })
    for (let at = 0; at < 20; at++) {
      const angle = (2 * Math.PI * (at % 10)) / 10 + home * 0.01
      const reach = at < 10 ? 420 : 900
      shapes.push({ id: `h${home}e${at}`, x: middle.x + Math.cos(angle) * reach, z: middle.z + Math.sin(angle) * reach })
      pairs.push([`h${home}`, `h${home}e${at}`])
    }
  }
  return drawingOf(shapes, pairs)
}

describe('what laying loops costs', () => {
  it('a shape with ten loops is dragged: no move takes over 8 ms of layout', () => {
    const ends = Array.from({ length: 10 }, (_, at): Placed => ({ id: `e${at}`, x: Math.cos((at * Math.PI) / 5) * (360 + 40 * at), z: Math.sin((at * Math.PI) / 5) * (360 + 40 * at) }))
    const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, ...ends], ends.map(({ id }) => ['h', id] as const))
    expect(layoutHomeLoops(doc).size).toBe(10)
    expect(quickestMove(doc, 'h')).toBeLessThan(8)
  })

  it('a chain of 500 loops, one end moved: under 16 ms', () => {
    const shapes = Array.from({ length: 501 }, (_, at): Placed => ({ id: `s${at}`, x: 320 * at, z: at % 2 ? 180 : 0 }))
    const doc = drawingOf(shapes, shapes.slice(1).map(({ id }, at) => [`s${at}`, id] as const))
    expect(layoutHomeLoops(doc).size).toBe(500)
    expect(quickestMove(doc, 's250')).toBeLessThan(16)
    expect(quickestMove(doc, 's500')).toBeLessThan(16)
  })

  // Held: how the work grows with the number of loops, the worst that a file can bring against a tenth of it, by
  // a count. Where it was measured on a clock the worst took about 200 ms to lay and 20 ms after a move.
  it('ten times the loops take under 25 times as many reads of where a shape stands to lay, and to lay again after the busiest shape moved', () => {
    const busiest: [(loops: number) => ArchDocument, string][] = [[fan, 'h'], [row, 'h'], [hubs, 'h0']]
    for (const [drawing, shape] of busiest) {
      const [many, few] = [drawing(LIMITS.loops), drawing(LIMITS.loops / 10)]
      expect(Object.keys(many.loops ?? {})).toHaveLength(LIMITS.loops)
      const laid = [placesRead(many), placesRead(few)]
      const moved = [placesRead(many, shape), placesRead(few, shape)]
      for (const [what, [ofMany, ofFew]] of [['laid', laid], ['after a move', moved]] as const) {
        expect(ofMany / ofFew, `${drawing.name}, ${what}: ${ofMany} reads against ${ofFew}`).toBeLessThan(25)
      }
    }
  })
})
