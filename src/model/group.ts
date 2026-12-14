import { subDiagramsOf, trailOf } from './diagrams'
import { liveDiagrams } from './insideEnds'
import type { ArchDocument, DiagramContent, ID, NodeItem } from './types'

/**
 * Groups of shapes: the one place that reads and writes the word of a group (`NodeItem.groupId`). Pure.
 *
 * A group is the shapes of ONE layer of ONE diagram that wear the same word, two or more. That is true of every
 * state, however it came: the same word on two layers is two groups where each layer has two such shapes, the
 * same word in two diagrams is two groups, and a shape that alone wears its word on its layer is in no group.
 * Nothing is repaired to make it so. `settleGroups` only takes off the words that make no group, so that the
 * document in memory holds what its file would.
 */

/** The shapes of one diagram: all that a group is read from. */
type Shapes = Pick<DiagramContent, 'nodes'>

/** Says whether a shape can be picked now: one that a phase or "show only" keeps off the stage cannot. */
type Can = (id: ID) => boolean

/**
 * The one reading of the field: `items`, each standing for a shape, sorted into lists of those whose shapes wear
 * the same word on the same layer. Every list is in the order given; a list of one is a word that makes no group.
 * An item whose shape wears no word, or that stands for no shape, is in no list.
 */
function together<T>(items: readonly T[], shapeOf: (item: T) => NodeItem | undefined): T[][] {
  // By layer first: a drawing has few layers and many words. Maps, so that no word can name a property of every object.
  const layers = new Map<ID, Map<ID, T[]>>()
  for (const item of items) {
    const shape = shapeOf(item)
    const word = shape?.groupId
    if (shape === undefined || typeof word !== 'string') continue
    let words = layers.get(shape.layerId)
    if (!words) layers.set(shape.layerId, (words = new Map()))
    const list = words.get(word)
    if (list) list.push(item)
    else words.set(word, [item])
  }
  const lists: T[][] = []
  for (const words of layers.values()) for (const list of words.values()) lists.push(list)
  return lists
}

/** The shape of a diagram by its id; undefined for an id that is no shape of it. */
const shapeIn =
  (content: Shapes) =>
  (id: ID): NodeItem | undefined =>
    Object.hasOwn(content.nodes, id) ? content.nodes[id] : undefined

/** The ids that are shapes of the diagram, each once, in the order given. */
function shapesAmong(content: Shapes, ids: readonly ID[]): ID[] {
  const shape = shapeIn(content)
  return [...new Set(ids)].filter((id) => shape(id) !== undefined)
}

/** Every list of shapes of a diagram that wear one word on one layer, lists of one too. */
const wearers = (content: Shapes): ID[][] => together(Object.keys(content.nodes), (id) => content.nodes[id])

/** The groups of a diagram: for each, the ids of its shapes in the order of the diagram. */
export function groupsOf(content: Shapes): ID[][] {
  return wearers(content).filter((list) => list.length > 1)
}

/** The group of each shape of a diagram that is in one. */
function groupOfEach(content: Shapes): Map<ID, ID[]> {
  const groupOf = new Map<ID, ID[]>()
  for (const list of groupsOf(content)) for (const id of list) groupOf.set(id, list)
  return groupOf
}

/** The word of the group of each shape of a diagram that is in one. A shape in no group has no entry, whatever word it wears. */
export function groupWordByShape(content: Shapes): Map<ID, ID> {
  const wordOf = new Map<ID, ID>()
  for (const list of groupsOf(content)) {
    const word = content.nodes[list[0]].groupId
    if (word !== undefined) for (const id of list) wordOf.set(id, word)
  }
  return wordOf
}

/** The shapes of the group that a shape is in, itself among them, in the order of the diagram; none where it is in no group. */
export function matesOf(content: Shapes, id: ID): ID[] {
  const shape = shapeIn(content)(id)
  if (shape === undefined || typeof shape.groupId !== 'string') return []
  const mates = Object.keys(content.nodes).filter((other) => content.nodes[other].groupId === shape.groupId && content.nodes[other].layerId === shape.layerId)
  return mates.length > 1 ? mates : []
}

/** Whether these shapes are every shape of exactly one group and nothing more. An id that is no shape is passed over. */
export function isOneGroup(content: Shapes, shapeIds: readonly ID[]): boolean {
  const shapes = shapesAmong(content, shapeIds)
  if (shapes.length < 2) return false
  const mates = new Set(matesOf(content, shapes[0]))
  return mates.size === shapes.length && shapes.every((id) => mates.has(id))
}

/**
 * These shapes and, after each, the shapes of its group that `can` takes: each once. The named shapes are not
 * asked of `can`. An id that is no shape is passed over.
 */
export function withMates(content: Shapes, ids: readonly ID[], can: Can = () => true): ID[] {
  const named = new Set(shapesAmong(content, ids))
  const groupOf = groupOfEach(content)
  const out = new Set<ID>()
  // A group is walked once, at the first of its shapes that is named: a later one finds its mates gathered
  // already. So naming every shape of a group costs the size of the group, not the square of it.
  const walked = new Set<ID[]>()
  for (const id of named) {
    out.add(id)
    const mates = groupOf.get(id)
    if (mates === undefined || walked.has(mates)) continue
    walked.add(mates)
    for (const mate of mates) if (named.has(mate) || can(mate)) out.add(mate)
  }
  return [...out]
}

/**
 * The blocks that these shapes make, in the order named: a group is one block where every shape of it is named
 * or is one that `can` refuses, and every other named shape is a block of its own. What lines shapes up moves
 * and resizes a block as one. The named shapes are not asked of `can`. An id that is no shape is passed over.
 */
export function blocksOf(content: Shapes, ids: readonly ID[], can: Can = () => true): ID[][] {
  const named = new Set(shapesAmong(content, ids))
  const groupOf = groupOfEach(content)
  const blocks: ID[][] = []
  // A group is walked once, at the first of its shapes that is named: its block where it is whole, null where not.
  const blockOf = new Map<ID[], ID[] | null>()
  for (const id of named) {
    const mates = groupOf.get(id)
    if (mates === undefined) {
      blocks.push([id])
      continue
    }
    let block = blockOf.get(mates)
    if (block === undefined) {
      block = mates.every((mate) => named.has(mate) || !can(mate)) ? [] : null
      blockOf.set(mates, block)
      if (block) blocks.push(block)
    }
    if (block) block.push(id)
    else blocks.push([id])
  }
  return blocks
}

/**
 * Why these shapes cannot be made a group: 'few' under two shapes, 'layers' where they stand on two layers or
 * more, 'already' where they are one whole group and nothing else. Null where they can. An id that is no shape
 * is passed over.
 */
export function whyNoGroup(content: Shapes, ids: readonly ID[]): 'few' | 'layers' | 'already' | null {
  const shapes = shapesAmong(content, ids)
  if (shapes.length < 2) return 'few'
  if (new Set(shapes.map((id) => content.nodes[id].layerId)).size > 1) return 'layers'
  return isOneGroup(content, shapes) ? 'already' : null
}

/**
 * Makes one group, in place, of these shapes and of every shape of the groups they are in: all wear `word`.
 *
 * @returns the ids of the shapes of the new group; none, and nothing written, where `whyNoGroup` says a reason
 */
export function group(content: Shapes, ids: readonly ID[], word: ID): ID[] {
  if (whyNoGroup(content, ids) !== null) return []
  const all = withMates(content, ids)
  for (const id of all) content.nodes[id].groupId = word
  return all
}

/**
 * Ends, in place, every group that one of these shapes is in: its shapes wear no word any more.
 *
 * @returns the ids of the shapes that were freed
 */
export function ungroup(content: Shapes, ids: readonly ID[]): ID[] {
  const groupOf = groupOfEach(content)
  const freed = new Set<ID>()
  for (const id of shapesAmong(content, ids)) {
    // A shape that is freed already came with its whole group: a group is gathered once, however many of its shapes are named.
    if (freed.has(id)) continue
    for (const mate of groupOf.get(id) ?? []) freed.add(mate)
  }
  for (const id of freed) delete content.nodes[id].groupId
  return [...freed]
}

/** Every word that a shape of the diagram wears, each once: a new word must be none of them. */
export function groupWordsOf(content: Shapes): ID[] {
  const words = new Set<ID>()
  for (const id of Object.keys(content.nodes)) {
    const word = content.nodes[id].groupId
    if (typeof word === 'string') words.add(word)
  }
  return [...words]
}

/**
 * The words of copies, in place. `copies` are the copies of `originals`, one for one. Copies whose originals
 * stand together in one group wear ONE new word, made by `word`; every other copy wears none. So a copy never
 * joins the group of its original, and never keeps a word that came with it. The groups are read from the
 * originals: where the copies land on one layer, two groups of two layers stay two.
 */
export function groupCopies(originals: readonly NodeItem[], copies: readonly NodeItem[], word: () => ID): void {
  const grouped = new Set<NodeItem>()
  for (const list of together([...originals.keys()], (at) => originals[at])) {
    if (list.length < 2) continue
    const made = word()
    for (const at of list) {
      // Written over the word that came with the copy, not taken off first: an object that lost a property is slower to read.
      copies[at].groupId = made
      grouped.add(copies[at])
    }
  }
  for (const copy of copies) if (!grouped.has(copy)) delete copy.groupId
}

/**
 * A shape without its word: a new object, the shape itself untouched. An object that a property was taken off
 * is slower to read ever after, and a file may hold 20,000 words that make no group.
 */
function bare(shape: NodeItem): NodeItem {
  const { groupId: _word, ...rest } = shape
  return rest
}

/** The shapes of a diagram that wear a word which makes no group. */
const loose = (content: Shapes): ID[] => wearers(content).flatMap((list) => (list.length === 1 ? list : []))

/**
 * Takes the words that make no group off the shapes of every diagram of a document, in place: each such shape of
 * a diagram is replaced by one without the word. For the reader of a file, whose document nothing else holds yet.
 *
 * @returns how many shapes lost their word
 */
export function dropLooseWords(doc: ArchDocument): number {
  let dropped = 0
  for (const { content } of liveDiagrams(doc)) {
    const ids = loose(content)
    for (const id of ids) content.nodes[id] = bare(content.nodes[id])
    dropped += ids.length
  }
  return dropped
}

/** A document with these shapes as the shapes of one of its diagrams (null: the main one). Changes nothing in place. */
function withShapes(doc: ArchDocument, diagram: ID | null, nodes: Record<ID, NodeItem>): ArchDocument {
  if ((doc.openDiagramId ?? null) === diagram) return { ...doc, nodes }
  const trail = trailOf(doc)
  if (trail.some((frame) => frame.diagramId === diagram)) return { ...doc, trail: trail.map((frame) => (frame.diagramId === diagram ? { ...frame, nodes } : frame)) }
  const closed = subDiagramsOf(doc)
  return diagram !== null && Object.hasOwn(closed, diagram) ? { ...doc, diagrams: { ...closed, [diagram]: { ...closed[diagram], nodes } } } : doc
}

/**
 * The document after an edit, without the words that make no group: in every diagram (the open one, the ones
 * above it, the closed ones) a shape that alone wears its word on its layer loses the word, so that memory holds
 * what a file would. `next` itself when nothing had to go. The shapes of a diagram are read only where they are
 * not the very ones of `prev`. Changes nothing in place.
 *
 * @param left hears each shape that the edit left without its group: one that loses its word here, unless it wore that word alone in `prev` already
 */
export function settleGroups(prev: ArchDocument, next: ArchDocument, left?: (shape: NodeItem) => void): ArchDocument {
  if (next === prev) return next
  let before: Map<ID | null, Shapes> | undefined
  let out = next
  for (const { id, content } of liveDiagrams(next)) {
    before ??= new Map(liveDiagrams(prev).map((was) => [was.id, was.content]))
    const was = before.get(id)
    if (was?.nodes === content.nodes) continue
    const ids = loose(content)
    if (ids.length === 0) continue
    if (left) {
      const alone = new Set(was ? loose(was) : [])
      for (const shape of ids) if (!(alone.has(shape) && was?.nodes[shape].groupId === content.nodes[shape].groupId)) left(content.nodes[shape])
    }
    const nodes = { ...content.nodes }
    for (const shape of ids) nodes[shape] = bare(nodes[shape])
    out = withShapes(out, id, nodes)
  }
  return out
}

/**
 * What a press on a shape picks while `picked` is picked. The one rule: where the selection is nothing but shapes
 * of the pressed shape's group, one or all of them, the press picks the pressed shape alone; otherwise it picks
 * its whole group, of which only the shapes that `can` takes. A shape in no group is picked alone. The pressed
 * shape is the last of what it names, as the shape under the hand is the last picked. It knows no Shift: whoever
 * adds to a selection adds what this names. An id that is no shape is passed over.
 */
export function pressPicks(content: Shapes, picked: readonly ID[], pressed: ID, can: Can = () => true): ID[] {
  if (shapeIn(content)(pressed) === undefined) return []
  const mates = new Set(matesOf(content, pressed))
  const shapes = shapesAmong(content, picked)
  const inside = shapes.length > 0 && shapes.every((id) => mates.has(id))
  return mates.size === 0 || inside ? [pressed] : [...[...mates].filter((id) => id !== pressed && can(id)), pressed]
}
