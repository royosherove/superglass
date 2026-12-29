import { factoryGraph, stageScope } from '../../../../factory'
import {
  addOutcome,
  handOffsBeside,
  isOwn,
  isStoreCall,
  moreFields,
  onChange as whenChange,
  ownKeys,
  relookOthers,
  roleChange,
  roleSentence,
  ROLE_ORDER,
  runField,
  runFields,
  usualOfEdge,
} from '../../../../factory/build'
import type { FactoryGraph, Link } from '../../../../factory/engine/types'
import { formatShare, outcomeName, outcomeWords } from '../../../../factory/words'
import { idleEnd, idleWords, linkAsSaid as linkOf } from '../../../../factory/words/lineIs'
import { callKind, kindsOf, resolveEdgeFactory, resolveNodeFactory, workKind } from '../../../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeItem, EdgePatch, ID, LinkRole, NodeItem, WorkKind, WorkKindId } from '../../../../model/types'
import { FACTORY_LIMITS, isOutcomeName } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { inOneStep } from '../../../../store/oneStep'
import { useDocWithShapesOnStage } from '../../../../store/shapeOnStage'
import { useUI } from '../../../../store/uiStore'
import { common, isMixed } from '../../../inspector/mixed'
import { backToUsual } from '../actions'
import type { MaybeMixed } from '../../../inspector/mixed'
import { graphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { addKind, kindNamed } from './factoryRows'
import { MIXED_WORD, OUTCOME_NAME_RULE } from './fields'

/**
 * The selected connectors as "In a run" reads and changes them (docs/design/ai-factory-build.md, 3.4 and 7.6):
 * one reading of the selection for every field that shows it, the edits behind the fields (each one undo step
 * for all the selected connectors), which rows lead for a hand-off and for a call, and the words. No
 * component: `ConnectorRunSections.tsx` draws the rows and `quick/ConnectorQuick.tsx` mounts the same fields
 * on the floating toolbar.
 */

/* ---------------------------------------------------------------- the reading */

/** The selected connectors as they are in a run, read once for every field that shows them. */
export interface Connectors {
  doc: ArchDocument
  /** The graph of the document, with the shapes named as the stage draws them: what is said of a connector names its two shapes so. */
  graph: FactoryGraph
  edges: EdgeItem[]
  ids: ID[]
  /** Each connector as a run takes it: what is stored on it laid over what the drawing says. */
  now: EdgeFactory[]
  /** Each connector with nothing stored on it: what the drawing alone says. */
  usual: EdgeFactory[]
  /** Each as the engine knows it, with the two shapes it joins, and as what it is said to be (`now`). */
  links: Link[]
  /** What they all are, or null when they are not all the same thing. */
  role: LinkRole | null
  /**
   * For each connector that is said to be more than a relation while a shape at one of its ends takes no part
   * in a run: that shape's name. Nothing travels to or from such a shape whatever the connector says (the
   * engine reads it as a relation), so what was chosen cannot take effect. Null for every other connector.
   */
  idle: Array<string | null>
}

/** Reads the connectors with these ids out of a document. Null when none of them is there. */
export function readConnectors(doc: ArchDocument, edgeIds: readonly ID[]): Connectors | null {
  const edges = edgeIds.map((id) => doc.edges[id]).filter((edge): edge is EdgeItem => edge !== undefined)
  if (edges.length === 0) return null
  const graph = graphAsDrawn(factoryGraph())
  const scope = stageScope()
  const now = edges.map((edge) => resolveEdgeFactory(doc, edge))
  const role = common(now, (each) => each.role)
  const links = edges.map((edge, at) => linkOf(graph, scope, edge, now[at]))
  return {
    doc,
    graph,
    edges,
    ids: edges.map((edge) => edge.id),
    now,
    usual: edges.map((edge) => usualOfEdge(doc, edge)),
    links,
    role: isMixed(role) ? null : role,
    idle: edges.map((edge, at) => idleEnd(doc, graph, links[at], edge, now[at].role)),
  }
}

/** The same for a component: it draws again when the document changes, and when the stage draws a shape under another name. What it reads and edits is the document. */
export function useConnectors(edgeIds: readonly ID[]): Connectors | null {
  const doc = useDoc((s) => s.doc)
  useDocWithShapesOnStage()
  return readConnectors(doc, edgeIds)
}

/** The shape a connector leaves, and the one it arrives at. */
export function sourceOf(doc: ArchDocument, edge: EdgeItem): NodeItem | undefined {
  return doc.nodes[edge.source.nodeId]
}
export function targetOf(doc: ArchDocument, edge: EdgeItem): NodeItem | undefined {
  return doc.nodes[edge.target.nodeId]
}

/** The other hand-offs that leave the same shape for the same outcome: the ones this one is taken beside. */
export function siblingsOf(doc: ArchDocument, edge: EdgeItem): EdgeItem[] {
  return handOffsBeside(doc, edge)
}

/* ------------------------------------------------------------------ the edits */

/** The same patch for every selected connector. */
export function patchAll(ids: readonly ID[], patch: EdgePatch): void {
  useDoc.getState().updateEdges(ids, patch)
}

/** A patch of its own for each connector, all in one undo step. */
export function patchEach(edges: readonly EdgeItem[], patchOf: (edge: EdgeItem) => EdgePatch): void {
  inOneStep(() => {
    const { updateEdge } = useDoc.getState()
    for (const edge of edges) updateEdge(edge.id, patchOf(edge))
  })
}

/**
 * Takes the stored role away, so that the connector is again what the drawing says. Where that is another thing
 * than it was, the fields of the role it had go, its look follows and a label that was only the word of the
 * outcome it asked for goes with it, as when a role is chosen (`roleChange`: 7.6, rule 2), and so does the look
 * of every other connector that reads otherwise for it (`relookOthers`). One undo step.
 */
export function roleToUsual(of: Connectors): void {
  const patches: Record<ID, EdgePatch> = {}
  for (const edge of of.edges) {
    const patch = roleChange(of.doc, edge, usualOfEdge(of.doc, edge).role)
    patches[edge.id] = { ...patch, factory: { ...patch.factory, role: undefined } }
  }
  // Connectors hang on one another: with a role taken away others may read otherwise, and one of them that
  // still has the look it was made with takes the look of what it is now.
  const others = relookOthers(of.doc, patches)
  inOneStep(() => {
    const { updateEdge } = useDoc.getState()
    for (const [id, patch] of Object.entries(patches)) updateEdge(id, patch)
    for (const [id, look] of Object.entries(others)) updateEdge(id, look)
  })
}

/**
 * A hand-off that is about to be taken for another outcome leaves the hand-offs it was weighed beside: a weight
 * is "how often this one is taken beside the others for the same outcome", so it does not go along.
 */
function leaveWeighing(edgeId: ID, on: string): void {
  const { doc, updateEdge } = useDoc.getState()
  const edge = doc.edges[edgeId]
  if (!edge || !isOwn(edge, 'share') || resolveEdgeFactory(doc, edge).on === on) return
  updateEdge(edgeId, { factory: { share: undefined } })
}

/** Makes the hand-offs the way for one outcome ('' for any way that has no connector of its own). */
export function askFor(of: Connectors, on: string): void {
  inOneStep(() => {
    const { updateEdge } = useDoc.getState()
    for (const edge of of.edges) {
      leaveWeighing(edge.id, on)
      updateEdge(edge.id, whenChange(edge, on))
    }
  })
}

/** Why a typed name cannot be asked for, or null when it can. */
export function outcomeRefusal(of: Connectors, name: string): string | null {
  if (!isOutcomeName(name)) return OUTCOME_NAME_RULE
  for (const edge of of.edges) {
    const source = sourceOf(of.doc, edge)
    if (!source) continue
    const names = Object.keys(resolveNodeFactory(of.doc, source).outcomes)
    if (!names.includes(name) && names.length >= FACTORY_LIMITS.outcomes) {
      return `A shape can end in ${FACTORY_LIMITS.outcomes} ways at most.`
    }
  }
  return null
}

/**
 * Asks for an outcome the shape does not have yet: it is added to every shape the connectors leave that lacks
 * it, with a share of 10% taken from its other outcomes, and the connectors ask for it, in one undo step
 * (7.6, rule 5).
 */
export function askForNew(of: Connectors, name: string): void {
  inOneStep(() => {
    const store = useDoc.getState()
    const seen = new Set<ID>()
    for (const edge of of.edges) {
      const source = sourceOf(of.doc, edge)
      if (!source || seen.has(source.id)) continue
      seen.add(source.id)
      const outcomes = resolveNodeFactory(of.doc, source).outcomes
      if (Object.hasOwn(outcomes, name)) continue
      // A shape with no outcomes of its own always ends as done: `addOutcome` takes the new share from that.
      const next = addOutcome(outcomes, name)
      if (next !== outcomes) store.updateNode(source.id, { factory: { outcomes: next } })
    }
    for (const edge of of.edges) {
      leaveWeighing(edge.id, name)
      store.updateEdge(edge.id, whenChange(edge, name))
    }
  })
}

/** Takes what a hand-off asks for away, so that it is again the way for whatever no other connector asks for. */
export function whenToUsual(of: Connectors): void {
  askFor(of, '')
}

/** Rounded to so many decimals, and never -0. */
function round(value: number, decimals: number): number {
  const scale = 10 ** decimals
  return Math.round(value * scale) / scale + 0
}

/**
 * A hand-off weighed beside the others that leave the same shape for the same outcome. Its `share` is a weight
 * (docs/design/ai-factory-spec.md, 8.4): any number from 0 to `FACTORY_LIMITS.weight`,
 * stored on the connector it was typed for exactly as it was typed, and on no other. With nothing stored a
 * hand-off weighs what its weight in Basic is, else 1 (the specification's 3.2, correction c). What a hand-off
 * takes of the work is its weight over the sum of them all: 1 beside two others of 1 is "1 in 3, 33%".
 */
export interface Weighing {
  /** The hand-off first, then its siblings. */
  edges: EdgeItem[]
  /** The weight of each, in that order: what is stored on it, else its usual weight. */
  weights: number[]
  /** Whether the weight of each is the person's own: one is stored on it. */
  own: boolean[]
}

export function weighing(doc: ArchDocument, edge: EdgeItem): Weighing {
  const edges = [edge, ...siblingsOf(doc, edge)]
  return {
    edges,
    weights: edges.map((each) => resolveEdgeFactory(doc, each).share),
    own: edges.map((each) => isOwn(each, 'share')),
  }
}

/** The weight of one hand-off beside its siblings, the sum of them all, and the share of the work that makes. */
export function weightAmong(doc: ArchDocument, edge: EdgeItem): { weight: number; total: number; share: number; siblings: EdgeItem[] } {
  const { edges, weights } = weighing(doc, edge)
  const sum = weights.reduce((all, weight) => all + weight, 0)
  return { weight: weights[0], total: round(sum, 2), share: sum > 0 ? weights[0] / sum : 0, siblings: edges.slice(1) }
}

/** The weight a hand-off has when nobody gave it one, in words: "1", or its weight in Basic. */
export function usualWeightWords(doc: ArchDocument, edge: EdgeItem): string {
  return String(round(usualOfEdge(doc, edge).share, 2))
}

/**
 * Gives one hand-off a weight: stored on it as it was typed, held to what a file keeps (0 to
 * `FACTORY_LIMITS.weight`). No other connector is touched: its siblings weigh what they weighed, and take a
 * smaller or a larger part of the work only because this one weighs more or less.
 */
export function setWeight(edgeId: ID, weight: number): void {
  if (!Number.isFinite(weight)) return
  useDoc.getState().updateEdge(edgeId, { factory: { share: Math.min(FACTORY_LIMITS.weight, Math.max(0, weight)) } })
}

/** "Use the usual" for a share: nothing is stored on the hand-off, so it weighs what it usually does. One undo step. */
export function weightToUsual(edgeId: ID): void {
  useDoc.getState().updateEdge(edgeId, { factory: { share: undefined } })
}

/**
 * The run properties of a connector that are the person's own: what is stored on it (`ownKeys`). The document
 * is still asked for, as it was while a share could be stored on a hand-off only to scale its siblings' weights.
 */
export function ownOf(_doc: ArchDocument, edge: EdgeItem): string[] {
  return ownKeys(edge)
}

/** "Put the usual numbers back for everything here": every selected connector is what the drawing says again, in one undo step. */
export function allToUsual(ids: readonly ID[]): void {
  backToUsual([], ids)
}

/** The kind a connector carries when nothing is stored on it: for a call, the usual kind of what is called. */
export function usualKindOf(doc: ArchDocument, edge: EdgeItem, role: LinkRole): WorkKindId | '' {
  if (role !== 'call') return ''
  const target = targetOf(doc, edge)
  return target ? callKind(doc, target) : ''
}

/** Stands in the list of "Carries" for a kind that is yet to be named. No kind has this id. */
export const NEW_KIND = '+'

/**
 * "A new kind…" in "Carries": the selected connectors carry a kind of that name, in one undo step. A name a
 * kind has already, whatever its capitals, means that kind; any other is added to the document's own kinds in
 * the next free colour (its colour and its glyph are changed under "Factory", with nothing selected).
 */
export function carryNewKind(of: Connectors, name: string): void {
  const known = kindNamed(kindsOf(of.doc), name)
  inOneStep(() => {
    const id = known ? known.id : addKind(name)
    if (id === null) return
    patchAll(of.ids, { factory: { carries: id } })
    if (!known) useUI.getState().toast(`Added the kind "${workKind(useDoc.getState().doc, id).name}". Its colour and glyph are under Factory, with nothing selected.`)
  })
}

/** Whose usual the first entry of a call's "Carries" is: "The usual for LLM gateway". */
export function usualKindWords(of: Connectors): string {
  if (of.edges.length > 1) return 'The usual for what each one calls'
  const name = of.graph.stations.get(of.links[0].to)?.label
  return name ? `The usual for ${name}` : 'The usual for what is called'
}

/** True for a kind that is written into a store or a record; every other kind reads (7.6, rule 4). */
export function isWrite(kind: WorkKindId | ''): boolean {
  return kind === 'memory' || kind === 'trace'
}


/* ------------------------------------------------------------------ the words */

/** What so many connectors of one role are, when one sentence cannot name two shapes. */
export function severalWords(count: number, role: LinkRole): string {
  switch (role) {
    case 'call':
      return `${count} calls: each asks and waits for the answer. The work stays where it is.`
    case 'uses':
      return `${count} uses: while it works, the shape at the start holds one of the shape at the end.`
    case 'link':
      return `${count} relations: nothing travels along them.`
    default:
      return `${count} hand-offs: the work travels on along each.`
  }
}

/** What several connectors are: so many of one thing, or how many of each. */
export function sentenceForSeveral(of: Connectors): string {
  if (of.role !== null) return severalWords(of.edges.length, of.role)
  const parts = ROLE_ORDER.map((role) => ({ role, count: of.now.filter((each) => each.role === role).length }))
    .filter((part) => part.count > 0)
    .map((part) => `${part.count} ${ROLE_NOUNS[part.role][part.count === 1 ? 0 : 1]}`)
  return `Mixed: ${parts.join(', ')}.`
}

export const ROLE_NOUNS: Record<LinkRole, readonly [string, string]> = {
  flow: ['hand-off', 'hand-offs'],
  call: ['call', 'calls'],
  uses: ['use', 'uses'],
  link: ['relation', 'relations'],
}

/** True while what the selected connectors are is read from the drawing: a role is stored on none of them. */
export function roleIsRead(of: Connectors): boolean {
  return !of.edges.some((edge) => isOwn(edge, 'role'))
}

/** Said under the sentence of "This is" while nobody has said what the connector is (ai-factory-spec.md, 8.4). */
export const READ_FROM_DRAWING = 'Read from the drawing.'

/** What a press on the lit segment does while the role is read from the drawing, for its tooltip: "Keep it a call". */
export function keepWords(role: LinkRole): string {
  return `Keep it a ${ROLE_NOUNS[role][0]}`
}

/** True when one of the selected connectors cannot be what it is said to be: its rows would change nothing. */
export function isIdle(of: Connectors): boolean {
  return of.idle.some((name) => name !== null)
}

/** The sentence under "This is": for one connector it names the two shapes. */
export function roleSentenceOf(of: Connectors): string {
  if (of.edges.length === 1) return of.idle[0] === null ? roleSentence(of.links[0], of.graph) : idleWords(of.idle[0])
  const idle = of.idle.filter((name) => name !== null).length
  const said = sentenceForSeveral(of)
  return idle === 0 ? said : `${said} Nothing travels along ${idle} of them: a shape at one end takes no part in a run.`
}

/**
 * What a connector would be as that role, for the tooltip of its picture on the floating toolbar: for one
 * connector the sentence that names its two shapes, for several what so many of them would be.
 */
export function roleTitleOf(of: Connectors, role: LinkRole): string {
  if (of.edges.length > 1) return severalWords(of.edges.length, role)
  const name = idleEnd(of.doc, of.graph, of.links[0], of.edges[0], role)
  return name === null ? roleSentence({ ...of.links[0], role }, of.graph) : idleWords(name)
}

/** Stands in the list of "When" for a name that is yet to be typed. No outcome can have this name. */
export const ANOTHER = '+'

/**
 * What the hand-offs can be taken for, in the words of the row "When" (`runField`): any way, then the outcomes
 * of the shape each leaves and the ones the rules of a run give it. For several connectors: what every one of
 * them can be taken for.
 */
export function waysOf(of: Connectors): Array<{ value: string; label: string }> {
  let shared: Array<{ value: string; label: string }> | null = null
  for (const link of of.links) {
    const ways = (runField(link, of.graph, 'on')?.options ?? []).map((way) => ({ value: String(way.value), label: way.label }))
    shared = shared === null ? ways : shared.filter((way) => ways.some((other) => other.value === way.value))
  }
  const ways = shared ?? []
  return ways.some((way) => way.value === '') ? ways : [{ value: '', label: ANY_WAY }, ...ways]
}

/**
 * What "When" says for the outcome a hand-off asks for. After "as" an outcome is said by its name ("It ends as
 * changed"), not by what it is called by itself ("sent back with changes": `whenShortWords`).
 */
export const ANY_WAY = 'Any way that has no connector of its own'
export function whenWords(on: string): string {
  return on === '' ? ANY_WAY : `It ends as ${outcomeName(on)}`
}

/** The words after the weight of a hand-off: "in 3" and what share of the work that is. */
export function weightWords(total: number, share: number): string {
  return total > 0 ? `in ${total}, ${formatShare(share)}` : 'never taken'
}

/**
 * What "Takes only" offers, in the words of its row (`runField`): "Any kind of work" first, then every kind,
 * the document's own among them. The same for every hand-off of a diagram, so the first one's are given.
 */
export function onlyOptions(of: Connectors): ReadonlyArray<{ value: string | number | boolean; label: string }> {
  return runField(of.links[0], of.graph, 'only')?.options ?? []
}

/** What "Takes only" reads when a hand-off takes work of any kind, as "Use the usual" says it. */
export const ANY_KIND = 'any kind of work'

/** The kinds the selected connectors carry, read once for "Carries" and for "Reads" and "Writes". */
export function carried(of: Connectors): { stored: MaybeMixed<WorkKindId | ''>; usual: MaybeMixed<WorkKindId | ''>; inForce: MaybeMixed<WorkKindId | ''> } {
  const usualAt = (at: number) => usualKindOf(of.doc, of.edges[at], of.now[at].role)
  const indexes = of.edges.map((_, at) => at)
  return {
    stored: common(of.now, (each) => each.carries),
    usual: common(indexes, usualAt),
    inForce: common(indexes, (at) => of.now[at].carries || usualAt(at)),
  }
}

/** What the connectors carry, in a word or two, for where the field is closed: "what it was", "model call". */
export function carriesWords(of: Connectors): { words: string; kind: WorkKind | null } {
  const { inForce } = carried(of)
  if (isMixed(inForce)) return { words: MIXED_WORD, kind: null }
  if (inForce === '') return { words: 'what it was', kind: null }
  const kind = workKind(of.doc, inForce)
  return { words: kind.name, kind }
}

/** What the hand-offs are taken for, in a word or two: "any way", "failed". */
export function whenShortWords(of: Connectors): string {
  const on = common(of.now, (each) => each.on)
  return isMixed(on) ? MIXED_WORD : on === '' ? 'any way' : outcomeWords(on)
}

/** True when every selected connector goes into a record of what happened (Traces, an audit log): written with a trace. */
export function areRecordCalls(of: Connectors): boolean {
  return of.edges.every((edge, at) => usualKindOf(of.doc, edge, of.now[at].role) === 'trace')
}

/**
 * True when every selected connector is a call into a store or into a record of what happened (Traces, an
 * audit log): the ones that read or write. Which shapes those are is said once, by `isStoreCall`.
 */
export function areStoreCalls(of: Connectors): boolean {
  return of.role === 'call' && of.links.every((link) => isStoreCall(link, of.graph))
}

/** The rows a connector can have beside "This is". */
export type ConnectorRow = 'when' | 'only' | 'share' | 'carries' | 'times' | 'often' | 'parks'

/** The row of "In a run" that edits a run property of a connector of that role; null for "This is", which always leads. */
function rowOfKey(key: string, role: LinkRole): ConnectorRow | null {
  switch (key) {
    case 'on':
      return 'when'
    case 'only':
      return 'only'
    case 'share':
      return role === 'call' ? 'often' : 'share'
    case 'carries':
      return 'carries'
    case 'times':
      return 'times'
    case 'parks':
      return 'parks'
    default:
      return null
  }
}

/**
 * Which rows lead for what the selected connectors are, and which wait behind "More" (3.4, drawings E and F),
 * as `runFields` and `moreFields` have them, so that a row leads here where it leads in every other view. A
 * hand-off leads with when it is taken, the one kind of work it takes ("Takes only": the specification's 8.4)
 * and what it carries, and with its share once another hand-off leaves the same shape for the same outcome; a
 * call with how many times, what it carries and whether it lets go. A use
 * and a relation have nothing more to say, and neither have connectors that are not all the same thing. Of
 * several connectors the rows are the ones every one of them has; a share is one connector's beside its
 * siblings, so it is shown for one.
 */
export function connectorRows(of: Connectors): { lead: ConnectorRow[]; more: ConnectorRow[] } {
  const role = of.role
  // Nor has a connector at a shape that takes no part: nothing travels there, so its rows would change nothing.
  if (role === null || isIdle(of)) return { lead: [], more: [] }
  const alone = of.edges.length === 1
  const rowsOf = (fields: (link: Link) => Array<{ key: string }>): ConnectorRow[] => {
    let shared: ConnectorRow[] | null = null
    for (const link of of.links) {
      const rows = fields(link)
        .map((field) => rowOfKey(field.key, role))
        .filter((row): row is ConnectorRow => row !== null && (alone || row !== 'share'))
      shared = shared === null ? rows : shared.filter((row) => rows.includes(row))
    }
    return shared ?? []
  }
  const lead = rowsOf((link) => runFields(link, of.graph))
  const more = rowsOf((link) => moreFields(link, of.graph)).filter((row) => !lead.includes(row))
  // A share a person stored stays in reach when the hand-off it was set beside is gone.
  if (role === 'flow' && alone && !lead.includes('share') && !more.includes('share') && isOwn(of.edges[0], 'share')) more.push('share')
  return { lead, more }
}

/** The name of the kind as it reads in a sentence: "model call". */
export function kindWords(doc: ArchDocument, kind: WorkKindId | ''): string {
  return kind === '' ? 'what it was' : workKind(doc, kind).name
}
