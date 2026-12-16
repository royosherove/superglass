import { notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument, EdgeRef, NodeFactory } from '../model/types'
import type { BuildCode, Finding } from './advice/types'
import type { ProblemCode } from './engine/types'

/**
 * WHAT RESTS while a drawing is marked as not meant to run as a factory (`factory.picture`, an architecture
 * drawing; src/model/notMeantToRun.ts has the mark's reader and writer): the findings about RUNNING the drawing
 * are not said and no load is worked out, at every door alike, and Play starts no run where none is on the stage.
 * What a story cannot do is still said (a marked drawing has stories), and so is what is broken in the drawing
 * itself.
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

/**
 * True where a run has no place on the stage: the drawing is marked and the view in hand waits for the first press
 * of Play before it shows one (Build, Phases). No run is asked: a run that stands there leaves the stage.
 */
export function runHasNoPlace(doc: Pick<ArchDocument, 'factory'>, viewWaitsForPlay: boolean): boolean {
  return notMeantToRun(doc) && viewWaitsForPlay
}

/**
 * THE ONE ANSWER to "would this press of Play start the first run of a picture": true where a run has no place on
 * the stage and none is on it. There Play starts no run. A run that a view put on the stage as it opened plays as
 * on every other drawing.
 */
export function playStartsNoRun(doc: Pick<ArchDocument, 'factory'>, runOnStage: boolean, viewWaitsForPlay: boolean): boolean {
  return runHasNoPlace(doc, viewWaitsForPlay) && !runOnStage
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
export function saysNumbersUnderName(doc: Pick<ArchDocument, 'factory'>, setOnShape: boolean): boolean {
  return setOnShape || !notMeantToRun(doc)
}

/** The operation that takes the mark off, as an agent sends it. */
const TAKE_OFF = '{ "op": "setFactory", "picture": false }'

/** The clause every door says of a marked drawing, so that whoever comes later learns of the mark. */
const MARKED = 'This drawing is marked as not meant to run as a factory'

/** The mark and what it means, for a page a person reads (the design document): the operation is an agent's to send, not theirs. */
export const MARKED_MEANS = `${MARKED}: nothing is worked out about running it.`

/** One line for a text that is not the factory's own (the outline, the check): the mark, what it means, and how an agent takes it off. */
export const MARKED_LINE = `${MARKED_MEANS} To run it as a factory: ${TAKE_OFF}.`

/** What the factory's text opens with for a marked drawing: what rests (how many findings), what is still said, and how the mark is taken off. */
export function markedOpening(resting: number): string {
  const count = resting === 1 ? '1 finding rests' : `${resting} findings rest`
  return `${MARKED}: nothing is worked out about running it (${count}); what a story cannot do is still said, and check_diagram still checks how it is drawn. To run it as a factory: ${TAKE_OFF}.`
}

/**
 * What an agent is told of a playback in the tab that would make the first run of a marked drawing, where the
 * view in hand shows none as it opens: nothing is played, where its stories play, and how the mark is taken off.
 */
export const PLAYS_NO_RUN_WHILE_MARKED = `${MARKED}, so nothing is played or stepped in Build or Phases: its stories play in the Story view, and ${TAKE_OFF} runs it as a factory.`

/** How the part that is still told is asked for, and how the mark is taken off: what a door that works nothing out ends with. */
const ASK_THE_LEAD = `For the scenario's first piece of work alone: "part": "lead". To run it as a factory: ${TAKE_OFF}.`

/**
 * The one line a run is answered with where no part was asked of a marked drawing: no run is worked out, so no
 * time and no cost is said. The lead is still told to whoever asks for it by name.
 */
export const NO_RUN_WHILE_MARKED = `${MARKED}, so no run is worked out and no time or cost is said. ${ASK_THE_LEAD}`

/**
 * What follows that line where the request also asked to keep the run, or what work waits for at a moment:
 * one sentence that says it was not done and why, with no word of the request. Nothing where neither was asked.
 */
export function notDoneWhileMarked(keep: boolean, at: boolean): string {
  const why = 'no run was worked out.'
  if (keep && at) return `Nothing was kept and no moment is told: ${why}`
  if (keep) return `Nothing was kept: ${why}`
  return at ? `No moment is told: ${why}` : ''
}

/**
 * THE ONE ANSWER to "which part of a scenario is worked out" for a drawing that may be marked, for every door
 * that asks one. Null: the drawing is not marked, or the lead was asked: the door goes on as it always did.
 * `refused`: a load was asked of a marked drawing, with the mark, how to take it off and the part that is told.
 * `lead`: nothing was asked, so the lead is taken, and the line says why.
 */
export function partWhileMarked(doc: ArchDocument, asked: 'lead' | 'load' | null | undefined): { refused: string } | { lead: string } | null {
  if (!notMeantToRun(doc) || asked === 'lead') return null
  if (asked === 'load') return { refused: `${MARKED}, so no load is worked out for it. ${ASK_THE_LEAD}` }
  return { lead: `${MARKED}: this is the scenario's lead alone, no load is worked out. To run it as a factory: ${TAKE_OFF}.` }
}
