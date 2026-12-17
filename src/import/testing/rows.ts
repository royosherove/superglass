import { isOwnWord } from '../../drop/plan'
import { lastOf, OWN_ENDINGS, TELL_BYTES, textOfHead } from '../../drop/tell'
import type { Lists } from '../../drop/tell'
import type { ImportFormat } from '../format'

/** A row of a test's own make: a format of plain text that its ending tells and that has no reader. */
export const formatRow = (word: string, over: Partial<ImportFormat> = {}): ImportFormat => ({
  word,
  name: 'Chart',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: [`.${word}`],
  nameTells: true,
  type: 'text/plain',
  fileBytes: 1024 * 1024,
  part: ['page', 'pages'],
  plainText: true,
  keywords: word,
  ...over,
})

/** The words of the rows whose head says yes to a file, asked as the teller asks them. The rule of the list: no file has two. */
export function headsOf(bytes: Uint8Array, formats: readonly ImportFormat[]): string[] {
  const text = textOfHead(bytes.subarray(0, TELL_BYTES))
  return formats.filter((row) => row.head?.(text, bytes.length <= TELL_BYTES)).map((row) => row.word)
}

/**
 * What is wrong with two lists, as a stranger's file would meet it: a word that the teller says of itself (such a
 * row would tell a stranger's file to be the app's own), a word that is in both lists, and an ending that the
 * teller knows by its own names or the end of one (such a row would take that name before the teller).
 */
export function faultsOfLists({ formats, neverRead }: Lists): string[] {
  const rows = [...formats.map((row) => ({ word: row.word, endings: [...row.endings, ...(row.toldAlso ?? [])] })), ...neverRead.map(({ word, endings }) => ({ word, endings }))]
  const opened = new Set(formats.map((row) => row.word))
  const own = (ending: string): boolean => OWN_ENDINGS.some((known) => known.endsWith(ending) || ending.endsWith(known))
  return [
    ...rows.filter(({ word }) => isOwnWord(word)).map(({ word }) => `the word ${word} is the teller's own`),
    ...neverRead.filter(({ word }) => opened.has(word)).map(({ word }) => `the word ${word} is in both lists`),
    ...rows.flatMap(({ word, endings }) => endings.filter(own).map((ending) => `the ending ${ending} of ${word} is the teller's own`)),
  ]
}

/** The letters that the walk of a head skips or repeats. */
const LETTERS = [' ', '\t', '\n', '\r', 'a', 'A', '0', '_', '-', '%', '/', '*', '#', "'", '"', '\\', '<', '>', '!', '?', '{', '}', '[', '(', ':', ';', '@', '=', '.', ',']

/** What a walk steps into before the words of a head: a comment, a directive, a front block, a string, a brace, a first word. Each is opened and never closed. */
const OPENINGS = ['', '/*', '//', '#', "'", "/'", '<!--', '<?', '%%', '%%{', '---\n', '"', '{', '{"', '[', '@start', 'graph ', 'digraph ', 'strict ', 'flowchart ', '{"type":"', '{"contentType":']

/** What a walk steps over whole, again and again. */
const PAIRS = ['/**/', '<!---->', '<?a?>', '%%{}%%', "/''/", '""', '{}', '[]', '---\n---\n', '%%\n', '#\n', '//\n', "'\n", '\\\n', 'a b\n', '"a":', 'a;']

/**
 * THE WORST HEADS that a stranger can hand a row, each as long as the head that the teller looks at: behind every
 * opening a run of one letter to the end of the head, and the same run with one other letter at its end, so that
 * a pattern that waits for the end of the run meets none, or meets what is none; and every pair again and again,
 * cut one letter short of the end of its last.
 */
export const WORST_HEADS: readonly string[] = Array.from(
  new Set([
  ...OPENINGS.flatMap((opening) =>
    LETTERS.flatMap((letter) => {
      const run = `${opening}${letter.repeat(TELL_BYTES)}`.slice(0, TELL_BYTES)
      return [run, `${run.slice(0, -1)}${letter === '!' ? '?' : '!'}`]
    }),
  ),
  ...PAIRS.map((pair) => pair.repeat(Math.floor(TELL_BYTES / pair.length)).slice(0, -1)),
  ]),
)

/** One function of a row that is handed the letters of a stranger, asked with a head as the teller hands it. */
export interface Ask {
  /** The row's word and the function's name: 'mermaid.head'; the head of a format is asked as a whole file and as one that was cut. */
  of: string
  ask: (head: string) => unknown
}

/** Every function of the rows of two lists that is handed a stranger's letters: the bytes of a file, its name, or the type that a browser says of it. */
export function asksOf({ formats, neverRead }: Lists): Ask[] {
  const bytes = (head: string): Uint8Array => new TextEncoder().encode(head)
  const asked = <Tells>(word: string, name: string, tells: Tells | undefined, ask: (tells: Tells, head: string) => unknown): Ask[] =>
    tells === undefined ? [] : [{ of: `${word}.${name}`, ask: (head) => ask(tells, head) }]
  return [
    ...formats.flatMap(({ word, head, zip, heldAs }) => [
      ...asked(word, 'head', head, (tells, text) => tells(text, true)),
      ...asked(word, 'head (cut)', head, (tells, text) => tells(text, false)),
      ...asked(word, 'zip', zip, (tells, text) => tells(text, lastOf(text))),
      ...asked(word, 'heldAs', heldAs, (tells, text) => tells(text)),
    ]),
    ...neverRead.flatMap(({ word, bytes: byBytes, head, name }) => [
      ...asked(word, 'bytes', byBytes, (tells, text) => tells(bytes(text), lastOf(text))),
      ...asked(word, 'head', head, (tells, text) => tells(text)),
      ...asked(word, 'name', name, (tells, text) => tells(lastOf(text))),
    ]),
  ]
}

/** What an ask answers, as text; a throw is an answer too: the teller takes it as a no. */
function answerOf({ ask }: Ask, head: string): string {
  try {
    return JSON.stringify(ask(head))
  } catch {
    return 'threw'
  }
}

/**
 * Every ask on every head, three times: the asks that answered two things to one head (a pattern that keeps its
 * place between two askings tells one file otherwise each time), and how many answers were given.
 */
export function askedThrice(asks: readonly Ask[], heads: readonly string[] = WORST_HEADS): { unsteady: string[]; answers: number } {
  let answers = 0
  const steadyOn = (one: Ask, head: string): boolean => {
    const three = [answerOf(one, head), answerOf(one, head), answerOf(one, head)]
    answers += three.length
    return new Set(three).size === 1
  }
  // Every head is asked of every ask, also once one of them has shown it: the count says that none was left out.
  const unsteady = asks.filter((one) => heads.filter((head) => !steadyOn(one, head)).length > 0)
  return { unsteady: unsteady.map(({ of }) => of), answers }
}

/**
 * The asks that took more than `most` thousandths of a second on one head in the quickest of three askings. An
 * ask is left at its first such head: a pattern that goes back over a run takes longer with every letter.
 */
export function slowAsks(asks: readonly Ask[], most: number, heads: readonly string[] = WORST_HEADS): string[] {
  const took = (one: Ask, head: string): number => {
    const began = performance.now()
    answerOf(one, head)
    return performance.now() - began
  }
  const slowOn = (one: Ask, head: string): boolean => took(one, head) > most && took(one, head) > most && took(one, head) > most
  return asks.filter((one) => heads.some((head) => slowOn(one, head))).map(({ of }) => of)
}
