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
const endsArgument = (line: string, at: number): boolean => line[afterBlanks(line, at)] === ',' || line[afterBlanks(line, at)] === ')'

/** Whether the argument at `at` stands in single quotes: one opens there, closes, and the argument ends. Any other `'` is an apostrophe of a bare argument. */
function inSingleQuotes(line: string, at: number): boolean {
  const close = line[at] === "'" ? line.indexOf("'", at + 1) : -1
  return close >= 0 && endsArgument(line, close + 1)
}

/**
 * The arguments of a call, from its `(` at `open` to the `)` that closes it: one walk from the left, sign by
 * sign, parted at each comma outside quotes. An argument is bare or in double or single quotes, where a comma
 * parts nothing and a parenthesis closes nothing. `$name=value` is an argument by keyword and takes no place; the
 * first of a name holds. Nothing where the call is written otherwise: no `)`, a double quote that never closes,
 * signs between a closing double quote and the next comma, or more arguments than a line is read to.
 */
function argumentsOf(line: string, open: number): Call | null {
  const call: Call = { placed: [], named: new Map(), next: open + 1 }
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
    const quoted = line[at] === '"' || inSingleQuotes(line, at)
    let end = quoted ? line.indexOf(line[at], at + 1) : at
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

/**
 * What stands after the `)` of a call: colours, the `{` that opens a zone, a semicolon, and a comment, to the end
 * of the line after `'` or between `/'` and `'/`. Nothing where anything else stands there.
 */
function afterCall(line: string, from: number): { opens: boolean; coloured: boolean } | null {
  const after = { opens: false, coloured: false }
  let at = afterBlanks(line, from)
  while (at < line.length && line[at] !== "'") {
    if (line.startsWith("/'", at)) {
      const close = line.indexOf("'/", at + 2)
      if (close < 0) return null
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

/** A call with what follows its `)`. Nothing where either is written otherwise. */
export function callAt(line: string, open: number): (Call & { opens: boolean; coloured: boolean }) | null {
  const call = argumentsOf(line, open)
  const after = call === null ? null : afterCall(line, call.next)
  return call === null || after === null ? null : { ...call, ...after }
}
