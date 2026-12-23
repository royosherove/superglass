import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { pointInFootprint } from '../model/geometry'
import type { ArchDocument, DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { NotRead, stepsOf } from '../threats/bound'
import type { Steps } from '../threats/bound'
import { INCIDENT, STRIDE_MARK } from '../threats/stride'

/**
 * What a drawing shows as an incident response, as lists: its Incidents, its Response phases in their order, the
 * shapes that stand in each and who holds them, each fork with its ways out, and its Evidence. Pure.
 *
 * - The main diagram is read as its file holds it. The diagrams inside shapes are counted where they hold a
 *   shape of the pack, and not read.
 * - Only what the drawing says is read: nothing is worked out, and nothing is said to be lacking.
 * - A drawing may come from a server as that server answers it: a shape with no name, no place or no size, a
 *   fact that is no text and a connector that ends at no shape are read as far as they go, without a throw.
 * - Every word here is the drawing's, as it stands: responseSaid.ts puts each in quotes.
 */

/** The zone of one part of a response. */
export const RESPONSE_PHASE = 'incident-phase'

/** The step that changes the system. */
export const RESPONSE_ACTION = 'incident-action'

/** The shape of something kept as proof. */
export const EVIDENCE = 'incident-evidence'

/** The shape that a response forks at. */
export const FORK = 'decision'

const PACK: ReadonlySet<unknown> = new Set([INCIDENT, RESPONSE_PHASE, RESPONSE_ACTION, EVIDENCE])

/**
 * The most steps of one reading: one for each shape, each connector and each shape of a diagram inside a shape,
 * and one for each shape against each Response phase of its layer. A drawing of 200 Response phases on one layer
 * with 9,000 shapes takes 1.8 million and is read: far more than a person draws, and a tenth of a second of work.
 */
export const RESPONSE_STEPS_BOUND = 2_000_000

/** The one sentence of a drawing that was not read. */
export const RESPONSE_NOT_READ = 'Not read as an incident response: the drawing holds too many shapes for its Response phases to be gone through.'

/** A shape as a line names it: by its name, or by its id where it has none. */
export interface Named {
  id: ID
  label: string
}

/** One connector that leaves a fork: the word on it, '' where it has none, and the shape that it leads to. */
export interface WayOut {
  word: string
  to: Named
}

/** A shape that stands in a Response phase, or a Response action that stands in none. */
export interface StepRead extends Named {
  is: 'step' | 'action' | 'fork' | 'evidence'
  /** Who holds it: the fact owner, '' where the shape names nobody. */
  owner: string
  /** A fork's ways out, in the order of the file. */
  ways?: WayOut[]
}

export interface PhaseRead extends Named {
  /** From north to south, then from west to east, then in the order of the file. */
  shapes: StepRead[]
}

export interface EvidenceRead extends Named {
  /** The Response phase that it stands in, where it stands in one. */
  phase?: Named
}

export interface ResponseRead {
  /** Whether the main diagram holds a shape of the pack: where it holds none, nothing is listed. */
  drawn: boolean
  /** In the order of the file. */
  incidents: Named[]
  /** From west to east, then from north to south, then in the order of the file. */
  phases: PhaseRead[]
  /** The Response actions that stand in no Response phase, in the order of the file. */
  apart: StepRead[]
  /** In the order of the file, wherever each stands. */
  evidence: EvidenceRead[]
  /** How many diagrams inside shapes hold a shape of the pack. */
  inside: number
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** What a file holds under each id, for the entries that are things at all. */
function thingsOf<Thing extends object>(held: Readonly<Record<ID, Thing>> | undefined): Array<[ID, Thing]> {
  return Object.entries(held ?? {}).filter(([, thing]) => typeof thing === 'object' && thing !== null)
}

/** A shape of the main diagram with what the reading asks of it more than once. */
interface Shape extends Named {
  node: NodeItem
  /** Its place in the file. */
  at: number
  middle?: Vec2
}

function middleOf(node: NodeItem): Vec2 | undefined {
  const at: Partial<Vec2> | null | undefined = node.position
  return at && isNumber(at.x) && isNumber(at.z) ? { x: at.x, z: at.z } : undefined
}

/** A Response phase that can hold a shape: its outline as the model asks a point of it, and how much room it takes. */
interface Holding {
  phase: Shape
  outline: NodeItem
  room: number
  standing: Shape[]
}

function holdingOf(phase: Shape): Holding | undefined {
  const size: Partial<NodeItem['size']> | null | undefined = phase.node.size
  if (!phase.middle || !size || !isNumber(size.width) || !isNumber(size.depth)) return undefined
  const outline = { ...phase.node, position: phase.middle, rotation: isNumber(phase.node.rotation) ? phase.node.rotation : 0 }
  return { phase, outline, room: size.width * size.depth, standing: [] }
}

/** Along `first`, then along the other way, then in the order of the file; what has no place comes last. */
function inOrder(shapes: readonly Shape[], first: 'x' | 'z'): Shape[] {
  const then = first === 'x' ? 'z' : 'x'
  const placed = shapes.flatMap((shape) => (shape.middle ? [{ shape, middle: shape.middle }] : []))
  placed.sort((a, b) => a.middle[first] - b.middle[first] || a.middle[then] - b.middle[then] || a.shape.at - b.shape.at)
  return [...placed.map(({ shape }) => shape), ...shapes.filter((shape) => !shape.middle)]
}

const named = ({ id, label }: Named): Named => ({ id, label })

/** Adds a thing to the list kept under a key, in place: a list of many thousands is not copied for each one more. */
function add<Key, Thing>(lists: Map<Key, Thing[]>, key: Key, thing: Thing): void {
  const list = lists.get(key)
  if (list) list.push(thing)
  else lists.set(key, [thing])
}

function owner(node: NodeItem): string {
  const facts: unknown = node.factory?.facts
  const held = typeof facts === 'object' && facts !== null ? text((facts as { owner?: unknown }).owner) : ''
  return held.trim() ? held : ''
}

function stepOf(shape: Shape, ways: ReadonlyMap<ID, WayOut[]>): StepRead {
  const { concept } = shape.node
  const is = concept === RESPONSE_ACTION ? 'action' : concept === FORK ? 'fork' : concept === EVIDENCE ? 'evidence' : 'step'
  return { ...named(shape), is, owner: owner(shape.node), ...(is === 'fork' ? { ways: ways.get(shape.id) ?? [] } : {}) }
}

/** The connectors that leave each of the forks given, in the order of the file. A connector whose end names no shape of the drawing is said by the id it names; one that names no id is left out. */
function waysOut(content: DiagramContent, forks: ReadonlySet<ID>, shapes: ReadonlyMap<ID, Shape>): Map<ID, WayOut[]> {
  const ways = new Map<ID, WayOut[]>()
  for (const [, edge] of thingsOf(content.edges)) {
    const [from, to]: unknown[] = [edge.source?.nodeId, edge.target?.nodeId]
    if (typeof from !== 'string' || typeof to !== 'string' || !forks.has(from)) continue
    const shape = shapes.get(to)
    const word = [edge.label, edge.factory?.on].map(text).find((said) => said.trim()) ?? ''
    add(ways, from, { word, to: shape ? named(shape) : { id: to, label: '' } })
  }
  return ways
}

const holdsThePack = (nodes: DiagramContent['nodes'] | undefined): boolean => thingsOf(nodes).some(([, node]) => PACK.has(node.concept))

/** What the drawing shows, counted in `steps`: past their bound it throws `NotRead`. */
export function readResponse(doc: ArchDocument, steps: Steps = stepsOf(RESPONSE_STEPS_BOUND)): ResponseRead {
  const flat = flattenToRoot(doc)
  const shapes: Shape[] = thingsOf(flat.nodes).map(([id, node], at) => ({ id, label: text(node.label), node, at, middle: middleOf(node) }))
  steps.take(shapes.length)
  const inside = thingsOf(subDiagramsOf(flat)).filter(([, { nodes }]) => {
    steps.take(Object.keys(nodes ?? {}).length)
    return holdsThePack(nodes)
  }).length
  const read: ResponseRead = { drawn: holdsThePack(flat.nodes), incidents: [], phases: [], apart: [], evidence: [], inside }

  const phases = inOrder(shapes.filter(({ node }) => node.concept === RESPONSE_PHASE), 'x')
  const holding = new Map(phases.flatMap((phase) => holdingOf(phase) ?? []).map((held) => [held.phase.id, held]))
  const onLayer = new Map<ID, Holding[]>()
  for (const held of holding.values()) add(onLayer, held.phase.node.layerId, held)

  /** The smallest Response phase of the shape's own layer that holds its middle; of two of one size, the one said first. */
  const homeOf = ({ node, middle }: Shape): Holding | undefined => {
    const around = (middle && onLayer.get(node.layerId)) || []
    steps.take(around.length)
    let home: Holding | undefined
    for (const held of around) if (middle && pointInFootprint(held.outline, middle) && (home === undefined || held.room < home.room)) home = held
    return home
  }

  const apart: Shape[] = []
  for (const shape of shapes) {
    const { kind, concept } = shape.node
    if (concept === INCIDENT) read.incidents.push(named(shape))
    if (kind === 'zone' || kind === 'note' || concept === STRIDE_MARK || concept === INCIDENT) continue
    const home = homeOf(shape)
    if (home) home.standing.push(shape)
    else if (concept === RESPONSE_ACTION) apart.push(shape)
    if (concept === EVIDENCE) read.evidence.push({ ...named(shape), ...(home ? { phase: named(home.phase) } : {}) })
  }

  const standing = [...holding.values()].flatMap((held) => held.standing)
  steps.take(Object.keys(flat.edges ?? {}).length)
  const ways = waysOut(flat, new Set(standing.filter(({ node }) => node.concept === FORK).map(({ id }) => id)), new Map(shapes.map((shape) => [shape.id, shape])))
  read.phases = phases.map((phase) => ({ ...named(phase), shapes: inOrder(holding.get(phase.id)?.standing ?? [], 'z').map((shape) => stepOf(shape, ways)) }))
  read.apart = apart.map((shape) => stepOf(shape, ways))
  return read
}

/** What the drawing shows, or the one sentence where its reading passed the bound. Any other fault is thrown on. */
export function readResponseOrNot(doc: ArchDocument): { read: ResponseRead } | { notRead: string } {
  try {
    return { read: readResponse(doc) }
  } catch (error) {
    if (error instanceof NotRead) return { notRead: RESPONSE_NOT_READ }
    throw error
  }
}
