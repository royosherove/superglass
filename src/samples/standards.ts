import { adviseFactory } from '../factory/advice'
import { checkScenario, readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { captionCut, cutWords } from '../factory/story/captionFit'
import { getRoutes } from '../geometry/routing'
import { conceptById } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import { BUILT_IN_SCENARIOS, hasLoad, isTour, resolveEdgeFactory, resolveNodeFactory } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, DiagramContent, FactoryRun, ID, LinkRole, NodeItem, NodeRef, Scenario, ScenarioStep } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { captionCrossings, everyDiagram, explodingProblems, missedBends, obstructedConnectors, overlappingShapes, placedBySankey, plannedRoute, slantedConnectors } from './quality'
import type { DiagramView, PlanRoute } from './quality'

/**
 * The standards the examples are held to, callable on ANY document: an example, a drawing made from a pattern
 * with whatever answers, a reference factory somebody signed.
 *
 * `drawingProblems` asks how it is drawn (the relations `samples.test.ts` asks of every example in every shape
 * theme) and `factoryProblems` how it runs (the relations `factory/factory.test.ts` asks of every example with
 * scenarios of its own); `tellingProblems` asks what is asked of an example that only tells (the ones `ONLY_TELL`
 * names). Each answers sentences, none when the standard is met. What a pure check already
 * says is asked of it (`quality.ts`, the engine, the advice); what stood only in a test's body is written here
 * once. No figure of a run is pinned here: what a load comes to is its example's own business.
 */

/** One standard: a relation that holds of a document or says in sentences where it does not. */
export interface Standard {
  name: string
  problems: (doc: ArchDocument) => string[]
}

/* ------------------------------------------------------------------ how it is drawn */

/** A relation asked of each diagram of the document alone: the main one, and each diagram inside a shape. */
const ofEachDiagram = (problems: (doc: ArchDocument, view: DiagramView) => string[]) => (doc: ArchDocument): string[] =>
  everyDiagram(doc).flatMap((view) => problems(view.doc, view).map((problem) => (view.diagramId ? `In "${view.name}": ${problem}` : problem)))

/** Where the router draws a connector, seen from above. */
const drawnPath: PlanRoute = (doc, edge) => getRoutes(doc).get(edge.id)?.samples
/** The corners of that route, before they are rounded. */
const drawnCorners: PlanRoute = (doc, edge) => getRoutes(doc).get(edge.id)?.points

const offGrid = (value: number, step: number): boolean => Math.abs(value % step) !== 0

/** The same value once its keys are put in one order: two documents that say the same are equal as text. */
function inOneOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOneOrder)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, one]) => one !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, one]) => [key, inOneOrder(one)]),
  )
}

function readableIds(doc: ArchDocument, { diagramId }: DiagramView): string[] {
  // Everything inside a diagram carries that diagram's key: "g_inside_ci" holds "n_inside_ci_lint".
  const scope = diagramId ? `${diagramId.replace(/^g_/, '')}_` : ''
  const unreadable = (id: ID, prefix: string): boolean => !new RegExp(`^${prefix}_${scope}[a-zA-Z0-9_]+$`).test(id)
  const ids: Array<[ID, string]> = [...doc.layers.map((layer): [ID, string] => [layer.id, 'l']), ...Object.keys(doc.nodes).map((id): [ID, string] => [id, 'n']), ...Object.keys(doc.edges).map((id): [ID, string] => [id, 'e']), ...doc.views.map((view): [ID, string] => [view.id, 'v'])]
  const filed = [...Object.entries(doc.nodes), ...Object.entries(doc.edges)].filter(([key, item]) => item.id !== key).map(([key]) => `"${key}" is filed under another id than its own.`)
  return [...ids.filter(([id, prefix]) => unreadable(id, prefix)).map(([id, prefix]) => `The id "${id}" does not read as "${prefix}_${scope}…".`), ...filed]
}

function idsUsedOnce(doc: ArchDocument): string[] {
  const ids = [...Object.keys(subDiagramsOf(doc)), ...everyDiagram(doc).flatMap(({ doc: one }) => [...one.layers.map((layer) => layer.id), ...Object.keys(one.nodes), ...Object.keys(one.edges), ...one.views.map((view) => view.id)])]
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map((id) => `The id "${id}" is used twice.`)
}

/** A boundary drawn as a line may lie across, by a quarter turn; no other shape of an example is turned. */
const turnedAsItMay = (node: NodeItem): boolean => node.rotation === 0 || (node.concept === 'threat-trust-line' && node.rotation === 90)

function onTheGrid(doc: ArchDocument): string[] {
  const out: string[] = []
  const bar = placedBySankey(doc)
  for (const node of Object.values(doc.nodes)) {
    if (!bar(node) && (offGrid(node.position.x, 20) || offGrid(node.position.z, 20))) out.push(`${node.id} is off the grid of 20.`)
    if (!turnedAsItMay(node) || node.lift !== 0) out.push(`${node.id} is turned or lifted.`)
  }
  for (const edge of Object.values(doc.edges)) {
    if ((edge.waypoints ?? []).some((point) => offGrid(point.x, 10) || offGrid(point.z, 10))) out.push(`${edge.id} has a bend off the grid of 10.`)
  }
  return out
}

function centred(doc: ArchDocument): string[] {
  const nodes = Object.values(doc.nodes)
  if (nodes.length === 0) return []
  const span = (low: number[], high: number[]): [number, number] => [Math.min(...low), Math.max(...high)]
  const [minX, maxX] = span(nodes.map((node) => node.position.x - node.size.width / 2), nodes.map((node) => node.position.x + node.size.width / 2))
  const [minZ, maxZ] = span(nodes.map((node) => node.position.z - node.size.depth / 2), nodes.map((node) => node.position.z + node.size.depth / 2))
  // The middle of the drawing is within a tenth of its size of the origin.
  const off = (min: number, max: number): boolean => Math.abs(min + max) / 2 > (max - min) * 0.1
  return [...(off(minX, maxX) ? ['The drawing is not centred from west to east.'] : []), ...(off(minZ, maxZ) ? ['The drawing is not centred from north to south.'] : [])]
}

function named(doc: ArchDocument): string[] {
  return Object.values(doc.nodes).flatMap((node) => (node.label.trim().length === 0 ? [`${node.id} has no name.`] : node.label.split('\n').length > 2 ? [`${node.id} has a name of more than two lines.`] : []))
}

function sidesSaid(doc: ArchDocument): string[] {
  return Object.values(doc.edges).flatMap((edge) => (plannedRoute(doc, edge) === null ? [`${edge.id} does not say which side it leaves and arrives by.`] : []))
}

function clearOfShapes(doc: ArchDocument): string[] {
  const through = (how: string, routeOf?: PlanRoute): string[] => obstructedConnectors(doc, routeOf).map((one) => `${one.edge} runs through ${one.through}, ${how}.`)
  const undrawn = getRoutes(doc).size === Object.keys(doc.edges).length ? [] : ['The router does not draw every connector.']
  return [...through('as planned'), ...undrawn, ...through('as the router draws it', drawnPath)]
}

function clearOfNames(doc: ArchDocument): string[] {
  const through = (how: string, routeOf?: PlanRoute): string[] => captionCrossings(doc, routeOf).map((one) => `${one.edge} runs through the name under ${one.caption}, ${how}.`)
  return [...through('as planned'), ...through('as the router draws it', drawnPath)]
}

function opensAsSaved(doc: ArchDocument): string[] {
  const parsed = parseDocument(serializeDocument(doc))
  if (parsed.repairs > 0 || parsed.warnings.length > 0) return [`A saved copy needs ${parsed.repairs} ${parsed.repairs === 1 ? 'repair' : 'repairs'} to open: ${parsed.warnings.join(' ')}`]
  return JSON.stringify(inOneOrder(parsed.doc)) === JSON.stringify(inOneOrder(doc)) ? [] : ['A saved copy does not open as the drawing it was saved from.']
}

/** How a drawing is drawn, a relation at a time: the ones `samples.test.ts` holds every example to. */
export const DRAWING_STANDARDS: readonly Standard[] = [
  { name: 'its diagrams inside can be opened', problems: explodingProblems },
  { name: 'its ids are readable', problems: ofEachDiagram(readableIds) },
  { name: 'every id is used once', problems: idsUsedOnce },
  { name: 'its shapes and bends are on the grid', problems: ofEachDiagram(onTheGrid) },
  { name: 'it is centred within a tenth of its size', problems: ofEachDiagram(centred) },
  { name: 'no shapes overlap on a layer', problems: ofEachDiagram((doc) => overlappingShapes(doc, { sameLayerOnly: true }).map((pair) => `${pair.a} and ${pair.b} overlap on one layer.`)) },
  { name: 'no shapes overlap across layers', problems: ofEachDiagram((doc) => overlappingShapes(doc).map((pair) => `${pair.a} and ${pair.b} overlap when the layers are laid flat.`)) },
  { name: 'every shape is named', problems: ofEachDiagram(named) },
  { name: 'every connector says both its sides', problems: ofEachDiagram(sidesSaid) },
  { name: 'every bend is written', problems: ofEachDiagram((doc) => slantedConnectors(doc).map((id) => `${id} slants: a bend is missing or misplaced.`)) },
  { name: 'connectors are clear of shapes', problems: ofEachDiagram(clearOfShapes) },
  { name: 'the router goes through every bend', problems: ofEachDiagram((doc) => missedBends(doc, drawnCorners).map((miss) => `${miss.edge} is drawn ${Math.round(miss.by)} units off its bend at ${miss.bend.x}, ${miss.bend.z}.`)) },
  { name: 'connectors are clear of names', problems: ofEachDiagram(clearOfNames) },
  { name: 'it opens from a saved copy with no repair', problems: opensAsSaved },
]

/** What is wrong with how a document is drawn, in sentences; none when it meets the examples' standard. */
export function drawingProblems(doc: ArchDocument): string[] {
  return DRAWING_STANDARDS.flatMap((standard) => standard.problems(doc))
}

/* ------------------------------------------------------------------ how it runs */

const toFix = (level: string): boolean => level === 'error' || level === 'warning'
const of = (scenario: Scenario): string => `"${scenario.name}"`
const ownScenarios = (doc: ArchDocument): readonly Scenario[] => doc.factory?.scenarios ?? []

/** A relation asked of each scenario of the document's own. */
const ofEachScenario = (problems: (doc: ArchDocument, graph: FactoryGraph, scenario: Scenario) => string[]) => (doc: ArchDocument): string[] => {
  const graph = readFactory(doc)
  return ownScenarios(doc).flatMap((scenario) => problems(doc, graph, scenario).map((problem) => `${of(scenario)}: ${problem}`))
}

/** The connectors along which something travels in a run: work, or a request and its answer. */
const TRAVELLED: readonly LinkRole[] = ['flow', 'call']

/** A part in a run: one written on the shape, or one that the model reads for it. */
const hasPartInRun = (content: DiagramContent, node: NodeItem): boolean => (node.factory?.role ?? 'none') !== 'none' || resolveNodeFactory(content, node).role !== 'none'

/**
 * A zone that only frames shapes, one of the two shapes that need no concept of the catalogue: it is a zone and
 * no concept, a shape of its layer stands wholly in it, it takes no part in a run, and nothing travels along a
 * connector that ends at it.
 */
export function onlyFrames(content: DiagramContent, node: NodeItem): boolean {
  if (node.kind !== 'zone' || node.concept !== undefined) return false
  if (hasPartInRun(content, node)) return false
  const travelled = Object.values(content.edges).some((edge) => (edge.source.nodeId === node.id || edge.target.nodeId === node.id) && TRAVELLED.includes(resolveEdgeFactory(content, edge).role))
  if (travelled) return false
  const frame = footprintBounds(node)
  return Object.values(content.nodes).some((other) => {
    const held = footprintBounds(other)
    return other !== node && other.layerId === node.layerId && held.minX >= frame.minX && held.maxX <= frame.maxX && held.minZ >= frame.minZ && held.maxZ <= frame.maxZ
  })
}

/**
 * A note that only says words, the other shape that needs no concept of the catalogue: it is a note and no
 * concept, it takes no part in a run, and no connector begins or ends at it.
 */
export function onlySays(content: DiagramContent, node: NodeItem): boolean {
  if (node.kind !== 'note' || node.concept !== undefined) return false
  if (hasPartInRun(content, node)) return false
  return !Object.values(content.edges).some((edge) => edge.source.nodeId === node.id || edge.target.nodeId === node.id)
}

/** The drawing and each diagram inside a shape. */
const withDiagramsInside = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {})]

function everyShapeAConcept(doc: ArchDocument): string[] {
  return withDiagramsInside(doc).flatMap((content) =>
    Object.values(content.nodes).flatMap((node) => (conceptById(node.concept) || onlyFrames(content, node) || onlySays(content, node) ? [] : [`${node.id} is no concept of the catalogue.`])),
  )
}

function nothingToFix(doc: ArchDocument): string[] {
  const graph = readFactory(doc)
  return [...graph.problems.filter((problem) => toFix(problem.level)).map((problem) => `${problem.level}, ${problem.code}: ${problem.say}`), ...adviseFactory(doc, graph).filter((row) => toFix(row.level)).map((row) => `${row.level}, ${row.code}: ${row.say}`)]
}

/** What went wrong with a lead: one piece of work, done, with nothing gone wrong, and the only one there is. */
function leadProblems(lead: FactoryRun, graph: FactoryGraph): string[] {
  const { started, done, failed, dropped, open } = lead.totals
  const marks = lead.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say)
  const alone = readRun(lead, graph).cases().length === 1 && readRun(lead, graph).cases()[0].lead
  const finished = lead.stopped === 'finished' && started === 1 && done === 1 && failed === 0 && dropped === 0 && open === 0
  return [...(finished ? [] : [`its lead does not finish (${lead.stopped}: ${started} started, ${done} done, ${failed} failed, ${dropped} dropped, ${open} open).`]), ...marks, ...(alone ? [] : ['its lead is not the one piece of work of its run.'])]
}

/** What went wrong with a load: it stops when the work is done or the time is up, with work done and nothing gone wrong. */
function loadProblems(load: FactoryRun): string[] {
  const stopped = load.stopped === 'finished' || load.stopped === 'timeUp'
  const worked = load.totals.started > 1 && load.totals.done > 0
  return [...(stopped ? [] : [`its load stopped as ${load.stopped}.`]), ...(worked ? [] : [`its load came to nothing (${load.totals.started} started, ${load.totals.done} done).`]), ...load.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say)]
}

/**
 * The answers of a told run that are shown too early (4.6, T3): a move back along a connector that carries an
 * earlier step than a move made before it by the same call or by a call made under it.
 */
function earlyAnswers(result: FactoryRun, steps: readonly ScenarioStep[]): string[] {
  const place = new Map(steps.map((step, index) => [step.id, index]))
  const parentOf = new Map(result.items.map((item) => [item.id, item.parent]))
  const under = (item: number, ancestor: number): boolean => {
    for (let one: number | null = item; one !== null; one = parentOf.get(one) ?? null) if (one === ancestor) return true
    return false
  }
  const told = result.spans.filter((span) => span.kind === 'move' && span.step !== undefined && place.has(span.step))
  return told.flatMap((answer) => {
    if (!answer.back) return []
    const latest = Math.max(...told.filter((move) => move.id < answer.id && under(move.item, answer.item)).map((move) => place.get(move.step as string) as number))
    return latest > (place.get(answer.step as string) as number) ? [`the answer along ${answer.at} comes back in ${answer.step}, before the steps that moved its call on.`] : []
  })
}

/** Whether the lead travels every hop of every step, in the order they are told, with no answer early. */
function toldInOrder(_doc: ArchDocument, graph: FactoryGraph, scenario: Scenario): string[] {
  const told = scenario.steps.filter((step) => step.hops.length > 0)
  if (isTour(scenario) || told.length === 0) return []
  const lead = simulate(graph, scenario, { part: 'lead' })
  const moves = lead.spans.filter((span) => span.kind === 'move' && span.step !== undefined)
  const firstMove = new Map<string, number>()
  for (const span of moves) if (!firstMove.has(span.step as string)) firstMove.set(span.step as string, span.start)
  const out: string[] = []
  let before = -1
  for (const step of told) {
    const where = `step ${scenario.steps.indexOf(step) + 1}`
    const when = firstMove.get(step.id)
    if (when === undefined) {
      out.push(`${where} does not happen.`)
      continue
    }
    if (when < before) out.push(`${where} happens before the step told before it.`)
    before = when
    for (const hop of step.hops) if (!moves.some((span) => span.step === step.id && span.at === hop.edge)) out.push(`${where} does not travel ${hop.edge}.`)
  }
  // The moves are in the record in the order of the steps: no stop shows what happens after the next one.
  const place = new Map(scenario.steps.map((step, index) => [step.id, index]))
  let latest = -1
  for (const move of [...moves].sort((a, b) => a.start - b.start || a.id - b.id)) {
    const index = place.get(move.step as string) as number
    if (index < latest) out.push(`${move.at} is told in ${move.step}, after a later step was seen.`)
    latest = Math.max(latest, index)
  }
  return [...out, ...earlyAnswers(lead, scenario.steps)]
}

function builtInPlays(doc: ArchDocument): string[] {
  const graph = readFactory(doc)
  return BUILT_IN_SCENARIOS.flatMap((builtIn) => {
    const said = [...checkScenario(graph, builtIn).map((problem) => problem.say), ...leadProblems(simulate(graph, builtIn, { part: 'lead' }), graph), ...(hasLoad(builtIn) ? loadProblems(simulate(graph, builtIn, { part: 'load' })) : [])]
    return said.map((problem) => `The built-in ${of(builtIn)}: ${problem}`)
  })
}

/** How a drawing runs, a relation at a time: the ones `factory/factory.test.ts` holds every example with scenarios to. */
export const FACTORY_STANDARDS: readonly Standard[] = [
  { name: 'every shape is a concept of the catalogue, a zone that only frames shapes or a note that only says words', problems: everyShapeAConcept },
  { name: 'there is nothing to fix', problems: nothingToFix },
  { name: 'each scenario can happen', problems: ofEachScenario((_doc, graph, scenario) => checkScenario(graph, scenario).map((problem) => `${problem.level}, ${problem.code}: ${problem.say}`)) },
  { name: 'there is nothing to fix with each scenario in hand', problems: ofEachScenario((doc, graph, scenario) => adviseFactory(doc, graph, scenario).filter((row) => toFix(row.level)).map((row) => `${row.level}, ${row.code}: ${row.say}`)) },
  { name: 'each lead finishes', problems: ofEachScenario((_doc, graph, scenario) => (isTour(scenario) ? [] : leadProblems(simulate(graph, scenario, { part: 'lead' }), graph))) },
  { name: 'each lead travels every told hop in order', problems: ofEachScenario(toldInOrder) },
  { name: 'each load ends with nothing gone wrong', problems: ofEachScenario((_doc, graph, scenario) => (isTour(scenario) || !hasLoad(scenario) ? [] : loadProblems(simulate(graph, scenario, { part: 'load' })))) },
  { name: 'the built-in scenario plays', problems: builtInPlays },
]

/** What is wrong with how a document runs as a factory, in sentences; none when it meets the examples' standard. */
export function factoryProblems(doc: ArchDocument): string[] {
  return FACTORY_STANDARDS.flatMap((standard) => standard.problems(doc))
}

/* ------------------------------------------------------------------ how it only tells */

/**
 * The examples that only tell, by their ids: a story of captions alone, over shapes that stay out of a run. An
 * example is of this kind only by its id here. It is then asked `tellingProblems`, and no figure of a run.
 */
export const ONLY_TELL: readonly string[] = ['six-threats-and-responses']

/** The one relation of a factory that is not asked of a drawing that only tells: nothing travels on it. */
export const NOT_ASKED_OF_A_TOUR = 'the built-in scenario plays'

/** The most steps of a story that only tells. */
const MOST_STEPS = 8

function onlyTours(doc: ArchDocument): string[] {
  const own = ownScenarios(doc)
  return own.length === 0 ? ['It has no scenario of its own.'] : own.filter((scenario) => !isTour(scenario)).map((scenario) => `${of(scenario)} is no tour.`)
}

const holdsShape = (doc: ArchDocument, at: NodeRef | undefined): boolean => at !== undefined && (at.diagram === undefined ? doc : doc.diagrams?.[at.diagram])?.nodes[at.node] !== undefined

function standsAtShapes(doc: ArchDocument, _graph: FactoryGraph, scenario: Scenario): string[] {
  return scenario.steps.flatMap((step, index) => [...(holdsShape(doc, step.at) ? [] : [`step ${index + 1} stands at no shape of the drawing.`]), ...(step.hops.length > 0 ? [`step ${index + 1} has a hop.`] : [])])
}

function noShapeTakesPart(doc: ArchDocument): string[] {
  return withDiagramsInside(doc).flatMap((content) => Object.values(content.nodes).flatMap((node) => (hasPartInRun(content, node) ? [`${node.id} takes part in a run.`] : [])))
}

function shownWhole(_doc: ArchDocument, _graph: FactoryGraph, scenario: Scenario): string[] {
  const opening = captionCut(scenario.about)
  return [...(opening ? [`its opening sentence will be cut after "…${opening.ends}".`] : []), ...scenario.steps.flatMap((step, index) => cutWords(index + 1, step))]
}

function builtInStartsNothing(doc: ArchDocument): string[] {
  const graph = readFactory(doc)
  return BUILT_IN_SCENARIOS.flatMap((builtIn) => {
    const { started } = simulate(graph, builtIn, { part: 'lead' }).totals
    return started === 0 ? [] : [`The built-in ${of(builtIn)} starts work: ${started} started.`]
  })
}

/** What a drawing that only tells is, a relation at a time: the ones of its own, asked of each example that `ONLY_TELL` names. */
export const TELLING_STANDARDS: readonly Standard[] = [
  { name: 'it has a scenario of its own, and each is a tour', problems: onlyTours },
  { name: 'every step stands at a shape of the drawing and has no hop', problems: ofEachScenario(standsAtShapes) },
  { name: 'no scenario lists a start', problems: ofEachScenario((_doc, _graph, scenario) => (scenario.starts.length > 0 ? ['it lists a start.'] : [])) },
  { name: 'no shape takes part in a run', problems: noShapeTakesPart },
  { name: 'each scenario has eight steps at the most', problems: ofEachScenario((_doc, _graph, scenario) => (scenario.steps.length > MOST_STEPS ? [`it has ${scenario.steps.length} steps.`] : [])) },
  { name: 'no caption, no title and no opening sentence is cut', problems: ofEachScenario(shownWhole) },
  { name: 'each built-in scenario starts no work', problems: builtInStartsNothing },
]

/** Everything asked of a drawing that only tells: the relations of its own, and those of a factory but the one that needs work to travel. */
const ASKED_OF_A_TOUR: readonly Standard[] = [...TELLING_STANDARDS, ...FACTORY_STANDARDS.filter((standard) => standard.name !== NOT_ASKED_OF_A_TOUR)]

/** What is wrong with a document as a drawing that only tells, in sentences; none when it meets the standard of its kind. */
export function tellingProblems(doc: ArchDocument): string[] {
  return ASKED_OF_A_TOUR.flatMap((standard) => standard.problems(doc))
}
