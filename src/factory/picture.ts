import { notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument, EdgeRef, NodeFactory } from '../model/types'
import type { BuildCode, Finding } from './advice/types'
import type { ProblemCode } from './engine/types'

/**
 * WHAT RESTS while a drawing is marked as not meant to run as a factory (`factory.picture`, an architecture
 * drawing; src/model/notMeantToRun.ts says which drawing that is): the findings about RUNNING the drawing
 * are not said and no load is worked out unasked, at every door alike. Play and every other door of a run start a run as
 * on every drawing. What a story cannot do is still said (a marked drawing has stories), and so is what is broken
 * in the drawing itself.
 *
 * In a sentence anyone reads the mark is "marked as not meant to run as a factory", never the field's name
 * alone: "picture" is also what a screenshot takes.
 */

/**
 * What becomes of a finding of the DRAWING while the mark stands, for every code there is, so that a new code
 * must choose: 'rests' (it is about running the drawing), 'stays' (it is about a story, or about something
 * broken in the drawing), 'restsWhereThere' (an end of a connector that names a shape inside: it rests where
 * that shape is there and only takes no part, and stays where the shape is not there).
 */
const WHILE_MARKED: Readonly<Record<ProblemCode | BuildCode, 'rests' | 'stays' | 'restsWhereThere'>> = {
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
 * True for a finding that rests while the mark stands. One about a scenario never does. A code this table does
 * not know is an idea of an added rulebook, which is about running the drawing: it rests.
 */
function rests(doc: ArchDocument, finding: Pick<Finding, 'code' | 'at'>): boolean {
  if ('scenario' in finding.at) return false
  const marked = (WHILE_MARKED as Readonly<Record<string, 'rests' | 'stays' | 'restsWhereThere'>>)[finding.code] ?? 'rests'
  if (marked === 'restsWhereThere') return 'edge' in finding.at && namesShapesThere(doc, finding.at)
  return marked === 'rests'
}

/** The findings that are said and the ones that rest: every one is said of a drawing that is not marked. */
export function whileMarked<F extends Pick<Finding, 'code' | 'at'>>(doc: ArchDocument, findings: readonly F[]): { said: F[]; resting: F[] } {
  if (!notMeantToRun(doc)) return { said: [...findings], resting: [] }
  return { said: findings.filter((finding) => !rests(doc, finding)), resting: findings.filter((finding) => rests(doc, finding)) }
}

/** Of the findings given, the ones about running the drawing: by the table alone, whatever the drawing says of work. */
export function aboutRunning<F extends Pick<Finding, 'code' | 'at'>>(doc: ArchDocument, findings: readonly F[]): F[] {
  return findings.filter((finding) => rests(doc, finding))
}

/**
 * Whether a run has no place on the stage. A run has a place on every drawing, marked or not, in every view: the
 * answer is no. Whoever asks still passes the drawing and the view, which decide nothing.
 */
export function runHasNoPlace(_doc: Pick<ArchDocument, 'factory'>, _viewWaitsForPlay: boolean): boolean {
  return false
}

/**
 * THE ONE ANSWER to "would this press of Play start no run": no, on every drawing. Play, the step keys, work sent
 * by hand and the address that plays start a run whether the drawing is marked or not. Whoever asks still passes
 * the drawing, the stage and the view, which decide nothing.
 */
export function playStartsNoRun(_doc: Pick<ArchDocument, 'factory'>, _runOnStage: boolean, _viewWaitsForPlay: boolean): boolean {
  return false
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
 * is not marked; on a marked one only a shape that stores a number of that line (`setOnShape`: somebody set it).
 * The usual numbers of a kind of shape say how a factory would run, which a marked drawing does not claim. The
 * text of the factory asks the same of each part, and of the drawing's office hours.
 */
export function saysNumbersUnderName(doc: ArchDocument, setOnShape: boolean): boolean {
  return setOnShape || !notMeantToRun(doc)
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
  return notMeantToRun(doc) && (Object.keys(doc.nodes).length > 0 || Object.values(doc.diagrams ?? {}).some((inner) => Object.keys(inner.nodes).length > 0))
}

/** One line for a text that is not the factory's own (the outline, the check, the business case): what holds, what changes it, and the operation. */
export const QUIET_LINE = `${QUIET_MEANS} ${ADDS_ONE}`

/** What the factory's text opens with for such a drawing: how many findings are not listed, what is still said, and what changes it. */
export function quietOpening(resting: number): string {
  const count = resting === 0 ? '' : `${resting === 1 ? '1 finding about running it is not listed' : `${resting} findings about running it are not listed`}, and `
  return `${NOTHING_SAYS_WORK}: ${count}no load is worked out unasked; what a story cannot do is still said, and check_diagram still checks how it is drawn. ${SAYS_IT_ONCE}. ${ADDS_ONE}`
}

/**
 * What an agent is told of a playback in the tab that would make the first run of such a drawing, where the
 * view in hand shows none as it opens: nothing is played, and where its stories play.
 */
export const PLAYS_NO_RUN_WHILE_QUIET = `${NOTHING_SAYS_WORK}, so nothing is played or stepped in Build or Phases: its stories play in the Story view. ${SAYS_IT_ONCE}.`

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
  if (!notMeantToRun(doc) || asked === 'lead') return null
  return asked === 'load' ? { part: 'load', says: LOAD_ON_USUAL_NUMBERS } : { part: 'lead', says: LEAD_ALONE }
}
