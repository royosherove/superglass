import { saysNoWork } from '../model/saysNoWork'
import type { ArchDocument, EdgeRef, NodeFactory } from '../model/types'
import type { BuildCode, Finding } from './advice/types'
import type { ProblemCode } from './engine/types'

/**
 * WHAT RESTS WHILE NOTHING IN A DRAWING SAYS HOW WORK RUNS (src/model/saysWork.ts answers which drawing that is,
 * from what it holds): the findings about RUNNING the drawing are not listed unasked, a shape says no usual
 * numbers under its name, and no load is worked out unasked, at every door alike. Play and every other door of a
 * run start a run as on every drawing. What a story cannot do is still said, and so is what is broken in the
 * drawing itself.
 *
 * Here: the table of which findings rest, whether a shape says the line of its numbers under its name, which
 * part of a scenario is worked out, and the sentences that answer for such a drawing.
 */

/**
 * What becomes of a finding of the DRAWING while nothing in it says how work runs, for every code there is, so
 * that a new code must choose: 'rests' (it is about running the drawing), 'stays' (it is about a story, or about
 * something broken in the drawing), 'restsWhereThere' (an end of a connector that names a shape inside: it rests
 * where that shape is there and only takes no part, and stays where the shape is not there).
 */
const WHILE_QUIET: Readonly<Record<ProblemCode | BuildCode, 'rests' | 'stays' | 'restsWhereThere'>> = {
  noSource: 'rests',
  unreached: 'rests',
  badEndsHere: 'rests',
  outcomeNeverGiven: 'rests',
  loopWithoutLimit: 'rests',
  joinWithoutSplit: 'rests',
  callIntoNothing: 'rests',
  usesWithoutUnits: 'rests',
  innerWithoutEntry: 'rests',
  sourceGoesNowhere: 'rests',
  stepCannotHappen: 'stays',
  stepWithoutConnector: 'stays',
  namesNothing: 'stays',
  insideNamesNothing: 'restsWhereThere',
  tooMuchInside: 'stays',
  releaseWithoutReview: 'rests',
  softOutcomeLost: 'rests',
  storeNeverRead: 'rests',
  startsInsideHoldsNothing: 'rests',
  wayInNotSaid: 'rests',
  leavesAsOnePart: 'rests',
}

/** True when every shape inside that the connector's ends name is there, in the diagram its end's shape opens. */
function namesShapesThere(doc: ArchDocument, at: EdgeRef): boolean {
  const content = at.diagram ? doc.diagrams?.[at.diagram] : doc
  const edge = content?.edges[at.edge]
  if (!content || !edge) return false
  return [edge.source, edge.target].every((end) => {
    if (end.inside === undefined) return true
    const opens = content.nodes[end.nodeId]?.explodesTo
    return opens !== undefined && doc.diagrams?.[opens]?.nodes[end.inside] !== undefined
  })
}

/**
 * True for a finding that rests while nothing in the drawing says how work runs. One about a scenario never
 * does. A code this table does not know is an idea of an added rulebook, which is about running the drawing: it
 * rests.
 */
function rests(doc: ArchDocument, finding: Pick<Finding, 'code' | 'at'>): boolean {
  if ('scenario' in finding.at) return false
  const becomes = (WHILE_QUIET as Readonly<Record<string, 'rests' | 'stays' | 'restsWhereThere'>>)[finding.code] ?? 'rests'
  if (becomes === 'restsWhereThere') return 'edge' in finding.at && namesShapesThere(doc, finding.at)
  return becomes === 'rests'
}

/** The findings that are said and the ones that rest: every one is said of a drawing that says how work runs. */
export function whileQuiet<F extends Pick<Finding, 'code' | 'at'>>(doc: ArchDocument, findings: readonly F[]): { said: F[]; resting: F[] } {
  if (!saysNoWork(doc)) return { said: [...findings], resting: [] }
  return { said: findings.filter((finding) => !rests(doc, finding)), resting: findings.filter((finding) => rests(doc, finding)) }
}

/** Of the findings given, the ones about running the drawing: by the table alone, whatever the drawing says of work. */
export function aboutRunning<F extends Pick<Finding, 'code' | 'at'>>(doc: ArchDocument, findings: readonly F[]): F[] {
  return findings.filter((finding) => rests(doc, finding))
}

/**
 * True where the shape itself stores a number that the line of its numbers prints (`fields`): the person's own.
 * Every other number of the line is the usual one for what the shape is.
 */
export function setsNumberOfLine(stored: Partial<NodeFactory> | undefined, fields: ReadonlyArray<keyof NodeFactory>): boolean {
  return stored !== undefined && fields.some((field) => stored[field] !== undefined)
}

/**
 * THE ONE ANSWER to "does this shape say the line of its numbers under its name": every shape of a drawing that
 * says how work runs; where nothing says it, only a shape that stores a number of that line (`setOnShape`:
 * somebody set it). The usual numbers of a kind of shape say how a factory would run, which such a drawing does
 * not claim. The text of the factory asks the same of each part, and of the drawing's office hours.
 */
export function saysNumbersUnderName(doc: ArchDocument, setOnShape: boolean): boolean {
  return setOnShape || !saysNoWork(doc)
}

/** What every sentence of such a drawing begins with: said of the drawing, with no word of a kind of drawing. */
const NOTHING_SAYS_WORK = 'Nothing in this drawing says how work runs'

/** What makes a drawing say it, for whoever draws. */
const SAYS_IT_ONCE = 'It says how work runs once it holds a shape that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape'

/** One operation by which an agent makes it say so. */
const ADDS_ONE = 'One operation that does it: { "op": "addShape", "concept": "agent" }.'

/** What holds for such a drawing and what changes it, for a page a person reads (the design document): the operation is an agent's to send, not theirs. */
export const QUIET_MEANS = `${NOTHING_SAYS_WORK}: the findings about running it are not listed, and no load is worked out unasked. ${SAYS_IT_ONCE}.`

/**
 * True where that sentence has something to say: nothing in the drawing says how work runs, and a shape stands in
 * it. A drawing with no shape is told by its emptiness alone.
 */
export function quietWithShapes(doc: ArchDocument): boolean {
  return saysNoWork(doc) && (Object.keys(doc.nodes).length > 0 || Object.values(doc.diagrams ?? {}).some((inner) => Object.keys(inner.nodes).length > 0))
}

/** One line for a text that is not the factory's own (the outline, the check, the business case): what holds, what changes it, and the operation. */
export const QUIET_LINE = `${QUIET_MEANS} ${ADDS_ONE}`

/** What the check of the command line says of such a drawing: one sentence with the command that says the rest (`factory`, as it is typed). */
export const notReadAsFactory = (factory: string): string => `Not read as a factory: nothing in it says how work runs (${factory}).`

/** How the opening of the factory's text names the check: by its tool, as whoever asks by MCP or over HTTP calls it. */
const checksDrawing = (check: string): string => `and ${check} still checks how it is drawn.`
const CHECKED_BY_TOOL = checksDrawing('check_diagram')

/** What the factory's text opens with for such a drawing: how many findings are not listed, what is still said, and what changes it. */
export function quietOpening(resting: number): string {
  const count = resting === 0 ? '' : `${resting === 1 ? '1 finding about running it is not listed' : `${resting} findings about running it are not listed`}, and `
  return `${NOTHING_SAYS_WORK}: ${count}no load is worked out unasked; what a story cannot do is still said, ${CHECKED_BY_TOOL} ${SAYS_IT_ONCE}. ${ADDS_ONE}`
}

/**
 * The factory's text as the command line prints it: its opening names the command that checks the drawing
 * (`check`, as it is typed). A text that opens otherwise is as it was: what stands further down is the drawing's.
 */
export function factoryTextTyped(text: string, check: string): string {
  return text.startsWith(NOTHING_SAYS_WORK) ? text.replace(CHECKED_BY_TOOL, () => checksDrawing(check)) : text
}

/** The sentence that heads a run where no part was asked: the lead was taken, and how a load is asked. */
const LEAD_ALONE = `${NOTHING_SAYS_WORK}, so this is the scenario's first piece of work alone: a load is worked out only where "part": "load" asks for it.`

/** The sentence that heads a load that was asked by name: what its figures rest on. */
const LOAD_ON_USUAL_NUMBERS = `${NOTHING_SAYS_WORK}: this load rests on the usual numbers of each kind of shape, which nobody set.`

/** What both doors that refuse a load end with: a run that is asked for the load works it out. */
const A_RUN_WORKS_IT_OUT = 'or ask a run for "part": "load", which works it out.'

/**
 * What the tab's action answers where it is asked for a load: an action sets no part there, since a load is a
 * view's to ask for as it opens, and the sentence names the views that do.
 */
export const NO_LOAD_BY_ACTION = `${NOTHING_SAYS_WORK}, so an action sets no "part": "load" on its stage: leave "part" out (the views Simulate and Bottleneck work the load out as they open), ${A_RUN_WORKS_IT_OUT}`

/** What a picture of a run answers where it is asked for a load: its page shows the lead of such a drawing, whatever is asked. */
export const NO_LOAD_IN_PICTURE = `${NOTHING_SAYS_WORK}, so a picture of it shows no load: leave "part" out for the scenario's first piece of work, ${A_RUN_WORKS_IT_OUT}`

/**
 * THE ONE ANSWER to "which part of a scenario is worked out, and what is said before it" for a drawing in which
 * nothing says how work runs, for every door that asks one. Null: the drawing says how work runs, or the lead was
 * asked: the door goes on as it always did. Else the part and the one sentence that heads the answer: with
 * nothing asked the lead, since no load is worked out unasked; a load asked by name is worked out.
 */
export function partWhileMarked(doc: ArchDocument, asked: 'lead' | 'load' | null | undefined): { part: 'lead' | 'load'; says: string } | null {
  if (!saysNoWork(doc) || asked === 'lead') return null
  return asked === 'load' ? { part: 'load', says: LOAD_ON_USUAL_NUMBERS } : { part: 'lead', says: LEAD_ALONE }
}
