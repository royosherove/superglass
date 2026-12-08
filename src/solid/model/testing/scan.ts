/**
 * A small reading of a TypeScript source, for the cases that hold this folder's rules. It tells code from
 * comments, from the text of strings and templates and from regular-expression literals. It is no parser: it
 * knows what those four need and no more, and where it cannot tell a division from a pattern it says pattern.
 */
export interface Scanned {
  /** The code alone: no comment, each string as quotes around one `_` a character, each template's text and each pattern as a blank. */
  code: string
  /** The text of every string and of every template, as it is written. */
  texts: string[]
  /** Every regular-expression literal, as it is written. */
  patterns: string[]
  /** What every `import` and every `export … from` names. */
  imports: string[]
}

const WORD_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$'
/** After one of these words a slash begins a pattern; after any other word it divides. */
const BEFORE_A_PATTERN = ['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']
/** The bracket of one of these words is followed by a statement, not by a value: a slash after it begins a pattern, as after a semicolon. */
const BEFORE_A_STATEMENT = ['if', 'while', 'for', 'with']
const A_STATEMENT_BEGINS = ';'
/** What stands in `last` after a string, a template or a pattern: a slash after it divides. */
const A_VALUE = "'"

export const isWordLetter = (letter: string | undefined): boolean => letter !== undefined && WORD_LETTERS.includes(letter)

/** A slash begins a pattern at the start, after a sign that no value ends with, and after a word that takes a value. */
function beginsPattern(last: string): boolean {
  if (last === '' || BEFORE_A_PATTERN.includes(last)) return true
  return !isWordLetter(last[last.length - 1]) && last !== ')' && last !== ']' && last !== A_VALUE
}

/** Where the pattern that begins at `from` ends, its flags included; -1 where its line ends first. */
function patternEnd(source: string, from: number): number {
  let inClass = false
  for (let at = from + 1; at < source.length && source[at] !== '\n'; at++) {
    const letter = source[at]
    if (letter === '\\') at++
    else if (letter === '[') inClass = true
    else if (letter === ']') inClass = false
    else if (letter === '/' && !inClass) {
      let end = at + 1
      while (isWordLetter(source[end])) end++
      return end
    }
  }
  return -1
}

/** The letters an escape takes in a source, the backslash included. */
function escapeLength(source: string, at: number): number {
  if (source[at + 1] === 'x') return 4
  if (source[at + 1] !== 'u') return 2
  return source[at + 2] === '{' ? source.indexOf('}', at) - at + 1 : 6
}

export function scanSource(source: string): Scanned {
  const code: string[] = []
  const texts: string[] = []
  const patterns: string[] = []
  const imports: string[] = []
  /** The last word of the code, or its last sign. */
  let last = ''
  /** The word before each round bracket that is open. */
  const brackets: string[] = []
  /** The depth of braces at which the expression of each open template began. */
  const templates: number[] = []
  let depth = 0
  let at = 0

  const say = (piece: string, as: string): void => {
    code.push(piece)
    last = as
  }

  /** A string from after its opening quote: its text, and one `_` for each character it holds. */
  const readString = (quote: string): void => {
    const from = at
    let letters = 0
    while (at < source.length && source[at] !== quote && source[at] !== '\n') {
      at += source[at] === '\\' ? escapeLength(source, at) : 1
      letters++
    }
    const text = source.slice(from, at)
    at++
    texts.push(text)
    if (last === 'from' || last === 'import') imports.push(text)
    say(`'${'_'.repeat(letters)}'`, A_VALUE)
  }

  /** A template's text from `at` to its end or to its next expression, whose code is read as code. */
  const readTemplate = (): void => {
    const from = at
    while (at < source.length && source[at] !== '`' && !(source[at] === '$' && source[at + 1] === '{')) at += source[at] === '\\' ? 2 : 1
    texts.push(source.slice(from, at))
    if (source[at] === '`') {
      at++
      say(' ', A_VALUE)
      return
    }
    at += 2
    templates.push(depth)
    say(' ', '(')
  }

  while (at < source.length) {
    const letter = source[at]
    const next = source[at + 1]
    if (letter === '/' && next === '/') {
      while (at < source.length && source[at] !== '\n') at++
    } else if (letter === '/' && next === '*') {
      const end = source.indexOf('*/', at + 2)
      at = end < 0 ? source.length : end + 2
      code.push(' ')
    } else if (letter === "'" || letter === '"') {
      at++
      readString(letter)
    } else if (letter === '`') {
      at++
      readTemplate()
    } else if (letter === '/' && beginsPattern(last) && patternEnd(source, at) > at) {
      const end = patternEnd(source, at)
      patterns.push(source.slice(at, end))
      at = end
      say(' ', A_VALUE)
    } else if (isWordLetter(letter)) {
      let end = at
      while (isWordLetter(source[end])) end++
      say(source.slice(at, end), source.slice(at, end))
      at = end
    } else if (letter === '}' && templates[templates.length - 1] === depth) {
      templates.pop()
      at++
      readTemplate()
    } else {
      if (letter === '{') depth++
      if (letter === '}') depth--
      if (letter === '(') brackets.push(last)
      code.push(letter)
      if (letter === ')') last = BEFORE_A_STATEMENT.includes(brackets.pop() ?? '') ? A_STATEMENT_BEGINS : letter
      else if (letter.trim() !== '') last = letter
      at++
    }
  }
  return { code: code.join(''), texts, patterns, imports }
}
