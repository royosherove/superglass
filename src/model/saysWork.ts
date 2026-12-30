import { isCopiedShapeId } from '../packs/id'
import { conceptById } from './defaults'
import type { ConceptGroup, ConceptSpec } from './defaults'
import { carriesNoData, everyContent, factoryOf, hasLoad, leadStart, runsFrom } from './factory'
import { LINKED_DIAGRAM_CONCEPT } from './linkedDiagram'
import type { ArchDocument, EdgeItem, NodeItem } from './types'

/**
 * WHETHER A DRAWING SAYS HOW WORK RUNS: worked out from what the drawing holds, in every diagram of the
 * document, and stored nowhere. A drawing of a system (boxes, a maker's services, arrows) says nothing of work;
 * a drawing says it once somebody set a number or an outcome of a run, gave it a kind of work, a kept run or a
 * scenario that sends work, or drew a shape that only a factory has.
 */

/**
 * What a shape of the catalogue says by standing in a drawing, for every family there is, so that a new family
 * must choose: 'counts' (a shape that only a drawing of running work has: an agent, a workflow, a step of a
 * flow), 'never' (it stands in a drawing of a system as well: a person, a model, a store, a tool, a schedule, an
 * alarm, a pipeline or a test that a file of a pipeline is drawn with).
 */
const BY_FAMILY: Readonly<Record<ConceptGroup, 'counts' | 'never'>> = {
  Agents: 'counts',
  'Agent processes': 'counts',
  People: 'never',
  Channels: 'never',
  Triggers: 'never',
  Workflows: 'counts',
  Harnesses: 'counts',
  Models: 'never',
  Decisions: 'never',
  Context: 'never',
  Extensions: 'never',
  Tools: 'never',
  'Work and code': 'never',
  'CI/CD': 'never',
  Tests: 'never',
  Environments: 'never',
  'Access and safety': 'never',
  Flow: 'counts',
  Architecture: 'never',
}

/**
 * The one shape that never counts though its family does: the link to another drawing is no step of work, and
 * what the other drawing holds is asked of that drawing.
 */
const isLinkToDrawing = (concept: ConceptSpec): boolean => concept.id === LINKED_DIAGRAM_CONCEPT

/** Each thing by which a drawing says how work runs, in the order they are answered. */
const CLAUSES = ['shape', 'connector', 'kind', 'keptRun', 'scenario', 'family'] as const

/**
 * One thing by which a drawing says how work runs: a `shape` or a `connector` stores a property of a run, the
 * drawing has a `kind` of work of its own, a `keptRun` or a `scenario` of its own that sends work, or a shape is
 * of a `family` that counts.
 */
export type SaysWorkBy = (typeof CLAUSES)[number]

/** True for a stored value that holds something: a map or a list with no entry holds nothing. */
function holdsSomething(value: unknown): boolean {
  return value !== undefined && !(typeof value === 'object' && value !== null && Object.keys(value).length === 0)
}

/** True where the shape stores a property of a run: its facts say nothing of a run, and neither does its role alone, which a drawing of a system stores as well. */
function shapeStoresRun(node: NodeItem): boolean {
  return Object.entries(node.factory ?? {}).some(([key, value]) => key !== 'facts' && key !== 'role' && holdsSomething(value))
}

/** True where the connector stores a property of a run: a role along which nothing travels says nothing of one. */
function connectorStoresRun(edge: EdgeItem): boolean {
  return Object.entries(edge.factory ?? {}).some(([key, value]) => holdsSomething(value) && !(key === 'role' && carriesNoData(edge.factory?.role ?? 'flow')))
}

/**
 * True for a shape of the catalogue's own make whose family counts, the link to another drawing apart. A maker's shape (a service of AWS, a shape
 * whose file says which shape it runs like) never counts: it takes the family of the shape it runs like, and
 * stands in a drawing of a system.
 */
function familyCounts(concept: ConceptSpec | undefined): boolean {
  return concept !== undefined && concept.aws === undefined && concept.like === undefined && !isLinkToDrawing(concept) && BY_FAMILY[concept.group] === 'counts'
}

interface Walked {
  by: readonly SaysWorkBy[]
  /** The shapes of copied packs that the drawing names, each with what it was when the drawing was walked: such a pack is laid, and laid anew, while a drawing stands. */
  copied: ReadonlyArray<readonly [id: string, concept: ConceptSpec | undefined]>
}

/** Reads every shape and connector of every diagram of the document once. */
function walk(doc: ArchDocument): Walked {
  const holds = new Set<SaysWorkBy>()
  const copied = new Map<string, ConceptSpec | undefined>()
  for (const content of everyContent(doc)) {
    for (const node of Object.values(content.nodes)) {
      if (shapeStoresRun(node)) holds.add('shape')
      const { concept: id } = runsFrom(node)
      const concept = conceptById(id)
      if (id !== undefined && isCopiedShapeId(id)) copied.set(id, concept)
      if (familyCounts(concept)) holds.add('family')
    }
    if (Object.values(content.edges).some(connectorStoresRun)) holds.add('connector')
  }
  const { kinds, kept, scenarios } = factoryOf(doc)
  if (kinds.length > 0) holds.add('kind')
  if (kept.length > 0) holds.add('keptRun')
  if (scenarios.some((scenario) => leadStart(scenario) !== null || hasLoad(scenario))) holds.add('scenario')
  return { by: CLAUSES.filter((clause) => holds.has(clause)), copied: [...copied] }
}

type Lists = Pick<ArchDocument, 'edges' | 'factory' | 'diagrams' | 'trail'>

interface Kept extends Lists, Walked {
  /** The diagram that was open: the walk reads it from the stage and leaves its entry among the diagrams alone. */
  open: string | null
  /** True where every list was frozen when it was walked: such a walk answers every asker. */
  frozen: boolean
}

/** The last walk of a drawing, by its list of shapes, with the other lists it was walked with. */
const walks = new WeakMap<ArchDocument['nodes'], Kept>()

/** True while the answer of a walk still holds for the document: the lists are the ones that were walked, the same diagram is open, and every copied shape is what it was. */
function stillHolds(walked: Kept, doc: ArchDocument): boolean {
  return (
    walked.edges === doc.edges &&
    walked.factory === doc.factory &&
    walked.diagrams === doc.diagrams &&
    walked.trail === doc.trail &&
    walked.open === (doc.openDiagramId ?? null) &&
    walked.copied.every(([id, concept]) => conceptById(id) === concept)
  )
}

/**
 * Everything by which the drawing says how work runs, in one fixed order; empty for a drawing that says nothing
 * of work. The drawing is walked once for as long as its lists of shapes and connectors, its factory part, its
 * diagrams and the diagrams underneath the open one are the same objects and the same diagram is open, as in the
 * store, which freezes every drawing. A drawing that can still be written in place is walked at every question,
 * unless its asker says that it never is (`neverWrittenInPlace`: a list that changes is another object): that
 * asker is answered from its own walk of before, and no other asker is.
 */
export function saysWorkBy(doc: ArchDocument, neverWrittenInPlace = false): readonly SaysWorkBy[] {
  const last = walks.get(doc.nodes)
  if (last && (last.frozen || neverWrittenInPlace) && stillHolds(last, doc)) return last.by
  const walked = walk(doc)
  const { edges, factory, diagrams, trail } = doc
  const frozen = [doc.nodes, edges, factory, diagrams, trail].every((list) => Object.isFrozen(list))
  if (frozen || neverWrittenInPlace) walks.set(doc.nodes, { edges, factory, diagrams, trail, open: doc.openDiagramId ?? null, frozen, ...walked })
  return walked.by
}

/** True when the drawing says how work runs. */
export function saysWork(doc: ArchDocument, neverWrittenInPlace = false): boolean {
  return saysWorkBy(doc, neverWrittenInPlace).length > 0
}
