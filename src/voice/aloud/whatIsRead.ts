/**
 * What is said aloud of an agent's answer: one function from how its turn ended and what the chat shows of it
 * to the line that is said, or to nothing. A short answer is said whole; a longer one as its first sentences and
 * `THE_REST`. A turn that was stopped and an answer with no words say nothing. Only the beginning of an answer
 * is looked at, `MOST_LINES` lines of `MOST_OF_A_LINE` letters each: the work is the same however long the answer is.
 */

/** Said after the first sentences of a longer answer. */
export const THE_REST = 'The rest is in the chat.'
/** An answer of more sentences than these, or of more letters, is said as its beginning and `THE_REST`. */
export const MOST_SENTENCES = 2
export const MOST_LETTERS = 300
/** The lines of an answer that are looked at, from its first, and the letters of each: the patterns below are handed no more. */
export const MOST_LINES = 20
export const MOST_OF_A_LINE = 2000

interface Words {
  text: string
}

/**
 * A block of an answer as the chat's reader of light Markdown gives it. This folder is handed the blocks: what a
 * mark of Markdown is stays in the chat's one reader.
 */
export type AnswerBlock = { type: 'paragraph' | 'heading'; spans: readonly Words[] } | { type: 'list'; items: readonly (readonly Words[])[] } | { type: 'code' }

/** A control letter, or a mark that is not seen and is no blank: never handed to the voice. */
const UNSEEN = /(?!\s)[\p{Cc}\p{Cf}]/gu
/** A link as an agent writes it: said by its words. */
const LINK = /\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g
/** An address that stands bare or between angle brackets: never said. */
const ADDRESS = /<?\b(?:https?:\/\/|www\.)[^\s<>)\]]*[^\s<>)\].,;:!?]>?/g
/** An id in brackets, one word with a digit or an underscore in it: never said. */
const ID = /[([](?=[^\s()[\]]*[\d_])[^\s()[\]]+[)\]]/g
/** Brackets that held only what is not said. */
const EMPTY = /\(\s*\)|\[\s*\]/g
const ENDS_A_SENTENCE = /[.!?…:]["”’)\]]*$/
const SAYS_SOMETHING = /[\p{L}\p{N}]/u

const wordsOf = (spans: readonly Words[]): string => spans.map((span) => span.text).join('')

/** The lines of a block that hold words: a block of code has none, a list one for each item. */
function linesOf(block: AnswerBlock): string[] {
  if (block.type === 'code') return []
  return block.type === 'list' ? block.items.map(wordsOf) : [wordsOf(block.spans)]
}

/**
 * A line as the patterns are handed it: whole where it has no more than `MOST_OF_A_LINE` letters, else its words
 * that end within them. The cut is at a blank outside square brackets: an id in brackets, an address and a link
 * hold no other blank, so none is cut in two and said by its half. Where no such blank stands, nothing is handed over.
 */
export function beginningOf(line: string): string {
  if (line.length <= MOST_OF_A_LINE) return line
  let cut = 0
  let inBrackets = false
  for (let at = 0; at <= MOST_OF_A_LINE; at++) {
    const letter = line[at]
    if (letter === '[' || letter === ']') inBrackets = letter === '['
    else if (!inBrackets && letter.trim() === '') cut = at
  }
  return line.slice(0, cut)
}

/** The lines of an answer's beginning, each by its own beginning, and whether they are the whole answer. */
function beginning(answer: readonly AnswerBlock[]): { lines: string[]; whole: boolean } {
  const lines: string[] = []
  let whole = true
  for (const block of answer) {
    for (const line of linesOf(block)) {
      if (lines.length === MOST_LINES) return { lines, whole: false }
      const begins = beginningOf(line)
      if (begins.length < line.length) whole = false
      lines.push(begins)
    }
  }
  return { lines, whole }
}

const spoken = (line: string): string =>
  line
    .replace(UNSEEN, '')
    .replace(LINK, '$1')
    .replace(ADDRESS, '')
    .replace(ID, '')
    .replace(EMPTY, '')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:!?])/g, '$1')
    .trim()

const ended = (sentence: string): string => (ENDS_A_SENTENCE.test(sentence) ? sentence : `${sentence.replace(/[\s,;(-]+$/, '')}.`)

/** A sentence's end before a blank; the full stop that closes "e.g." or "i.e." as a word of its own is none. */
const BETWEEN_SENTENCES = /(?<!\b(?:[Ee]\.g|[Ii]\.e)(?=\.))([.!?…]["”’)\]]*)\s+/g

/** The sentences of a line; the line's end ends its last one, so a list's item and a title are sentences. */
function sentencesOf(line: string): string[] {
  const sentences = line.replace(BETWEEN_SENTENCES, '$1\n').split('\n')
  return sentences.map(ended)
}

/** The text up to the last word that ends within `most` letters. */
function cutAtAWord(text: string, most: number): string {
  if (text.length <= most) return text
  const space = text.lastIndexOf(' ', most)
  return ended(text.slice(0, space > 0 ? space : most))
}

/** `allOfIt` is false where the blocks are the beginning of a longer answer: `THE_REST` is said then, however few they are. */
export function whatIsRead(turnEnded: 'done' | 'failed' | 'stopped', answer: readonly AnswerBlock[], allOfIt = true): string | null {
  if (turnEnded === 'stopped') return null
  const { lines, whole } = beginning(answer)
  const sentences = lines
    .map(spoken)
    .filter((line) => SAYS_SOMETHING.test(line))
    .flatMap(sentencesOf)
  if (sentences.length === 0) return null
  const all = sentences.join(' ')
  if (allOfIt && whole && sentences.length <= MOST_SENTENCES && all.length <= MOST_LETTERS) return all
  return `${cutAtAWord(sentences.slice(0, MOST_SENTENCES).join(' '), MOST_LETTERS)} ${THE_REST}`
}
