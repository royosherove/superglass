import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'

/**
 * The app's own reader of YAML: a counted part of the language, read in one pass, within bounds. A text may be a
 * stranger's, so what the reader does not know is refused by its name and its line, never guessed: an anchor, an
 * alias, a tag, a merge key, a second document, braces with content, a text over several lines outside a block,
 * a tab at a line's start, a key in quotation marks, a key twice in one mapping.
 *
 * What it reads: mappings and lists in blocks, texts on one line (plain, or in single or double quotation
 * marks), block texts after `|`, `|-`, `>` and `>-`, a list in brackets on one line, `[]`, `{}` and comments.
 * A mapping is handed on as its entries in the text's order, never as an object: a key may be "__proto__".
 */

/** A text as it was written. `plain`: it stood without quotation marks and outside a block, so it may be a number, true, false or nothing. */
export interface YamlText {
  kind: 'text'
  text: string
  plain: boolean
  line: number
}

export interface YamlEntry {
  key: string
  line: number
  value: YamlValue
}

export interface YamlMap {
  kind: 'map'
  entries: YamlEntry[]
  line: number
}

export interface YamlList {
  kind: 'list'
  items: YamlValue[]
  line: number
}

export type YamlValue = YamlText | YamlMap | YamlList

/** A form of YAML that the reader knows by name and does not read. */
export type YamlForm = 'anchor' | 'alias' | 'tag' | 'mergeKey' | 'document' | 'directive' | 'braces' | 'flowInFlow' | 'flowOpen' | 'multiLine' | 'tab' | 'quotedKey' | 'questionKey' | 'blockHeader'

/** Why a line is no YAML at all. */
export type YamlFault = 'quote' | 'escape' | 'indent' | 'noKey' | 'colon' | 'after' | 'begins'

/** Why a text was not read, with the line that it was met on. `mark`: what a text may not begin with. */
export type YamlRefused =
  | { refused: 'form'; form: YamlForm; line: number }
  | { refused: 'twice'; key: string; line: number }
  | { refused: 'fault'; fault: YamlFault; line: number; mark?: string }
  | { refused: 'bound'; bound: keyof YamlLimits; line: number }

/** What a text holds; `value` is null where it holds nothing but comments and blank lines. */
export type YamlRead = { value: YamlValue | null } | YamlRefused

/** How the reading of a text ends early: it is caught where the reading began. */
class Refusal extends Error {
  readonly refused: YamlRefused
  constructor(refused: YamlRefused) {
    super(refused.refused)
    this.refused = refused
  }
}

/** What a backslash and one letter stand for between double quotation marks. */
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['0', '\0'],
  ['a', '\x07'],
  ['b', '\b'],
  ['t', '\t'],
  ['\t', '\t'],
  ['n', '\n'],
  ['v', '\v'],
  ['f', '\f'],
  ['r', '\r'],
  ['e', '\x1b'],
  [' ', ' '],
  ['"', '"'],
  ['/', '/'],
  ['\\', '\\'],
  ['N', '\x85'],
  ['_', '\xa0'],
  ['L', '\u2028'],
  ['P', '\u2029'],
])

/** How many letters of hexadecimal follow `\x`, `\u` and `\U`. */
const HEX_AFTER: ReadonlyMap<string, number> = new Map([
  ['x', 2],
  ['u', 4],
  ['U', 8],
])

/** The four block headers that are read: which fold their lines, and which drop the line break at their end. */
const BLOCK_HEADERS: ReadonlyMap<string, { folded: boolean; strip: boolean }> = new Map([
  ['|', { folded: false, strip: false }],
  ['|-', { folded: false, strip: true }],
  ['>', { folded: true, strip: false }],
  ['>-', { folded: true, strip: true }],
])

/** YAML's blanks are the space and the tab: every other mark that looks like one is a letter of a key or of a text. */
const isBlank = (letter: string | undefined): boolean => letter === ' ' || letter === '\t'
/** A text without the blanks at its end. */
const withoutBlanksAfter = (text: string): string => {
  let end = text.length
  while (isBlank(text[end - 1])) end -= 1
  return text.slice(0, end)
}
/** Whether a mark stands alone: the line ends after it, or a blank follows. */
const standsAlone = (text: string, after: number): boolean => after >= text.length || isBlank(text[after])
/** Whether what is left of a line from `from` on is nothing, or a comment: a "#" at the line's start or after a blank. */
const isRest = (text: string, from: number): boolean => {
  let index = from
  while (isBlank(text[index])) index += 1
  return index >= text.length || (text[index] === '#' && (index === 0 || isBlank(text[index - 1])))
}

/** The lines of a block text as one text: `rows` are its lines without their indentation, '' for an empty one. */
function blockText(rows: string[], { folded, strip }: { folded: boolean; strip: boolean }): string {
  let last = rows.length - 1
  while (last >= 0 && rows[last] === '') last -= 1
  if (last < 0) return ''
  let text = ''
  let at = 0
  for (; rows[at] === ''; at += 1) text += '\n'
  for (;;) {
    text += rows[at]
    let next = at + 1
    while (next <= last && rows[next] === '') next += 1
    if (next > last) break
    const empty = next - at - 1
    // Two lines of a folded text that both begin at the text's own indentation are one line with a blank between.
    const joins = folded && !isBlank(rows[at][0]) && !isBlank(rows[next][0])
    text += (joins ? (empty === 0 ? ' ' : '') : '\n') + '\n'.repeat(empty)
    at = next
  }
  return strip ? text : `${text}\n`
}

/**
 * What a YAML text holds, or why it is not read. It never throws, and reads each letter a fixed few times: the
 * time of a reading grows with the length of the text and with nothing else.
 */
export function readYaml(text: string, limits: YamlLimits = YAML_LIMITS): YamlRead {
  if (text.length > limits.letters) return { refused: 'bound', bound: 'letters', line: 1 }
  const lines = (text.startsWith('\ufeff') ? text.slice(1) : text).split(/\r\n|\r|\n/)
  if (lines.length > limits.lines) return { refused: 'bound', bound: 'lines', line: limits.lines + 1 }
  /** Where each line's own text begins: a list's dash may be taken off a line, and its rest then begins further in. */
  const begins: number[] = []
  let at = 0
  let values = 0

  const stop = (refused: YamlRefused): never => {
    throw new Refusal(refused)
  }
  const form = (which: YamlForm, line: number): never => stop({ refused: 'form', form: which, line })
  const fault = (which: YamlFault, line: number, mark?: string): never => stop({ refused: 'fault', fault: which, line, ...(mark === undefined ? {} : { mark }) })
  /** Counts one more value. `depth`: for a mapping or a list, how many of them it stands inside, itself counted. */
  const counted = (line: number, depth = 0): void => {
    values += 1
    if (values > limits.values) stop({ refused: 'bound', bound: 'values', line })
    if (depth > limits.depth) stop({ refused: 'bound', bound: 'depth', line })
  }

  /** How far a line is indented. A line that is a document's mark or a directive, or that is indented with a tab, is refused here. */
  const indentOf = (index: number): number => {
    const known = begins[index]
    if (known !== undefined) return known
    const line = lines[index]
    let indent = 0
    while (line[indent] === ' ') indent += 1
    if (line[indent] === '\t') form('tab', index + 1)
    if (indent === 0) {
      if ((line.startsWith('---') || line.startsWith('...')) && standsAlone(line, 3)) form('document', index + 1)
      if (line.startsWith('%')) form('directive', index + 1)
    }
    begins[index] = indent
    return indent
  }
  const textOf = (index: number): string => lines[index].slice(indentOf(index))
  /** Whether a line holds nothing, or a comment alone. */
  const isEmpty = (index: number): boolean => isRest(lines[index], 0)
  /** Passes over empty lines; false at the text's end. */
  const more = (): boolean => {
    while (at < lines.length && isEmpty(at)) at += 1
    return at < lines.length
  }

  /** A text between double quotation marks that begin at `from`: what it says, and where the line goes on after it. */
  const doubleQuoted = (line: string, from: number, lineNumber: number): [text: string, after: number] => {
    let said = ''
    for (let index = from + 1; index < line.length; index += 1) {
      const letter = line[index]
      if (letter === '"') return [said, index + 1]
      if (letter !== '\\') {
        said += letter
        continue
      }
      index += 1
      const escaped = line[index]
      const plain = ESCAPES.get(escaped)
      const hex = HEX_AFTER.get(escaped)
      if (plain !== undefined) said += plain
      else if (hex !== undefined && /^[0-9a-fA-F]+$/.test(line.slice(index + 1, index + 1 + hex)) && index + hex < line.length) {
        const code = Number.parseInt(line.slice(index + 1, index + 1 + hex), 16)
        if (code > 0x10ffff) fault('escape', lineNumber)
        said += String.fromCodePoint(code)
        index += hex
      } else fault('escape', lineNumber)
    }
    return fault('quote', lineNumber)
  }

  /** A text between single quotation marks that begin at `from`: two of them inside it are one. */
  const singleQuoted = (line: string, from: number, lineNumber: number): [text: string, after: number] => {
    let said = ''
    for (let index = from + 1; index < line.length; index += 1) {
      if (line[index] !== "'") said += line[index]
      else if (line[index + 1] === "'") {
        said += "'"
        index += 1
      } else return [said, index + 1]
    }
    return fault('quote', lineNumber)
  }

  /** A form that a value or a key may not begin with, refused by its name. */
  const refuseItsBeginning = (line: string, from: number, lineNumber: number): void => {
    const letter = line[from]
    if (letter === '&') form('anchor', lineNumber)
    if (letter === '*') form('alias', lineNumber)
    if (letter === '!') form('tag', lineNumber)
    if (letter === '?' && standsAlone(line, from + 1)) form('questionKey', lineNumber)
    if (letter === '|' || letter === '>') form('blockHeader', lineNumber)
    if (letter === '@' || letter === '`' || letter === '%' || letter === ',' || letter === ']' || letter === '}') fault('begins', lineNumber, letter)
    if ((letter === '-' || letter === ':') && standsAlone(line, from + 1)) fault('begins', lineNumber, letter)
  }

  /** A plain text that begins at `from` and ends before one of `ends`, before a comment, or with the line. */
  const plainText = (line: string, from: number, lineNumber: number, ends: string): [value: YamlText, after: number] => {
    refuseItsBeginning(line, from, lineNumber)
    let end = from
    for (; end < line.length; end += 1) {
      const letter = line[end]
      if (ends.includes(letter)) break
      if (letter === '#' && isBlank(line[end - 1])) break
      if (letter === ':' && standsAlone(line, end + 1)) fault('colon', lineNumber)
      if (ends !== '' && (letter === '[' || letter === '{')) form('flowInFlow', lineNumber)
    }
    return [{ kind: 'text', text: withoutBlanksAfter(line.slice(from, end)), plain: true, line: lineNumber }, end]
  }

  /** One text of a line, quoted or plain, that begins at `from`. */
  const oneText = (line: string, from: number, lineNumber: number, ends: string): [value: YamlText, after: number] => {
    const quote = line[from]
    if (quote !== '"' && quote !== "'") return plainText(line, from, lineNumber, ends)
    const [text, after] = quote === '"' ? doubleQuoted(line, from, lineNumber) : singleQuoted(line, from, lineNumber)
    return [{ kind: 'text', text, plain: false, line: lineNumber }, after]
  }

  /** A list between brackets on one line; `from` is its opening bracket. */
  const bracketList = (line: string, from: number, lineNumber: number, depth: number): [value: YamlList, after: number] => {
    counted(lineNumber, depth)
    const items: YamlValue[] = []
    let index = from + 1
    for (;;) {
      while (isBlank(line[index])) index += 1
      if (index >= line.length) return form('flowOpen', lineNumber)
      if (line[index] === ']') return [{ kind: 'list', items, line: lineNumber }, index + 1]
      if (line[index] === '[' || line[index] === '{') form('flowInFlow', lineNumber)
      const [item, after] = oneText(line, index, lineNumber, ',]')
      counted(lineNumber)
      items.push(item)
      index = after
      while (isBlank(line[index])) index += 1
      if (line[index] === ',') index += 1
      else if (line[index] !== ']') return index >= line.length ? form('flowOpen', lineNumber) : fault('after', lineNumber)
    }
  }

  /** A value that stands whole on its line, from `from` on. */
  const inline = (line: string, from: number, lineNumber: number, depth: number): YamlValue => {
    let value: YamlValue
    let after: number
    if (line[from] === '[') [value, after] = bracketList(line, from, lineNumber, depth)
    else if (line[from] === '{') {
      after = from + 1
      while (isBlank(line[after])) after += 1
      if (line[after] !== '}') form('braces', lineNumber)
      counted(lineNumber, depth)
      value = { kind: 'map', entries: [], line: lineNumber }
      after += 1
    } else {
      ;[value, after] = oneText(line, from, lineNumber, '')
      counted(lineNumber)
    }
    if (!isRest(line, after)) fault('after', lineNumber)
    return value
  }

  /** Where the colon of a key stands in a line's text; -1 where the line begins with no plain key. */
  const colonOfKey = (line: string): number => {
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === ':' && standsAlone(line, index + 1)) return index
      if (line[index] === '#' && (index === 0 || isBlank(line[index - 1]))) return -1
    }
    return -1
  }

  /** A block text under the header `header`, whose own line is indented by `under`; `at` stands on the line after the header. */
  const block = (header: string, under: number, lineNumber: number): YamlText => {
    const how = BLOCK_HEADERS.get(header)
    if (how === undefined) return /^[|>][-+0-9]*$/.test(header) ? form('blockHeader', lineNumber) : fault('after', lineNumber)
    counted(lineNumber)
    const rows: string[] = []
    let indent: number | undefined
    for (; at < lines.length; at += 1) {
      const line = lines[at]
      let spaces = 0
      while (line[spaces] === ' ') spaces += 1
      if (spaces === line.length) {
        rows.push(indent === undefined ? '' : line.slice(indent))
        continue
      }
      if (indent === undefined ? spaces <= under : spaces < indent) {
        if (line[spaces] === '\t') form('tab', at + 1)
        break
      }
      indent ??= spaces
      rows.push(line.slice(indent))
    }
    return { kind: 'text', text: blockText(rows, how), plain: false, line: lineNumber }
  }

  /**
   * The value after a key's colon or a list's dash. `line`, `from`: the line's text and where the value would
   * begin on it; `under`: how far the key or the dash is indented; `ofKey`: it is a key's value, which may be a
   * list at the key's own indentation and may not be a mapping on the key's line.
   */
  const valueAfter = (line: string, from: number, under: number, ofKey: boolean, depth: number): YamlValue => {
    const lineNumber = at + 1
    if (isRest(line, from)) {
      at += 1
      if (more()) {
        const next = indentOf(at)
        if (next > under) return node(next, depth)
        if (ofKey && next === under && textOf(at).startsWith('-') && standsAlone(textOf(at), 1)) return list(under, depth)
      }
      counted(lineNumber)
      return { kind: 'text', text: '', plain: true, line: lineNumber }
    }
    if (line[from] === '|' || line[from] === '>') {
      const comment = line.indexOf(' #', from)
      at += 1
      return block(withoutBlanksAfter(line.slice(from, comment < 0 ? undefined : comment)), under, lineNumber)
    }
    if (ofKey) {
      at += 1
      return inline(line, from, lineNumber, depth)
    }
    // What follows a dash is a line of its own, indented to where it begins: a text, a mapping's first key or another dash.
    begins[at] = indentOf(at) + from
    return node(begins[at], depth)
  }

  /** After a value that ended: the next line may not be indented deeper than `under`. Right under a text's own line, such a line would be the text going on. */
  const endsThere = (value: YamlValue, under: number): void => {
    if (more() && indentOf(at) > under) {
      if (value.kind === 'text' && value.line === at) form('multiLine', at + 1)
      fault('indent', at + 1)
    }
  }

  /** Whether a line begins with a text in quotation marks. Where a colon follows that text, it is a key in quotation marks: refused. */
  const beginsQuoted = (line: string, lineNumber: number): boolean => {
    const quote = line[0]
    if (quote !== '"' && quote !== "'") return false
    const [, after] = quote === '"' ? doubleQuoted(line, 0, lineNumber) : singleQuoted(line, 0, lineNumber)
    let colon = after
    while (isBlank(line[colon])) colon += 1
    if (line[colon] === ':' && standsAlone(line, colon + 1)) form('quotedKey', lineNumber)
    return true
  }
  /** Whether a line begins with what no plain key begins with, and may still be a value. A form that neither begins with is refused here. */
  const beginsNoKey = (line: string, lineNumber: number): boolean => {
    if (beginsQuoted(line, lineNumber) || line[0] === '[' || line[0] === '{') return true
    refuseItsBeginning(line, 0, lineNumber)
    return false
  }

  /** A mapping whose keys are indented by `indent`; `at` stands on its first key. Every key is asked what the first is. */
  const map = (indent: number, depth: number): YamlMap => {
    const first = at + 1
    counted(first, depth)
    const entries: YamlEntry[] = []
    const seen = new Set<string>()
    do {
      const line = textOf(at)
      const lineNumber = at + 1
      const colon = beginsNoKey(line, lineNumber) ? -1 : colonOfKey(line)
      if (colon < 0) fault('noKey', lineNumber)
      const key = withoutBlanksAfter(line.slice(0, colon))
      if (key === '<<') form('mergeKey', lineNumber)
      if (seen.has(key)) stop({ refused: 'twice', key, line: lineNumber })
      seen.add(key)
      let from = colon + 1
      while (isBlank(line[from])) from += 1
      const value = valueAfter(line, from, indent, true, depth + 1)
      entries.push({ key, line: lineNumber, value })
      endsThere(value, indent)
    } while (more() && indentOf(at) === indent && !(textOf(at).startsWith('-') && standsAlone(textOf(at), 1)))
    return { kind: 'map', entries, line: first }
  }

  /** A list whose dashes are indented by `indent`; `at` stands on its first dash. */
  const list = (indent: number, depth: number): YamlList => {
    const first = at + 1
    counted(first, depth)
    const items: YamlValue[] = []
    do {
      const line = textOf(at)
      let from = 1
      while (isBlank(line[from])) from += 1
      const item = valueAfter(line, from, indent, false, depth + 1)
      items.push(item)
      endsThere(item, indent)
    } while (more() && indentOf(at) === indent && textOf(at).startsWith('-') && standsAlone(textOf(at), 1))
    return { kind: 'list', items, line: first }
  }

  /** The value that begins on the line where `at` stands, which is indented by `indent`. */
  const node = (indent: number, depth: number): YamlValue => {
    const line = textOf(at)
    const lineNumber = at + 1
    if (line.startsWith('-') && standsAlone(line, 1)) return list(indent, depth)
    if (!beginsNoKey(line, lineNumber) && colonOfKey(line) >= 0) return map(indent, depth)
    at += 1
    return inline(line, 0, lineNumber, depth)
  }

  try {
    // A first line of three dashes begins the one document: it is passed over.
    if (/^---[ \t]*(#.*)?$/.test(lines[0])) at = 1
    if (!more()) return { value: null }
    const top = indentOf(at)
    const value = node(top, 1)
    if (more()) {
      if (value.kind === 'text' && value.line === at) form('multiLine', at + 1)
      fault(value.kind === 'map' && indentOf(at) === top ? 'noKey' : 'indent', at + 1)
    }
    return { value }
  } catch (error) {
    if (error instanceof Refusal) return error.refused
    throw error
  }
}
