import { monoCovers } from '../look/mono'

/**
 * The prompt of a shape: the sign that the first line of its label that is not empty begins with, once the
 * label is typed or sent (`NodeStyle.prompt`). The sign is part of the label, so every painter and every
 * writer of a file shows it without knowing of it. This file is what keeps it there.
 *
 * Four doors ask it: a name typed on the stage or in the side panel, a patch of the store that carries a
 * label, and the operations addShape and updateShape where a label is sent (updateShape by the style that the
 * shape has before the rest of the change). Three that change or give a label do not: Change shape, the rename
 * of a bar in the Sankey sheet, and the name that a step of a story gives a shape. No painter asks it, and
 * nothing asks it when a file opens: the label of a file, of a paste and of an import is taken as written.
 *
 * A leaf: it reads the set of the monospace font and nothing of the model, so the reader of a shape's file asks
 * it too.
 */

/** How many characters a prompt has. */
export const PROMPT_LENGTH = { least: 1, most: 12 } as const

/** What a prompt is, as the sentence of a value that is none says it. */
export const PROMPT_IS = `one line of ${PROMPT_LENGTH.least} to ${PROMPT_LENGTH.most} characters that the monospace font draws`

/** The soft hyphen: the one character of the monospace font's set that is no white space and shows nothing. */
const SOFT_HYPHEN = '\u00ad'

/**
 * True where a person sees a text whole before a name: it is not white space alone, it neither begins nor ends
 * with white space, and it holds no soft hyphen. A blank between two characters that are seen is seen.
 */
function seenWhole(text: string): boolean {
  const trimmed = text.trim()
  return trimmed !== '' && trimmed === text && !text.includes(SOFT_HYPHEN)
}

/**
 * True where a value is a prompt: a text of one line whose every character the monospace font draws itself, so
 * no control character and no mark that turns the direction of the words after it, and one that is seen whole
 * (`seenWhole`), since it is laid before every name that is typed or sent. The length is asked first: a long
 * text is never read through. Every character of the font's set is one unit of a text, so the units of a
 * prompt are its characters.
 */
export function isPrompt(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < PROMPT_LENGTH.least || value.length > PROMPT_LENGTH.most) return false
  return !value.includes('\n') && monoCovers(value) && seenWhole(value)
}

/**
 * The label as a shape of this prompt keeps it. The first line that holds more than white space (blanks,
 * tabs, no-break blanks) begins with the sign: one that does is left as typed, with or without a space behind
 * the sign, and before one that does not the sign and a space are laid. Lines of white space alone before it
 * stay where they are. A label that holds no such line is the sign alone. Where no prompt is said, the label is
 * as it came.
 */
export function withPrompt(label: string, prompt: string | undefined): string {
  if (prompt === undefined) return label
  const lines = label.split('\n')
  const first = lines.findIndex((line) => line.trim() !== '')
  if (first < 0) return prompt
  if (!lines[first].startsWith(prompt)) lines[first] = `${prompt} ${lines[first]}`
  return lines.join('\n')
}

/**
 * The label of a shape whose prompt changes from one sign to another, or is taken off. It turns the first line
 * that holds more than white space, and no other line.
 *
 * To a new sign: the old sign goes from the head of the line with one space behind it, also where no space
 * stands there, and the new sign and a space are laid before what is left. A line that begins with the new
 * sign, before or after the old one went, keeps it and gets no second one. What is left empty or of blanks
 * alone becomes the new sign alone. What it lays is what `withPrompt` keeps.
 *
 * To no prompt: the old sign goes only in the form in which it is laid, alone on its line or with a space
 * behind it, and that one space goes with it. A line that begins with the sign and no space (a price, a word
 * that a longer sign begins) is as it was typed and stays. So a sign that is laid and taken off again gives
 * the words back as they were; words that began with the sign and a space by themselves lose it, since the two
 * look the same.
 */
export function promptSwapped(label: string, from: string | undefined, to: string | undefined): string {
  const lines = label.split('\n')
  const first = lines.findIndex((line) => line.trim() !== '')
  if (first < 0) return to ?? label
  const line = lines[first]
  if (to === undefined) {
    if (from !== undefined && (line === from || line.startsWith(`${from} `))) lines[first] = line.slice(from.length + 1)
    return lines.join('\n')
  }
  // A line that begins with a new sign that itself begins with the old one has its sign already.
  const hasNew = line.startsWith(to) && (from === undefined || to.startsWith(from))
  const words = from === undefined || hasNew || !line.startsWith(from) ? line : line.slice(from.length).replace(/^ /, '')
  if (words.startsWith(to)) lines[first] = words
  else lines[first] = words.trim() === '' ? to : `${to} ${words}`
  return lines.join('\n')
}
