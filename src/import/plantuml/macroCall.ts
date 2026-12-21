import { PLANTUML_LIMITS } from './limits'
import { afterBlanks, afterColour } from './link'

/** Whether a sign is one of a name: a letter of `a` to `z` in either case, a digit, `_` or `$`. */
const inAName = (code: number): boolean => (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 95 || code === 36

/** The name that a line begins with where `(` follows it at once: the line calls a macro of an included file or of the preprocessor. */
export function macroCalled(line: string): string | undefined {
  let end = 0
  while (inAName(line.charCodeAt(end))) end++
  return end > 0 && line[end] === '(' ? line.slice(0, end) : undefined
}

/** The signs that end a bare argument. A quote ends it too, and the call is then written otherwise. */
const ENDS_BARE = ',)"'

/** What a call says between its parentheses: its arguments by their places, those by keyword, and where the call ends. */
interface Call {
  placed: string[]
  named: Map<string, string>
  next: number
}

/** Whether a comma or the `)` of a call is the next sign from `at`, blanks apart: an argument ends there. */
function endsArgument(line: string, at: number): boolean {
  const sign = line[afterBlanks(line, at)]
  return sign === ',' || sign === ')'
}

/**
 * Where the single quotes of the argument at `at` close: one opens there, and they close at the first later `'`
 * after which the argument ends, so an apostrophe and a comma between them part nothing. -1 where the argument
 * stands in none: a `'` is then an apostrophe of a bare argument. One walk over the later ones, from the left.
 */
function singleQuotesClose(line: string, at: number): number {
  let close = line[at] === "'" ? line.indexOf("'", at + 1) : -1
  while (close >= 0 && !endsArgument(line, close + 1)) close = line.indexOf("'", close + 1)
  return close
}

/**
 * The arguments of a call, from its `(` at `open` to the `)` that closes it: one walk from the left, sign by
 * sign, parted at each comma outside quotes. An argument is bare or in double or single quotes, where a comma
 * parts nothing and a parenthesis closes nothing. `$name=value` is an argument by keyword and takes no place; the
 * first of a name holds. Nothing where the call is written otherwise: no `)`, a double quote that never closes,
 * signs between a closing double quote and the next comma, or more arguments than a line is read to. Where no later
 * apostrophe closes the single quotes of one argument, none closes those of a later one: with `remembers` the line
 * is not searched for one again.
 */
function argumentsOf(line: string, open: number, remembers: boolean): Call | null {
  const call: Call = { placed: [], named: new Map(), next: open + 1 }
  let noneCloses = false
  if (line[afterBlanks(line, open + 1)] === ')') return { ...call, next: afterBlanks(line, open + 1) + 1 }
  for (let count = 1; count <= PLANTUML_LIMITS.macroArguments; count++) {
    let at = afterBlanks(line, call.next)
    let keyword: string | undefined
    if (line[at] === '$') {
      let end = at + 1
      while (inAName(line.charCodeAt(end))) end++
      const equals = afterBlanks(line, end)
      if (end > at + 1 && line[equals] === '=') {
        keyword = line.slice(at + 1, end)
        at = afterBlanks(line, equals + 1)
      }
    }
    const single = noneCloses ? -1 : singleQuotesClose(line, at)
    if (remembers && single < 0 && line[at] === "'") noneCloses = true
    const quoted = line[at] === '"' || single >= 0
    let end = single >= 0 ? single : quoted ? line.indexOf('"', at + 1) : at
    if (end < 0) return null
    while (!quoted && end < line.length && !ENDS_BARE.includes(line[end])) end++
    const value = quoted ? line.slice(at + 1, end) : line.slice(at, end).trim()
    const after = afterBlanks(line, quoted ? end + 1 : end)
    if (!endsArgument(line, after)) return null
    if (keyword === undefined) call.placed.push(value)
    else if (!call.named.has(keyword)) call.named.set(keyword, value)
    call.next = after + 1
    if (line[after] === ')') return call
  }
  return null
}

/** What follows a call. `opens`: a `{`. `coloured`: a colour. `commentRunsOn`: a comment that opens with `/'` and closes on a later line. */
interface After {
  opens: boolean
  coloured: boolean
  commentRunsOn: boolean
}

/**
 * What stands after the `)` of a call: colours, the `{` that opens a zone, a semicolon, and a comment, to the end
 * of the line after `'` or between `/'` and `'/`, on this line or on a later one. Nothing where anything else stands there.
 */
function afterCall(line: string, from: number): After | null {
  const after: After = { opens: false, coloured: false, commentRunsOn: false }
  let at = afterBlanks(line, from)
  while (at < line.length && line[at] !== "'") {
    if (line.startsWith("/'", at)) {
      const close = line.indexOf("'/", at + 2)
      if (close < 0) return { ...after, commentRunsOn: true }
      at = close + 2
    } else if (line[at] === '#') {
      at = afterColour(line, at)
      after.coloured = true
    } else if (line[at] === '{' && !after.opens) {
      at++
      after.opens = true
    } else if (line[at] === ';' && !after.opens) at++
    else return null
    at = afterBlanks(line, at)
  }
  return after
}

/** A call with what follows its `)`. */
export type Called = Call & After

/**
 * The call of a line, from its `(` at `open`. Nothing where the call or what follows it is written otherwise.
 * `remembers` is false in the rows alone: the call is the same and the line is searched once more for each
 * argument that opens single quotes which nothing closes.
 */
export function callAt(line: string, open: number, remembers = true): Called | null {
  const call = argumentsOf(line, open, remembers)
  const after = call === null ? null : afterCall(line, call.next)
  return call === null || after === null ? null : { ...call, ...after }
}
