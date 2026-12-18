import { COPIED_KINDS, nameOf, PACK_FILE, PACK_LIMITS, readManifest } from '../extend/packs/manifest'
import type { PackKind } from '../extend/packs/manifest'
import { parseArtwork } from '../art/parse'
import { cutTo, oneLine } from '../model/line'
import { readShape } from './shape'
import type { ShapeLists, ShapeSaid } from './shape'

/**
 * The one loader of a pack, whatever road it came by: a pack that comes with the app (a folder of builtin/) and
 * a pack a person copied into a workspace are read by the same readers, and differ in the road alone.
 *
 * - Trust is the road, never a word: which kinds are read of a pack is decided by the road its caller names,
 *   and nothing a pack's files say can claim the shipped road.
 * - A picture beside a shape's file (shapes/<id>.svg) is read here on the shipped road alone, and handed on only
 *   where the format's parser reads it whole: a copied pack's pictures are the reader of a workspace's.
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
  /**
   * Each `shapes/<id>.svg`, the picture a pack draws a shape with: its name without ".svg", and its text. Read
   * on the shipped road alone: a pack that a person copied has its pictures read by the reader of a workspace.
   */
  pictures?: { id: string; text: string }[]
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
  /**
   * The picture that the pack draws a shape with, as artwork text, by the shape's id: a shape with none is not
   * in it. Only a pack on the shipped road has any, and only pictures that the format reads whole.
   */
  pictures: Map<string, string>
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

/**
 * Why the picture beside a shape's file is not that shape's look, as the words after "was left"; undefined where
 * it is the look. A zone is a region whatever is drawn for it, and a picture that the format's parser has a word
 * about is not shown in part: its shape is then drawn as its outline.
 */
function whyLeft(text: string, shape: ShapeSaid<string, string> | undefined, shapeFile: string): string | undefined {
  if (!shape) return `: it is the picture of a shape, and no shape was taken from ${shapeFile}.`
  if (shape.kind === 'zone') return ': a zone is drawn as a region and shows no picture.'
  const { artwork, problems } = parseArtwork(text)
  if (artwork && problems.length === 0) return undefined
  return ` and its shape is drawn as its outline: ${problems[0] ?? 'It is no artwork.'}`
}

export function takePack<Kind extends string, Group extends string>(found: PackFound, road: Road, lists: ShapeLists<Kind, Group>): PackTaken<Kind, Group> {
  const read = readManifest(found.manifest, READS[road], PACK_FILE, road === 'shipped')
  if (!read.ok) return { id: found.id, name: nameOf({ name: '' }, found.id), about: '', release: '', brings: [], shapes: [], orders: new Map(), pictures: new Map(), left: [], faults: read.faults }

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
  const pictures = new Map<string, string>()
  for (const file of road === 'shipped' && said.brings.includes('shapes') ? (found.pictures ?? []) : []) {
    const name = `shapes/${cutTo(oneLine(file.id), PACK_LIMITS.name)}`
    const why = whyLeft(file.text, taken.find(({ shape }) => shape.id === file.id)?.shape, `${name}.json`)
    if (why === undefined) pictures.set(file.id, file.text)
    else left.push(`${name}.svg was left${why}`)
  }
  taken.sort(byOrder)
  const orders = new Map(taken.filter(({ order }) => order !== Infinity).map(({ shape, order }) => [shape.id, order]))
  return { ...said, id: found.id, name: nameOf(said, found.id), shapes: taken.map(({ shape }) => shape), orders, pictures, left, faults: [] }
}

/** The shapes of several packs as one list, in their order whatever pack each is of. */
export function shapesInOrder<Kind extends string, Group extends string>(packs: readonly PackTaken<Kind, Group>[]): ShapeSaid<Kind, Group>[] {
  return packs
    .flatMap((pack) => pack.shapes.map((shape) => ({ shape, order: pack.orders.get(shape.id) ?? Infinity })))
    .sort(byOrder)
    .map(({ shape }) => shape)
}
