import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import type { CheckAsked } from './asked'
import { checkAnswered } from './check'
import type { CheckReport, Finding } from './check'
import { checkSteps } from './checkBound'
import type { CopyOperation } from './copiesCheck'
import type { CheckSteps } from './checkBound'
import { findingKey, planCures } from './cures'
import type { Cure, CureOperation, CurePlan, WhyLeft } from './cures'
import { showWhole } from './fields'
import { labelsOnCards } from './labelOnCard'
import type { CardOperation, LabelOnCard } from './labelOnCard'
import { beforeTurned, LAY_APART, saidWith } from './layersOver'
import { inkOfFinding, inkWritten } from './namesRead'
import type { InkOperation } from './namesRead'

/**
 * The check as every door answers it: what `checkAnswered` finds and, where it finds something, how each of it can
 * be cured. The cures are those of the plan that the operation `fix` carries out (./cures.ts), so what is said
 * here is what `fix` would do. Pure: nothing is changed.
 */

/** One way to cure a finding, in words and as what is to be sent. */
export interface FindingCure {
  say: string
  /** True for one that the plan tried and kept, which `fix` sends. False for one that whoever draws decides on: it takes something off the picture, gives a name another colour than was chosen, or turns a setting of the drawing. */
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
  const report = checkAnswered(doc, asked, steps)
  if (asked.cures === false || report.findings.length === 0 || steps.spent) return report
  // A plan begins with a check of its own: one that would not end inside the bound is not begun.
  const curing = checkSteps(CHECK_CURES_STEPS_AT_MOST)
  const { cures, operations, left, ended } = steps.taken > CHECK_CURES_STEPS_AT_MOST ? NO_PLAN : planCures(doc, { ...(asked.diagram === undefined ? {} : { diagram: report.checked[0].diagram }), steps: curing })
  const flat = flattenToRoot(doc)
  const labelOnCard = labelsOnCards(flat, checkSteps(Math.max(curing.left, CARDS_STEPS_AT_LEAST)))
  const cureOf = new Map(cures.flatMap((cure) => cure.gone.map((finding) => [findingKey(finding), cure] as const)))
  const whyOf = new Map(left.map(({ finding, why }) => [findingKey(finding), why]))
  const findings = report.findings.map((finding): CuredFinding => {
    const alone = beforeTurned(finding)
    const key = findingKey(alone ?? finding)
    const cure = cureOf.get(key)
    // What comes from layers over one another is cured by laying them apart first of all, whatever else would do.
    const known: FindingCure[] = [...(alone ? [LAID_APART] : []), ...(cure ? [{ say: cureSaid(cure), sure: true, operations: [cure.operation] }] : [])]
    if (cure) return { ...(finding.kind === 'label' && !alone ? labelSaid(finding, cure) : finding), cures: known }
    // A diagram that the plan did not come to has no reason but the bound.
    const why = whyOf.get(key) ?? 'bound'
    if (alone) return { ...finding, cures: known, why }
    if (finding.kind === 'name-unread') return { ...finding, cures: [inkCure(flat, finding)], why }
    return finding.kind === 'label' && why === 'no-way' ? { ...onCard(flat, finding, labelOnCard), why } : { ...finding, why }
  })
  return { ...report, findings, fixable: findings.filter(({ cures: known }) => known?.some(({ sure }) => sure)).length, ...(ended ? { fixableAtLeast: true } : {}), operations }
}

/** The most letters of an operation that a sentence holds: longer ones stand in the answer's fields alone. */
const LETTERS_IN_A_SENTENCE = 400

const ON_CARD = 'keep the words on its card alone'

/** A finding about a label with the operation that cures it at the end of its sentence, as it is to be copied; one too long for a sentence stands in the fields alone. */
function labelSaid(finding: Finding, cure: Cure): Finding {
  const written = operationWritten(cure.operation)
  return written.length <= LETTERS_IN_A_SENTENCE ? saidWith(finding, `Send ${written}: its label then stands clear.`) : finding
}

/** A finding about a label that nothing cures, with the way that is whoever draws's to take: the words go off the picture and onto the connector's card. */
function onCard(flat: ArchDocument, finding: Finding, labelOnCard: LabelOnCard): CuredFinding {
  const operation = labelOnCard(edgeOf(flat, finding), finding.diagram)
  if (operation === undefined) return finding
  const written = operationWritten(operation)
  return {
    ...finding,
    message: `${finding.message} Or ${ON_CARD}: ${written.length <= LETTERS_IN_A_SENTENCE ? `${written}.` : 'the operation is in its "cures", in the JSON answer.'}`,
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
  if (cure.way === 'label') return `Its label stands at ${labelAlong} of the way along it.`
  if (cure.way === 'bends' && waypoints.length > 0) return `It bends at ${waypoints.map(({ x, z }) => `${x},${z}`).join(' and ')}.`
  const sides = [...(fromSide === undefined ? [] : [`leaves by ${sideSaid(fromSide)}`]), ...(toSide === undefined ? [] : [`arrives by ${sideSaid(toSide)}`])]
  return `It ${[...sides, ...(cure.bendPointsGone ? ['loses its bend points'] : [])].join(' and ') || 'takes its place along the side by itself'}.`
}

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
