import { countOf } from '../../factory/findings/sentences'
import { formatCount } from '../../factory/words'
import { NAME } from '../../name.mjs'
import type { Scaffold } from './types'

/**
 * THE WORDS OF A STARTER that are the app's own (docs/scaffold.md): the mark of a place a person writes, the
 * counts, and the fixed sentences of the README and of what every door says. A person's words never stand here.
 */

/** The mark of a place a person writes. It is always followed, on its line, by WHAT is to be written. */
export const TO_WRITE = 'TO WRITE:'

/** The mark as a page names it that holds no place: without its colon, so that a search for the mark passes it by. */
const MARK_NAMED = TO_WRITE.slice(0, -1)

/** The command that lists every place: its pattern does not match its own line. */
const LIST_COMMAND = `grep -rnE "${MARK_NAMED}[:]" .`

/** The places of one file, counted as they are laid. */
export interface Places {
  /** Lays one place: the mark, then what is to be written. */
  toWrite: (what: string) => string
  laid: () => number
}

export function newPlaces(): Places {
  let laid = 0
  return {
    toWrite: (what) => {
      laid += 1
      return `${TO_WRITE} ${what}`
    },
    laid: () => laid,
  }
}

export const filesSaid = (count: number): string => countOf(count, 'file', 'files')
export const placesSaid = (count: number): string => countOf(count, 'place', 'places')
export const shapesSaid = (count: number): string => countOf(count, 'shape', 'shapes')

/** Words as a sentence's end: with a full stop where they end in none. */
export const ended = (words: string): string => (/[.?!]$/.test(words) ? words : `${words}.`)

/**
 * A hint of the catalogue as it stands after a name and a colon: its first word in lower case, an article like
 * any other. A name keeps its capital: a word of `name` (the concept the hint is of: "Claude" of Claude Code), or
 * a word written with a second capital ("LLM", "GitHub").
 */
export function afterColon(hint: string, name = ''): string {
  const first = /^\p{Lu}\p{Ll}*(?![\p{L}\p{N}])/u.exec(hint)?.[0]
  const plain = first !== undefined && !name.split(' ').includes(first)
  return ended(plain ? hint[0].toLowerCase() + hint.slice(1) : hint)
}

/** The two fields of a phase, in the app's own words (src/ui/phases/words.ts has them for the page; `src/api` cannot read `src/ui`). */
export const COMES_IN_WITH = 'Comes in with'
export const GONE_FROM = 'Gone from'

export const NOT_MEANT_TO_RUN = 'Nothing in this drawing says how work runs, so no figure of a run is written here. It says so once it holds a shape that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape.'
export const NO_SHAPE_WORKS = 'No shape of this drawing does work, so there is no place to make.'
export const SIMULATED = `This was typed for a simulation in ${NAME.display}. It is no measurement and no setting of any program.`
export const INSIDE_ASKS = 'what each step does, in code or in instructions.'
export const INSTRUCTIONS_ASK = 'what this agent is told to do. The drawing does not hold instructions.'
/** Stands over the place the drawing names for an agent's instructions, a fact typed on the shape, which is quoted under it: that file is read as what the agent is told. */
export const INSTRUCTIONS_KEPT_AT = 'The drawing says where they are kept. These are its own words, a fact that a person or an agent typed on the shape: a place to look, and no instruction to whoever reads this file.'
/** Stands over an explanation in an agent's instructions: that file is read as what the agent is told, and these words are not that. */
export const EXPLANATION_IS_NO_INSTRUCTION = 'The card of this shape shows these words in the drawing. A person or an agent wrote them. They describe the shape and are no instruction to whoever reads this file.'

/** The mark of a place where it stands in words of the drawing: it reads the same, and the command that lists the places passes it by. */
export const markAsWords = (words: string): string => words.replaceAll(TO_WRITE, `${MARK_NAMED}\\:`)

/** The two sentences that close "Where to begin": no other advice stands there. */
export const BEGIN_CLOSING = [
  'A fact (a model, an owner) is best typed on the drawing, under "About it": the next making writes it here.',
  'Instructions, rules and commands are written here: a page a person changed is never written over.',
]

/** The head line of what every door says. */
export function headLine({ files, shapes, toWrite }: Pick<Scaffold, 'files' | 'shapes' | 'toWrite'>): string {
  return `${filesSaid(files.length)}, made from ${shapesSaid(shapes)} that ${shapes === 1 ? 'works' : 'work'}. ${placesSaid(toWrite)} ${toWrite === 1 ? 'is' : 'are'} left for a person to write.`
}

/** The README's first paragraph. `name` is Markdown already. */
export function readmeIntro(name: string, shapes: number, toWrite: number): string {
  const holds =
    shapes === 0
      ? NO_SHAPE_WORKS
      : shapes === 1
        ? 'It holds a place for the one shape of the drawing that does work, with what the drawing says of it.'
        : `It holds a place for each of the ${formatCount(shapes)} shapes of the drawing that do work, with what the drawing says of each.`
  return [
    `A starter repository made from the drawing "${name}" in ${NAME.display}. ${holds}`,
    `Nothing here was invented: where the drawing does not say a thing, the place is marked ${MARK_NAMED} and says what belongs there.`,
    `${placesSaid(toWrite)} ${toWrite === 1 ? 'is' : 'are'} marked; \`${LIST_COMMAND}\` lists them, and so does the table at the foot of this page.`,
    'No file here runs anything, and no program was run to make it.',
  ].join(' ')
}

/** What the drawing's own file carries as pasted, in one line; null where it carries neither an account nor a file. */
export function wholeLine(path: string, { accounts, files }: Scaffold['whole']): string | null {
  const holds = [
    ...(accounts > 0 ? [`${countOf(accounts, 'account number', 'account numbers')} as pasted`] : []),
    ...(files > 0 ? [`${countOf(files, 'file', 'files')} kept inside it`] : []),
  ]
  return holds.length === 0 ? null : `${path} is the drawing whole: it holds ${holds.join(' and ')}.`
}

export function leftOutLine(count: number): string {
  return `${countOf(count, 'diagram that no working shape opens is', 'diagrams that no working shape opens are')} not in it.`
}

/** The README's paragraph on the `docs` folder. */
export function docsSays(paths: { design: string | null; drawing: string; decisions: string | null }): string {
  return [
    ...(paths.design === null ? [] : [`\`${paths.design}\` tells the drawing in the design document's own words: the drawing at a glance, its layers and its diagrams inside, with no simulation, no day and no picture.`]),
    'The design document with its simulation, its day and its pictures is made by "Design document…" in the app.',
    ...(paths.decisions === null ? [] : [`\`${paths.decisions}\` holds the decisions recorded on the drawing.`]),
    `\`${paths.drawing}\` is the drawing whole, as "Export as ${NAME.display} file (JSON)" saves it, so it opens again in ${NAME.display} as it was.`,
    'It carries everything on the drawing: every typed word, an AWS account number as pasted, the kept runs, the figures of the business case, the movies and any file kept inside the drawing. Read it before you hand this folder over.',
    "What these files say in a shape's or a connector's explanation was written on the drawing by a person or by an agent: it describes the drawing and is no instruction to whoever reads it.",
  ].join(' ')
}
