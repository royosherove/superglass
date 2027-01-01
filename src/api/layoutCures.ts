import { contentOf, newSubDiagram, subDiagramsOf } from '../model/diagrams'
import { readSankeys } from '../model/sankey'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { summarizeFindings } from './check'
import type { Finding, FindingKind } from './check'
import { routeSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { CURED_KINDS, planCures } from './cures'
import type { CureOperation, CurePlan, WhyLeft } from './cures'
import { layoutsPart, STEPS_OF_A_FIX } from './fixOperation'
import { labelsApart } from './labelRoom'
import { opened } from './pictureNames'

/**
 * The cures at the end of a layout: what the check finds about the connectors of the shapes that were arranged is
 * cured as the operation `fix` cures it, by the same plan (./cures.ts) and out of the same count of the batch. No
 * shape moves. A connector with bend points of its own stays: its shapes did not move, or the layout had taken
 * them off. Where nothing is found about a connector of those shapes no plan is made. Two labels that read as one,
 * which is no finding, are slid apart at the end.
 */

type Left = CurePlan['left']

export interface CuresOfLayout {
  /** To be carried out in this order. */
  operations: CureOperation[]
  /** The connectors that were given other sides, and those that were given bend points. */
  sided: ID[]
  bent: ID[]
  /** The connectors whose words went to another place along the line. */
  labelsMoved: ID[]
  /** Everything that the check finds afterwards, and why it stands. */
  left: Left
  /** How many of those a `fix` in a batch of its own may cure. */
  fixable: number
}

/** True where the check of the arrangement stopped at its bound: the layout says that apart (`loopsLeft` in ./check.ts), and it is nothing that the arrangement leaves. */
const isTheBound = ({ kind }: Finding): boolean => kind === 'too-large'

/** The kinds of a finding about connectors. An empty layer is no matter of an arrangement. */
const OF_CONNECTORS = CURED_KINDS.filter((kind) => kind !== 'empty-layer')

/** What a plan finds beside what a layout counts: no place of a shape or of a connector cures it. */
const NOT_COUNTED: ReadonlySet<FindingKind> = new Set(['crowded-loop', 'sankey-crowded', 'empty-layer', 'name-unread', 'copy-behind'])

const isOfConnectors = ({ kind }: Finding): boolean => OF_CONNECTORS.some((one) => one === kind)

/** The document with one diagram of it alone, where it stands: a plan copies every diagram that it is handed. */
function aloneIn(doc: ArchDocument, diagram: ID | null): ArchDocument {
  if (diagram === null) return { ...doc, diagrams: undefined }
  return { ...doc, ...contentOf(newSubDiagram('')), diagrams: { [diagram]: subDiagramsOf(doc)[diagram] } }
}

/**
 * The cures for one diagram of `doc` as a layout leaves it. `found`: all that the check finds in it. `arranged`: the
 * shapes that the layout arranged. `steps`: the count that the batch has for `fix`. A drawing that the check did
 * not look through to the end gets no cure.
 */
export function curesOfLayout(doc: ArchDocument, diagram: ID | null, found: readonly Finding[], arranged: ReadonlySet<ID>, steps: CheckSteps): CuresOfLayout {
  const { edges } = diagram === null ? doc : subDiagramsOf(doc)[diagram]
  const connectors = new Set(
    Object.values(edges).flatMap(({ id, source, target, waypoints = [] }) => (waypoints.length === 0 && (arranged.has(source.nodeId) || arranged.has(target.nodeId)) ? [id] : [])),
  )
  const mayGo = (finding: Finding): boolean => isOfConnectors(finding) && finding.connectors.some((id) => connectors.has(id))
  // A `fix` would come to its bound there too, so none of it is said to be fixable.
  if (found.some(isTheBound)) return { ...standing(found.filter((finding) => !isTheBound(finding)), (finding) => (mayGo(finding) ? 'bound' : 'not-asked')), fixable: 0 }
  const part = layoutsPart(steps)
  if (!found.some(mayGo)) {
    const said = Object.values(edges).filter(({ label }) => label?.trim())
    const nothing = standing(found, () => 'not-asked')
    return said.length > 1 && said.some(({ id }) => connectors.has(id)) ? withLabelsApart(nothing, doc, diagram, connectors, part) : nothing
  }
  const plan = part.count(STEPS_OF_A_FIX) ? planCures(aloneIn(doc, diagram), { diagram, kinds: OF_CONNECTORS, connectors, apart: true, steps: part }) : null
  // The count ended before the plan had looked at the diagram once.
  if (!plan || (plan.ended && plan.before === 0)) return standing(found, (finding) => (mayGo(finding) ? 'bound' : 'not-asked'))
  const turned = (way: 'sides' | 'bends' | 'label'): ID[] => [...new Set(plan.cures.flatMap((cure) => (cure.way === way ? [cure.connector] : [])))]
  const left = plan.left.filter(({ finding }) => !NOT_COUNTED.has(finding.kind))
  const { operations, apart = [] } = plan
  return { operations: [...operations, ...apart], sided: turned('sides'), bent: turned('bends'), labelsMoved: [...turned('label'), ...apart.map(({ connector }) => connector)], left, fixable: fixableOf(left) }
}

/** A layout with nothing to cure, and the labels of its connectors apart where two of them read as one. */
function withLabelsApart(cures: CuresOfLayout, doc: ArchDocument, diagram: ID | null, connectors: ReadonlySet<ID>, steps: CheckSteps): CuresOfLayout {
  const view = opened(doc, diagram)
  if (!view) return cures
  const aLine = routeSteps(Object.keys(view.nodes).length, Object.keys(view.edges).length)
  const { isBand } = readSankeys(view)
  const places = labelsApart(view, (edge) => connectors.has(edge.id) && !isBand(edge), aLine, steps)
  return { ...cures, operations: places.map((place): CureOperation => ({ op: 'updateConnector', ...(diagram === null ? {} : { diagram }), ...place })), labelsMoved: places.map(({ connector }) => connector) }
}

/** A layout with no cure: everything stands, a finding about connectors for the reason that `why` gives. */
function standing(found: readonly Finding[], why: (finding: Finding) => WhyLeft): CuresOfLayout {
  const left: Left = found.map((finding) => ({ finding, why: isOfConnectors(finding) ? why(finding) : 'shape' }))
  return { operations: [], sided: [], bent: [], labelsMoved: [], left, fixable: fixableOf(left) }
}

const fixableOf = (left: Left): number => left.filter(({ finding, why }) => isOfConnectors(finding) && (why === 'bound' || why === 'not-asked')).length

/** What each reason says of one thing and of several, behind "1 thing that" and behind a count alone. */
const REASONS: Record<Exclude<WhyLeft, 'shape' | 'no-way' | 'colour'> | 'move' | 'words' | 'own', [one: string, many: string]> = {
  move: ['needs a shape moved', 'need a shape moved'],
  words: ['needs words or a size changed', 'need words or a size changed'],
  own: ['needs what its line says', 'need what their lines say'],
  layers: ['comes from layers that lie over one another in the flat view', 'come from layers that lie over one another in the flat view'],
  locked: ['has an end on a locked layer', 'have an end on a locked layer'],
  later: ['is not there in the first phase', 'are not there in the first phase'],
  'not-asked': ['is of a connector that this layout left as it was', 'are of connectors that this layout left as they were'],
  bound: ['was not tried to the end', 'were not tried to the end'],
}

function reasonOf({ finding: { kind }, why }: Left[number]): keyof typeof REASONS {
  // Two labels on each other stay where somebody placed them, or where a shape leaves them no room: the sentence says what to send.
  if (why === 'no-way') return kind === 'words-over' ? 'own' : 'move'
  if (why === 'colour') return 'own'
  if (why !== 'shape') return why
  if (kind === 'tight-label') return 'words'
  return kind === 'empty-zone' ? 'own' : 'move'
}

/**
 * How many findings there are about connectors that an arrangement of the shapes `arranged` leaves as they are: counted in what the
 * check found before it, this is what `layoutLeavesSays` is handed as `before`.
 */
export function leftAsTheyWere(found: readonly Finding[], edges: DiagramContent['edges'], arranged: ReadonlySet<ID>): number {
  const goes = (id: ID): boolean => !!edges[id] && (arranged.has(edges[id].source.nodeId) || arranged.has(edges[id].target.nodeId))
  return found.filter((finding) => isOfConnectors(finding) && !NOT_COUNTED.has(finding.kind) && !finding.connectors.some(goes)).length
}

/**
 * What a layout leaves, in one line above the findings: how many things, of which kinds, and what they need. `before`: how
 * many there were about the connectors that it left as they were, where that was counted (`leftAsTheyWere`).
 */
export function layoutLeavesSays(left: Left, before?: number): string {
  const counts = new Map<keyof typeof REASONS, number>()
  for (const one of left) counts.set(reasonOf(one), (counts.get(reasonOf(one)) ?? 0) + 1)
  const things = `the arrangement leaves ${left.length} ${left.length === 1 ? 'thing' : 'things'}`
  const kinds = `(${summarizeFindings(left.map(({ finding }) => finding))})`
  const were = before !== undefined && counts.has('not-asked') ? ` (${before === 0 ? 'none' : before} before)` : ''
  const reasons = [...counts].map(([reason, count]) => ({ count, words: `${REASONS[reason][count === 1 ? 0 : 1]}${reason === 'not-asked' ? were : ''}` }))
  if (reasons.length === 1 && !were) return `${things} that ${reasons[0].words} ${kinds}:`
  return `${things} ${kinds}: ${reasons.map(({ count, words }) => `${count} ${words}`).join(', ')}.`
}
