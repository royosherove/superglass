import { COPIED_KINDS, nameOf, PACK_FILE, PACK_LIMITS, readManifest } from '../extend/packs/manifest'
import type { PackKind } from '../extend/packs/manifest'
import { cutTo, oneLine } from '../model/line'
import { readShape } from './shape'
import type { ShapeLists, ShapeSaid } from './shape'

/**
 * The one loader of a pack, whatever road it came by: a pack that comes with the app (a folder of builtin/) and
 * a pack a person copied into a workspace are read by the same readers, and differ in the road alone.
 *
 * - Trust is the road, never a word: which kinds are read of a pack is decided by the road its caller names,
 *   and nothing a pack's files say can claim the shipped road.
 * - Pure, and it lays nothing: it answers what was taken and what was left, and its caller lays that where it
 *   belongs.
 */

/** The road a pack came by: `shipped` with the app, or `copied` into a workspace by a person. */
export type Road = 'shipped' | 'copied'

/** The kinds read of a pack on each road. A copied pack's shapes and icon set are left until a workspace's are read. */
const READS: Record<Road, readonly PackKind[]> = { shipped: ['shapes', 'iconSet'], copied: COPIED_KINDS }

/** A pack's folder as it was found. */
export interface PackFound {
  /** The folder's name, which is the pack's id. */
  id: string
  /** The text of its small file. */
  manifest: string
  /** Each `shapes/<id>.json`: its name without ".json", and its text. */
  shapes: { id: string; text: string }[]
}

/** What was taken of a pack. */
export interface PackTaken<Kind extends string, Group extends string> {
  id: string
  name: string
  about: string
  release: string
  brings: PackKind[]
  /** Its shapes in their order: the smaller `order` first, a shape that gives none last, by id where two are level. */
  shapes: ShapeSaid<Kind, Group>[]
  /** The `order` each shape's file says, by the shape's id; a shape whose file says none is not in it. */
  orders: Map<string, number>
  /** What was left, and why: a sentence each. */
  left: string[]
  /** Why nothing of it was taken: a pack with a fault brings nothing. */
  faults: string[]
  /** When to use it, where its small file says so. */
  use?: string
  /** How its shapes go together, where its small file says so. */
  together?: string
  /** False where its small file says that it stays off the left bar until a person ticks it: read on the shipped road alone. */
  bar?: false
  /** What it owes the owners of the names it uses, where its small file says so: read on the shipped road alone. */
  notice?: string
}

/** A shape with its `order`: the number past every number where its file says none, so that it stands last. */
interface Placed<Kind extends string, Group extends string> {
  shape: ShapeSaid<Kind, Group>
  order: number
}

/** The smaller `order` first, by id where two are level. */
function byOrder(a: Placed<string, string>, b: Placed<string, string>): number {
  return a.order === b.order ? (a.shape.id < b.shape.id ? -1 : 1) : a.order < b.order ? -1 : 1
}

export function takePack<Kind extends string, Group extends string>(found: PackFound, road: Road, lists: ShapeLists<Kind, Group>): PackTaken<Kind, Group> {
  const read = readManifest(found.manifest, READS[road], PACK_FILE, road === 'shipped')
  if (!read.ok) return { id: found.id, name: nameOf({ name: '' }, found.id), about: '', release: '', brings: [], shapes: [], orders: new Map(), left: [], faults: read.faults }

  const { said } = read
  const left = [...said.left]
  const taken: Placed<Kind, Group>[] = []
  for (const file of said.brings.includes('shapes') ? found.shapes : []) {
    const where = `shapes/${cutTo(oneLine(file.id), PACK_LIMITS.name)}.json`
    const shape = readShape(file.id, file.text, lists)
    if (!shape.ok) left.push(`${where} was left: ${shape.faults.join(' ')}`)
    else {
      left.push(...shape.left.map((sentence) => `${where}: ${sentence}`))
      taken.push({ shape: shape.shape, order: shape.order ?? Infinity })
    }
  }
  taken.sort(byOrder)
  const orders = new Map(taken.filter(({ order }) => order !== Infinity).map(({ shape, order }) => [shape.id, order]))
  return { ...said, id: found.id, name: nameOf(said, found.id), shapes: taken.map(({ shape }) => shape), orders, left, faults: [] }
}

/** The shapes of several packs as one list, in their order whatever pack each is of. */
export function shapesInOrder<Kind extends string, Group extends string>(packs: readonly PackTaken<Kind, Group>[]): ShapeSaid<Kind, Group>[] {
  return packs
    .flatMap((pack) => pack.shapes.map((shape) => ({ shape, order: pack.orders.get(shape.id) ?? Infinity })))
    .sort(byOrder)
    .map(({ shape }) => shape)
}
