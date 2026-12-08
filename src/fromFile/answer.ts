import { CANNOT_TELL } from './words'

/** What is read of an agent's words: its first sentence, and whether it said that it cannot tell what the file is. */
export interface Answer {
  sentence: string
  cannotTell: boolean
}

/** The longest first sentence that is shown: an agent that says a page is cut here. */
const SENTENCE_MOST = 300

/** How much of an agent's words is read for their first sentence: ten times what is shown of it. An agent may say a page, and no pattern is asked of more. */
const READ_MOST = 10 * SENTENCE_MOST

/** A sentence ends at a full stop, a question or an exclamation mark that white space or the end follows: never inside "ci.yml". */
const SENTENCE_END = /[.!?](?=\s|$)/

const SAYS_CANNOT = /\b(cannot|can't|can not|could not|couldn't)\s+tell\s+what\s+(this|the)\s+file\s+is\b/i

/** The first `units` of a text, less the last where it is the first half of a character of two: a cut leaves no half behind. */
function wholeCharacters(text: string, units: number): string {
  const last = text.charCodeAt(units - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? units - 1 : units)
}

/**
 * The first sentence of what an agent said, and whether it is the one that says it cannot tell (`CANNOT_TELL`,
 * or the same in an agent's own words). Nothing more is asked of an agent's words, and nothing checks them.
 */
export function readAnswer(text: string): Answer {
  const said = text.trimStart().slice(0, READ_MOST).trim().replace(/\s+/g, ' ')
  const end = SENTENCE_END.exec(said)
  const first = end ? said.slice(0, end.index + 1) : said
  const sentence = first.length > SENTENCE_MOST ? `${wholeCharacters(first, SENTENCE_MOST - 1)}…` : first
  return { sentence, cannotTell: sentence === CANNOT_TELL || SAYS_CANNOT.test(sentence) }
}
