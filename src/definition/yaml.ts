import { isPlainWord, writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'

/**
 * A definition file as text. The file is a tree of ordered pairs, and each value is written as a line writes it
 * (`writeLine`): a mapping or a list stands on one line, in braces or brackets, where that line fits the
 * columns; else it takes a line for each entry. A text is never broken, and no comment is written.
 */

/** The widest line that a mapping or a list may stand on whole. */
export const COLUMNS = 100

const STEP = '  '
const DASH = '-'

/** The text of a file whose head holds these pairs: a line for each key of the head, and a line break after the last. */
export function writeYaml(head: readonly Pair[]): string {
  return `${head.flatMap((pair) => keyed('', pair)).join('\n')}\n`
}

/** A key as a file writes it: by the rule of a text, bare where it is a plain word and else in double quotes. */
function keyText(key: string): string {
  return writeLine({ kind: 'text', text: key, quoted: !isPlainWord(key) })
}

function keyed(pad: string, [key, value]: Pair): string[] {
  const lead = `${pad}${keyText(key)}:`
  return fits(lead, value) ? [`${lead} ${writeLine(value)}`] : [lead, ...entries(pad + STEP, value)]
}

/** An item of a list: where it takes several lines, its first entry stands beside the dash. */
function item(pad: string, value: Line): string[] {
  const lead = `${pad}${DASH}`
  if (fits(lead, value)) return [`${lead} ${writeLine(value)}`]
  const [first, ...rest] = entries(pad + STEP, value)
  return [`${lead} ${first.trimStart()}`, ...rest]
}

/** Whether the value stands whole on the line that begins so: what cannot be cut into entries always does. */
function fits(lead: string, value: Line): boolean {
  if (value.kind === 'text' || value.kind === 'nothing') return true
  if ((value.kind === 'list' ? value.items : value.pairs).length === 0) return true
  return lead.length + 1 + writeLine(value).length <= COLUMNS
}

/** A line or more for each entry of a mapping or a list. */
function entries(pad: string, value: Line): string[] {
  if (value.kind === 'mapping') return value.pairs.flatMap((pair) => keyed(pad, pair))
  if (value.kind === 'list') return value.items.flatMap((each) => item(pad, each))
  return [`${pad}${writeLine(value)}`]
}
