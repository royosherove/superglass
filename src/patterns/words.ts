import { show } from '../api/fields'
import { formatShare, formatSpan } from '../factory/words'
import { resolveNodeFactory } from '../model/factory'
import type { ArchDocument, NodeItem } from '../model/types'
import type { Asking } from './answers'
import type { Answer, Answers, Made, Part, Pattern, Question, Reference } from './types'

/**
 * Every sentence of the patterns: what a made drawing tells in its story, and what the page and each door say
 * of a pattern, of its answers and of a refusal. One file, so that the gallery, the command line, the API and
 * the MCP tools say one thing; none of them formats a sentence of its own.
 */

/* ------------------------------------------------------------------ the story a made drawing tells */

/** A step of the story: the short name for lists, and the caption a person reads out. */
interface Told {
  title: string
  say: string
}

export const TOLD = {
  ticket: { title: 'A ticket comes in', say: 'A ticket is written. It is the work this factory is for.' },
  agentTakesIt: { title: 'An agent takes it', say: 'A coding agent takes the ticket and writes the change.' },
  pullRequest: { title: 'A pull request', say: 'The change becomes a pull request.' },
  checks: { title: 'Checks', say: 'The pipeline builds it and runs every check.' },
  personReviews: { title: 'A person reviews', say: 'Green. A person reads the change.' },
  agentReviews: { title: 'An agent reviews', say: 'Green. A reviewer agent reads the change.' },
  byRisk: { title: 'By risk', say: 'The agent approves it, and a router classes the change by risk.' },
  risky: { title: 'A person reads it', say: 'This one is risky, so a person reads it too.' },
  gate: { title: 'The release gate', say: 'Approved. It waits at the gate until a person lets it into production.' },
  deploy: { title: 'Deploy', say: 'The deploy pipeline takes it through the environments.' },
  production: { title: 'In production', say: 'It is live in production.' },
} as const satisfies Record<string, Told>

/** The one scenario of a made drawing. */
export const THE_WEEK = {
  name: 'A ticket goes to production',
  about: 'One ticket from the board to production. Its load is this ticket and a working week of tickets after it on the same line: watch it in Simulate.',
  lead: 'Fix the login timeout',
} as const

/** The story a made mailbox tells. */
export const MAIL_TOLD = {
  mail: { title: 'A mail arrives', say: 'A mail arrives in the mailbox. It is the work this factory is for.' },
  signal: { title: 'A signal', say: 'The listener turns the mail into a signal that the line can act on.' },
  filter: { title: 'The filter', say: 'A rule in code reads it. No agent runs for the mail that it drops.' },
  draft: { title: 'An agent drafts a reply', say: 'The filter keeps this one, and an email agent drafts a reply.' },
  batch: { title: 'Kept, and gathered', say: 'The filter keeps this one. It waits in the batch for twenty mails, or for the hour.' },
  draftOfBatch: { title: 'One run for the batch', say: 'An email agent takes the batch as one run and drafts the replies.' },
  approval: { title: 'A person approves', say: 'The account owner reads the draft, and approves it or changes it.' },
} as const satisfies Record<string, Told>

/** The one scenario of a made mailbox. */
export const THE_DAY = {
  name: 'A mail gets its reply',
  about: 'One mail from the mailbox to its reply. Its load is this mail and a working day of mail after it on the same line: watch it in Simulate.',
  lead: 'A question about an order',
} as const

/** The scenario of a part laid alone. */
export const blockStory = (partName: string): { name: string; about: string } => ({ name: `${partName}, as a block`, about: `What ${partName} tells of one piece of work.` })

/* ------------------------------------------------------------------ an answer, a question, a refusal */

const quoted = (text: string): string => `“${show(text).slice(1, -1)}”`
/** Items in a row, with commas between. */
const inARow = (items: readonly string[]): string => items.join(', ')

/** The clause of one answer in the made drawing's sentence; null while the other answers leave it nothing to shape. */
function clauseOf(question: Question, answers: Answers): string | null {
  if (question.shapes && !question.shapes(answers)) return null
  const answer = answers[question.id]
  if (question.kind === 'number') return question.says(answer as number, answers)
  const chosen = question.kind === 'one' ? [answer as string] : (answer as readonly string[])
  const says = question.choices.filter((choice) => chosen.includes(choice.id)).map((choice) => choice.says)
  return says.length > 0 ? inARow(says) : null
}

/** "40 tickets a day, an agent reviews first and a person the rest, …": the answers as one row of clauses. */
function clausesOf(pattern: Pattern, answers: Answers, only: (question: Question) => boolean = () => true): string[] {
  return pattern.questions.filter(only).flatMap((question) => clauseOf(question, answers) ?? [])
}

/** What may be answered to a question, as a refusal and a list say it: "review is one of: person, agent, agent-first". */
export function offered(question: Question): string {
  if (question.kind === 'number') return `${question.id} is a number from ${question.least} to ${question.most}${question.step === 1 ? '' : ` in steps of ${question.step}`}`
  return `${question.id} is ${question.kind === 'one' ? 'one' : 'any'} of: ${inARow(question.choices.map((choice) => choice.id))}`
}

/** An answer as it is printed beside its question: "40", "agent-first", "unit-tests, lint", "none". */
export function answerText(answer: Answer): string {
  if (typeof answer === 'object') return answer.length > 0 ? inARow(answer) : 'none'
  return String(answer)
}

export const refusals = {
  notOffered: (question: Question): string => `${offered(question)}.`,
  notAQuestion: (pattern: Asking, id: string): string => `${quoted(id)} is not a question of ${quoted(pattern.name)}. It asks: ${inARow(pattern.questions.map((question) => question.id))}.`,
  noPattern: (id: string, patterns: readonly Pattern[]): string => `There is no pattern ${quoted(id)}. The patterns are: ${inARow(patterns.map((pattern) => pattern.id))}.`,
  noPart: (id: string, parts: readonly Part[]): string => `There is no block ${quoted(id)}. The blocks are: ${inARow(parts.map((part) => part.id))}.`,
  noReference: (id: string, references: readonly Reference[]): string =>
    `There is no reference factory ${quoted(id)}. ${references.length > 0 ? `The reference factories are: ${inARow(references.map((reference) => reference.id))}` : 'No reference factory ships yet: make from a reference’s file'}.`,
  drawingTakesNoAnswer: (reference: Reference): string => `${quoted(reference.name)} is a drawing of its signer’s own: it asks no question, so it takes no answer.`,
  noTheme: (id: string, themes: readonly string[]): string => `There is no shape theme ${quoted(id)}. The shape themes are: ${inARow(themes)}.`,
  answeredTwice: (id: string): string => `${quoted(id)} is answered twice: give each question one answer.`,
  /** "answers" as a door was sent it that is no object of answers, or is past a bound. */
  sentBounds: (most: { answers: number; letters: number; chosen: number }): string =>
    `"answers" takes ${most.answers} answers at the most, by the id of a question: each a number, a text of ${most.letters} letters at the most or a list of ${most.chosen} such texts at the most.`,
  /** A reference's text that cannot be read, with what is wrong with it. */
  reference: (why: string): string => `This is not a reference factory: ${why}.`,
}

/* ------------------------------------------------------------------ what was made */

/** "Made “Ticket to production”: 40 tickets a day, an agent reviews first and a person the rest, …." */
export function madeSays(pattern: Pattern, answers: Answers, name: string = pattern.name): string {
  return `Made ${quoted(name)}: ${inARow(clausesOf(pattern, answers))}.`
}

/** The same, for a reference: who signed it is said first. */
export function madeFromReferenceSays(reference: Reference, rest: string): string {
  return `From the reference factory signed by ${reference.signedBy} (${reference.industry}, ${reference.size}). ${rest}`
}

/** What is said of a reference that is a drawing: it was opened as it was signed. */
export function drawingSays(name: string): string {
  return `Made ${quoted(name)}: the drawing as it was signed.`
}

/** What a door says when nothing is left to fix. */
export const NOTHING_TO_FIX = 'Nothing to fix.'

/** How a shape is named in a sentence: by what is written on it, on one line. */
const labelOf = (node: NodeItem): string => node.label.replace(/\s+/g, ' ').trim()

/** The outcomes of a shape past its first way, the way on, each with its share of the shape's visits. */
function otherWays(outcomes: Readonly<Record<string, number>>): Array<{ outcome: string; share: number }> {
  const shares = Object.entries(outcomes).filter(([, share]) => Number.isFinite(share) && share > 0)
  const total = shares.reduce((sum, [, share]) => sum + share, 0)
  return shares.slice(1).map(([outcome, share]) => ({ outcome, share: share / total }))
}

/**
 * What a shape's visits come to past its way on: ", 20% sent back" where a connector takes one of those outcomes
 * away from the shape, and the outcomes by their names where the work ends with the shape: ", 15% changed".
 */
function pastTheWayOn(doc: ArchDocument, node: NodeItem, outcomes: Readonly<Record<string, number>>): string {
  const others = otherWays(outcomes)
  if (others.length === 0) return ''
  const taken = Object.values(doc.edges).some((edge) => edge.source.nodeId === node.id && others.some((other) => other.outcome === edge.factory?.on))
  if (taken) return `, ${formatShare(others.reduce((sum, other) => sum + other.share, 0))} sent back`
  return `, ${others.map((other) => `${formatShare(other.share)} ${other.outcome}`).join(' and ')}`
}

/**
 * One sentence of the figures a verdict stands on: what each shape that a person does takes and sends back or ends as, read
 * from the drawing as it runs (`resolveNodeFactory`), never typed here. "Typically": a person's time varies, and
 * the figure listed is the typical time, not the average that the verdict's rates come to.
 */
export function standsOn(doc: ArchDocument): string {
  const people = Object.values(doc.nodes).flatMap((node) => {
    const run = resolveNodeFactory(doc, node)
    if (run.by !== 'person' || run.role !== 'work') return []
    return `${labelOf(node)}, ${run.workers} at once, ${formatSpan(run.takes)} each${pastTheWayOn(doc, node, run.outcomes)}`
  })
  if (people.length === 0) return 'No person works in this drawing: no figure of a person stands behind its verdict.'
  return `It stands on what the people in it typically do: ${people.join('; ')}.`
}

/** "Now the pipeline alone lets a change into production. Gone: Approval." */
export function changedSays(pattern: Pattern | undefined, before: Answers, after: Answers, gone: readonly NodeItem[], came: readonly NodeItem[]): string {
  const differs = (question: Question): boolean => answerText(before[question.id]) !== answerText(after[question.id])
  const clauses = pattern ? clausesOf(pattern, after, differs) : []
  const said = [clauses.length > 0 ? `Now ${inARow(clauses)}.` : '', gone.length > 0 ? `Gone: ${inARow(gone.map(labelOf))}.` : '', came.length > 0 ? `New: ${inARow(came.map(labelOf))}.` : '']
  return said.filter((one) => one !== '').join(' ') || 'Nothing changed.'
}

/* ------------------------------------------------------------------ what a door prints */

/** Where a person finds the patterns in the app. */
export const WHERE_PATTERNS = 'Examples, the tab Patterns'

/** "Answers: work=40, review=agent-first, reviewers=2, release=gate." */
const answersSays = (answers: Answers): string => `Answers: ${inARow(Object.entries(answers).map(([id, answer]) => `${id}=${answerText(answer)}`))}.`

/** What is left to fix as lines: the one sentence when there is nothing, else a count and a line each. */
function toFixLines(toFix: readonly string[]): string[] {
  return toFix.length === 0 ? [NOTHING_TO_FIX] : [`${toFix.length} to fix:`, ...toFix.map((sentence) => `- ${sentence}`)]
}

/** Everything that is said of a made drawing, a line each: what was made, the answers as used, what is left to fix, the verdict of its load and the figures it stands on. */
export function madeLines(made: Made): string[] {
  return [made.says, ...(Object.keys(made.answers).length > 0 ? [answersSays(made.answers)] : []), ...toFixLines(made.toFix), made.verdict, made.standsOn]
}

/** A question as a door lists it: the sentence asked, what may be answered, the usual answer. */
function questionLines(question: Question): string[] {
  const hint = question.hint ? ` ${question.hint}` : ''
  const may = question.kind === 'number' ? `${offered(question)} (${question.unit})` : `${offered(question).replace(/: .*/, '')}: ${question.choices.map((choice) => `${choice.id} (${choice.name})`).join(', ')}`
  return [`${question.id}: ${question.ask}${hint}`, `  ${may}. Usually ${answerText(question.usual)}.`]
}

/** A part as a door lists it: its sentence, the words a person finds it by, the questions that shape it. */
function partLine(part: Part): string {
  const shapedBy = part.questions.length > 0 ? `Questions: ${inARow(part.questions)}` : 'No question shapes it'
  return `${part.id}: ${part.name}. ${part.about} Words: ${inARow(part.words)}. ${shapedBy}.`
}

/** A pattern as a door lists it: its id, name and sentence, its questions, then its parts, each of which is a block. */
export function patternLines(pattern: Pattern, parts: readonly Part[]): string[] {
  return [`${pattern.id}: ${pattern.name}. ${pattern.about}`, ...pattern.questions.flatMap(questionLines).map((line) => `  ${line}`), '  Parts, each a block:', ...parts.map((part) => `    ${partLine(part)}`)]
}

/** A reference factory as a door lists it. */
export function referenceLine(reference: Reference): string {
  return `${reference.id}: ${reference.name} (${reference.industry}, ${reference.size}; signed by ${reference.signedBy} on ${reference.signedOn}). ${reference.about}`
}

/** What a door says where no reference factory ships. */
export const NO_REFERENCES = 'No reference factory ships yet: one is laid when its owner has signed it. Make from a reference’s file with --reference.'
