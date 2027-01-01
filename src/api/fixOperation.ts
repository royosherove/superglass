import { searchSteps } from '../geometry/path'
import { contentOf, newSubDiagram, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { checkReport, summarizeFindings } from './check'
import type { Finding, FindingKind } from './check'
import { checkSteps, CheckStopped, layoutWritten, PICTURE_OF_A_PART, routeSteps, STEPS_OF_A_SEARCH_STEP } from './checkBound'
import type { CheckSteps } from './checkBound'
import { CURED_KINDS, planCures, withoutPictures } from './cures'
import type { Cure, CuredKind, CurePlan, WhyLeft } from './cures'
import { MOST_IDS_SHOWN, showSome, showWhole } from './fields'
import type { Fail, Fields } from './fields'
import { LAY_APART_TYPED } from './layersOver'

/**
 * The operation `fix`: it asks for the plan of cures (./cures.ts) of the drawing as it stands in the batch, and
 * ./ops.ts carries the operations of that plan out. Here is what the operation reads and what it says. It has no
 * judge and no way of its own: what it cures and what it leaves is the plan's to say.
 */

/** What a `fix` was asked: `kinds` absent is all that a plan cures. */
export interface FixAsked {
  everywhere: boolean
  kinds?: CuredKind[]
}

/** The way out for each kind that a plan never cures, after "is not fixed by this operation: ". */
const NEVER_FIXED: Record<Exclude<FindingKind, CuredKind>, string> = {
  overlap: 'a shape would have to move. Use layout with "shapes", or updateShape "position".',
  stacked: 'the two shapes stand on layers that lie over one another in the flat view. Use setSettings "layersApart": true, which moves nothing, or updateShape "position".',
  'empty-zone': 'what a zone holds is yours to say. Put shapes in it with updateShape "in", or take it out with removeShape.',
  'tight-label': 'words or a size would have to change. Use updateShape "label" or "size".',
  'name-covered': 'a shape would have to move. The check says a place for it, or use layout.',
  'crowded-loop': 'a shape would have to move. Use updateShape "position", or take it out with removeLoop.',
  'sankey-crowded': 'the frame of the Sankey or its bars would have to change. Use setSankey.',
  'name-unread': 'a colour is yours to choose. Use updateShape "style": { "textColor": "auto" }: the check says it for each name.',
  'copy-behind': 'the original is another diagram of the workspace. Use updateFromOriginal: the check says it for each copy.',
  'too-large': 'the check stopped before its end, and its sentence says what to do next.',
}

const KINDS_LISTED = CURED_KINDS.map((kind) => `"${kind}"`).join(', ')

const isCured = (kind: unknown): kind is CuredKind => CURED_KINDS.some((cured) => cured === kind)

/** Reads the fields of a `fix` beside "diagram". */
export function readFix(f: Fields, fail: Fail): FixAsked {
  const everywhere = f.boolean('everywhere') === true
  const kinds = f.peek('kinds')
  f.finish()
  if (kinds === undefined) return { everywhere }
  if (!Array.isArray(kinds) || kinds.length === 0) return fail(`"kinds" must be a list of one or more of ${KINDS_LISTED}. Leave it out to fix all of them.`)
  const refused = kinds.find((kind) => !isCured(kind))
  if (refused === undefined) return { everywhere, kinds: kinds.filter(isCured) }
  if (typeof refused === 'string' && Object.hasOwn(NEVER_FIXED, refused)) return fail(`"${refused}" is not fixed by this operation: ${NEVER_FIXED[refused as keyof typeof NEVER_FIXED]}`)
  return fail(`"kinds" takes ${KINDS_LISTED}, not ${showSome([refused])}.`)
}

/**
 * The most steps of every `fix` of one batch together, in the steps of the check (./checkBound.ts), far fewer than
 * one check may take: a server answers nobody while a plan is made, and at this bound that is about two seconds.
 * A drawing with some thirty findings may take more than one batch: the answer says so, with what to send.
 */
export const FIXING_STEPS_AT_MOST = 80_000_000

/**
 * The count that every `fix` of one batch shares. Past it the plan in hand ends with what it has, and the next
 * `fix` is refused.
 */
export const fixingSteps = (): CheckSteps => checkSteps(FIXING_STEPS_AT_MOST)

/** How far the layouts of a batch may take that count: a `fix` that comes behind them finds the last quarter. */
export const LAYOUTS_CURE_UP_TO = (FIXING_STEPS_AT_MOST * 3) / 4

/**
 * The count of a batch as the cures of one of its layouts take from it (./layoutCures.ts). They end at that
 * place, whichever operation took the steps, and what would pass it is refused before it is counted.
 */
export function layoutsPart(steps: CheckSteps): CheckSteps {
  let ended = false
  const count = (more: number): boolean => {
    ended ||= steps.taken + more > LAYOUTS_CURE_UP_TO
    return !ended && steps.count(more)
  }
  return {
    whole: 0,
    get taken() {
      return steps.taken
    },
    get spent() {
      return ended || steps.spent
    },
    get left() {
      return ended ? 0 : Math.min(steps.left, Math.max(0, LAYOUTS_CURE_UP_TO - steps.taken))
    },
    take(more) {
      if (!count(more)) throw new CheckStopped()
    },
    count,
  }
}

/** What one `fix`, and the cures of one layout, count as before their plan is made, whatever the drawing holds. */
export const STEPS_OF_A_FIX = FIXING_STEPS_AT_MOST / 500

/** Said by a `fix` that finds the count of its batch spent. */
export const TOO_MUCH_FIXING = 'this batch asks for more fixing than one batch may do. Send the operations before this one as one batch, and the rest after it.'

/** The findings of other diagrams that a `fix` of the main one alone does not touch. */
interface Elsewhere {
  found: Finding[]
  /** False where the count ended before every diagram was looked through. */
  whole: boolean
}

export interface Fixing {
  plan: CurePlan
  elsewhere?: Elsewhere
}

/**
 * The plan of a `fix` in `diagram` (null: the main one) or everywhere. The plan and the check read copies of their
 * own: a batch changes its drawing in place, and the router remembers what it drew by the connectors themselves.
 */
export function planFix(doc: ArchDocument, { everywhere, kinds }: FixAsked, diagram: ID | null, steps: CheckSteps): Fixing {
  steps.count(STEPS_OF_A_FIX)
  const subs = subDiagramsOf(doc)
  const plan = planCures(doc, { ...(everywhere ? {} : { diagram }), kinds, apart: true, steps })
  if (everywhere || diagram !== null || Object.keys(subs).length === 0) return { plan }
  // The diagrams inside shapes alone: under a main diagram with nothing in it.
  const inside = withoutPictures({ ...doc, ...contentOf(newSubDiagram('')) })
  steps.count(JSON.stringify(inside.diagrams).length)
  const { findings } = checkReport(inside, {}, steps, { notes: false })
  const asked = kinds ?? CURED_KINDS
  return { plan, elsewhere: { found: findings.filter(({ kind }) => asked.some((one) => one === kind)), whole: !steps.spent } }
}

/**
 * How many of the things that the check found stay, or undefined where the count ended before the plan had surely
 * looked at every diagram that was asked for. Nothing is cured before all of them were looked at, and one diagram
 * that was looked at has something, or the plan would not have gone on.
 */
export function staying({ plan: { cures, left, before, ended } }: Fixing, { everywhere }: FixAsked): number | undefined {
  return ended && cures.length === 0 && (everywhere || before === 0) ? undefined : left.length
}

const things = (count: number): string => `${count} ${count === 1 ? 'thing' : 'things'}`
const stays = (count: number): string => `${count} ${count === 1 ? 'stays' : 'stay'}`
const ids = (all: Iterable<ID>): string => showSome([...new Set(all)], (id) => id, MOST_IDS_SHOWN)

/** The operation again, as it is to be typed. */
const again = (where: { diagram: ID | null } | 'everywhere'): string =>
  `{ "op": "fix"${where === 'everywhere' ? ', "everywhere": true' : where.diagram === null ? '' : `, "diagram": ${showWhole(where.diagram)}`} }`

/** What a list of cures did, by the ids of what changed. */
function cured(cures: readonly Cure[]): string[] {
  const connectors = cures.filter((cure) => cure.way !== 'layer')
  const rows: Array<[words: string, changed: ID[]]> = [
    ['Other sides', connectors.filter(({ way }) => way === 'sides').map(({ connector }) => connector)],
    ['New bend points', connectors.filter(({ way, bendPointsGone }) => way === 'bends' && !bendPointsGone).map(({ connector }) => connector)],
    ['Bend points taken off', connectors.filter(({ bendPointsGone }) => bendPointsGone).map(({ connector }) => connector)],
    ['Label moved along its line', connectors.filter(({ way }) => way === 'label').map(({ connector }) => connector)],
    ['Empty layer removed', cures.flatMap((cure) => (cure.way === 'layer' ? [cure.layer] : []))],
  ]
  return rows.flatMap(([words, changed]) => (changed.length === 0 ? [] : [`${words}: ${ids(changed)}.`]))
}

/** Why what stays stays, a line for each reason, each with what to send next. */
function leftSaid({ cures, left, ended, overlapIn }: CurePlan, asked: FixAsked, diagram: ID | null): string[] {
  const of = (reason: WhyLeft): Finding[] => left.flatMap(({ finding, why }) => (why === reason ? [finding] : []))
  const [shape, colour, layers, notAsked, locked, later, bound] = [of('shape'), of('colour'), of('layers'), of('not-asked'), of('locked'), of('later'), of('bound')]
  const [over, noWay] = [true, false].map((labels) => of('no-way').filter(({ kind }) => (kind === 'words-over') === labels))
  const named = (all: readonly Finding[]): string => ids(all.flatMap(({ connectors }) => connectors))
  const lines: string[] = []
  if (over.length > 0) lines.push(`${stays(over.length)}: labels lie on each other (${named(over)}), and no label that nobody placed has a free place along its line. Move a shape, or say a place with updateConnector "labelAlong".`)
  if (noWay.length > 0) lines.push(`${stays(noWay.length)}: no way is clear for ${named(noWay)} while the shapes stand where they stand. Move a shape that is in the way with updateShape "position", then fix again.`)
  if (layers.length > 0) lines.push(`${stays(layers.length)}: ${layers.length === 1 ? 'it comes' : 'they come'} from layers that lie over one another in the flat view. Lay the layers apart with ${LAY_APART_TYPED}, which moves nothing, then fix again.`)
  if (locked.length > 0) lines.push(`${stays(locked.length)}: a connector with an end on a locked layer is not turned (${named(locked)}). Unlock the layer with updateLayer "locked": false, then fix again.`)
  if (later.length > 0) lines.push(`${stays(later.length)}: a connector that is not there in the first phase is not turned (${named(later)}). Turn it with updateConnector "fromSide" / "toSide" or "waypoints".`)
  if (shape.length > 0) lines.push(`${stays(shape.length)}: ${shape.length === 1 ? 'it needs' : 'they need'} a shape moved, or words or an amount changed (${summarizeFindings(shape)}). The check names each.`)
  if (colour.length > 0) lines.push(`${stays(colour.length)}: a colour is yours to choose (${summarizeFindings(colour)}). The check gives the operation for each.`)
  if (notAsked.length > 0) lines.push(`${stays(notAsked.length)} of kinds that were not asked for (${summarizeFindings(notAsked)}): leave "kinds" out to fix those too.`)
  if (ended) {
    const next =
      cures.length === 0 && overlapIn !== undefined
        ? `Some shapes overlap: arrange them with ${layoutWritten(overlapIn)}, then fix again.`
        : asked.everywhere
          ? `Fix one diagram at a time, each in a batch of its own${bound.length > 0 ? `: ${again({ diagram: bound[0].diagram ?? null })}` : ', with "diagram"'}.`
          : cures.length > 0
            ? `Send ${again({ diagram })} once more, in a batch of its own: it goes on from here.`
            : `To see what is wrong, ${PICTURE_OF_A_PART}, and turn a connector with updateConnector "fromSide" / "toSide" or "waypoints".`
    lines.push(`${bound.length > 0 ? `${stays(bound.length)} not tried to the end` : 'Not all of it was looked at'}: the drawing is large or crowded. ${next}`)
  }
  return lines
}

/** What a `fix` says of what it did: one text, and a line for each reason why something stays. */
export function fixSays({ plan, elsewhere }: Fixing, asked: FixAsked, diagram: ID | null): { say: string; left: string[] } {
  const { cures, apart = [], left, before } = plan
  const found = `${things(before)} that the check found`
  const fixed = before - left.length
  const said: string[] = []
  if (staying({ plan }, asked) === undefined) said.push(`Nothing was changed, and how much there is to fix is not known: this fix came to its bound first${before > 0 ? `, with ${things(before)} found` : ''}.`)
  else if (fixed > 0) said.push(`Fixed ${fixed} of ${found}; no shape moved and no word changed.`, ...cured(cures))
  else if (before > 0) said.push(`Nothing was changed: ${left.some(({ why }) => why !== 'shape' && why !== 'layers' && why !== 'no-way') ? `${found} ${before === 1 ? 'stays' : 'stay'}` : before === 1 ? `the one thing that the check found cannot be fixed with no shape moved` : `none of the ${found} can be fixed with no shape moved`}.`)
  else if (apart.length === 0) said.push(`Nothing to fix: the check finds nothing ${asked.everywhere ? 'in any diagram' : diagram === null ? 'in the main diagram' : `in ${diagram}`}.`)
  if (apart.length > 0) said.push(`Label moved away from one that it read as one with: ${ids(apart.map(({ connector }) => connector))}.`)
  if (elsewhere?.found.length) said.push(`${elsewhere.whole ? '' : 'At least '}${elsewhere.found.length} more in ${ids(elsewhere.found.flatMap((finding) => finding.diagram ?? []))}: ${again('everywhere')}.`)
  else if (elsewhere && !elsewhere.whole) said.push('Not every diagram inside a shape was looked at.')
  return { say: said.join(' '), left: leftSaid(plan, asked, diagram) }
}

/** What the layouts of a batch left that a `fix` may cure: how many things, whether there may be more, and the diagram, null for the main one, or all of them. */
export interface LeftToFix {
  count: number
  atLeast: boolean
  diagram: ID | null | 'everywhere'
}

/**
 * What the layouts of a batch left that a `fix` may cure and that still stands (src/api/next.ts says it).
 * `left`: how many in each diagram (null: the main one). Null where none stands, or where a `fix` comes to its bound
 * in each of those diagrams before it has cured anything.
 * `steps`: one count for all of those diagrams. Where it is spent the rest is not looked at, and the count is "at least".
 */
export function leftToFix(doc: ArchDocument, left: ReadonlyMap<ID | null, number>, steps: CheckSteps = fixingSteps()): LeftToFix | null {
  const subs = subDiagramsOf(doc)
  const standing = [...left].flatMap(([diagram, most]) => {
    const content = diagram === null ? doc : subs[diagram]
    const [before, searched] = [steps.taken, searchSteps()]
    const found = content && !steps.spent ? Math.min(most, curedKindsIn(doc, content, steps)) : 0
    const count = content && mayCureOne(content, steps.taken - before, STEPS_OF_A_SEARCH_STEP * (searchSteps() - searched)) ? found : 0
    return count > 0 ? [{ diagram, count }] : []
  })
  if (standing.length === 0) return null
  const count = standing.reduce((sum, one) => sum + one.count, 0)
  return { count, atLeast: steps.spent, diagram: standing.length === 1 ? standing[0].diagram : 'everywhere' }
}

/**
 * Whether a `fix` of one diagram may cure a thing before its bound: it checks the diagram, lays every line of it once
 * more, and checks it again before it keeps its first cure. `aCheck`: the steps that one check of it took, and
 * `searches` those of them that went to finding ways round shapes.
 */
function mayCureOne({ nodes, edges }: DiagramContent, aCheck: number, searches: number): boolean {
  const connectors = Object.keys(edges).length
  return STEPS_OF_A_FIX + 2 * aCheck + searches + connectors * routeSteps(Object.keys(nodes).length, connectors) <= FIXING_STEPS_AT_MOST
}

/** How many things of a kind that `fix` cures the check finds in one diagram. The empty layer, which no layout leaves, is not counted. */
function curedKindsIn(doc: ArchDocument, content: DiagramContent, steps: CheckSteps): number {
  const alone = withoutPictures({ ...doc, ...contentOf(content), diagrams: undefined, openDiagramId: null, trail: [] })
  steps.count(JSON.stringify(contentOf(alone)).length)
  return checkReport(alone, {}, steps, { notes: false }).findings.filter(({ kind }) => isCured(kind) && kind !== 'empty-layer').length
}
