import { ARCHITECTURE_WORDS, CLASS_WORDS, ENTITY_WORDS, KIND_OF_WORD, SANKEY_WORDS, SEQUENCE_WORDS, STATE_WORDS } from './kinds'
import { endsLine, isBlank, lineEndFrom, pastBlanks, pastSpace } from './signs'

/** What the first statement of a Mermaid text says that it is: a flowchart, a state diagram, an entity relationship diagram, a class diagram, an architecture diagram or a sequence diagram, with where its statements begin, a Sankey, or another kind by its key. */
export type Header =
  | { kind: 'flowchart'; direction: Direction | ''; body: number }
  | { kind: 'state' | 'entity' | 'class' | 'architecture' | 'sequence'; body: number }
  | { kind: 'sankey' }
  | { kind: 'other'; key: string; sure: boolean }

/** The ways that a diagram may be asked to run. */
export const DIRECTIONS = ['TB', 'TD', 'BT', 'RL', 'LR'] as const
export type Direction = (typeof DIRECTIONS)[number]

const FLOWCHARTS: ReadonlySet<string> = new Set(['flowchart', 'flowchart-elk', 'graph'])
const FRONT = '---'

const inWord = (sign: string | undefined): boolean => sign !== undefined && ((sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z') || (sign >= '0' && sign <= '9') || sign === '-')
const endsWord = (sign: string | undefined): boolean => sign === undefined || isBlank(sign) || endsLine(sign)

/** Whether the line that begins here is the mark of a front block and nothing else. */
const isFront = (text: string, at: number): boolean => text.startsWith(FRONT, at) && pastBlanks(text, at + FRONT.length) === lineEndFrom(text, at)

/** The place after a front block that begins here; -1 where it never closes. Its lines are stepped over and never read. */
function afterFront(text: string, from: number): number {
  let at = lineEndFrom(text, from)
  while (at < text.length) {
    at = pastSpace(text, at)
    if (isFront(text, at)) return lineEndFrom(text, at)
    at = lineEndFrom(text, at)
  }
  return -1
}

/** The place of the header word: after blank lines, comments, a directive and a front block, none of which is read; -1 where one of them never closes. */
function headerWordAt(text: string): number {
  let at = pastSpace(text, 0)
  if (isFront(text, at)) {
    at = afterFront(text, at)
    if (at < 0) return -1
  }
  for (;;) {
    at = pastSpace(text, at)
    if (text.startsWith('%%{', at)) {
      const close = text.indexOf('}%%', at)
      if (close < 0) return -1
      at = close + 3
    } else if (text.startsWith('%%', at)) at = lineEndFrom(text, at)
    else return at
  }
}

/**
 * The header of a Mermaid text, by one walk from the left; null where the text has none. A flowchart is `flowchart`,
 * `flowchart-elk` or `graph`, a direction or none, then the line end or `;`, and no `{` as the next sign: with one
 * it is a graph of another tool. `whole`: the text is the whole file, so that its end is an end and no cut.
 */
export function headerOf(text: string, whole: boolean): Header | null {
  const from = headerWordAt(text)
  if (from < 0) return null
  let at = from
  while (inWord(text[at])) at++
  const word = text.slice(from, at)
  if (at >= text.length && !whole) return null
  const other = KIND_OF_WORD.get(word)
  if (other) return endsWord(text[at]) ? { kind: 'other', key: other.key, sure: other.sure } : null
  if (STATE_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'state', body: at } : null
  if (ENTITY_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'entity', body: at } : null
  if (CLASS_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'class', body: at } : null
  if (ARCHITECTURE_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'architecture', body: at } : null
  if (SEQUENCE_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'sequence', body: at } : null
  if (SANKEY_WORDS.includes(word)) return endsWord(text[at]) ? { kind: 'sankey' } : null
  if (!FLOWCHARTS.has(word)) return null
  at = pastBlanks(text, at)
  const direction = DIRECTIONS.find((one) => text.startsWith(one, at) && (endsWord(text[at + one.length]) || text[at + one.length] === ';')) ?? ''
  at = pastBlanks(text, at + direction.length)
  if (at < text.length && !endsLine(text[at]) && text[at] !== ';') return null
  const next = pastSpace(text, at + 1)
  if (next >= text.length ? !whole : text[next] === '{') return null
  return { kind: 'flowchart', direction, body: Math.min(text.length, at + 1) }
}

/** Whether the first bytes of a file, as text, are a Mermaid file for sure. A Sankey and an architecture diagram never are: plain text may begin with their words. */
export function tellsMermaid(text: string, whole: boolean): boolean {
  const header = headerOf(text, whole)
  return header !== null && (header.kind === 'flowchart' || header.kind === 'state' || header.kind === 'entity' || header.kind === 'class' || header.kind === 'sequence' || (header.kind === 'other' && header.sure))
}
