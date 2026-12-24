import { ADDRESS_TO_TYPE, LINK_END, VIDEO_ADDRESS } from './words'
import type { TOOLS } from './words'

type Tool = (typeof TOOLS)[number]

/** A field's text after a button was pressed, and what is selected in it then. */
export interface Wrapped {
  value: string
  /** What stands in the place of what was selected: its words between the button's marks. */
  laid: string
  start: number
  end: number
}

/** A selection as the space before its words, the words, and the space after them. */
function apart(selected: string): [lead: string, words: string, trail: string] {
  const lead = selected.slice(0, selected.length - selected.trimStart().length)
  const words = selected.trim()
  return [lead, words, selected.slice(lead.length + words.length)]
}

/** The line of a video as its button lays it: no name yet, and in the place of its address the words to paste over. */
export const VIDEO_LINE = `![](${VIDEO_ADDRESS})`

/** A line of its own laid into a field's text, with some of its words selected. */
export interface OwnLine extends Wrapped {
  /** Where it is laid: the end of the line the caret is on. */
  at: number
}

/**
 * A field's text with `line` as a line of its own under the line the caret is on (in its place where that line
 * is empty), and `chosen`, words of the new line, selected, so that the next key replaces them. Pure.
 */
export function ownLine(value: string, caret: number, line: string, chosen: string): OwnLine {
  const lineEnd = value.indexOf('\n', caret)
  const at = lineEnd < 0 ? value.length : lineEnd
  const laid = at === 0 || value[at - 1] === '\n' ? line : `\n${line}`
  const start = at + laid.indexOf(chosen)
  return { value: `${value.slice(0, at)}${laid}${value.slice(at)}`, laid, at, start, end: start + chosen.length }
}

/**
 * What a button over the field does to its text: the selected words get the button's marks round them (with
 * nothing selected, a few words to type over), and those words are selected afterwards, so that the next key
 * replaces them. Marks that close stand at the words themselves: a double click, or Ctrl+Shift with an arrow,
 * selects a word with the space beside it, and stars that touch a space stay stars. A list and a heading mark
 * whole lines: they begin on a line of their own, each selected line a list item. A link laid round words that
 * were selected has its words: what is selected then is its address, so that the next key types it. Pure.
 */
export function wrapped(value: string, start: number, end: number, tool: Tool): Wrapped {
  const selected = value.slice(start, end)
  const [lead, words, trail] = tool.after === '' ? ['', selected, ''] : apart(selected)
  const chosen = words || tool.sample
  const ownLine = tool.after === '' && start > 0 && value[start - 1] !== '\n' ? '\n' : ''
  const lines = tool.id === 'list' ? chosen.split('\n') : [chosen]
  const marked = lines.map((line) => `${tool.before}${line}${tool.after}`).join('\n')
  const laid = `${lead}${ownLine}${marked}${trail}`
  const from = start + lead.length + ownLine.length + tool.before.length
  const next = { value: `${value.slice(0, start)}${laid}${value.slice(end)}`, laid }
  // A mark that ends in an address to type (a link's), laid round words of the person's own: the address is next.
  const address = words === '' ? -1 : tool.after.indexOf(ADDRESS_TO_TYPE)
  if (address >= 0) return { ...next, start: from + chosen.length + address, end: from + chosen.length + address + ADDRESS_TO_TYPE.length }
  // Of several lines made a list the whole of it is selected; of one mark, the words inside it.
  return { ...next, start: from, end: lines.length > 1 ? start + ownLine.length + marked.length : from + chosen.length }
}

/** True while a link in the field waits for its address: the dialog then says how the keyboard gets there. */
export const linkWaits = (value: string): boolean => value.includes(LINK_END)

/**
 * Where Tab goes from the words of a link that waits for its address ("[words](https://)"): that address,
 * selected to be typed over. Null anywhere else, and on the address itself: Tab then leaves the field, as in
 * any page. Pure.
 */
export function addressAhead(value: string, start: number, end: number): { start: number; end: number } | null {
  const open = start === 0 ? -1 : value.lastIndexOf('[', start - 1)
  const close = value.indexOf(']', end)
  if (open < 0 || close < 0 || !value.startsWith(LINK_END, close) || /[[\]]/.test(value.slice(open + 1, close))) return null
  const at = close + LINK_END.indexOf(ADDRESS_TO_TYPE)
  return { start: at, end: at + ADDRESS_TO_TYPE.length }
}
