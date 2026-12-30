import { joinsLook } from '../../look/joins'
import { conceptById, createEdge, createNode } from '../../model/defaults'
import { AUTO_SOURCE, CONCEPT_DEFAULTS, connectDefaults, edgeLookForRole, outcomeTone, relookDefaults, resolveEdgeFactory, runsFrom } from '../../model/factory'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, DiagramContent, EdgeFactory, EdgeItem, EdgeRef, ID, LinkId, LinkRole, NodeFactory, NodeItem, NodeRef, ScenarioChange, StationId, Vec2 } from '../../model/types'
import { FACTORY_LIMITS, isFactName, isOutcomeName } from '../../model/validate'
import { readFactory } from '../engine/graph'
import { saysNo } from '../engine/problems'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { kindName, outcomeWords } from '../words'
import { callAloneFixes, removeStepOps } from './callAlone'
import { startAgainFixes } from './startAgain'
import { placeBeside, placeBetween, placeSizeOf } from './place'
import type { PlaceSize } from './place'
import { diagramOf, endsOf, inScope, intendedFact, isCheck, linkOf, linksInto, linksOut, listNames, loopOf, lostOutcomes, nearest, nodeOf, stationOf, takesPart, upstreamAgent, whereWorkStands } from './read'
import { isEntry, nameOf, outcomeName, refOf, releases, sentence, shapesOf, standInOf, subjectOf, takesHandOff, wayBackOf, wayWithoutReview, workThat, worksHere } from './rules'
import type { FindingSeed, Fix } from './types'
import { callFreesFor, FREE_ITS_PLACE } from '../words/callWaits'

/**
 * The fixes of a finding (docs/design/ai-factory-spec.md, 8.5): each a change to the diagram that is open in
 * the draft it is given, one undo step, said in one sentence. The first is the one Shift+Z applies.
 *
 * What a fix will do is decided when the list is made, from the graph: which agent the work goes back to, which
 * person takes what was given up. Where a new shape lands, and whether what the fix names is still there, is
 * read from the draft when it is applied. A fix changes the diagram its finding is in: the one that is open on
 * the stage, as it is once the list has gone to the finding. With another diagram open it changes nothing.
 */

type Changed = { nodes: ID[]; edges: ID[] }

interface Ctx {
  seed: FindingSeed
  doc: ArchDocument
  g: FactoryGraph
  /** The diagram the finding is in: null for the main one. */
  diagram: ID | null
}

/** The triggers the menu "Add a trigger in front of …" offers, in its order. */
export const TRIGGER_CHOICES: readonly string[] = ['chat-message', 'new-ticket', 'schedule', 'webhook', 'alarm']

/** How many laps a fix gives a shape that had no limit, and the choice "While … is true" a loop's shape. */
export const LAPS = 3

/* ------------------------------------------------------- changing a draft */

function shapeIn(draft: ArchDocument, id: ID): NodeItem | undefined {
  return Object.hasOwn(draft.nodes, id) ? draft.nodes[id] : undefined
}

function connectorIn(draft: ArchDocument, id: ID): EdgeItem | undefined {
  return Object.hasOwn(draft.edges, id) ? draft.edges[id] : undefined
}

function setRun(node: NodeItem, patch: Partial<NodeFactory>): void {
  if (!node.factory) node.factory = {}
  Object.assign(node.factory, patch)
}

function setLink(edge: EdgeItem, patch: Partial<EdgeFactory>): void {
  if (!edge.factory) edge.factory = {}
  Object.assign(edge.factory, patch)
}

/**
 * What a connector of the draft is in a run. A fix looks before it draws: pressed a second time from a list
 * that is out of date, it finds what it drew the first time and adds nothing.
 */
function runOf(draft: ArchDocument, edge: EdgeItem): EdgeFactory {
  return resolveEdgeFactory(draft, edge)
}

/**
 * True when a hand-off out of that shape already asks for that outcome in the draft ('' for one that asks for nothing).
 * `spokenFor`: connectors that do not count while they say which shape inside they come out of: such a hand-off
 * is no way on for what ends at another shape inside.
 */
function handsOn(draft: ArchDocument, from: ID, outcome: string, to?: ID, spokenFor?: ReadonlySet<ID>): boolean {
  for (const edge of Object.values(draft.edges)) {
    if (edge.source.nodeId !== from || (to !== undefined && edge.target.nodeId !== to)) continue
    if (spokenFor?.has(edge.id) && edge.source.inside !== undefined) continue
    const run = runOf(draft, edge)
    if (run.role === 'flow' && (run.on ?? '') === outcome) return true
  }
  return false
}

/**
 * A new shape of a concept, in the diagram's shape theme, where `where` says once its size is known: its
 * footprint and the name under it, so that the name does not land on the shape south of it either.
 */
function addShape(draft: ArchDocument, concept: string, layerId: ID, where: (size: PlaceSize) => Vec2, run?: Partial<NodeFactory>): NodeItem {
  const node = joinsLook(createNode({ concept, layerId, x: 0, z: 0, theme: shapeThemeOf(draft), drawing: draft.settings }), draft.settings)
  const spot = where(placeSizeOf(node))
  node.position = { x: spot.x, z: spot.z }
  if (run) node.factory = { ...run }
  draft.nodes[node.id] = node
  return node
}

/**
 * A new connector of the role the fix names, with the look and the data flow a connector gets when it is made
 * in AI factory (`connectDefaults`, asked of the diagram as it will be: docs/design/ai-factory-spec.md, 3.2).
 * One that is taken for an outcome gets the outcome's word as its label: a branch that cannot be seen cannot be
 * checked.
 */
function connect(draft: ArchDocument, from: ID, to: ID, role: LinkRole, on = '', more: Partial<EdgeFactory> = {}): EdgeItem {
  const edge = createEdge({ source: from, target: to, label: on === '' ? '' : outcomeWords(on) })
  edge.factory = { role, on, ...more }
  // A second connector between the same two shapes (the way back beside the way there) would be drawn on the
  // first: it leaves and arrives by another side, north when the two stand side by side (clear of the names
  // under the shapes), else on the side its end lies.
  const a = shapeIn(draft, from)
  const b = shapeIn(draft, to)
  const twin = Object.values(draft.edges).some(
    (other) => (other.source.nodeId === from && other.target.nodeId === to) || (other.source.nodeId === to && other.target.nodeId === from),
  )
  if (twin && a && b) {
    const dx = b.position.x - a.position.x
    const side = Math.abs(dx) >= Math.abs(b.position.z - a.position.z) ? 'n' : dx >= 0 ? 'e' : 'w'
    edge.source.side = side
    edge.target.side = side
  }
  draft.edges[edge.id] = edge
  const look = connectDefaults(draft, edge)
  edge.style = look.style
  if (look.flow) edge.flow = look.flow
  return edge
}

/** A copy of plain data (a document is nothing else), also of a part of a draft that is being changed. */
function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * The open diagram of a draft as it stands, held apart from what a fix then changes: a draft is changed in
 * place, so the diagram before the fix has to be kept. Of a shape that stands already a fix changes only what
 * it stores about a run, so that is what is copied of it (never a picture's data); a connector is copied whole.
 */
function asItStands(draft: ArchDocument): DiagramContent {
  const nodes: Record<ID, NodeItem> = {}
  for (const [id, node] of Object.entries(draft.nodes)) nodes[id] = node.factory ? { ...node, factory: copyOf(node.factory) } : { ...node }
  return { layers: draft.layers, groundLayerId: draft.groundLayerId, views: draft.views, nodes, edges: copyOf(draft.edges) }
}

/** True when a fix made a connector, took one away, or changed the role one stores: what can change how others read. */
function connectorsChanged(before: DiagramContent, draft: ArchDocument): boolean {
  const now = Object.keys(draft.edges)
  if (now.length !== Object.keys(before.edges).length) return true
  return now.some((id) => !Object.hasOwn(before.edges, id) || before.edges[id].factory?.role !== draft.edges[id].factory?.role)
}

/**
 * A fix that changes the finding's diagram. With another diagram open in the draft it changes nothing.
 *
 * A connector a fix draws, or makes something else, can change what the connectors beside it are in a run: a
 * call into a shape that now hands work on is a hand-off, however far back along the line. Those that still
 * have exactly the look and the data flow they were made with take those of what they are now, in the same
 * edit and so in the same undo step. Which they are, and with what, is the model's
 * to say (`relookDefaults`): this lays its answer over the fix. They are not among what the fix selects.
 */
function change(c: Pick<Ctx, 'diagram'>, id: string, label: string, say: string, run: (draft: ArchDocument) => Changed): Fix {
  const diagram = c.diagram
  return {
    id,
    label,
    say,
    apply: (draft) => {
      if ((draft.openDiagramId ?? null) !== diagram) return { nodes: [], edges: [] }
      const before = asItStands(draft)
      const done = run(draft)
      if (connectorsChanged(before, draft)) {
        for (const [edgeId, look] of Object.entries(relookDefaults(before, draft))) {
          const edge = connectorIn(draft, edgeId)
          if (!edge) continue
          edge.style = look.style
          if (look.flow) edge.flow = look.flow
        }
      }
      return done
    },
  }
}

/** A fix with a menu: applied as it is, it is its first choice. */
function menu(id: string, label: string, choices: Fix[]): Fix {
  return { id, label, say: choices[0].say, choices, apply: (draft) => choices[0].apply(draft) }
}

/* ---------------------------------------------------------- reading the graph */

/** "Failed", from "failed": the first word of a sentence. */
function capital(text: string): string {
  return text === '' ? text : text[0].toUpperCase() + text.slice(1)
}

function conceptLabel(concept: string): string {
  return conceptById(concept)?.label ?? concept
}

const takers = new WeakMap<FactoryGraph, Map<StationId, Station[]>>()

/**
 * Who can take work that is handed over in one diagram: the inboxes somebody serves, and the people. A person
 * who takes work from such an inbox is reached through it: the line of waiting work is seen at the inbox
 * (CORE R6).
 */
function takersIn(g: FactoryGraph, scope: StationId): Station[] {
  let byScope = takers.get(g)
  if (!byScope) {
    byScope = new Map()
    takers.set(g, byScope)
  }
  let found = byScope.get(scope)
  if (!found) {
    const here = inScope(g, scope).filter((s) => takesHandOff(g, s))
    const inboxes = here.filter((s) => s.role === 'wait' && s.concept === 'inbox' && s.flows.length > 0)
    const served = new Set<StationId>()
    for (const inbox of inboxes) for (const link of linksOut(g, inbox, 'flow')) served.add(link.to)
    found = here.filter((s) => inboxes.includes(s) || (s.role === 'work' && s.by === 'person' && !served.has(s.id)))
    byScope.set(scope, found)
  }
  return found
}

/** A way somebody can say no that has no connector yet: who, and the outcome. */
interface No {
  who: Station
  outcome: string
}

/** Whoever takes the work a waiting place is handed: the shapes its hand-offs lead to, through other waiting places. */
function servedBy(g: FactoryGraph, place: Station): Station[] {
  const found: Station[] = []
  const seen = new Set<StationId>([place.id])
  const walk: Station[] = [place]
  while (walk.length > 0) {
    for (const link of linksOut(g, walk.pop() as Station, 'flow')) {
      const to = g.stations.get(link.to)
      if (!to || seen.has(to.id)) continue
      seen.add(to.id)
      if (to.role === 'wait') walk.push(to)
      else if (to.role === 'work') found.push(to)
    }
  }
  return found
}

/**
 * The ways a person can say no that have no connector yet, at a person no work stands at: a hand-off drawn to
 * that person would make each a new thing to fix, so a fix that hands work there draws the way back with it.
 * For an inbox: the same of the people who take what it is handed. None where work stands already: what is
 * lost there is listed already.
 */
function waysToSayNo(g: FactoryGraph, s: Station): No[] {
  const people = s.role === 'work' ? [s] : s.role === 'wait' ? servedBy(g, s) : []
  const out: No[] = []
  for (const who of people) {
    if (worksHere(g, who)) continue
    for (const outcome of [...lostOutcomes(who, g, 'warn'), ...lostOutcomes(who, g, 'bad')]) out.push({ who, outcome })
  }
  return out
}

/** The outcomes of some ways to say no, each once, and the names of who says them. */
function outcomesOf(no: readonly No[]): string[] {
  return [...new Set(no.map((one) => one.outcome))]
}

function whoSays(no: readonly No[]): string {
  return listNames([...new Set(no.map((one) => nameOf(one.who)))])
}

/** Draws the way back for each of them, from whoever says it, where the draft has none yet. */
function drawBack(draft: ArchDocument, no: readonly No[], to: ID, done: Changed): void {
  for (const { who, outcome } of no) {
    if (shapeIn(draft, who.nodeId) && !handsOn(draft, who.nodeId, outcome)) done.edges.push(connect(draft, who.nodeId, to, 'flow', outcome).id)
  }
}

/**
 * The nearest person or inbox to hand work to, people and inboxes together. Never one of `apart`. `back`: the
 * fix can draw the way back for what a person sends back; without it a person who can say no and has no
 * connector for it is passed over.
 */
function personNear(c: Ctx, from: Station, apart: readonly Station[] = [], back = false): Station | null {
  const free = (s: Station): boolean => s !== from && !apart.includes(s) && (back || waysToSayNo(c.g, s).length === 0)
  return nearest(c.doc, from, takersIn(c.g, from.parent ?? '').filter(free))
}

/** "changed and rejected work": the outcomes a way back is drawn for, as a sentence names them after its first word. */
function workThatAll(outcomes: readonly string[]): string {
  if (outcomes.length === 1) return workThat(outcomes[0])
  const plain = outcomes.every((outcome) => !outcomeName(outcome).includes(' '))
  return plain ? `${listNames(outcomes.map(outcomeName))} work` : listNames(outcomes.map((outcome) => workThat(outcome)))
}

/** What a new shape of a concept ends with that is not good, when nothing is stored on it. */
function usualNo(concept: string): string[] {
  const usual = CONCEPT_DEFAULTS[concept]?.outcomes ?? {}
  const names = Object.keys(usual).filter((name) => usual[name] > 0)
  return [...names.filter((name) => outcomeTone(name) === 'warn'), ...names.filter((name) => outcomeTone(name) === 'bad')]
}

/** Marks what a new shape sends back as intended to end there, where the diagram has no shape to send it back to. */
function endsThere(node: NodeItem, outcomes: readonly string[]): void {
  const facts: Record<string, string> = { ...(node.factory?.facts ?? CONCEPT_DEFAULTS[runsFrom(node).concept ?? '']?.facts ?? {}) }
  for (const outcome of outcomes) facts[intendedFact(outcomeTone(outcome) === 'bad' ? 'badEndsHere' : 'softOutcomeLost')] = 'yes'
  if (outcomes.length > 0) setRun(node, { facts })
}

/** True when a hand-off out of the shape already asks for that outcome. */
function asksFor(g: FactoryGraph, s: Station, outcome: string): boolean {
  return linksOut(g, s, 'flow').some((link) => link.on === outcome)
}

/** Where work comes into a diagram, as a graph has it: the starts of the main one, the ways into one inside a shape. */
function entriesAt(g: FactoryGraph, parent: StationId | null): readonly StationId[] {
  return parent === null ? g.entries : (g.stations.get(parent)?.inner?.entries ?? [])
}

/** The document with other connectors in one of its diagrams, wherever the document keeps that diagram now. Nothing of `doc` is changed. */
function withEdges(doc: ArchDocument, content: DiagramContent, diagram: ID | null, edges: Record<ID, EdgeItem>): ArchDocument | null {
  if (content === doc) return { ...doc, edges }
  const trail = doc.trail ?? []
  const under = trail.findIndex((frame) => frame === content)
  if (under >= 0) return { ...doc, trail: trail.map((frame, place) => (place === under ? { ...frame, edges } : frame)) }
  if (diagram === null || !doc.diagrams || !Object.hasOwn(doc.diagrams, diagram)) return null
  return { ...doc, diagrams: { ...doc.diagrams, [diagram]: { ...doc.diagrams[diagram], edges } } }
}

const waysInKept = new WeakMap<FactoryGraph, Map<string, boolean>>()

/**
 * True when a way back for an outcome can be drawn from those shapes into the way into a diagram, or into the
 * shape that stands in as the start, and it stays what it is: so "Send failed work back to {the upstream
 * agent}" is offered in a first drawing with no trigger, where that agent stands in. A way back is no arrival
 * when the first shape is chosen: a hand-off that asks for a bad outcome or a warning and
 * leads to a shape the work came from. Whether this one is, with every other connector of the drawing as it
 * is, is the engine's to say and not to be guessed here: it is asked about the drawing as it would be, once
 * for a graph. Never into a shape that starts work by what it is: a hand-off would stop it starting any.
 */
function keepsWayIn(c: Ctx, s: Station, from: readonly Station[], outcome: string): boolean {
  const standsIn = standInOf(c.g) === s
  if (!standsIn && !(s.parent !== null && isEntry(c.g, s))) return false
  if (s.role === 'none' || (s.role === 'source' && !standsIn)) return false
  if (!saysNo(outcome)) return false
  let known = waysInKept.get(c.g)
  if (!known) {
    known = new Map()
    waysInKept.set(c.g, known)
  }
  const key = `${s.id}|${outcome}|${from.map((one) => one.id).join('|')}`
  let kept = known.get(key)
  if (kept === undefined) {
    kept = false
    const content = diagramOf(c.doc, s.diagram)
    if (content) {
      const edges: Record<ID, EdgeItem> = { ...content.edges }
      for (const one of from) {
        const edge = createEdge({ source: one.nodeId, target: s.nodeId })
        edge.factory = { role: 'flow', on: outcome }
        edges[edge.id] = edge
      }
      const drawn = withEdges(c.doc, content, s.diagram, edges)
      const after = drawn ? readFactory(drawn) : null
      const twin = after ? stationOf(after, refOf(s)) : undefined
      if (after && twin && twin.role === s.role) {
        const now = entriesAt(after, twin.parent)
        const was = entriesAt(c.g, s.parent)
        kept = now.length === was.length && now.every((id, place) => id === was[place])
      }
    }
    known.set(key, kept)
  }
  return kept
}

/* ------------------------------------------------------------ shared recipes */

/** True when one more fact can be written on a shape: a file holds a shape to `FACTORY_LIMITS.facts` of them. */
function roomForFact(facts: Readonly<Record<string, string>>, key: string): boolean {
  return Object.hasOwn(facts, key) || Object.keys(facts).length < FACTORY_LIMITS.facts
}

/**
 * The shapes a row is marked as intended at: every shape the row joins (each is a finding of its own that the
 * mark hides); for a chain or a row at a connector, the one shape the finding can be marked at (`intendedAt`).
 */
function markedAt(seed: FindingSeed, g: FactoryGraph): Station[] {
  const at = seed.intendedAt
  const home = at ? stationOf(g, at) : undefined
  if (seed.code === 'unreached' && seed.level !== 'hint') return home ? [home] : []
  const shapes = shapesOf(seed, g)
  return shapes.length > 0 ? shapes : home ? [home] : []
}

/**
 * The fact that marks a row as intended and the shapes it is written on. Null where there is no shape to write
 * it on, or where a file would not keep the fact's own name (a code too long for one).
 */
export function intendedMarkOf(seed: FindingSeed, g: FactoryGraph): { key: string; shapes: Station[] } | null {
  const shapes = markedAt(seed, g)
  const key = intendedFact(seed.code)
  return shapes.length === 0 || !isFactName(key) ? null : { key, shapes }
}

/**
 * The facts a shape has now. What is stored replaces the usual facts of its kind, so a shape that stores none
 * has the usual ones, and a mark is written beside them.
 */
export function factsNow(node: NodeItem): Readonly<Record<string, string>> {
  return node.factory?.facts ?? CONCEPT_DEFAULTS[runsFrom(node).concept ?? '']?.facts ?? {}
}

/** Facts with a mark beside them: the same map where the mark is there already, null where there is no room for it. */
export function withMark(facts: Readonly<Record<string, string>>, key: string): Readonly<Record<string, string>> | null {
  if (facts[key] === 'yes') return facts
  return roomForFact(facts, key) ? { ...facts, [key]: 'yes' } : null
}

/**
 * "That is intended": the fact that says so, on every shape of the row, beside the facts the shape has. Not
 * offered (an empty list) when a shape of the row has as many facts as a file keeps: the mark would be lost
 * with the next reload.
 */
function intended(c: Ctx, label: string, say: string): Fix[] {
  return marks(c, 'intended', label, say)
}

/**
 * The fix that writes that fact, under the id and the words it is given: "That is intended", and "Make … the
 * start". Not offered either where a file would not keep the fact's own name (a code too long for one): that
 * mark too would be lost with the next reload.
 */
function marks(c: Ctx, id: string, label: string, say: string): Fix[] {
  const mark = intendedMarkOf(c.seed, c.g)
  if (!mark || !mark.shapes.every((s) => roomForFact(s.facts, mark.key))) return []
  const { key, shapes } = mark
  return [
    change(c, id, label, say, (draft) => {
      const nodes: ID[] = []
      for (const s of shapes) {
        const node = shapeIn(draft, s.nodeId)
        if (!node) continue
        // Read from the draft, never from the graph the list was made from: a fact the person took off the
        // shape since is not written back.
        const facts = factsNow(node)
        const marked = withMark(facts, key)
        // Marked already (the list was made before), or no room left since: nothing is written.
        if (marked === null || marked === facts) continue
        setRun(node, { facts: marked })
        nodes.push(node.id)
      }
      return { nodes, edges: [] }
    }),
  ]
}

/** "Leave it out of runs": the shapes take no part. */
function leaveOut(c: Ctx, shapes: readonly Station[]): Fix {
  const names = shapes.map(nameOf)
  const many = shapes.length > 1
  return change(c, 'leaveOut', many ? 'Leave them out of runs' : 'Leave it out of runs', sentence(`${subjectOf(names)} ${many ? 'take' : 'takes'} no part in a run now.`), (draft) => {
    const nodes: ID[] = []
    for (const s of shapes) {
      const node = shapeIn(draft, s.nodeId)
      if (!node) continue
      setRun(node, { role: 'none' })
      nodes.push(node.id)
    }
    return { nodes, edges: [] }
  })
}

/**
 * "Add a trigger in front of …": a menu of five, each a new trigger 240 to the west with a hand-off. A shape
 * stands in as the start only while nothing starts work: with a trigger in front of another shape it no longer
 * does, and the toast says so (its own line is then a row of the list, "Nothing starts …").
 */
function addTrigger(c: Ctx, target: Station, label: string): Fix {
  const standIn = standInOf(c.g)
  const then = standIn && standIn !== target ? `, and no longer at ${nameOf(standIn)}` : ''
  const choices = TRIGGER_CHOICES.map((concept) =>
    change(c, `trigger:${concept}`, conceptLabel(concept), sentence(`Added ${conceptLabel(concept)} in front of ${nameOf(target)}: work starts there now${then}.`), (draft) => {
      const to = shapeIn(draft, target.nodeId)
      if (!to) return { nodes: [], edges: [] }
      // The same trigger hands work to it already: this fix was applied before.
      const isTrigger = (shape: NodeItem | undefined): boolean => shape !== undefined && runsFrom(shape).concept === concept
      const there = Object.values(draft.edges).some((edge) => edge.target.nodeId === to.id && isTrigger(shapeIn(draft, edge.source.nodeId)) && runOf(draft, edge).role === 'flow')
      if (there) return { nodes: [], edges: [] }
      const trigger = addShape(draft, concept, to.layerId, (size) => placeBeside(draft, to.id, 'w', size))
      const edge = connect(draft, trigger.id, to.id, 'flow')
      return { nodes: [trigger.id], edges: [edge.id] }
    }),
  )
  return menu('trigger', label, choices)
}

/**
 * "Make it a relation": nothing travels along the connector in a run, and it looks it: the look a relation has
 * when it is made in AI factory (`connectDefaults`, docs/design/ai-factory-spec.md, 3.2). Its data flow stays
 * as it is, as when a person makes a connector a relation in Build's panel: 3.2 turns the
 * data flow off when a connector is made, not when its role changes, and a connector whose data flow is off
 * reads as a relation once its role is no longer stored, so that "Use the usual" would not lead back to the
 * call it was. A data flow a person set is the person's.
 */
function makeRelation(c: Ctx, link: Link): Fix {
  const from = nameOf(c.g.stations.get(link.from))
  const to = nameOf(c.g.stations.get(link.to))
  return change(c, 'relation', 'Make it a relation', sentence(`The connector from ${from} to ${to} is a relation now: nothing travels along it.`), (draft) => {
    const edge = connectorIn(draft, link.edgeId)
    if (!edge) return { nodes: [], edges: [] }
    setLink(edge, { role: 'link' })
    Object.assign(edge.style, connectDefaults(draft, edge).style)
    return { nodes: [], edges: [edge.id] }
  })
}

/**
 * What a fix that adds a person who can send work back also does: the shape the work goes back to gives up
 * after three laps when it had no limit, and what it gave up on goes to that person when no connector takes it
 * yet. (The fixes of the table of 8.5 that set a number of laps, "Give up after 3 laps at …" and "Send … work
 * back to …", set the laps and draw nothing more: what was given up is a finding of its own, with its own fix.)
 */
interface GivingUp {
  at: Station
  laps: number
  /** Who takes what was given up: a person or an inbox that is there; null when a connector takes it already, or nobody can. */
  to: Station | null
  /** True when a connector takes it already. */
  taken: boolean
  /** What whoever takes it can send back with no connector for it yet: each gets a hand-off back to the shape that gave up. */
  back: No[]
}

function givingUp(c: Ctx, at: Station, laps = LAPS): GivingUp {
  const taken = asksFor(c.g, at, 'gaveUp')
  const to = taken ? null : personNear(c, at, [], takesHandOff(c.g, at))
  return { at, laps: at.laps > 0 ? at.laps : laps, taken, to, back: to ? waysToSayNo(c.g, to) : [] }
}

/** ", which gives up after 3 laps and hands it to Reviewer": how a sentence about a way back ends. */
function givesUpWords(give: GivingUp, to?: string): string {
  const who = to ?? (give.to ? nameOf(give.to) : null)
  return `which gives up after ${give.laps} laps${who ? ` and hands it to ${who}` : ''}`
}

/** Applies it: the laps, and the connector for what gave up. `to`: a shape the fix has just made takes it instead. */
function applyGivingUp(draft: ArchDocument, give: GivingUp, done: Changed, to?: ID): void {
  const node = shapeIn(draft, give.at.nodeId)
  if (!node) return
  if (!(give.at.laps > 0)) setRun(node, { laps: give.laps })
  const taker = to ?? give.to?.nodeId
  if (give.taken || taker === undefined || !shapeIn(draft, taker)) return
  // Not when the draft has that way already: the fix was applied before, or the person drew it since.
  if (!handsOn(draft, node.id, 'gaveUp')) done.edges.push(connect(draft, node.id, taker, 'flow', 'gaveUp').id)
  // A person who had no work until now and can say no (also the one behind an inbox): that way back is drawn
  // too, or it would be a new thing to fix.
  if (to === undefined) drawBack(draft, give.back, node.id, done)
}

/**
 * "Send failed work back to Coding agent": a hand-off for that outcome from every shape of the row, and the
 * agent gives up after three laps when it had no limit. Nothing more is drawn: what the agent gives up on is a
 * finding of its own.
 */
function sendBack(c: Ctx, shapes: readonly Station[], outcome: string, agent: Station): Fix {
  const laps = agent.laps > 0 ? agent.laps : LAPS
  const where = subjectOf(shapes.map(nameOf))
  return change(
    c,
    'sendBack',
    `Send ${workThat(outcome)} back to ${nameOf(agent)}`,
    sentence(`${capital(workThat(outcome))} at ${where} goes back to ${nameOf(agent)}, which gives up after ${laps} laps.`),
    (draft) => {
      const done: Changed = { nodes: [], edges: [] }
      const node = shapeIn(draft, agent.nodeId)
      if (!node) return done
      for (const s of shapes) {
        if (shapeIn(draft, s.nodeId) && !handsOn(draft, s.nodeId, outcome)) done.edges.push(connect(draft, s.nodeId, agent.nodeId, 'flow', outcome).id)
      }
      // Only where it had none, in the drawing the list was made from and in the draft: a limit a person set stays.
      if (!(agent.laps > 0) && !((node.factory?.laps ?? 0) > 0)) setRun(node, { laps })
      return done
    },
  )
}

/* --------------------------------------------------- the engine's problems */

function forNoSource(c: Ctx): Fix[] {
  const { at } = c.seed
  if ('scenario' in at) return [openScenario(at.scenario)]
  const s = 'node' in at ? stationOf(c.g, at) : undefined
  if (!s) return []
  const name = nameOf(s)
  const fixes: Fix[] = []
  // A trigger inside a shape's diagram would become its only way in.
  if (c.diagram === null) fixes.push(addTrigger(c, s, `Add a trigger in front of ${name}`))
  if (standInOf(c.g) === s) {
    // The shape that stands in works on what it starts: a visit with its time, its cost and its calls, like
    // any other. A shape whose role as a source is stored only sends: made one, an agent
    // would no longer work, cost anything or call anything in any run. So the shape goes on standing in, and
    // the person has said that it is meant to: the fact that marks it, and a run is what it was. (Not offered
    // where the shape has no room for one more fact, as "That is intended" is not.)
    fixes.push(...marks(c, 'makeStart', `Make ${name} the start`, sentence(`${name} is where work starts now, and it still works on what it starts.`)))
  } else {
    // No shape can stand in (every shape only answers): one that is to start work has to be a source, and a
    // source sends its work on and does none of it. Before the fix no run did anything at all. Where no
    // hand-off leaves the shape there is nowhere to send it: the toast says what the list then says of it
    // ("Starts nothing") and what a run shows, a piece of work that ends where it starts.
    const then = s.flows.length > 0 ? ': it sends the work on and does none of it itself' : ', but no hand-off leads on from it yet, so what it starts ends there'
    fixes.push(
      change(c, 'makeStart', `Make ${name} the start`, sentence(`${name} is where work starts now${then}.`), (draft) => {
        const node = shapeIn(draft, s.nodeId)
        if (!node) return { nodes: [], edges: [] }
        setRun(node, { role: 'source', every: s.every > 0 ? s.every : AUTO_SOURCE.every, makes: s.makes === '' ? AUTO_SOURCE.makes : s.makes })
        return { nodes: [node.id], edges: [] }
      }),
    )
  }
  return fixes
}

/** "Marked as intended: …" for a code the table gives no sentence of its own. */
function intendedSay(c: Ctx): string {
  const names = markedAt(c.seed, c.g).map(nameOf)
  const who = listNames(names)
  switch (c.seed.code) {
    case 'noSource':
      return `Marked as intended: nothing starts work, and ${who} stands in as the start.`
    case 'unreached':
      return c.seed.level === 'hint' ? `Marked as intended: no connector that carries work at ${who}.` : `Marked as intended: no work gets to ${who}.`
    case 'sourceGoesNowhere': {
      // A shape somebody made a source is a way in and does start work: its row says where that work ends.
      const home = markedAt(c.seed, c.g)[0]
      return home && isEntry(c.g, home) ? `Marked as intended: what ${who} starts ends there.` : `Marked as intended: ${who} starts nothing.`
    }
    case 'loopWithoutLimit':
      return `Marked as intended: nothing limits the laps at ${who}.`
    case 'outcomeNeverGiven':
      return `Marked as intended: ${who} never ends as ${outcomeName(c.seed.outcome ?? '')}.`
    case 'joinWithoutSplit':
      return `Marked as intended: ${who} waits for every part.`
    case 'usesWithoutUnits':
      return `Marked as intended: ${who} is never short of what it uses.`
    default:
      return `Marked as intended at ${who}.`
  }
}

/**
 * `unreached`, the three rows of 8.5. A shape with no connector that carries work (an idea, one row a
 * diagram): "Leave them out of runs". A shape worked by an agent: "Add a trigger in front of it", "Hand work to
 * it from {the nearest shape that work reaches}". Another shape: "Hand work to {Staging} from {the nearest
 * shape where work ends}", then "Leave it out of runs" for the row.
 */
function forUnreached(c: Ctx): Fix[] {
  const { at } = c.seed
  const row = shapesOf(c.seed, c.g)
  if (c.seed.level === 'hint') return row.length > 0 ? [leaveOut(c, row)] : []
  const s = 'node' in at ? stationOf(c.g, at) : undefined
  if (!s) return []
  const fixes: Fix[] = []
  const agent = s.by === 'agent'
  // The table's first fix (8.5), also while another shape stands in as the start: a second line with no
  // trigger gets its own, and is not joined to the first by the first fix. (Inside a shape's diagram a trigger
  // would become its only way in.)
  if (agent && c.diagram === null) fixes.push(addTrigger(c, s, 'Add a trigger in front of it'))
  // From a shape work stands at, and not one this shape leads to: that would send the work round for ever.
  const stands = whereWorkStands(c.g)
  const below = new Set<StationId>([s.id])
  const walk: Station[] = [s]
  while (walk.length > 0) {
    for (const link of linksOut(c.g, walk.pop() as Station, 'flow')) {
      const to = c.g.stations.get(link.to)
      if (!to || below.has(to.id)) continue
      below.add(to.id)
      walk.push(to)
    }
  }
  const reached = inScope(c.g, s.parent ?? '').filter((other) => takesPart(other) && stands.has(other.id) && !below.has(other.id))
  // For a shape no agent works: from where work ends, the nearest end; with no end, the nearest shape work reaches.
  const ends = agent ? [] : endsOf(c.g, s.parent ?? '').filter((other) => reached.includes(other))
  const from = nearest(c.doc, s, ends.length > 0 ? ends : reached)
  if (from) {
    fixes.push(
      change(c, 'handFrom', `Hand work to ${agent ? 'it' : nameOf(s)} from ${nameOf(from)}`, sentence(`${nameOf(from)} hands work on to ${nameOf(s)} now.`), (draft) => {
        if (!shapeIn(draft, from.nodeId) || !shapeIn(draft, s.nodeId) || handsOn(draft, from.nodeId, '', s.nodeId)) return { nodes: [], edges: [] }
        return { nodes: [], edges: [connect(draft, from.nodeId, s.nodeId, 'flow').id] }
      }),
    )
  }
  if (!agent || fixes.length === 0) fixes.push(leaveOut(c, row.length > 0 ? row : [s]))
  return fixes
}

function forBadEnd(c: Ctx): Fix[] {
  const shapes = shapesOf(c.seed, c.g)
  const first = shapes[0]
  const outcome = c.seed.outcome ?? 'failed'
  if (!first) return []
  const word = outcomeName(outcome)
  const names = shapes.map(nameOf)
  const where = subjectOf(names)
  const fixes: Fix[] = []

  // The way back that is drawn already, when every shape of the row has one to the same shape.
  const backs = shapes.map((s) => wayBackOf(s, c.g))
  const back = backs[0]
  if (back && backs.every((other) => other && other.to === back.to)) {
    const to = nameOf(back.to)
    fixes.push(
      change(
        c,
        'takeWayBack',
        `Take the way back to ${to} when it ends as ${word}`,
        sentence(`${capital(workThat(outcome))} at ${where} takes the way back to ${to} now, and no other.`),
        (draft) => {
          const edges: ID[] = []
          for (const found of backs) {
            const edge = found ? connectorIn(draft, found.link.edgeId) : undefined
            if (!edge) continue
            setLink(edge, { on: outcome })
            if (edge.label.trim() === '') edge.label = outcomeWords(outcome)
            edges.push(edge.id)
          }
          return { nodes: [], edges }
        },
      ),
    )
  }

  // The one connector for that outcome is there and is spoken for: it says it comes out of another shape inside
  // (the engine's sentence names it). Saying nothing on it lets it take what ends that way anywhere inside, as it
  // did before; a second connector beside it is not offered.
  const spoken = c.seed.involves.edges
    .map((id) => linkOf(c.g, c.diagram === null ? { edge: id } : { edge: id, diagram: c.diagram }))
    .find((link) => link !== undefined && link.fromInside !== undefined && link.on === outcome)
  if (spoken) {
    fixes.push(
      change(c, 'sayNothing', 'Say nothing on that connector', sentence(`The connector to ${nameOf(c.g.stations.get(spoken.to))} takes ${workThat(outcome)} from any shape inside ${where} now.`), (draft) => {
        const edge = connectorIn(draft, spoken.edgeId)
        if (!edge || edge.source.inside === undefined) return { nodes: [], edges: [] }
        delete edge.source.inside
        return { nodes: [], edges: [edge.id] }
      }),
    )
  }

  // A hand-off of the row's shapes for that outcome that says which shape inside it comes out of takes only what
  // ends at that shape, which is why the row is said although it is drawn. A fix that draws the hand-off the row
  // asks for does not take that connector for the one it would draw; once it says nothing, it is that hand-off.
  const spokenFor = new Set<ID>()
  for (const s of shapes) for (const link of linksOut(c.g, s, 'flow')) if (link.on === outcome && link.fromInside !== undefined) spokenFor.add(link.edgeId)
  const lacks = (draft: ArchDocument, s: Station): boolean => shapeIn(draft, s.nodeId) !== undefined && !handsOn(draft, s.nodeId, outcome, undefined, spokenFor)

  const agent = upstreamAgent(first, c.g)
  const upstream = agent && !shapes.includes(agent) ? agent : null
  // A shape any hand-off may arrive at: what the other fixes draw goes back to it too.
  const backTo = upstream && takesHandOff(c.g, upstream) ? upstream : null
  // What a shape gave up on is not sent back to whoever sent it: it has been tried as often as it may be.
  // The way back alone also leads into the way into the diagram or into the shape that stands in as the
  // start, where that stays what it is.
  const sendTo = outcome === 'gaveUp' ? null : (backTo ?? (upstream && keepsWayIn(c, upstream, shapes, outcome) ? upstream : null))
  if (sendTo && !spoken) fixes.push(sendBack(c, shapes, outcome, sendTo))
  // The fixes the table of 8.5 lacks come after the table's.
  const later: Fix[] = []

  // A CI fixer hands what it fixed back to the first check, which must be able to take it. Not for a check that gave up.
  if (outcome !== 'gaveUp' && shapes.every((s) => s.family === 'CI/CD' || s.family === 'Tests') && takesHandOff(c.g, first)) {
    const fixer = conceptLabel('ci-fixer-agent')
    // What the person sends back goes back to the fixer.
    const person = personNear(c, first, shapes, true)
    const no = person ? waysToSayNo(c.g, person) : []
    const then = person && no.length > 0 ? `, and ${workThatAll(outcomesOf(no))} at ${whoSays(no)} goes back to ${fixer}` : ''
    later.push(
      change(
        c,
        'ciFixer',
        `Add a CI fixer, ${LAPS} laps`,
        `Added ${fixer}: after ${LAPS} laps ${person ? `the work goes to ${nameOf(person)}` : 'it gives up'}${then}.`,
        (draft) => {
          const done: Changed = { nodes: [], edges: [] }
          const home = shapeIn(draft, first.nodeId)
          // Every shape of the row has a way for that outcome already: the fix was applied before.
          const lacking = shapes.filter((s) => lacks(draft, s))
          if (!home || lacking.length === 0) return done
          // Three laps are the usual for a CI fixer: stored only if the tables come to say otherwise.
          const usual = CONCEPT_DEFAULTS['ci-fixer-agent']?.laps === LAPS
          const node = addShape(draft, 'ci-fixer-agent', home.layerId, (size) => placeBeside(draft, home.id, 's', size), usual ? undefined : { laps: LAPS })
          done.nodes.push(node.id)
          for (const s of lacking) done.edges.push(connect(draft, s.nodeId, node.id, 'flow', outcome).id)
          done.edges.push(connect(draft, node.id, home.id, 'flow').id)
          if (person && shapeIn(draft, person.nodeId)) {
            done.edges.push(connect(draft, node.id, person.nodeId, 'flow', 'gaveUp').id)
            drawBack(draft, no, node.id, done)
          }
          return done
        },
      ),
    )
  }


  // Not for what a person decided: a rejection is that person's answer, and it goes back or it ends there.
  const decided = shapes.every((s) => s.by === 'person' && Object.hasOwn(s.outcomes, outcome))
  if (!decided) {
    const human = conceptLabel('human-in-the-loop')
    // The nearest person or inbox; a person who can say no only when there is a shape to send that back to.
    // Never the one a shape of the row asks: what that person turned down is not handed to them again.
    const asked: Station[] = []
    for (const s of shapes) {
      for (const link of linksOut(c.g, s, 'call')) {
        const to = c.g.stations.get(link.to)
        if (to) asked.push(to, ...servedBy(c.g, to))
      }
    }
    const person = personNear(c, first, [...shapes, ...asked], backTo !== null)
    const no = person ? waysToSayNo(c.g, person) : []
    const give = person && backTo && no.length > 0 ? givingUp(c, backTo) : null
    const then = person && backTo && give ? `, and ${workThatAll(outcomesOf(no))} goes back to ${nameOf(backTo)}, ${givesUpWords(give, give.taken ? undefined : nameOf(person))}` : ''
    fixes.push(
      change(
        c,
        'toPerson',
        person ? `Send it to a person: ${nameOf(person)}` : 'Send it to a person',
        person
          ? sentence(`${capital(workThat(outcome))} at ${where} goes to ${nameOf(person)} now${then}.`)
          : sentence(`Added ${human}: ${workThat(outcome)} at ${where} goes there, and whatever that person decides, the work ends there.`),
        (draft) => {
          const done: Changed = { nodes: [], edges: [] }
          const home = shapeIn(draft, first.nodeId)
          // Every shape of the row has a way for that outcome already: the fix was applied before.
          const lacking = shapes.filter((s) => lacks(draft, s))
          if (!home || lacking.length === 0) return done
          let to = person ? shapeIn(draft, person.nodeId) : undefined
          // A person who was there when the list was made and is gone now: the fix named that person, so it changes nothing.
          if (person && !to) return done
          if (!to) {
            // A new person takes what failed and ends it: what they may send back is marked as meant to end
            // there, on the shape, where it can be seen and taken off. Nothing is stored about how they decide.
            to = addShape(draft, 'human-in-the-loop', home.layerId, (size) => placeBeside(draft, home.id, 'e', size))
            endsThere(to, usualNo('human-in-the-loop'))
            done.nodes.push(to.id)
          }
          for (const s of lacking) done.edges.push(connect(draft, s.nodeId, to.id, 'flow', outcome).id)
          // A person who stood by with no work and can say no: the way back is drawn with the way there.
          const back = backTo ? shapeIn(draft, backTo.nodeId) : undefined
          if (back && give) {
            drawBack(draft, no, back.id, done)
            applyGivingUp(draft, give, done, to.id)
          }
          return done
        },
      ),
    )
  }

  fixes.push(...later)
  if (c.seed.intendedAt) fixes.push(...intended(c, 'Let it end there', sentence(`Marked as intended: ${workThat(outcome)} ends at ${listNames(names)}.`)))
  return fixes
}

function forOutcomeNeverGiven(c: Ctx): Fix[] {
  const { at } = c.seed
  const link = 'edge' in at ? linkOf(c.g, at) : undefined
  const from = link ? c.g.stations.get(link.from) : undefined
  const to = link ? c.g.stations.get(link.to) : undefined
  if (!link || !from) return []
  const outcome = c.seed.outcome ?? link.on
  const word = outcomeName(outcome)
  const name = nameOf(from)
  const fixes: Fix[] = []
  if (outcome === 'gaveUp') {
    // Giving up is not an outcome a shape is given a share of: it comes from a number of laps.
    fixes.push(
      change(c, 'letEnd', `Let ${name} give up after ${LAPS} laps`, sentence(`${name} gives up after ${LAPS} laps now.`), (draft) => {
        const node = shapeIn(draft, from.nodeId)
        if (!node) return { nodes: [], edges: [] }
        setRun(node, { laps: LAPS })
        return { nodes: [node.id], edges: [] }
      }),
    )
  } else if (from.role === 'work' && !from.inner && isOutcomeName(outcome) && Object.keys(from.outcomes).length < FACTORY_LIMITS.outcomes) {
    fixes.push(
      change(c, 'letEnd', `Let ${name} end as ${word}, 10% of the time`, sentence(`${name} ends as ${word} 10% of the time now.`), (draft) => {
        const node = shapeIn(draft, from.nodeId)
        if (!node) return { nodes: [], edges: [] }
        // The other outcomes give way in proportion, so that the shares still add up.
        const now = node.factory?.outcomes ?? from.outcomes
        const names = Object.keys(now).filter((other) => other !== outcome && now[other] > 0)
        const total = names.reduce((sum, other) => sum + now[other], 0)
        const outcomes: Record<string, number> = {}
        if (names.length === 0) outcomes.done = 0.9
        else for (const other of names) outcomes[other] = Math.round((now[other] / total) * 0.9 * 10_000) / 10_000
        outcomes[outcome] = 0.1
        setRun(node, { outcomes })
        return { nodes: [node.id], edges: [] }
      }),
    )
  }
  fixes.push(
    change(c, 'anyOutcome', 'Take it for any outcome', sentence(`The connector to ${nameOf(to)} takes any outcome that is not bad now.`), (draft) => {
      const edge = connectorIn(draft, link.edgeId)
      if (!edge) return { nodes: [], edges: [] }
      setLink(edge, { on: '' })
      if (edge.label.trim() === word || edge.label.trim() === outcomeWords(outcome)) {
        // The word goes, and with it where a person put it along the line (`EdgeItem.labelAlong`).
        edge.label = ''
        delete edge.labelAlong
      }
      return { nodes: [], edges: [edge.id] }
    }),
  )
  return fixes
}

/**
 * "Give up after 3 laps at {the agent in the loop; else its last shape}", "After 2", "After 5": the number of
 * laps, and nothing more. What the shape gives up on is a finding of its own once it can give up.
 */
function forLoop(c: Ctx): Fix[] {
  const { at } = c.seed
  const s = 'node' in at ? stationOf(c.g, at) : undefined
  const loop = s ? loopOf(s, c.g) : null
  if (!s) return []
  const round = loop ? loop.stations : [s]
  // The agent in the loop is who does the work again; with none, the shape that sends the work round.
  const who = round.find((station) => station.by === 'agent' && takesPart(station)) ?? round[round.length - 1]
  const name = nameOf(who)
  return [3, 2, 5].map((laps) =>
    change(c, `laps${laps}`, laps === 3 ? `Give up after 3 laps at ${name}` : `After ${laps}`, sentence(`${name} gives up after ${laps} laps.`), (draft) => {
      const node = shapeIn(draft, who.nodeId)
      if (!node) return { nodes: [], edges: [] }
      setRun(node, { laps })
      return { nodes: [node.id], edges: [] }
    }),
  )
}

function forJoin(c: Ctx): Fix[] {
  const { at } = c.seed
  const s = 'node' in at ? stationOf(c.g, at) : undefined
  if (!s) return []
  const fixes: Fix[] = []
  // The nearest shape before it that has more than one way on.
  const seen = new Set<StationId>([s.id])
  let level: Station[] = [s]
  let split: Station | null = null
  while (level.length > 0 && !split) {
    const next: Station[] = []
    for (const here of level) {
      for (const link of linksInto(c.g, here, 'flow')) {
        const from = c.g.stations.get(link.from)
        if (!from || seen.has(from.id)) continue
        seen.add(from.id)
        next.push(from)
      }
    }
    split = next.find((station) => station.flows.length > 1) ?? null
    level = next
  }
  fixes.push(
    change(c, 'stopWaiting', 'Stop it waiting', sentence(`${nameOf(s)} no longer waits for every part.`), (draft) => {
      const node = shapeIn(draft, s.nodeId)
      if (!node) return { nodes: [], edges: [] }
      setRun(node, { joins: false })
      return { nodes: [node.id], edges: [] }
    }),
  )
  // A fix the table of 8.5 lacks: after the table's.
  if (split) {
    const from = split
    fixes.push(
      change(c, 'sendAll', `Let ${nameOf(from)} send to every way on`, sentence(`${nameOf(from)} sends a copy down every way on now, and ${nameOf(s)} waits for them all.`), (draft) => {
        const node = shapeIn(draft, from.nodeId)
        if (!node) return { nodes: [], edges: [] }
        setRun(node, { sends: 'all' })
        return { nodes: [node.id], edges: [] }
      }),
    )
  }
  return fixes
}

function forCallIntoNothing(c: Ctx): Fix[] {
  const { at } = c.seed
  const link = 'edge' in at ? linkOf(c.g, at) : undefined
  const to = link ? c.g.stations.get(link.to) : undefined
  if (!link) return []
  const fixes = [makeRelation(c, link)]
  if (to && to.role === 'none') {
    fixes.push(
      change(c, 'takePart', `Let ${nameOf(to)} take part`, sentence(`${nameOf(to)} takes part in a run now: it answers what it is called for.`), (draft) => {
        const node = shapeIn(draft, to.nodeId)
        if (!node) return { nodes: [], edges: [] }
        setRun(node, { role: 'work' })
        return { nodes: [node.id], edges: [] }
      }),
    )
  }
  return fixes
}

function forUses(c: Ctx): Fix[] {
  const { at } = c.seed
  const link = 'edge' in at ? linkOf(c.g, at) : undefined
  const to = link ? c.g.stations.get(link.to) : undefined
  if (!link || !to) return []
  return [
    change(c, 'units', 'Give it 10 at once', sentence(`${nameOf(to)} has 10 at once now, so work can be short of it.`), (draft) => {
      const node = shapeIn(draft, to.nodeId)
      if (!node) return { nodes: [], edges: [] }
      setRun(node, { workers: 10 })
      return { nodes: [node.id], edges: [] }
    }),
    makeRelation(c, link),
  ]
}

function forInner(c: Ctx): Fix[] {
  const { at } = c.seed
  if (!('node' in at)) return []
  return [{ id: 'open', label: 'Open it', say: sentence(`Opens the diagram inside ${nameOf(stationOf(c.g, at))}.`), go: { inside: at }, apply: () => ({ nodes: [], edges: [] }) }]
}

/**
 * The ideas about ways in and out of a diagram inside a shape, and a way said that does not hold: what cures them
 * is said on a connector, in the shape's list "Ways in and out". The fix goes there: it opens the diagram inside
 * the shape, where the panel lists its ways while nothing is selected. None where the shape has no diagram inside.
 */
function forWays(c: Ctx): Fix[] {
  const { at } = c.seed
  let door: Station | undefined
  if ('node' in at) door = stationOf(c.g, at)
  else if ('edge' in at) {
    // "Names no shape inside" is at the connector: the shape is the one at the end the engine's sentence is about.
    const link = linkOf(c.g, at)
    door = link ? c.g.stations.get(/ says it comes out of /.test(c.seed.say) ? link.from : link.to) : undefined
  }
  if (!door?.inner) return []
  return [{ id: 'ways', label: 'Show its ways in and out', say: sentence(`Opens the diagram inside ${nameOf(door)}: the panel lists its ways in and out.`), go: { inside: refOf(door) }, apply: () => ({ nodes: [], edges: [] }) }]
}

function openScenario(scenario: ID): Fix {
  return { id: 'openScenario', label: 'Open the scenario in Story', say: 'Opens the scenario in Story.', go: { story: { scenario } }, apply: () => ({ nodes: [], edges: [] }) }
}

function forStep(c: Ctx): Fix[] {
  const { at } = c.seed
  if (!('scenario' in at)) return []
  const { scenario, step } = at
  if (step === undefined) return [openScenario(scenario)]
  const open: Fix = { id: 'openStep', label: 'Open the step in Story', say: 'Opens the step in Story.', go: { story: { scenario, step } }, apply: () => ({ nodes: [], edges: [] }) }
  // A call alone has fixes of its own, each tried first (callAlone.ts): they stand where "Open the step in Story" stands for every other step.
  const ofCall = callAloneFixes(c.doc, c.g, scenario, step)
  return [
    // Where the work is elsewhere it can start again at the shape the step leaves; a step whose connector nothing travels has no such fix.
    ...(ofCall.length > 0 ? ofCall : [open, ...(c.seed.code === 'stepCannotHappen' ? startAgainFixes(c.doc, c.g, scenario, step) : [])]),
    {
      id: 'removeStep',
      label: 'Remove the step',
      say: 'Removed the step from the scenario.',
      // Beside a call alone's fixes it is said as an operation too, as they are (callAlone.ts).
      ...(ofCall.length > 0 ? { ops: removeStepOps((c.doc.factory?.scenarios?.find((one) => one.id === scenario)?.steps.findIndex((one) => one.id === step) ?? 0) + 1) } : {}),
      apply: (draft) => {
        const told = draft.factory?.scenarios?.find((one) => one.id === scenario)
        const place = told?.steps?.findIndex((one) => one.id === step) ?? -1
        if (told && place >= 0) told.steps.splice(place, 1)
        return { nodes: [], edges: [] }
      },
    },
  ]
}

/** True when a scenario's change names something the draft still has: its shape, its connector, or a shape of its concept. */
function changeStands(draft: ArchDocument, change: ScenarioChange): boolean {
  const target = change.target
  if (!target) return true
  if ('node' in target) return nodeOf(draft, target) !== undefined
  if ('edge' in target) {
    const edges = diagramOf(draft, target.diagram)?.edges
    return edges !== undefined && Object.hasOwn(edges, target.edge)
  }
  const concept = target.concept
  const has = (nodes: Readonly<Record<ID, NodeItem>> | undefined): boolean => Object.values(nodes ?? {}).some((node) => runsFrom(node).concept === concept)
  return has(draft.nodes) || (draft.trail ?? []).some((frame) => has(frame.nodes)) || Object.values(draft.diagrams ?? {}).some((diagram) => has(diagram.nodes))
}

/**
 * `namesNothing`: "Take it out of the scenario" takes out every start, change, change of a what-if and
 * expectation of the scenario that names a shape or a connector the drawing no longer has. One row a scenario.
 */
function forGone(c: Ctx): Fix[] {
  const { at } = c.seed
  if (!('scenario' in at)) return []
  const id = at.scenario
  const shapeStands = (draft: ArchDocument, ref: NodeRef | undefined): boolean => ref === undefined || nodeOf(draft, ref) !== undefined
  return [
    {
      id: 'takeOut',
      label: 'Take it out of the scenario',
      say: 'Took what names something that is gone out of the scenario.',
      apply: (draft) => {
        const told = draft.factory?.scenarios?.find((one) => one.id === id)
        if (!told) return { nodes: [], edges: [] }
        if (told.starts) told.starts = told.starts.filter((start) => shapeStands(draft, start.at))
        if (told.changes) told.changes = told.changes.filter((one) => changeStands(draft, one))
        for (const whatIf of told.whatIfs ?? []) whatIf.changes = (whatIf.changes ?? []).filter((one) => changeStands(draft, one))
        if (told.expects) told.expects = told.expects.filter((check) => shapeStands(draft, check.at))
        return { nodes: [], edges: [] }
      },
    },
    openScenario(id),
  ]
}

/** "Let go while it waits" (10.5, `heldMachine`): the call lets go of its worker and of what it uses while it waits for the answer. */
export function letGoFix(at: EdgeRef, _doc: ArchDocument, graph: FactoryGraph): Fix[] {
  const link = linkOf(graph, at)
  if (!link || link.role !== 'call') return []
  const from = nameOf(graph.stations.get(link.from))
  const to = nameOf(graph.stations.get(link.to))
  return [
    change({ diagram: at.diagram ?? null }, 'letGo', FREE_ITS_PLACE, sentence(callFreesFor(from, to)), (draft) => {
      const edge = connectorIn(draft, link.edgeId)
      if (!edge) return { nodes: [], edges: [] }
      setLink(edge, { parks: true })
      return { nodes: [], edges: [edge.id] }
    }),
  ]
}

/* --------------------------------------------- "Starts nothing", and Build's own rules */

/** `sourceGoesNowhere`: "Leave it out of runs"; with exactly one relation out, "Let its requests go to {Chat message}". */
function forStartsNothing(c: Ctx): Fix[] {
  const s = shapesOf(c.seed, c.g)[0]
  if (!s) return []
  const fixes = [leaveOut(c, [s])]
  const relations = linksOut(c.g, s, 'link')
  const to = relations.length === 1 ? c.g.stations.get(relations[0].to) : undefined
  if (to && takesPart(to)) {
    const link = relations[0]
    const what = kindName(c.doc, s.makes || 'task', 2)
    fixes.push(
      change(c, 'handOn', `Let its ${what} go to ${nameOf(to)}`, sentence(`The connector from ${nameOf(s)} to ${nameOf(to)} is a hand-off now: its ${what} go on to ${nameOf(to)}.`), (draft) => {
        const edge = connectorIn(draft, link.edgeId)
        if (!edge) return { nodes: [], edges: [] }
        setLink(edge, { role: 'flow' })
        Object.assign(edge.style, edgeLookForRole('flow'))
        // The ends are a hand-off's now: none of them counts as chosen any more, and they follow what it is.
        delete edge.headsSaid
        // A connector whose data flow was turned off in Basic carries nothing there either: it is on again.
        if (edge.flow && edge.flow.enabled === false) edge.flow.enabled = true
        return { nodes: [], edges: [edge.id] }
      }),
    )
  }
  return fixes
}

/** The way a finding about a way lights, as the graph holds it: its shapes in order, and the connectors between them. */
function wayOf(c: Ctx): { stations: Station[]; links: Link[] } | null {
  const stations: Station[] = []
  for (const node of c.seed.involves.nodes) {
    const station = stationOf(c.g, c.diagram === null ? { node } : { node, diagram: c.diagram })
    if (!station) return null
    stations.push(station)
  }
  const links: Link[] = []
  for (const edge of c.seed.involves.edges) {
    const link = linkOf(c.g, c.diagram === null ? { edge } : { edge, diagram: c.diagram })
    if (!link) return null
    links.push(link)
  }
  return stations.length >= 2 && links.length === stations.length - 1 ? { stations, links } : null
}

/**
 * The hand-offs that have to lead through a new review in front of a shape so that no way to the release point
 * is left without one: the one on the way the row names, then every other hand-off into that shape that a way
 * with no review still arrives by, in the order those ways are found. Null when such a way passes round the
 * shape: a review in front of it would not settle the row.
 */
function ledThrough(c: Ctx, release: Station, before: Station, named: Link): Link[] | null {
  const led = [named]
  const taken = new Set<LinkId>([named.id])
  for (;;) {
    const left = wayWithoutReview(c.doc, c.g, release, taken)
    if (!left) return led
    const into = left.links.find((link) => link.to === before.id)
    if (!into) return null
    led.push(into)
    taken.add(into.id)
  }
}

function forRelease(c: Ctx): Fix[] {
  const fixes: Fix[] = []
  const way = wayOf(c)
  const release = shapesOf(c.seed, c.g)[0]
  if (way && release) {
    // In front of the first release point on the way, by the rule's own reading of one (a shape with a release
    // point inside is one): after the last check before it, else straight before it.
    let first = way.stations.findIndex((s, place) => place > 0 && releases(s, c.g))
    if (first < 0) first = way.stations.length - 1
    let check = -1
    for (let place = first - 1; place >= 0; place--) {
      if (isCheck(way.stations[place])) {
        check = place
        break
      }
    }
    let before = check >= 0 ? check : first - 1
    // A fix takes its row away (8.5): the drawing may have other ways to the release point that pass no review,
    // and the row would come back for the next of them. So every hand-off that still brings work nobody has
    // judged to the shape behind the new review leads through it too. Where a way passes round that place, the
    // review stands straight before the release point the row is at, where every way arrives.
    let through = ledThrough(c, release, way.stations[before + 1], way.links[before])
    if (!through) {
      before = way.stations.length - 2
      check = -1
      through = ledThrough(c, release, release, way.links[before]) ?? [way.links[before]]
    }
    const a = way.stations[before]
    const b = way.stations[before + 1]
    const old = way.links[before]
    const others = through.slice(1)
    // Changed work goes back to whoever did it: the agent upstream on the way the row is about (an agent that
    // only mends what failed beside the way, a CI fixer, did not do the work), else the upstream agent, else
    // where the work began.
    const began = way.stations.slice(0, before + 1).find((s) => s.role !== 'source')
    const onWay = way.stations.slice(0, before + 1).reverse().find((s) => s.by === 'agent' && takesPart(s))
    const whoDid = onWay ?? upstreamAgent(a, c.g) ?? began ?? null
    const back = whoDid && takesHandOff(c.g, whoDid) ? whoDid : null
    const give = back ? givingUp(c, back) : null
    const reviewer = conceptLabel('reviewer')
    const reviewerAgent = conceptLabel('reviewer-agent')
    // After the check on the way; with hand-offs from several shapes led through it, it is before where they led.
    const where = check >= 0 && others.length === 0 ? `after ${nameOf(a)}` : `before ${nameOf(b)}`
    const forAll = others.length === 0 ? '' : `, for the ${through.length} hand-offs that led there without a review`
    // With no shape before it that does the work again, what a new reviewer sends back ends there, and the shape says so.
    const then =
      back && give
        ? `changed work goes back to ${nameOf(back)}, ${givesUpWords(give, give.taken ? undefined : reviewer)}`
        : `approved work goes on to ${nameOf(b)}, and changed work ends there, as nothing before it does the work again`
    // The connector that led on leads to the new shape instead: as it was, and what it asked for, which it shows.
    const lead = (draft: ArchDocument, was: EdgeItem, from: ID, to: ID): EdgeItem => {
      const into = connect(draft, from, to, 'flow', was.factory?.on ?? '', was.factory ? { ...was.factory, role: 'flow' } : {})
      if (was.label.trim() !== '') into.label = was.label
      into.routing = was.routing
      Object.assign(into.style, was.style)
      // Its data flow too: the weight it had in Basic is the share of this hand-off when none is stored (3.2, c).
      if (was.flow) into.flow = { ...was.flow }
      delete draft.edges[was.id]
      return into
    }
    // The other hand-offs that brought work nobody had judged lead to the new shape too, each as it was.
    const leadOthers = (draft: ArchDocument, to: ID, done: Changed): void => {
      for (const other of others) {
        const more = connectorIn(draft, other.edgeId)
        if (more && shapeIn(draft, more.source.nodeId)) done.edges.push(lead(draft, more, more.source.nodeId, to).id)
      }
    }
    // A reviewer between the two shapes; with `agentFirst` a reviewer agent in front of the person (block B7).
    const review = (id: string, label: string, agentFirst: boolean): Fix =>
      change(c, id, label, sentence(`Added ${agentFirst ? `${reviewerAgent} and ${reviewer}` : reviewer} ${where}${forAll}: ${then}.`), (draft) => {
        const done: Changed = { nodes: [], edges: [] }
        const from = shapeIn(draft, a.nodeId)
        const to = shapeIn(draft, b.nodeId)
        // The connector it replaces is gone: the fix was applied already, or the drawing has changed since.
        const was = connectorIn(draft, old.edgeId)
        if (!from || !to || !was) return done
        const first = addShape(draft, agentFirst ? 'reviewer-agent' : 'reviewer', from.layerId, (size) => placeBetween(draft, from.id, to.id, size))
        const person = agentFirst ? addShape(draft, 'reviewer', from.layerId, (size) => placeBeside(draft, first.id, 'e', size)) : first
        done.nodes.push(first.id)
        if (person !== first) done.nodes.push(person.id)
        done.edges.push(lead(draft, was, from.id, first.id).id)
        leadOthers(draft, first.id, done)
        if (person !== first) done.edges.push(connect(draft, first.id, person.id, 'flow', 'approved').id)
        done.edges.push(connect(draft, person.id, to.id, 'flow', 'approved').id)
        if (back && give && shapeIn(draft, back.nodeId)) {
          done.edges.push(connect(draft, first.id, back.nodeId, 'flow', 'changed').id)
          if (person !== first) done.edges.push(connect(draft, person.id, back.nodeId, 'flow', 'changed').id)
          applyGivingUp(draft, give, done, person.id)
        } else {
          endsThere(first, usualNo(agentFirst ? 'reviewer-agent' : 'reviewer'))
          if (person !== first) endsThere(person, usualNo('reviewer'))
        }
        return done
      })
    fixes.push(review('reviewer', `Add a reviewer ${where}`, false))
    fixes.push(review('reviewerAgent', 'Add a reviewer agent, then a person', true))
    // A risk router between the two shapes: routine work goes on, risky work goes to a new reviewer first.
    const router = conceptLabel('risk-router')
    fixes.push(
      change(c, 'routeByRisk', 'Route by risk', sentence(`Added ${router} and ${reviewer} ${where}${forAll}: routine work goes on to ${nameOf(b)}, and risky work goes to ${reviewer} first${back ? '' : ', where changed work ends'}.`), (draft) => {
        const done: Changed = { nodes: [], edges: [] }
        const from = shapeIn(draft, a.nodeId)
        const to = shapeIn(draft, b.nodeId)
        const was = connectorIn(draft, old.edgeId)
        if (!from || !to || !was) return done
        const split = addShape(draft, 'risk-router', from.layerId, (size) => placeBetween(draft, from.id, to.id, size))
        const person = addShape(draft, 'reviewer', from.layerId, (size) => placeBeside(draft, split.id, 'n', size))
        done.nodes.push(split.id, person.id)
        done.edges.push(lead(draft, was, from.id, split.id).id)
        leadOthers(draft, split.id, done)
        done.edges.push(connect(draft, split.id, to.id, 'flow', 'routine').id)
        done.edges.push(connect(draft, split.id, person.id, 'flow', 'risky').id)
        done.edges.push(connect(draft, person.id, to.id, 'flow', 'approved').id)
        if (back && give && shapeIn(draft, back.nodeId)) {
          done.edges.push(connect(draft, person.id, back.nodeId, 'flow', 'changed').id)
          applyGivingUp(draft, give, done, person.id)
        } else {
          endsThere(person, usualNo('reviewer'))
        }
        return done
      }),
    )
  }
  if (c.seed.intendedAt) fixes.push(...intended(c, 'That is intended', sentence(`Marked as intended: work reaches ${nameOf(release)} without a review.`)))
  return fixes
}

function forSoftOutcome(c: Ctx): Fix[] {
  const shapes = shapesOf(c.seed, c.g)
  const first = shapes[0]
  if (!first) return []
  const outcome = c.seed.outcome ?? 'changed'
  const fixes: Fix[] = []
  // Who did the work: for a shape that waits for every part, the agent upstream of its lanes, never a lane.
  let agent = upstreamAgent(first, c.g)
  if (first.joins) {
    const lanes: Station[] = []
    for (const link of linksInto(c.g, first, 'flow')) {
      const lane = c.g.stations.get(link.from)
      if (lane) lanes.push(lane)
    }
    agent = lanes.map((lane) => upstreamAgent(lane, c.g)).find((found) => found !== null && !lanes.includes(found)) ?? null
  }
  // Also into the way into the diagram or into the shape that stands in, where it stays what it is.
  if (agent && !shapes.includes(agent) && (takesHandOff(c.g, agent) || keepsWayIn(c, agent, shapes, outcome))) fixes.push(sendBack(c, shapes, outcome, agent))
  if (c.seed.intendedAt) {
    fixes.push(...intended(c, 'That is intended', sentence(`Marked as intended: no connector takes ${workThat(outcome)} at ${listNames(shapes.map(nameOf))}.`)))
  }
  return fixes
}

function forStore(c: Ctx): Fix[] {
  const store = shapesOf(c.seed, c.g)[0]
  if (!store) return []
  const fixes: Fix[] = []
  // The agent that writes it, then the nearest ones: five to choose from.
  const agents = inScope(c.g, store.parent ?? '').filter((s) => s.by === 'agent' && takesPart(s) && s !== store)
  const readers: Station[] = []
  for (const link of linksInto(c.g, store)) {
    const writer = c.g.stations.get(link.from)
    if (writer && link.role !== 'link' && agents.includes(writer) && !readers.includes(writer)) readers.push(writer)
  }
  let rest = agents.filter((s) => !readers.includes(s))
  while (readers.length < 5 && rest.length > 0) {
    const next = nearest(c.doc, store, rest)
    if (!next) break
    readers.push(next)
    rest = rest.filter((s) => s !== next)
  }
  if (readers.length > 0) {
    const choices = readers.slice(0, 5).map((agent) =>
      change(c, `read:${agent.nodeId}`, `Let ${nameOf(agent)} read it`, sentence(`${nameOf(agent)} reads ${nameOf(store)} now: a call for context.`), (draft) => {
        if (!shapeIn(draft, agent.nodeId) || !shapeIn(draft, store.nodeId)) return { nodes: [], edges: [] }
        // That agent reads it already: the fix was applied before.
        const reads = Object.values(draft.edges).some((edge) => {
          if (edge.source.nodeId !== agent.nodeId || edge.target.nodeId !== store.nodeId) return false
          const run = runOf(draft, edge)
          return run.role === 'call' && run.carries !== 'memory' && run.carries !== 'trace'
        })
        if (reads) return { nodes: [], edges: [] }
        // What a call into a store carries says whether it reads or writes: this one reads.
        return { nodes: [], edges: [connect(draft, agent.nodeId, store.nodeId, 'call', '', { carries: 'context' }).id] }
      }),
    )
    fixes.push(choices.length > 1 ? menu('read', choices[0].label, choices) : { ...choices[0], id: 'read' })
  }
  if (c.seed.intendedAt) fixes.push(...intended(c, 'That is intended', sentence(`Marked as intended: nothing reads ${nameOf(store)}.`)))
  return fixes
}

/* ------------------------------------------------------------------- the list */

const RECIPES: Readonly<Record<string, (c: Ctx) => Fix[]>> = {
  noSource: forNoSource,
  unreached: forUnreached,
  sourceGoesNowhere: forStartsNothing,
  badEndsHere: forBadEnd,
  outcomeNeverGiven: forOutcomeNeverGiven,
  loopWithoutLimit: forLoop,
  joinWithoutSplit: forJoin,
  callIntoNothing: forCallIntoNothing,
  usesWithoutUnits: forUses,
  innerWithoutEntry: forInner,
  stepCannotHappen: forStep,
  stepWithoutConnector: forStep,
  namesNothing: forGone,
  releaseWithoutReview: forRelease,
  softOutcomeLost: forSoftOutcome,
  storeNeverRead: forStore,
  insideNamesNothing: forWays,
  startsInsideHoldsNothing: forWays,
  wayInNotSaid: forWays,
  leavesAsOnePart: forWays,
}

/**
 * The fixes of a finding, in the order of the table of 8.5: the first is the one Shift+Z applies, and where
 * the finding can be marked as intended (every finding under "Worth fixing" or "Ideas" at a shape or a
 * connector) that is the last, with the id 'intended': "That is intended", "Let it end there" for a bad
 * outcome. `seed` is a finding of `adviseFactory(doc, graph)`, or one made the same way; `graph` is the graph
 * of the whole document. (`fixesFor`, in advice.ts, is the specification's: the fixes for a code at a place.)
 *
 * A code with no recipe has no fix of its own: at a scenario its row opens the scenario, anywhere else the mark
 * is its one fix.
 */
export function fixesOfSeed(seed: FindingSeed, doc: ArchDocument, graph: FactoryGraph): Fix[] {
  const at = seed.at
  const recipe = Object.hasOwn(RECIPES, seed.code) ? RECIPES[seed.code] : undefined
  if (!recipe && 'scenario' in at) return [openScenario(at.scenario)]
  const c: Ctx = { seed, doc, g: graph, diagram: 'scenario' in at ? null : (at.diagram ?? null) }
  const fixes = recipe ? recipe(c) : []
  if (seed.intendedAt && seed.level !== 'error' && !fixes.some((fix) => fix.id === 'intended')) {
    fixes.push(...intended(c, 'That is intended', sentence(intendedSay(c))))
  }
  return fixes
}
