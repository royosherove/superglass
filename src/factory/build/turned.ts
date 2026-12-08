import { relookDefaults, resolveEdgeFactory } from '../../model/factory'
import { readOtherwise } from '../../model/reverse'
import type { ReadOtherwise, ReversedEdge } from '../../model/reverse'
import { insideShape } from '../../model/insideEnds'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem, Scenario } from '../../model/types'
import { adviseFactory } from '../advice/advice'
import { linkOf } from '../advice/read'
import { waitsInVain } from '../advice/rules'
import type { Finding } from '../advice/types'
import { checkScenario } from '../engine/graph'
import type { FactoryGraph } from '../engine/types'
import { KIND_IN_A_SENTENCE } from './words'

/**
 * What turning connectors round does to a run (AI factory): the work now travels the other way. A turn writes
 * nothing a person set for a run, so a second press is the way back; what it changes is read, and said.
 * - A kind read from the drawing is read again, for the turned connectors and for every other that reads
 *   otherwise because of them, and the look follows (a kind a person set stays; a look a person changed is kept).
 * - A "When" stays as set: where the shape the connector now leaves never ends that way, "To fix" gains a row,
 *   and its sentence is said.
 * - The stories are left as told: those that have more steps that cannot happen than they had are counted.
 * The plan is worked out before anything is laid, and carries ids, kinds and ways to end, no words of the
 * drawing: whoever says it hands in how a shape is named.
 */

/** A connector nobody turned that is another kind since the turn, with the shapes it joins. */
interface OtherKind extends ReadOtherwise {
  from: ID
  to: ID
}

/**
 * A row "Never ends that way" that "To fix" gains at a turned connector: the shape the connector goes to, the
 * shape it now leaves, the shape inside that one where a run reads the connector out of it, and the way to end
 * that it waits for.
 */
interface VainWait {
  to: ID
  gives: ID
  inside?: ID
  outcome: string
}

export interface TurnPlan {
  /** The look and the data flow that follow a kind read anew, by connector: laid in the turn's own step. */
  looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>>
  /** How many connectors are turned. */
  turned: number
  /** Those of them that are another kind now. */
  kinds: ReadOtherwise[]
  /** Where ONE connector is turned and is a call before and after: the shape that asks now, and the shape it asks. */
  asks: { asker: ID; asked: ID } | undefined
  /** The connectors nobody turned that are another kind now, in the order the drawing holds them. */
  others: OtherKind[]
  /** The rows "Never ends that way" that "To fix" gains at the turned connectors: who waits for what in vain. */
  neverEnds: VainWait[]
  /** How many stories have more steps that cannot happen than they had. */
  stories: number
}

/** A diagram's lists on objects of their own: the model remembers what it has read of a diagram by its lists. */
function anew(content: DiagramContent, edges: DiagramContent['edges'] = content.edges): DiagramContent {
  return { ...content, nodes: { ...content.nodes }, edges: { ...edges } }
}

/** The document with other lists in the place of one of its diagrams', wherever the document keeps that diagram. */
function withDiagram(doc: ArchDocument, content: DiagramContent, lists: DiagramContent): ArchDocument {
  const put = <T extends DiagramContent>(one: T): T => (one === content ? { ...one, nodes: lists.nodes, edges: lists.edges } : one)
  const out = put(doc)
  return {
    ...out,
    ...(doc.trail ? { trail: doc.trail.map(put) } : {}),
    ...(doc.diagrams ? { diagrams: Object.fromEntries(Object.entries(doc.diagrams).map(([id, sub]) => [id, put(sub)])) } : {}),
  }
}

const cannotHappen = (graph: FactoryGraph, story: Scenario): number => checkScenario(graph, story).filter((problem) => problem.code === 'stepCannotHappen').length

/**
 * What of a run the engine and the advice say of the turn: rules of theirs, asked of the document as it stands
 * and as it would be. Nothing where the engine cannot read one of the two.
 */
function ofARun(was: ArchDocument, will: ArchDocument, turnedAt: (at: Finding['at']) => EdgeItem | undefined, read: (doc: ArchDocument) => FactoryGraph): Pick<TurnPlan, 'neverEnds' | 'stories'> {
  try {
    const before = read(was)
    const after = read(will)
    const had = new Set(adviseFactory(was, before).map((finding) => finding.id))
    const neverEnds = adviseFactory(will, after).flatMap((finding) => {
      const edge = finding.code === 'outcomeNeverGiven' && !had.has(finding.id) ? turnedAt(finding.at) : undefined
      return edge ? [waitsAt(after, edge, finding)] : []
    })
    const told = (will.factory?.scenarios ?? []).filter((story) => story?.steps?.length)
    return { neverEnds, stories: told.filter((story) => cannotHappen(after, story) > cannotHappen(before, story)).length }
  } catch {
    return { neverEnds: [], stories: 0 }
  }
}

/**
 * Who waits in vain at a turned connector, by its row "Never ends that way": the shapes at its two ends as it
 * will stand, and the shape inside the one it leaves where a run reads the connector out of that
 * (`Link.fromInside`), which is the one that the row's own sentence names.
 */
function waitsAt(graph: FactoryGraph, edge: EdgeItem, finding: Finding): VainWait {
  const out = 'edge' in finding.at ? linkOf(graph, finding.at)?.fromInside : undefined
  const inside = out === undefined ? undefined : graph.stations.get(out)?.nodeId
  return { to: edge.target.nodeId, gives: edge.source.nodeId, ...(inside === undefined ? {} : { inside }), outcome: finding.outcome ?? '' }
}

/** Where one connector is turned and is a call before the turn and after it: who asks whom now. */
function asksOf(before: DiagramContent, after: DiagramContent, turns: ReadonlyMap<ID, ReversedEdge>): TurnPlan['asks'] {
  if (turns.size !== 1) return undefined
  const [id] = turns.keys()
  const isCall = (content: DiagramContent): boolean => resolveEdgeFactory(content, content.edges[id]).role === 'call'
  return isCall(before) && isCall(after) ? { asker: after.edges[id].source.nodeId, asked: after.edges[id].target.nodeId } : undefined
}

/**
 * What these turns do to a run, asked before any of them is laid. `content` is the lists of the diagram that holds
 * the connectors and `diagramId` its id as the engine's references name it (null for the main one), as `applyWrap`
 * is handed them; `turns` what the model's `reversedInPlace` answered; `read` the engine's reading of a document
 * (the app's `readFactory`; an operation's own, which reads a working copy).
 */
export function planTurn(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, turns: ReadonlyMap<ID, ReversedEdge>, read: (doc: ArchDocument) => FactoryGraph): TurnPlan {
  const before = anew(content)
  const swapped: DiagramContent['edges'] = { ...content.edges }
  for (const [id, turn] of turns) swapped[id] = { ...content.edges[id], ...turn }
  const after = anew(content, swapped)
  const looks = relookDefaults(before, after)
  const changed = readOtherwise(before, after)

  const laid: DiagramContent['edges'] = { ...swapped }
  for (const [id, look] of Object.entries(looks)) laid[id] = { ...swapped[id], ...look }
  /** The turned connector that a finding is at, as it will stand: undefined for a finding anywhere else. */
  const turnedAt = (at: Finding['at']): EdgeItem | undefined => ('edge' in at && turns.has(at.edge) && (at.diagram ?? null) === diagramId ? laid[at.edge] : undefined)

  return {
    looks,
    turned: turns.size,
    kinds: changed.filter((one) => turns.has(one.id)),
    asks: asksOf(before, after, turns),
    others: changed.filter((one) => !turns.has(one.id)).map((one) => ({ ...one, from: swapped[one.id].source.nodeId, to: swapped[one.id].target.nodeId })),
    ...ofARun(withDiagram(doc, content, before), withDiagram(doc, content, anew(content, laid)), turnedAt, read),
  }
}

/** "1 story has", "3 stories have": a count with its noun and its verb. */
const counted = (count: number, one: string, several: string): string => `${count} ${count === 1 ? one : several}`

/** Names as a sentence lists them, three at the most and the rest counted: "A and B", "A, B, C and 1 more". */
export function someOf(names: readonly string[]): string {
  const NAMED = 3
  const said = names.length > NAMED ? [...names.slice(0, NAMED), `${names.length - NAMED} more`] : [...names]
  const last = said.pop()
  return said.length > 0 ? `${said.join(', ')} and ${last}` : `${last}`
}

/**
 * How whoever says a turn names a shape: the one of that id on the turned diagram or, with `inside`, the one of
 * that id in the diagram that the shape opens.
 */
type NameOf = (shape: ID, inside?: ID) => string

/** The shape that a turn's sentence names by `shape` and `inside`, as `NameOf` is handed them: the shape itself where the one inside is not there. */
export function shapeOfTurn(doc: ArchDocument, content: Pick<DiagramContent, 'nodes'>, shape: ID, inside?: ID): NodeItem {
  return (inside === undefined ? undefined : insideShape(doc, content, { nodeId: shape, side: 'auto', inside })) ?? content.nodes[shape]
}

/** What the turned connectors are now: of one, its kind and what it was; of several, how many are another kind. */
function kindsSay({ turned, kinds }: TurnPlan): string | undefined {
  if (kinds.length === 0) return undefined
  if (turned === 1) return `It is now ${KIND_IN_A_SENTENCE[kinds[0].is].one}: it was ${KIND_IN_A_SENTENCE[kinds[0].was].one}.`
  return `${counted(kinds.length, 'of them is', 'of them are')} another kind now.`
}

/** The connectors nobody turned that are another kind now: by their kinds where they all changed alike. */
function othersSay({ others }: TurnPlan, nameOf: NameOf): string | undefined {
  if (others.length === 0) return undefined
  const names = others.map((other) => `${nameOf(other.from)} to ${nameOf(other.to)}`)
  const [{ was, is }] = others
  if (others.length === 1) return `${names[0]} is ${KIND_IN_A_SENTENCE[is].one} now too: it was ${KIND_IN_A_SENTENCE[was].one}.`
  const alike = others.every((other) => other.was === was && other.is === is)
  const what = alike ? `other ${KIND_IN_A_SENTENCE[was].several} are ${KIND_IN_A_SENTENCE[is].several}` : 'other connectors are another kind'
  return `${others.length} ${what} now too: ${someOf(names)}.`
}

/** A "When" that names an outcome the shape a connector now leaves never ends with: of one, the row's own sentence in the caller's names. */
function neverEndsSay({ turned, neverEnds }: TurnPlan, nameOf: NameOf): string | undefined {
  if (neverEnds.length === 0) return undefined
  if (turned === 1) return neverEnds.map((one) => waitsInVain(nameOf(one.to), one.outcome, nameOf(one.gives, one.inside))).join(' ')
  return neverEnds.length === 1
    ? '1 of them waits for an outcome the shape it now leaves never ends with.'
    : `${neverEnds.length} of them wait for an outcome the shape they now leave never ends with.`
}

/**
 * What a turn did to a run, in the order a person asks it: what the connector is now, who asks whom, what else
 * changed its kind, a "When" that no longer fits, the stories. Empty where none of it is so.
 */
export function turnedSays(plan: TurnPlan, nameOf: NameOf): string {
  return [
    kindsSay(plan),
    plan.asks && `${nameOf(plan.asks.asker)} now asks ${nameOf(plan.asks.asked)}.`,
    othersSay(plan, nameOf),
    neverEndsSay(plan, nameOf),
    plan.stories > 0 ? `${counted(plan.stories, 'story has', 'stories have')} steps that cannot happen now.` : undefined,
  ]
    .filter((sentence) => sentence !== undefined)
    .join(' ')
}
