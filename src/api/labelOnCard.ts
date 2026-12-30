import { explanationOf, linesOf, wordsOfRuns } from '../model/explanation'
import { marksOfBlocks } from '../model/explanationMarks'
import { EXPLAIN_LIMITS } from '../model/explanationRead'
import type { ArchDocument, EdgeItem, ExplanationBlock, ID } from '../model/types'
import { checkSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { EXPLANATION_MOST, explanationField, heldByHandAlone } from './explanationField'
import { Fields } from './fields'

/** What takes the words of a connector off the picture and onto its card. */
export interface CardOperation {
  op: 'updateConnector'
  diagram?: ID
  connector: ID
  label: ''
  explanation: string
}

/** The operation for one connector, in the diagram that it is in. */
export type LabelOnCard = (edge: EdgeItem, diagram: ID | undefined) => CardOperation | undefined

/**
 * Writing a text as marks and reading it as an operation does counts as so many steps of the check, and as many
 * again for each of its letters. By measure on a busy machine a card of 3,900 letters takes 1 to 25 ms, the
 * most where nearly every letter is a mark.
 */
const STEPS_OF_A_TEXT = 4_000
const STEPS_OF_A_LETTER_READ = 1_000

/** A text as one line, for asking whether a card shows it. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** What is not seen, or is seen as a space, where the end of a mark is looked for (`GAP` of ./explanationField.ts). */
const GAP = '[\\s\\u200c\\u200d\\ufe0f\\u2800]*'
/** The end of a text that the beginning of the next may make a mark of: "]", or that and an open round bracket. */
const OPEN_END = new RegExp(`\\]${GAP}(\\([^()]*)?$`, 'u')
const BEGINS_ROUND = new RegExp(`^${GAP}\\(`, 'u')

/** An explanation as an operation writes it above a label. */
interface Card {
  marks: string
  /** What a label may not begin with, or any label where the bracket is open already. */
  openEnd?: 'before "("' | 'before any'
}

/**
 * What keeps a connector's label on its card alone, under the explanation that the connector has. Undefined where
 * an operation cannot write the two together so that both stand as they stood: the explanation holds what a person
 * laid by hand (a link, a picture, a video), its words or those of the label would be read as marks, or the two
 * are more than an explanation may be. A card is written and read once, for however many connectors show it.
 * Where `steps` are spent, nothing more is read, and what would need it is undefined.
 */
export function labelsOnCards(doc: ArchDocument, steps: CheckSteps = checkSteps()): LabelOnCard {
  const cards = new Map<ID | undefined, Card | undefined>()
  const cardOf = (id: ID | undefined): Card | undefined => {
    if (!cards.has(id)) cards.set(id, writtenAbove(explanationOf(doc, id)?.blocks ?? [], steps))
    return cards.get(id)
  }
  return (edge, diagram) => {
    const label = edge.label.trim()
    const card = cardOf(edge.explainedBy)
    if (card === undefined || card.openEnd === 'before any' || (card.openEnd && BEGINS_ROUND.test(label)) || !standsAsWords(label, steps)) return undefined
    const explanation = card.marks === '' ? label : `${card.marks}\n\n${label}`
    if (explanation.length > EXPLANATION_MOST) return undefined
    return { op: 'updateConnector', ...(diagram === undefined ? {} : { diagram }), connector: edge.id, label: '', explanation }
  }
}

/** An explanation as an operation writes it with one more paragraph under it, or undefined where it would not stand as it does. */
function writtenAbove(blocks: readonly ExplanationBlock[], steps: CheckSteps): Card | undefined {
  if (blocks.length === 0) return { marks: '' }
  if (blocks.length >= EXPLAIN_LIMITS.blocks || heldByHandAlone(blocks)) return undefined
  const words = blocks.flatMap(linesOf).map(wordsOfRuns).join('\n')
  if (!readable(words, steps)) return undefined
  const marks = marksOfBlocks(blocks)
  if (shownAs(asRead(marks)) !== shownAs(blocks)) return undefined
  const end = OPEN_END.exec(words)
  return end === null ? { marks } : { marks, openEnd: end[1] === undefined ? 'before "("' : 'before any' }
}

/** Blocks as a card shows them: a blank at an end of a word or of a line is not seen. */
const shownAs = (blocks: readonly ExplanationBlock[]): string => JSON.stringify(blocks, (field, value: unknown) => (field === 'text' && typeof value === 'string' ? value.trim() : value))

/** Whether an operation reads a label as one paragraph of these words, with no mark in it. */
function standsAsWords(label: string, steps: CheckSteps): boolean {
  if (!readable(label, steps)) return false
  const [block, ...more] = asRead(label)
  return block?.block === 'text' && more.length === 0 && block.runs.every((run) => Object.keys(run).length === 1) && oneLine(wordsOfRuns(block.runs)) === oneLine(label)
}

/** Counts the reading of a text before it is read: false where the steps were spent. */
function readable(text: string, steps: CheckSteps): boolean {
  if (steps.spent) return false
  steps.count(STEPS_OF_A_TEXT + STEPS_OF_A_LETTER_READ * text.length)
  return true
}

/** What an operation makes of a text: nothing where it refuses it. */
function asRead(explanation: string): readonly ExplanationBlock[] {
  try {
    return explanationField(new Fields({ explanation }, refused), refused)?.blocks ?? []
  } catch (error) {
    if (error instanceof CannotBeWritten) return []
    throw error
  }
}

class CannotBeWritten extends Error {}

const refused = (why: string): never => {
  throw new CannotBeWritten(why)
}
