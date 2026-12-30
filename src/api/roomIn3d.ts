import { standingOutline } from '../geometry/outline'
import { basesOf, leastAndMost } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import type { ArchDocument, NodeItem, Vec2, Vec3 } from '../model/types'
import { eyeOf } from './hiddenIn3d'
import type { Eye } from './hiddenIn3d'
import { labelLineWidth, lyingNames, NAME_FLOOR, PICTURE_SIZE } from './pictureNames'

/**
 * HOW CROWDED A DRAWING OF SEVERAL LAYERS IS IN 3D, by reckoning alone, for a layout that chooses how far apart its
 * shapes stand. The eye is that of the picture: the view that the diagram opens with, else the usual one, drawn back
 * until everything is in it. So room is no gain by itself: in a drawing twice as wide every shape is half as large,
 * and its name, which is drawn no smaller than it can be read, takes twice as much of the picture.
 *
 * Two things are counted, a shape at the most once for each: a shape that one of a higher layer stands before, and a
 * name that lies over another shape or another name.
 */

/** A shape is covered from this part of it on, and a name crowded from that part of it on. */
const SHAPE_COVERED = 0.1
const NAME_CROWDED = 0.25
/** A drawing of more shapes is not reckoned: every shape is held against every other, for each gap that is tried. */
const SHAPES_AT_MOST = 150
/** So many places of a shape are looked at each way, and so many of a name along its line. */
const ACROSS = 4
const ALONG = 9
/** A line of a name with the room over and under its letters, in the height of the letters. */
const LINE = 1.2

/** What a drawing shows of one shape in its picture. */
interface Shown {
  node: NodeItem
  base: number
  /** The outline of its body in the picture, and the box round that. */
  hull: Vec2[]
  box: Box
  /** The places of its body that are looked at, all in the picture. */
  places: Vec2[]
  name: Box | null
}

interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const boxOf = (points: readonly Vec2[]): Box => {
  const xs = leastAndMost(points.map((p) => p.x))
  const zs = leastAndMost(points.map((p) => p.z))
  return { minX: xs.least, maxX: xs.most, minZ: zs.least, maxZ: zs.most }
}
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
const inBox = (p: Vec2, box: Box): boolean => p.x > box.minX && p.x < box.maxX && p.z > box.minZ && p.z < box.maxZ

/** The outline that goes round every one of the points, one way round. */
function hullOf(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z)
  const half = (from: readonly Vec2[]): Vec2[] => {
    const line: Vec2[] = []
    for (const p of from) {
      while (line.length > 1 && turn(line[line.length - 2], line[line.length - 1], p) <= 0) line.pop()
      line.push(p)
    }
    return line.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

const turn = (a: Vec2, b: Vec2, c: Vec2): number => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
const inHull = (p: Vec2, hull: readonly Vec2[]): boolean => hull.every((a, i) => turn(a, hull[(i + 1) % hull.length], p) >= 0)

/** The part of the places for which `covered` holds. */
const shareOf = (places: readonly Vec2[], covered: (place: Vec2) => boolean): number => places.filter(covered).length / places.length

function shownIn(view: ArchDocument): Shown[] {
  const baseOf = basesOf(view)
  const nodes = visibleNodes(view).filter((node) => node.kind !== 'zone' && node.kind !== 'text')
  const lying = new Map(lyingNames(view, baseOf).map((name) => [name.node.id, name]))
  const solids = nodes.map((node) => {
    const base = baseOf(node)
    const outline = standingOutline(node).map(({ x, z }) => ({ x: x + node.position.x, z: z + node.position.z }))
    return { node, base, corners: [base, base + node.size.height].flatMap((y) => outline.map((p): Vec3 => ({ ...p, y }))) }
  })
  const eye = eyeOf(view, solids.flatMap((one) => one.corners), PICTURE_SIZE)
  if (!eye) return []
  return solids.flatMap(({ node, base, corners }): Shown[] => {
    const seen = corners.map(eye.seen)
    if (seen.some((at) => at === null)) return []
    const hull = hullOf(seen.map((at) => ({ x: at!.x, z: at!.y })))
    const box = boxOf(hull)
    return [{ node, base, hull, box, places: placesIn(hull, box), name: nameIn(node, lying.get(node.id), base, eye) }]
  })
}

function placesIn(hull: readonly Vec2[], { minX, maxX, minZ, maxZ }: Box): Vec2[] {
  const each = Array.from({ length: ACROSS }, (_, i) => (i + 0.5) / ACROSS)
  return each.flatMap((x) => each.map((z) => ({ x: minX + (maxX - minX) * x, z: minZ + (maxZ - minZ) * z }))).filter((place) => inHull(place, hull))
}

/** The block that a name takes in the picture: where it lies, or over its shape where it floats. */
function nameIn(node: NodeItem, lying: ReturnType<typeof lyingNames>[number] | undefined, base: number, eye: Eye): Box | null {
  const lines = lying?.lines ?? node.label.trim().split('\n')
  if (lines[0] === '' || lines.length === 0) return null
  const size = lying?.drawnAt ?? node.style.fontSize
  const middle: Vec3 = lying
    ? { x: (lying.corners[0].x + lying.corners[2].x) / 2, y: lying.y, z: (lying.corners[0].z + lying.corners[2].z) / 2 }
    : { x: node.position.x, y: base + node.size.height + size, z: node.position.z }
  const at = eye.seen(middle)
  if (!at) return null
  const letters = Math.max(size * at.scale, NAME_FLOOR)
  const wide = (Math.max(...lines.map((line) => labelLineWidth(line, size))) * (letters / size)) / 2
  const high = (lines.length * LINE * letters) / 2
  return { minX: at.x - wide, maxX: at.x + wide, minZ: at.y - high, maxZ: at.y + high }
}

/** How many shapes of a drawing are covered in its 3D picture, and how many names lie over something else. None is told of a very large drawing, or where the eye looks from too low or from straight above. */
export function crowdedIn3d(view: ArchDocument): number {
  if (Object.keys(view.nodes).length > SHAPES_AT_MOST) return 0
  const shown = shownIn(view)
  const crowded = new Set<string>()
  const told = (what: 'shape' | 'name', { node }: Shown): void => void crowded.add(`${what} ${node.id}`)
  for (const one of shown) {
    const over = shown.filter((other) => other !== one && other.base > one.base && other.node.layerId !== one.node.layerId && meet(other.box, one.box))
    if (over.length > 0 && shareOf(one.places, (place) => over.some((other) => inHull(place, other.hull))) >= SHAPE_COVERED) told('shape', one)
    const { name } = one
    if (!name) continue
    const near = shown.filter((other) => other !== one && (meet(other.box, name) || (other.name !== null && meet(other.name, name))))
    const places = Array.from({ length: ALONG }, (_, i) => ({ x: name.minX + ((name.maxX - name.minX) * (i + 0.5)) / ALONG, z: (name.minZ + name.maxZ) / 2 }))
    if (shareOf(places, (place) => near.some((other) => inHull(place, other.hull) || (other.name !== null && inBox(place, other.name)))) >= NAME_CROWDED) told('name', one)
  }
  return crowded.size
}
