import { cutTo } from '../model/line'
import { sameName } from '../model/shapeFilter'
import type { DiagramContent, ID, NodeItem } from '../model/types'
import { nameOf } from '../model/unwrap'

/**
 * The reading of an attack tree: which nodes stand under which, which need all of what stands under them and
 * which any of it, which are counted as stopped, which can still be reached, how many ways to each goal are
 * left, and which part of the system each node attacks. Pure: it reads the shapes and the connectors of one
 * drawing and nothing else. Every view and every answer about an attack tree asks this file.
 *
 * - A node of a tree is a shape of one of three kinds: the AND node, the OR node and the attack step.
 * - A connector between two nodes is a line of the tree: the node at its start stands over the node at its
 *   end. A line between a step and an AND or OR node hangs the step under that node whichever way it was
 *   drawn, because a step is never the goal of such a node.
 * - A connector from a node to a shape that is no node says "this node attacks that part".
 * - An AND node needs all of the nodes under it, an OR node any of them. A node with nothing under it is read
 *   as a step whatever its kind, and a step with nodes under it needs any of them.
 * - A node is stopped where its state is the word "stopped" (case and white space are ignored). A stopped
 *   node is closed whatever stands under it.
 * - A goal is a node with no node over it, and each goal is a tree. A node under two parents is in every tree
 *   that reaches it, once.
 * - A way to a goal is a set of open steps that reaches it and holds no smaller such set. So a step under two
 *   parents is counted once. The count is bounded: see `WAYS_BOUND` and `WORK_BOUND`.
 */

/** The kind of a node that needs all of what stands under it. */
export const TREE_ALL = 'threat-and'
/** The kind of a node that needs any of what stands under it. */
export const TREE_ANY = 'threat-or'
/** The kind of a step: one thing done, with nothing under it. */
export const TREE_STEP = 'threat-step'

/** The state that counts a node as stopped. */
export const STOPPED = 'stopped'

/** The most ways that are counted at one node. A node with more is not counted, nor is any node over it. */
export const WAYS_BOUND = 1000
/** The most steps that one reading handles while it counts ways. Past it, what is left is not counted. */
export const WORK_BOUND = 1_000_000

/** How a node is read: it needs all of the nodes under it, any of them, or it is a step. */
export type Reads = 'all' | 'any' | 'step'

/** One tree: a goal and everything under it. */
export interface AttackTree {
  /** The node with no node over it. */
  goal: ID
  /** Every node of the tree, the goal first, each node after every node over it. */
  nodes: ID[]
  /**
   * How many ways to the goal are left: 0 where the goal can no longer be reached. Null where a bound was met
   * before the count ended: the ways were not counted (whether the goal can be reached is still exact).
   */
  ways: number | null
}

/** What a drawing's attack trees say. Whether a goal can still be reached: `open.has(tree.goal)`. */
export interface TreesRead {
  /** One tree for each goal, in the order of the drawing's shapes. */
  trees: AttackTree[]
  /** How each node is read. */
  reads: ReadonlyMap<ID, Reads>
  /** The nodes that stand under each node, in the order of the drawing's connectors. */
  under: ReadonlyMap<ID, readonly ID[]>
  /** The nodes that stand over each node. */
  over: ReadonlyMap<ID, readonly ID[]>
  /** The nodes counted as stopped. */
  stopped: ReadonlySet<ID>
  /** The nodes that can still be reached. */
  open: ReadonlySet<ID>
  /** The parts that each node attacks. Only nodes that attack a part are listed. */
  attacks: ReadonlyMap<ID, readonly ID[]>
  /** The nodes that strike each part. Only parts that a node attacks are listed. */
  strikes: ReadonlyMap<ID, readonly ID[]>
}

/** A drawing whose lines run in a ring is not read: the sentence says where. */
export interface TreesRefused {
  refused: string
}

type Content = Pick<DiagramContent, 'nodes' | 'edges'>
type Links = Map<ID, ID[]>
/** A way: the ids of its steps, sorted. */
type Way = readonly ID[]

/** How many characters of a node's name a sentence quotes. */
const NAME_IN_A_SENTENCE = 40

function drawnAs(node: NodeItem): Reads | undefined {
  if (node.concept === TREE_ALL) return 'all'
  if (node.concept === TREE_ANY) return 'any'
  return node.concept === TREE_STEP ? 'step' : undefined
}

/** Whether a shape is a node of an attack tree: a gate or a step. */
export function isTreeNode(node: NodeItem): boolean {
  return drawnAs(node) !== undefined
}

/** Adds the pair to both tables, once however many connectors say it. */
function joiner(down: Links, up: Links): (upper: ID, lower: ID) => void {
  const said = new Set<string>()
  const add = (links: Links, from: ID, to: ID): void => {
    const list = links.get(from)
    if (list) list.push(to)
    else links.set(from, [to])
  }
  return (upper, lower) => {
    const pair = JSON.stringify([upper, lower])
    if (said.has(pair)) return
    said.add(pair)
    add(down, upper, lower)
    add(up, lower, upper)
  }
}

/** The nodes from the goals down, each after every node over it. Shorter than the nodes where lines run in a ring. */
function topDown(nodes: Iterable<ID>, under: Links, over: Links): ID[] {
  const waits = new Map<ID, number>()
  const order: ID[] = []
  for (const id of nodes) {
    const parents = over.get(id)?.length ?? 0
    waits.set(id, parents)
    if (parents === 0) order.push(id)
  }
  for (let at = 0; at < order.length; at += 1) {
    for (const child of under.get(order[at]) ?? []) {
      const left = (waits.get(child) ?? 0) - 1
      waits.set(child, left)
      if (left === 0) order.push(child)
    }
  }
  return order
}

/** The sentence for a ring: it walks up from a node that was never placed until a node comes round again. */
function ringSays(content: Content, never: ReadonlySet<ID>, over: Links): string {
  const walked: ID[] = []
  const at = new Map<ID, number>()
  let node: ID = [...never][0]
  while (!at.has(node)) {
    at.set(node, walked.length)
    walked.push(node)
    node = (over.get(node) ?? []).find((parent) => never.has(parent)) ?? node
  }
  const ring = walked.slice(at.get(node))
  const name = (id: ID): string => `"${cutTo(nameOf(content.nodes[id]), NAME_IN_A_SENTENCE)}"`
  const rest = ring.length - 1
  if (rest === 0) return `${name(ring[0])} has a line to itself, so no attack tree can be read here.`
  const way = rest === 1 ? name(ring[1]) : `${rest} other nodes`
  return `${name(ring[0])} stands under itself by way of ${way}, so no attack tree can be read here.`
}

/** The ways among `found` that hold no other of them, each once. Null where a bound is met. */
function smallest(found: readonly Way[], spend: (steps: number) => boolean): Way[] | null {
  const once = new Map<string, Way>()
  for (const way of found) once.set(JSON.stringify(way), way)
  const kept: Way[] = []
  for (const way of [...once.values()].sort((a, b) => a.length - b.length)) {
    const steps = new Set(way)
    let held = false
    for (const smaller of kept) {
      // Two different ways of one size never hold each other.
      if (smaller.length >= way.length) break
      if (!spend(smaller.length)) return null
      if (smaller.every((id) => steps.has(id))) {
        held = true
        break
      }
    }
    if (held) continue
    kept.push(way)
    if (kept.length > WAYS_BOUND) return null
  }
  return kept
}

/** The ways to a node that needs all of its children: one way of each child, joined. */
function joined(children: readonly Way[][], spend: (steps: number) => boolean): Way[] | null {
  let ways: Way[] = [[]]
  for (const child of children) {
    const found: Way[] = []
    for (const a of ways) {
      for (const b of child) {
        const both = [...new Set([...a, ...b])].sort()
        if (!spend(both.length)) return null
        found.push(both)
      }
    }
    const kept = smallest(found, spend)
    if (!kept) return null
    ways = kept
  }
  return ways
}

/** How many ways are left to each node, from the steps up. Null where a bound was met at it or under it. */
function waysLeft(bottomUp: readonly ID[], read: Pick<TreesRead, 'reads' | 'under' | 'open'>): Map<ID, Way[] | null> {
  let left = WORK_BOUND
  const spend = (steps: number): boolean => (left -= steps) >= 0
  const ways = new Map<ID, Way[] | null>()
  for (const id of bottomUp) {
    if (!read.open.has(id)) ways.set(id, [])
    else if (read.reads.get(id) === 'step') ways.set(id, [[id]])
    else {
      const children = (read.under.get(id) ?? []).map((child) => ways.get(child) ?? null)
      const counted = children.filter((child): child is Way[] => child !== null)
      if (counted.length < children.length) ways.set(id, null)
      else if (read.reads.get(id) === 'all') ways.set(id, joined(counted, spend))
      else {
        const found = counted.flat()
        ways.set(id, found.length <= WAYS_BOUND && spend(found.length) ? smallest(found, spend) : null)
      }
    }
  }
  return ways
}

/** The goal and every node under it, in the order of `rank`. */
function treeNodes(goal: ID, under: ReadonlyMap<ID, readonly ID[]>, rank: ReadonlyMap<ID, number>): ID[] {
  const nodes = [goal]
  const seen = new Set(nodes)
  for (let at = 0; at < nodes.length; at += 1) {
    for (const child of under.get(nodes[at]) ?? []) {
      if (seen.has(child)) continue
      seen.add(child)
      nodes.push(child)
    }
  }
  return nodes.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
}

/** Reads the attack trees of one drawing. A drawing with no node of a tree has no trees. */
export function readTrees(content: Content): TreesRead | TreesRefused {
  const drawn = new Map<ID, Reads>()
  for (const [id, node] of Object.entries(content.nodes)) {
    const as = drawnAs(node)
    if (as) drawn.set(id, as)
  }
  const under: Links = new Map()
  const over: Links = new Map()
  const attacks: Links = new Map()
  const strikes: Links = new Map()
  const hang = joiner(under, over)
  const attack = joiner(attacks, strikes)
  for (const edge of Object.values(content.edges)) {
    const from = edge.source.nodeId
    const to = edge.target.nodeId
    if (!Object.hasOwn(content.nodes, from) || !Object.hasOwn(content.nodes, to)) continue
    const start = drawn.get(from)
    const end = drawn.get(to)
    if (start && end) {
      if (start === 'step' && end !== 'step') hang(to, from)
      else hang(from, to)
    } else if (start) attack(from, to)
  }

  const order = topDown(drawn.keys(), under, over)
  if (order.length < drawn.size) {
    const placed = new Set(order)
    return { refused: ringSays(content, new Set([...drawn.keys()].filter((id) => !placed.has(id))), over) }
  }

  const reads = new Map<ID, Reads>()
  const stopped = new Set<ID>()
  const open = new Set<ID>()
  const bottomUp = [...order].reverse()
  const isOpen = (id: ID): boolean => open.has(id)
  for (const id of bottomUp) {
    const children = under.get(id) ?? []
    const as: Reads = children.length === 0 ? 'step' : drawn.get(id) === 'all' ? 'all' : 'any'
    reads.set(id, as)
    const state = content.nodes[id].state
    if (state !== undefined && sameName(state, STOPPED)) stopped.add(id)
    else if (as === 'step' || (as === 'all' ? children.every(isOpen) : children.some(isOpen))) open.add(id)
  }

  const ways = waysLeft(bottomUp, { reads, under, open })
  const rank = new Map(order.map((id, at) => [id, at]))
  const trees = order
    .filter((id) => !over.has(id))
    .map((goal): AttackTree => ({ goal, nodes: treeNodes(goal, under, rank), ways: ways.get(goal)?.length ?? null }))
  return { trees, reads, under, over, stopped, open, attacks, strikes }
}
