import { breaksALine, inMarks, isRecord } from '../extend/format'
import { cutTo } from '../model/line'

/**
 * A pack's own words: one JSON file beside the pack's small file that names the shapes of the pack that have
 * a word of their own, a row a line: the id of the shape and its words. A shape that has none has no row. A
 * hand types a row. The text is read here and nothing is made of it: the model says what a word of its own
 * does for a shape (src/model/productShapes.ts).
 *
 * A file is read whole or not at all. One that is not there, is no JSON or holds a fault gives no row and one
 * sentence that says why: the app still loads, and no shape of the pack has a word of its own. The sentence
 * names a row by its number and its first cell, in quotation marks and cut to a bound; no other word of the
 * file stands in it.
 */

/** The name of the file in a pack's folder. */
export const OWN_WORDS_FILE = 'own-words.json'

/** The most characters of a file that is read: ten times the 882 of the longest file of 27 December 2026. */
export const OWN_WORDS_BOUND = 9_000

/** The one list of the file. */
const LIST = 'ownWords'

/** The most rows of a file, the most words of a row, and the most letters of an id and of a word. */
const MOST_ROWS = 200
const MOST_WORDS = 4
const LONGEST_ID = 80
const LONGEST_WORD = 40

/** The most characters of a first cell that a sentence says. */
const CELL_SAID = 60

/** One run of lower-case letters and digits. */
const RUN = /^[a-z0-9]+$/
/** Whether a text is runs with one of those marks between two of them: each part is read once, by a pattern that holds no group. */
const runsJoinedBy = (text: string, marks: string | RegExp): boolean => text.split(marks).every((part) => RUN.test(part))

const isId = (text: string): boolean => runsJoinedBy(text, '-')
/** A word as it is typed in small letters: letters and digits, with one space, hyphen or slash between two runs of them. */
const isWord = (text: string): boolean => runsJoinedBy(text, /[ /-]/)

/** A shape with the words that are its own. */
export type OwnWordsRow = readonly [shape: string, ownWords: readonly string[]]

/** What a file holds; where it was refused no row, and `fault` says why. */
export interface OwnWordsRead {
  rows: readonly OwnWordsRow[]
  fault?: string
}

const refused = (fault: string): OwnWordsRead => ({ rows: [], fault })

/** One row as it is taken, or what is wrong with it; the ids and the words of the rows before it are known. */
function rowOf(row: unknown, nth: number, folder: string, ids: Set<string>, words: Set<string>): OwnWordsRow | string {
  const where = `row ${nth}`
  if (!Array.isArray(row)) return `${where} must be a list of an id and a list of words.`
  const held: unknown[] = row
  const [id, own] = held
  const named = typeof id === 'string' ? `${where} (${inMarks(cutTo(id, CELL_SAID))})` : where
  if (held.length !== 2) return `${named} must hold 2 cells; it holds ${held.length}.`
  if (typeof id !== 'string' || breaksALine(id)) return `${named}: cell 1 must be a text of one line.`
  if (id.length > LONGEST_ID || !isId(id) || !id.startsWith(`${folder}-`)) return `${named}: cell 1 must be an id of the pack: it begins with "${folder}-" and holds lower-case letters, digits and hyphens, ${LONGEST_ID} at the most.`
  if (!Array.isArray(own) || own.length < 1 || own.length > MOST_WORDS) return `${named}: cell 2 must be a list of 1 to ${MOST_WORDS} words.`
  const said: unknown[] = own
  if (!said.every((word): word is string => typeof word === 'string' && word.length <= LONGEST_WORD && isWord(word)))
    return `${named}: a word must be lower-case letters and digits, with one space, hyphen or slash between them, ${LONGEST_WORD} characters at the most.`
  if (ids.has(id)) return `${named}: an earlier row begins with this id.`
  if (said.some((word, at) => words.has(word) || said.indexOf(word) !== at)) return `${named}: a word stands twice in the file.`
  ids.add(id)
  for (const word of said) words.add(word)
  return [id, [...said]]
}

/** The rows that a file's text holds, for the pack of that folder. `text` is undefined where the folder holds no such file. */
export function readOwnWords(text: string | undefined, folder: string): OwnWordsRead {
  if (text === undefined) return refused(`There is no ${OWN_WORDS_FILE}.`)
  if (text.length > OWN_WORDS_BOUND) return refused(`${OWN_WORDS_FILE} is longer than ${OWN_WORDS_BOUND.toLocaleString('en-US')} characters.`)
  let said: unknown
  try {
    said = JSON.parse(text)
  } catch {
    return refused(`${OWN_WORDS_FILE} is not JSON.`)
  }
  const keys = isRecord(said) ? Object.keys(said) : []
  const list = isRecord(said) && Object.hasOwn(said, LIST) ? said[LIST] : undefined
  if (keys.length !== 1 || !Array.isArray(list)) return refused(`${OWN_WORDS_FILE} must be an object with the one list "${LIST}" and no other key.`)
  if (list.length > MOST_ROWS) return refused(`${OWN_WORDS_FILE} holds more than ${MOST_ROWS} rows.`)
  const ids = new Set<string>()
  const words = new Set<string>()
  const rows: OwnWordsRow[] = []
  for (const [at, row] of list.entries()) {
    const taken = rowOf(row, at + 1, folder, ids, words)
    if (typeof taken === 'string') return refused(`${OWN_WORDS_FILE}: ${taken}`)
    rows.push(taken)
  }
  return { rows }
}
