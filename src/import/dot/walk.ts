import { leaveOut, type Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import { graphHead } from './head'
import { edgeSays, graphSays, handedDown, nodeSays, type EdgeLook, type GraphLook, type NodeLook } from './looks'
import { scanner, type Id, type Sign, type Token } from './scan'

/** A node of the graph: its name, what its attributes say, and the cluster that it stands in. */
export interface DotNode {
  name: string
  look: NodeLook
  zone?: number
  /** How many clusters stand around it: a node that is named in several stands in the deepest, and of two as deep in the first. */
  deep: number
}
/** An edge between two nodes, each by its place in the list. `headed`: it is written `->`. */
export interface DotEdge {
  from: number
  to: number
  look: EdgeLook
  headed: boolean
}
/** A cluster: its name, what its attributes say, and the cluster around it, which is always an earlier one. */
export interface DotZone {
  name: string
  look: GraphLook
  zone?: number
}
/** The first graph of a text, read whole and within the bounds. */
export interface Walked {
  nodes: DotNode[]
  zones: DotZone[]
  edges: DotEdge[]
  /** What the graph says of itself. */
  graph: GraphLook
  /** The name of the graph; empty where it has none. */
  name: string
  /** A `digraph`: its edges have a direction. */
  directed: boolean
  /** How many graphs the text holds. */
  parts: number
  tally: Tally
}

/** What is open between two braces: the defaults that hold there (those of a cluster are what the cluster says of itself), the cluster around it, and the statement that is being read. */
interface Scope {
  node: NodeLook
  edge: EdgeLook
  graph: GraphLook
  zone?: number
  deep: number
  /** The nodes named between these braces: what the braces stand for as an end of an edge. */
  named: Set<number>
  /** The ends of the statement that is being read, in their order; null between two statements. */
  chain: Array<readonly number[]> | null
  /** For each step of the chain: whether it is written `->`. */
  headed: boolean[]
  /** An edge sign was read: an end must follow. */
  awaiting: boolean
  /** The node that the last end is; -1 where it is a subgraph. */
  last: number
}

const KEYWORDS: ReadonlySet<string> = new Set(['node', 'edge', 'graph', 'digraph', 'subgraph', 'strict'])
/** The keyword that a part is: a bare word of that list in any letter case. A quoted one is a name. */
function keywordOf(token: Token): string | null {
  if (token.is !== 'id' || token.how !== 'bare' || token.text.length > 8) return null
  const word = token.text.toLowerCase()
  return KEYWORDS.has(word) ? word : null
}
const isSign = (token: Token, sign: Sign): boolean => token.is === 'sign' && token.sign === sign

/** Two places of the list of nodes as one number, for the set of the edges that a strict graph has already. */
const PAIR = 2 ** 26
/** A sum that stops where a number is still exact. */
const sum = (a: number, b: number): number => Math.min(Number.MAX_SAFE_INTEGER, a + b)

/** A reading of a DOT text that can be taken up again where it stopped, so that a page answers while a large file is read. */
export interface Walk {
  /** Reads on until the place `until` of the text is passed; false once nothing is left to read. */
  on(until: number): boolean
  /** How many nodes and clusters together, and how many edges, were counted so far. */
  counts(): { shapes: number; connectors: number }
  /** What was read, once nothing is left; or why the text is not opened. */
  end(): Walked | Refused
}

/**
 * Reads the first graph of a DOT text and counts the others. One walk to the right; the open braces are a list
 * and no function calls itself. Past a bound it keeps nothing more and goes on counting: nodes and clusters by
 * their names, and the edges of a statement by the product of its ends, before one of them is made.
 */
export function walk(text: string): Walk {
  const most = IMPORT_LIMITS.laidOfEach
  const first = graphHead(text)
  const names = new Map<string, number>()
  const clusters = new Map<string, number>()
  const nodes: DotNode[] = []
  const zones: DotZone[] = []
  const edges: DotEdge[] = []
  const had = new Set<number>()
  const tally: Tally = new Map()
  const scopes: Scope[] = []
  let connectors = 0
  let parts = 1
  /** The braces that are open in a further graph, which is stepped over. */
  let stepping = 0
  let graph: GraphLook = {}
  let refused: Refused | null = first ? null : { kind: 'notThis' }
  let ended = !first
  let scan = scanner(text, first?.body ?? 0)
  let peeked: Token | null = null

  const peek = (): Token => (peeked ??= scan.next())
  const take = (): Token => {
    const token = peek()
    peeked = null
    return token
  }
  const fail = (kind: 'damaged' | 'tooDeep'): null => {
    refused = { kind }
    ended = true
    return null
  }
  const scopeIn = (parent?: Scope): Scope => ({
    node: { ...parent?.node },
    edge: { ...parent?.edge },
    graph: handedDown(parent?.graph),
    zone: parent?.zone,
    deep: parent?.deep ?? 0,
    named: new Set(),
    chain: null,
    headed: [],
    awaiting: false,
    last: -1,
  })
  if (first) scopes.push(scopeIn())

  /** The name or value that comes next, with the strings that `+` joins to it; null, and the walk fails, where none comes. */
  function id(): Id | null {
    const token = take()
    if (token.is !== 'id') return fail('damaged')
    if (token.how !== 'quoted' || !isSign(peek(), '+')) return token
    const joined = [token.text]
    while (isSign(peek(), '+')) {
      take()
      const more = take()
      if (more.is !== 'id' || more.how !== 'quoted') return fail('damaged')
      joined.push(more.text)
    }
    return { is: 'id', how: 'quoted', text: joined.join('') }
  }

  /** Reads the attribute lists that come next, each pair told to `says`; false where the walk failed. */
  function lists(says: (key: string, value: Id) => void): boolean {
    while (isSign(peek(), '[')) {
      take()
      for (let token = peek(); !isSign(token, ']'); token = peek()) {
        if (isSign(token, ',') || isSign(token, ';')) take()
        else {
          const key = id()
          if (!key) return false
          if (!isSign(peek(), '=')) continue
          take()
          const value = id()
          if (!value) return false
          says(key.text, value)
        }
      }
      take()
    }
    return true
  }

  /** The place of a node in the list, made where its name is new; it is named between the braces of `scope`. */
  function nodeAt(name: string, scope: Scope): number {
    let index = names.get(name)
    if (index === undefined) {
      index = names.size
      names.set(name, index)
      if (index < most) nodes.push({ name, look: { ...scope.node }, deep: 0 })
    }
    if (scope.named.size <= most) scope.named.add(index)
    const node = nodes.at(index)
    if (node && scope.deep > node.deep) {
      node.deep = scope.deep
      node.zone = scope.zone
    }
    return index
  }

  /** Makes the edges of a chain: one for every pair of each step. A step that would pass the bound makes none and is counted by its product. */
  function join(chain: ReadonlyArray<readonly number[]>, headed: readonly boolean[], look: EdgeLook): void {
    for (let step = 0; step + 1 < chain.length; step++) {
      const from = chain[step]
      const to = chain[step + 1]
      const pairs = from.length * to.length
      if (connectors > most || (!first?.strict && connectors + pairs > most)) {
        connectors = sum(connectors, pairs)
        continue
      }
      for (let a = 0; a < from.length && connectors <= most; a++) {
        for (let b = 0; b < to.length && connectors <= most; b++) {
          if (first?.strict) {
            const turned = !first.directed && from[a] > to[b]
            const pair = turned ? to[b] * PAIR + from[a] : from[a] * PAIR + to[b]
            if (had.has(pair)) continue
            had.add(pair)
          }
          if (++connectors <= most) edges.push({ from: from[a], to: to[b], look, headed: headed[step] })
        }
      }
    }
  }

  /** After an end of a statement: an edge sign asks for a further end; anything else ends the statement. */
  function afterEnd(scope: Scope): void {
    const token = peek()
    if (isSign(token, '->') || isSign(token, '--')) {
      take()
      scope.headed.push(isSign(token, '->'))
      scope.awaiting = true
      return
    }
    const chain = scope.chain ?? []
    scope.chain = null
    scope.awaiting = false
    if (chain.length > 1) {
      const look = { ...scope.edge }
      if (lists((key, value) => edgeSays(look, key, value))) join(chain, scope.headed, look)
    } else if (scope.last >= 0) {
      const look = nodes.at(scope.last)?.look ?? {}
      lists((key, value) => nodeSays(look, key, value))
    }
  }

  /** Opens braces inside `parent`. Under a name that begins `cluster` they are a zone, the same zone wherever that name stands again. */
  function open(parent: Scope, name?: string): void {
    if (scopes.length >= IMPORT_LIMITS.depth) {
      fail('tooDeep')
      return
    }
    const scope = scopeIn(parent)
    if (name?.startsWith('cluster')) {
      if (parent.deep >= IMPORT_LIMITS.zonesDeep) leaveOut(tally, 'merged')
      else {
        let zone = clusters.get(name)
        if (zone === undefined) {
          zone = clusters.size
          clusters.set(name, zone)
          if (zone < most) zones.push({ name, look: scope.graph, zone: parent.zone })
        }
        scope.graph = zones.at(zone)?.look ?? scope.graph
        scope.zone = zone
        scope.deep = parent.deep + 1
      }
    }
    scopes.push(scope)
  }

  /** Closes the innermost braces: they are an end of a statement of the braces around them, or the end of the graph. */
  function close(): void {
    const scope = scopes.pop()
    if (!scope) return
    const parent = scopes.at(-1)
    if (!parent) {
      graph = scope.graph
      return
    }
    for (const index of scope.named) {
      if (parent.named.size > most) break
      parent.named.add(index)
    }
    parent.chain?.push([...scope.named])
    parent.last = -1
    afterEnd(parent)
  }

  /** Reads an end of a statement: a node with the ports that are read past, or a subgraph, which is opened. */
  function end(scope: Scope): void {
    const token = peek()
    const keyword = keywordOf(token)
    if (isSign(token, '{')) {
      take()
      open(scope)
    } else if (keyword === 'subgraph') {
      take()
      const name = isSign(peek(), '{') ? undefined : id()
      if (name === null) return
      if (!isSign(take(), '{')) fail('damaged')
      else open(scope, name?.text)
    } else if (keyword || token.is !== 'id') fail('damaged')
    else {
      const name = id()
      if (name) nodeEnd(scope, name)
    }
  }

  function nodeEnd(scope: Scope, name: Id): void {
    for (let ports = 0; ports < 2 && isSign(peek(), ':'); ports++) {
      take()
      if (!id()) return
      if (ports === 0) leaveOut(tally, 'notRead')
    }
    scope.last = nodeAt(name.text, scope)
    scope.chain?.push([scope.last])
    afterEnd(scope)
  }

  /** Reads one thing of the first graph: a statement, an end of a chain, or a brace. */
  function statement(scope: Scope): void {
    const token = peek()
    if (token.is === 'end' || token.is === 'broken') fail('damaged')
    else if (scope.awaiting) end(scope)
    else if (isSign(token, ';')) take()
    else if (isSign(token, '}')) {
      take()
      close()
    } else if (token.is === 'sign' && token.sign !== '{') fail('damaged')
    else {
      const keyword = keywordOf(token)
      if (keyword === 'node' || keyword === 'edge' || keyword === 'graph') {
        take()
        if (!isSign(peek(), '[')) fail('damaged')
        else if (keyword === 'node') lists((key, value) => nodeSays(scope.node, key, value))
        else if (keyword === 'edge') lists((key, value) => edgeSays(scope.edge, key, value))
        else lists((key, value) => graphSays(scope.graph, key, value))
        return
      }
      scope.chain = []
      scope.headed = []
      if (token.is === 'sign' || keyword) return end(scope)
      const name = id()
      if (!name) return
      if (!isSign(peek(), '=')) return nodeEnd(scope, name)
      take()
      scope.chain = null
      const value = id()
      if (value) graphSays(scope.graph, name.text, value)
    }
  }

  /** Steps over what follows the first graph: each further graph is counted and none of it is read. Anything else there is damage. */
  function further(): void {
    if (stepping > 0) {
      const token = take()
      if (token.is === 'end' || token.is === 'broken') fail('damaged')
      else if (isSign(token, '{')) stepping++
      else if (isSign(token, '}')) stepping--
      return
    }
    const from = scan.at()
    const next = graphHead(text, from)
    if (next) {
      parts++
      stepping = 1
      scan = scanner(text, next.body)
    } else if (scanner(text, from).next().is === 'end') ended = true
    else fail('damaged')
  }

  return {
    on(until) {
      const to = until < text.length ? until : Infinity
      while (!ended && scan.at() < to) {
        const scope = scopes.at(-1)
        if (scope) statement(scope)
        else further()
      }
      return !ended
    },
    counts: () => ({ shapes: sum(names.size, clusters.size), connectors }),
    end() {
      if (refused) return refused
      const shapes = names.size + clusters.size
      if (shapes > most || connectors > most) return { kind: 'tooMany', shapes, connectors, most }
      const named = first ? scanner(text, first.name).next() : null
      return { nodes, zones, edges, graph, name: named?.is === 'id' ? named.text : '', directed: !!first?.directed, parts, tally }
    },
  }
}
