import { CONNECTOR_TEXT_SIZE, connectorTextSize } from '../model/textSize'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import type { CheckAsked } from './asked'
import { checkAnswered, textSizeSaidBy } from './check'
import type { CheckNote, CheckReport, Finding, FindingKind } from './check'
import { checkSteps, routeSteps } from './checkBound'
import type { CopyOperation } from './copiesCheck'
import type { CheckSteps } from './checkBound'
import { IN_ITS_CURES } from './checkShared'
import { findingKey, planCures } from './cures'
import type { ConnectorOperation, Cure, CureOperation, CurePlan, WhyLeft } from './cures'
import { showWhole } from './fields'
import { FIXING_STEPS_AT_MOST } from './fixOperation'
import { labelsOnCards } from './labelOnCard'
import { placedElsewhere } from './labelRoom'
import type { CardOperation, LabelOnCard } from './labelOnCard'
import { beforeTurned, LAY_APART, saidWith } from './layersOver'
import { namesNoOperation } from './loopCures'
import { opened } from './pictureNames'
import { inkOfFinding, inkWritten } from './namesRead'
import type { InkOperation } from './namesRead'
import { placeGiven } from './readingNotes'

/**
 * The check as every door answers it: what `checkAnswered` finds and, where it finds something, how each of it can
 * be cured. The cures are those of the plan that the operation `fix` carries out (./cures.ts), so what is said
 * here is what `fix` would do. Pure: nothing is changed.
 */

/** One way to cure a finding, in words and as what is to be sent. */
export interface FindingCure {
  say: string
  /** True for one that the plan tried and kept, which `fix` sends. False for one that the plan did not come to, and for one that whoever draws decides on: it takes something off the picture, gives a name another colour than was chosen, or turns a setting of the drawing. */
  sure: boolean
  operations: Array<CureOperation | CardOperation | InkOperation | CopyOperation | typeof LAY_APART>
}

export interface CuredFinding extends Finding {
  /** Left out where nothing is known that cures it. */
  cures?: FindingCure[]
  /** Why `fix` leaves it, where it does (`WhyLeft` of ./cures.ts). */
  why?: WhyLeft
}

/** What a check answers. The last three stand only where it found something and was asked for cures. */
export interface CheckAnswer extends CheckReport {
  findings: CuredFinding[]
  /** How many of the findings `fix` cures. */
  fixable?: number
  /** True where the plan came to its bound: there may be more. */
  fixableAtLeast?: true
  /** What cures those, in the order in which it is to be sent: each was tried with those before it. */
  operations?: CureOperation[]
}

/**
 * The most steps of the plan of cures that comes with a check, in the steps of ./checkBound.ts: a check is asked
 * often, and this much of a plan takes about as long as a glance. `fix` goes on where it ends. The labels that go
 * onto a card are read out of what the plan leaves of it, or out of the least that they have.
 */
export const CHECK_CURES_STEPS_AT_MOST = 40_000_000
const CARDS_STEPS_AT_LEAST = CHECK_CURES_STEPS_AT_MOST / 2

/** A plan that its bound ended before it had anything. */
const NO_PLAN: Pick<CurePlan, 'cures' | 'operations' | 'left' | 'ended'> = { cures: [], operations: [], left: [], ended: true }

/** The one setting that cures what comes from layers over one another: the drawing is as it was in 3D, and the flat view is another. */
const LAID_APART: FindingCure = { say: 'The layers lie apart in the flat view, and nothing moves.', sure: false, operations: [LAY_APART] }

/** The check with its cures. `steps` are those of the check alone, as `checkReport` takes them. */
export function checkAnswer(doc: ArchDocument, asked: CheckAsked = {}, steps: CheckSteps = checkSteps()): CheckAnswer {
  const looked = checkAnswered(doc, asked, steps)
  const places = placesForLabels(looked)
  const report = { ...looked, findings: looked.findings.map((finding) => placedSaid(finding, places.get(labelOf(finding)))) }
  const flat = flattenToRoot(doc)
  if (asked.cures === false || report.findings.length === 0 || steps.spent) {
    const findings = report.findings.map((finding) => (finding.kind === 'label' && !places.has(labelOf(finding)) && !beforeTurned(finding) ? placeToTry(flat, finding, steps) : finding))
    return withNotesBeside({ ...report, findings }, places)
  }
  // A plan begins with a check of its own: one that would not end inside the bound is not begun.
  const curing = checkSteps(CHECK_CURES_STEPS_AT_MOST)
  const { cures, operations, left, ended } = steps.taken > CHECK_CURES_STEPS_AT_MOST ? NO_PLAN : planCures(doc, { ...(asked.diagram === undefined ? {} : { diagram: report.checked[0].diagram }), steps: curing })
  const labelOnCard = labelsOnCards(flat, checkSteps(Math.max(curing.left, CARDS_STEPS_AT_LEAST)))
  const cureOf = new Map(cures.flatMap((cure) => cure.gone.map((finding) => [findingKey(finding), cure] as const)))
  const leftOf = new Map(left.map((one) => [findingKey(one.finding), one]))
  const findings = report.findings.map((finding): CuredFinding => {
    const alone = beforeTurned(finding)
    const key = findingKey(alone ?? finding)
    const cure = cureOf.get(key)
    const place = finding.kind === 'label' ? places.get(labelOf(finding)) : undefined
    // What comes from layers over one another is cured by laying them apart first of all, whatever else would do.
    const known: FindingCure[] = [...(alone ? [LAID_APART] : []), ...(cure ? [{ say: cureSaid(cure), sure: true, operations: [cure.operation] }] : place ? [{ say: placeSaid(place.labelAlong), sure: false, operations: [place] }] : [])]
    if (cure) return { ...(alone ? finding : curedSaid(finding, cure.operation)), cures: known }
    // A diagram that the plan did not come to has no reason but the bound.
    const { why, placesTried = why === 'no-way' } = leftOf.get(key) ?? { why: 'bound' as const }
    if (alone || place) return { ...finding, cures: known, why }
    if (finding.kind === 'name-unread') return { ...finding, cures: [inkCure(flat, finding)], why }
    if (finding.kind === 'words-over' && why === 'no-way') return { ...placedByHand(flat, finding, curing), why }
    if (finding.kind !== 'label' || (why !== 'no-way' && why !== 'bound')) return { ...finding, why }
    // No plan tries the places of a label that somebody placed.
    const said = placesTried && edgeOf(flat, finding).labelAlong === undefined ? finding : placeToTry(flat, finding, steps)
    return { ...(why === 'no-way' ? onCard(flat, said, labelOnCard) : said), why }
  })
  const moved = new Set([...places.keys(), ...findings.flatMap((finding) => (finding.kind === 'label' && cureOf.get(findingKey(beforeTurned(finding) ?? finding))?.way === 'label' ? [labelOf(finding)] : []))])
  return { ...withNotesBeside(report, moved), findings, fixable: findings.filter(({ cures: known }) => known?.some(({ sure }) => sure)).length, ...(ended ? { fixableAtLeast: true } : {}), operations }
}

/** The most letters of an operation that a sentence holds: longer ones stand in the answer's fields alone. */
const LETTERS_IN_A_SENTENCE = 400

const ON_CARD = 'keep the words on its card alone'

/** What the operation does that ends the sentence of a finding about labels, and of a connector that no longer loops. */
const ENDS_CLEAR: Partial<Record<FindingKind, string>> = { label: 'its label then stands clear.', 'words-over': 'both labels can then be read.' }
const RUNS_STRAIGHT = 'it straightens the connector, and nothing else comes of it.'

/**
 * A finding about labels with the operation that cures it at the end of its sentence, as it is to be copied; one too
 * long for a sentence stands in the fields alone. So has a connector that loops and whose sentence names none.
 */
function curedSaid(finding: Finding, operation: CureOperation): Finding {
  const then = ENDS_CLEAR[finding.kind] ?? (namesNoOperation(finding) ? RUNS_STRAIGHT : undefined)
  if (then === undefined) return finding
  const written = operationWritten(operation)
  return written.length <= LETTERS_IN_A_SENTENCE ? saidWith(finding, `Send ${written}: ${then}`) : finding
}

/** Where a sentence sends a label of which no place was tried: near the one end of its line, or near the other where it stands there. */
const PLACES_TO_TRY = [0.3, 0.7] as const

/**
 * A finding about a label whose places along its line nobody tried: it gives no cause, and names what looks for a
 * place. That is `fix`, where the check that it begins with ends inside its bound (`steps`: those of this one) and
 * nobody placed the label by hand.
 */
function placeToTry(flat: ArchDocument, finding: Finding, steps: CheckSteps): Finding {
  const edge = edgeOf(flat, finding)
  const inside = finding.diagram === undefined ? {} : { diagram: finding.diagram }
  const place: CureOperation = { op: 'updateConnector', ...inside, connector: edge.id, labelAlong: PLACES_TO_TRY[(edge.labelAlong ?? 0.5) < 0.5 ? 1 : 0] }
  const fix = edge.labelAlong === undefined && steps.taken < FIXING_STEPS_AT_MOST ? `send ${operationWritten({ op: 'fix', ...inside })}, which looks for one, or ` : ''
  const smaller = connectorTextSize(edge, flat.settings) > CONNECTOR_TEXT_SIZE ? ` A smaller text takes less room: ${textSizeSaidBy(edge)}.` : ''
  return saidWith(finding, `No free place along its line was looked for: ${fix}try ${operationWritten(place)} or another number from 0 to 1, then check again.${smaller}`)
}

/** Of a label: its diagram and its connector. */
const labelKey = (diagram: ID | undefined, connector: ID): string => JSON.stringify([diagram ?? null, connector])
const labelOf = ({ diagram, connectors: [id] }: Finding): string => labelKey(diagram, id)

/** The places along their lines that the notes of a check give to labels which a finding says lie on a shape. */
function placesForLabels({ findings, notes = [] }: CheckReport): Map<string, ConnectorOperation> {
  const lying = new Set(findings.filter(({ kind }) => kind === 'label').map(labelOf))
  return new Map(
    notes.flatMap((note): Array<[string, ConnectorOperation]> => {
      const place = placeGiven(note)
      const key = place && labelKey(note.diagram, place.connector)
      return place && key && lying.has(key) ? [[key, { op: 'updateConnector', ...(note.diagram === undefined ? {} : { diagram: note.diagram }), ...place }]] : []
    }),
  )
}

/** A finding about a label with the place that a note gives it. One that laying the layers apart cures keeps that. */
const placedSaid = (finding: Finding, place: ConnectorOperation | undefined): Finding =>
  finding.kind === 'label' && place && !beforeTurned(finding) ? saidWith(finding, `Send ${operationWritten(place)}: ${ENDS_CLEAR.label}`) : finding

/** A check without the notes on labels that its findings already say where to put (`moved`): one label has one word on it. */
function withNotesBeside<Report extends CheckReport>(report: Report, moved: { has(label: string): boolean }): Report {
  const beside = ({ kind, diagram, connectors = [] }: CheckNote, place: { connector: ID } | undefined): boolean => !moved.has(labelKey(diagram, place?.connector ?? (kind === 'label-near' && connectors.length === 1 ? connectors[0] : '')))
  const notes = report.notes?.filter((note) => beside(note, placeGiven(note)))
  if (notes?.length === report.notes?.length) return report
  const { notes: _all, ...rest } = report
  return { ...rest, ...(notes?.length ? { notes } : {}) } as Report
}

/** A finding about two labels on each other that `fix` leaves, with a free place for one that somebody placed: to move that is for whoever placed it. `steps`: what is left of the plan. */
function placedByHand(flat: ArchDocument, finding: Finding, steps: CheckSteps): CuredFinding {
  const view = opened(flat, finding.diagram ?? null)
  if (!view) return finding
  const connectors = Object.keys(view.edges).length
  const place = steps.count(2 * finding.connectors.length * connectors * routeSteps(Object.keys(view.nodes).length, connectors)) ? placedElsewhere(view, finding.connectors) : null
  if (!place) return finding
  const operation: CureOperation = { op: 'updateConnector', ...(finding.diagram === undefined ? {} : { diagram: finding.diagram }), ...place }
  return { ...curedSaid(finding, operation), cures: [{ say: placeSaid(place.labelAlong), sure: false, operations: [operation] }] }
}

/** A finding about a label that nothing cures, with the way that is whoever draws's to take: the words go off the picture and onto the connector's card. */
function onCard(flat: ArchDocument, finding: Finding, labelOnCard: LabelOnCard): CuredFinding {
  const operation = labelOnCard(edgeOf(flat, finding), finding.diagram)
  if (operation === undefined) return finding
  const written = operationWritten(operation)
  return {
    ...finding,
    message: `${finding.message} Or ${ON_CARD}: ${written.length <= LETTERS_IN_A_SENTENCE ? `${written}.` : IN_ITS_CURES}`,
    cures: [{ say: `Or ${ON_CARD}: the picture then shows none.`, sure: false, operations: [operation] }],
  }
}

/** The cure of a name that cannot be read: the colour that the app chooses, in the operation that its sentence says. */
function inkCure(doc: ArchDocument, finding: Finding): FindingCure {
  const operation = inkOfFinding(doc, finding)
  return { say: operation.style.textColor === 'auto' || operation.style.textColor === null ? 'The app chooses the colour of the name.' : `The name is written in ${operation.style.textColor}.`, sure: false, operations: [operation] }
}

/** The connector that a finding is about, in the diagram that it is in. */
const edgeOf = (flat: ArchDocument, { connectors: [id], diagram }: Finding): EdgeItem => (diagram === undefined ? flat : flat.diagrams![diagram]).edges[id]

/** What a cure does, in a few words. */
function cureSaid(cure: Cure): string {
  if (cure.way === 'layer') return 'The empty layer is taken out.'
  const { fromSide, toSide, waypoints = [], labelAlong } = cure.operation
  if (cure.way === 'label') return placeSaid(labelAlong)
  if (cure.way === 'bends' && waypoints.length > 0) return `It bends at ${waypoints.map(({ x, z }) => `${x},${z}`).join(' and ')}.`
  const sides = [...(fromSide === undefined ? [] : [`leaves by ${sideSaid(fromSide)}`]), ...(toSide === undefined ? [] : [`arrives by ${sideSaid(toSide)}`])]
  return `It ${[...sides, ...(cure.bendPointsGone ? ['loses its bend points'] : [])].join(' and ') || 'takes its place along the side by itself'}.`
}

const placeSaid = (labelAlong: number | undefined): string => `Its label stands at ${labelAlong} of the way along it.`

const sideSaid = (side: string): string => (side === 'auto' ? 'the side that the app chooses' : `side ${side}`)

/** The operation `fix`, asked of one diagram (the main one where none is named) or of all. */
export interface FixOperation {
  op: 'fix'
  diagram?: ID
  everywhere?: true
}

/** `fix` as it is to be sent after a check: for every diagram, or for the one that was asked for (`alone`). */
export function fixFor({ checked, notChecked }: Pick<CheckReport, 'checked' | 'notChecked'>, alone: boolean): FixOperation {
  const [{ diagram }] = checked
  if (alone && diagram !== null) return { op: 'fix', diagram }
  return alone || checked.length + notChecked.length === 1 ? { op: 'fix' } : { op: 'fix', everywhere: true }
}

/** An operation in a sentence, as it is to be typed: `{ "op": "fix", "everywhere": true }`, in letters alone. */
export const operationWritten = (operation: FixOperation | FindingCure['operations'][number]): string =>
  'style' in operation ? inkWritten(operation) : `{ ${Object.entries(operation).map(([field, value]) => `"${field}": ${typeof value === 'string' ? showWhole(value) : JSON.stringify(value)}`).join(', ')} }`

/** How many of the things that a check found can be cured, for a line that goes on with what is to be sent or typed. Undefined where nothing is known to be curable. */
export function fixableSaid({ fixable = 0, fixableAtLeast }: Pick<CheckAnswer, 'fixable' | 'fixableAtLeast'>, found: number): string | undefined {
  if (fixable === 0) return undefined
  const how = 'can be fixed with no shape moved'
  if (found === 1) return `The one thing to look at ${how}`
  return `${fixable === found ? `All ${found}` : `${fixableAtLeast ? 'At least ' : ''}${fixable} of the ${found}`} things to look at ${how}`
}
