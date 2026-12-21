import { leaveOut, type Tally } from '../leftOut'
import { afterBlanks } from './link'

/**
 * The lines that every block of a PlantUML file passes over, whatever it draws: the preprocessor, the looks and
 * a block of styles. Any walk of a block asks here. Nothing is kept here between two questions: the lines that
 * a line begins are answered as a run, which the walk that asked keeps, and counts go into the tally of that walk.
 */

/** Lines that are passed over until one ends them. */
export interface Run {
  /** Whether this line is the last of them. */
  ends: (line: string) => boolean
  /** The kind that each of the lines is counted as, where they are counted. */
  each?: string
}

/** A line that is passed over. */
export interface Passed {
  /** The lines that it begins, where it is written over several. */
  runs?: Run
}

/** A line of the preprocessor. */
export interface Directive extends Passed {
  /** Whether the line names another file or an address to read. None is followed. */
  namesFile: boolean
}

const PREPROCESSOR = 'preprocessor'

/** The lines of the preprocessor that read another file or an address. None is followed. */
const INCLUDES: ReadonlySet<string> = new Set(['include', 'includeurl', 'include_many', 'include_once', 'includesub', 'import'])

/** The words of the preprocessor whose lines run to an end word, with that word. */
const RUNS_TO: ReadonlyMap<string, string> = new Map([
  ['procedure', 'endprocedure'],
  ['function', 'endfunction'],
  ['definelong', 'enddefinelong'],
  ['while', 'endwhile'],
  ['foreach', 'endfor'],
  ['if', 'endif'],
  ['ifdef', 'endif'],
  ['ifndef', 'endif'],
])

/** The letters `a` to `z` and `_` that a line begins with, from `at`: the word of a line. */
export function wordFrom(line: string, at: number): string {
  let end = at
  while ((line.charCodeAt(end) >= 97 && line.charCodeAt(end) <= 122) || line[end] === '_') end++
  return line.slice(at, end)
}

/** The lines to the first that is one of `lines`. */
export const toLine = (...lines: string[]): Run => ({ ends: (line) => lines.includes(line) })

/** The lines of a body in braces, braces in it too, to the `}` that closes it. */
export function toClosingBrace(): Run {
  let deep = 1
  return {
    ends: (line) => {
      if (line.endsWith('{')) deep++
      else if (line === '}') deep--
      return deep === 0
    },
  }
}

/** Passes one line of a run over: it is counted into the tally of the walk where the run counts its lines. Whether it is the last of the run. */
export function passOver(run: Run, line: string, tally: Tally): boolean {
  if (run.each !== undefined) leaveOut(tally, run.each)
  return run.ends(line)
}

/** The word of a line of the preprocessor: `!include` is `include`, `!unquoted procedure` is `procedure`. */
function preprocessorWord(line: string): string {
  const word = wordFrom(line, afterBlanks(line, 1))
  return word === 'unquoted' ? wordFrom(line, afterBlanks(line, afterBlanks(line, 1) + word.length)) : word
}

/** Whether a line of the preprocessor begins lines that run to an end word. A function with its `!return` on the line is whole. */
const runsOn = (line: string, word: string): boolean => RUNS_TO.has(word) && !(word === 'function' && line.includes('!return'))

/** The lines of the preprocessor to an end word, each counted: lines of the same kind inside them run to their own end word first. */
function toEndWord(end: string): Run {
  let deep = 1
  return {
    each: PREPROCESSOR,
    ends: (inner) => {
      const said = inner.startsWith('!') ? preprocessorWord(inner) : ''
      if (said === end) deep--
      else if (RUNS_TO.get(said) === end && runsOn(inner, said)) deep++
      return deep === 0
    },
  }
}

/** A line of the preprocessor, which begins with `!`: counted into the tally of the walk and never run. Nothing where the line is none. */
export function preprocessor(line: string, tally: Tally): Directive | undefined {
  if (!line.startsWith('!')) return undefined
  leaveOut(tally, PREPROCESSOR)
  const word = preprocessorWord(line)
  const end = runsOn(line, word) ? RUNS_TO.get(word) : undefined
  return end === undefined ? { namesFile: INCLUDES.has(word) } : { namesFile: INCLUDES.has(word), runs: toEndWord(end) }
}

/** A line of the looks of a drawing, by its word and what stands after the word. Nothing where the word is none of them. */
export function looks(word: string, rest: string): Passed | undefined {
  switch (word) {
    case 'hide':
    case 'show':
    case 'scale':
    case 'caption':
      return {}
    case 'title':
    case 'header':
    case 'footer':
    case 'legend':
      return rest === '' || word === 'legend' ? { runs: toLine(`end ${word}`, `end${word}`) } : {}
    case 'skinparam':
    case 'sprite':
      return rest.endsWith('{') ? { runs: toClosingBrace() } : {}
    default:
      return undefined
  }
}

/** A block of styles, which begins with `<style>` and runs to the line `</style>` where its first line does not hold that. Nothing where the line begins none. */
export function styleBlock(line: string): Passed | undefined {
  if (!line.startsWith('<style>')) return undefined
  return line.includes('</style>') ? {} : { runs: toLine('</style>') }
}
