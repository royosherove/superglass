/**
 * The settings of a Terraform file that may hold a value of their own: each block `variable` and `output` with
 * the quoted texts of its `default` or `value`, and each name that `locals` sets to a quoted text or to a list
 * of them. And the lines of every heredoc, in whatever block it stands. And each name that is set to a quoted
 * text or to a heredoc outside those blocks, with whether it stands in what a resource names as its environment
 * (`Field`). The braces of the file's own form and of its JSON form are read alike. It knows no rule of a secret.
 *
 * The text is a stranger's. It is read in two walks, each letter a fixed few times, and no pattern is asked of it:
 * one walk ends a quoted text where what stands open inside it says, the other by a count alone, and the file is
 * answered by the units of both (`settingsAndHeredocs`). What a
 * walk keeps is bound by counts: of a block its first lines and levels, a few texts and the beginning of each;
 * of a heredoc one piece of its lines at a time, of a file the first pieces of its heredocs and, by a count of
 * their own, the pieces behind the first. Past a bound the block is answered
 * by what was read. A heredoc is walked to its mark whatever its length.
 */
export interface Setting {
  /** The name of the variable, the output or the local. */
  name: string
  /** Whether its block says `sensitive = true`. */
  sensitive: boolean
  /** The quoted texts, and the lines of a heredoc, that it is set to, each with its line counted from 1. */
  texts: { line: number; text: string }[]
}

/** The lines of one heredoc that are not empty, or of one piece of a long one, without the white space around them, each with its line counted from 1. */
export interface Heredoc {
  heredoc: Setting['texts']
}

/** A name outside a variable, an output and locals that is set to a quoted text or to a heredoc: a field of a resource, or a variable of its environment. */
export interface Field {
  /** The name, by its last units. Of a pair `name = "…"` and `value = "…"` in an environment: the text of `name`. */
  field: string
  /** Whether it stands inside a block or a map that a resource names as its environment, however deep. */
  environment: boolean
  /** The quoted text, or the lines of a heredoc, that it is set to, as a setting's. */
  texts: Setting['texts']
}

/** The blocks that hold one value, each with the argument that holds it; and the block whose every argument is a name of its own. */
const VALUE_OF: ReadonlyMap<string, string> = new Map([
  ['variable', 'default'],
  ['output', 'value'],
])
const LOCALS = 'locals'
const SENSITIVE = 'sensitive'

/** What a resource names its environment: a block or a map of such a name holds the variables of a function, a container or an app. */
const ENVIRONMENTS: ReadonlySet<string> = new Set([
  'environment',
  'env',
  'envs',
  'environment_variables',
  'secure_environment_variables',
  'build_environment_variables',
  'runtime_environment_variables',
  'environment_variable',
  'app_settings',
  'config_vars',
  'sensitive_config_vars',
])
/** The two names by which a block or an object of an environment says one variable. */
const PAIR_NAME = 'name'
const PAIR_VALUE = 'value'

/** How many lines of a block are read, and how many lines of a heredoc are one piece; and how many levels deep inside a block. */
export const BLOCK_LINES_MOST = 400
export const BLOCK_DEPTH_MOST = 8
/** How many texts of one block are kept, and how many units of each. */
export const TEXTS_MOST = 16
export const TEXT_MOST = 400
/** How many heredocs of a file are handed their first piece of lines, and how many pieces behind the first the heredocs of a file are handed together; the lines after them are walked alone. */
export const HEREDOCS_MOST = 64

/** How many open braces are remembered with their words (the JSON form opens three before a block's own); a deeper one is counted alone. */
const FRAMES_MOST = BLOCK_DEPTH_MOST + 4
/** How many braces and quoted texts that stand open inside one quoted text are remembered: an honest text holds a few, and one that holds more is ended by a count. */
export const OPEN_MOST = 32
/** How many words before a brace are kept: `resource`, a type and a name. */
const HEAD_WORDS = 3

/** An open brace or bracket, with the words that stood before it: `variable "name" {`, `"variable": {`, `default = [`. */
interface Frame {
  words: readonly string[]
  list: boolean
  /** Whether it is an environment by its first word, or stands inside one. */
  environment: boolean
  /** In an environment: the text that `name` is set to in it, and the texts that `value` is. */
  pair: { name?: string; value?: Setting['texts'] }
}

/** The block that the walk is inside: the frame that named it, the line it began on, and what was read of it. */
interface Block extends Setting {
  kind: string
  at: number
  from: number
}

const between = (unit: string, from: string, to: string): boolean => unit >= from && unit <= to
/** A letter of a heredoc's mark, and a letter of a bare word, which may hold dots and hyphens too (`var.region`, `10.5`). */
const inMark = (unit: string): boolean => between(unit, 'a', 'z') || between(unit, 'A', 'Z') || between(unit, '0', '9') || unit === '_'
const inWord = (unit: string): boolean => inMark(unit) || unit === '.' || unit === '-'
/** A blank between the mark that opens a heredoc and the end of its line. */
const inBlank = (unit: string): boolean => unit === ' ' || unit === '\t' || unit === '\r'
/** A unit of a heredoc's mark where it is opened: a hyphen and a letter beyond ASCII stand in a mark too. */
const inOpenedMark = (unit: string): boolean => inMark(unit) || unit === '-' || unit > '\u007f'

/** The first place from `from` on where `inside` no longer holds. */
function endOf(text: string, from: number, inside: (unit: string) => boolean): number {
  let at = from
  while (at < text.length && inside(text[at])) at += 1
  return at
}

/** Where a quoted text that begins at `from` ends by a count alone: at the first quote where every `${` before it has met a `}`, and at the line's end at the latest. */
function endByCount(text: string, from: number): number {
  let open = 0
  for (let at = from; at < text.length; at++) {
    const unit = text[at]
    if (unit === '\n') return at
    if (unit === '\\' && text[at + 1] !== '\n') at += 1
    else if (unit === '$' && text[at + 1] === '{') open += 1
    else if (unit === '}' && open > 0) open -= 1
    else if (unit === '"' && open === 0) return at
  }
  return text.length
}

/**
 * Where a quoted text that begins at `from` ends: at the first quote where nothing stands open in it, and at the line's end at the latest;
 * null where it holds more open than `OPEN_MOST`.
 * What stands open is remembered, the innermost last: `{` for the brace of an interpolation (`${`), of a directive (`%{`) and of code inside
 * one; `"` for a quoted text inside one, in which an interpolation or a directive opens again; `*` for a comment in code from a slash and
 * a star to a star and a slash, in which nothing opens and a backslash is a letter. A sign that a like sign stands before opens nothing (`$${`, `%%{`). A backslash
 * in code is not of the file's own form: it says the JSON form, whose text ends at the first quote that no backslash escapes. Each letter
 * is read once.
 */
function quoteEnd(text: string, from: number): number | null {
  const open: string[] = []
  let json = false
  /** The unit before this one, where it changes what this one means: a backslash; a `$` or a `%`, written twice where a like sign stands before it; a slash in code; a star in a comment. */
  let before = ''
  for (let at = from; at < text.length; at++) {
    const unit = text[at]
    const led = before
    before = ''
    if (unit === '\n') return at
    const top: string | undefined = json ? undefined : open.at(-1)
    if (top === '*') {
      if (unit === '/' && led === '*') open.pop()
      else if (unit === '*') before = unit
    } else if (led === '\\') continue
    else if (unit === '\\') {
      before = unit
      json ||= top === '{'
    } else if (top === '{') {
      if (unit === '}') open.pop()
      else if (unit === '{' || unit === '"' || (unit === '*' && led === '/')) open.push(unit)
      else if (unit === '/') before = unit
    } else if (unit === '"') {
      if (top === undefined) return at
      open.pop()
    } else if (unit === '{' && !json && (led === '$' || led === '%')) open.push(unit)
    else if (unit === '$' || unit === '%') before = led.startsWith(unit) ? unit + unit : unit
    if (open.length > OPEN_MOST) return null
  }
  return text.length
}

/** How many lines end in a stretch of the text. */
function lineEnds(text: string, from: number, to: number): number {
  let ends = 0
  for (let at = from; at < to; at++) if (text[at] === '\n') ends += 1
  return ends
}

/** The units of one reading of the text: with `counted` every quoted text is ended by the count alone, without it where what stands open inside it says. */
export function* settingsRead(text: string, counted: boolean): Generator<Setting | Heredoc | Field> {
  const stack: Frame[] = []
  /** Braces open beyond the frames that are remembered. */
  let over = 0
  let pending: string[] = []
  /** The word before a `=` or a `:` whose value has not come yet. */
  let key: string | null = null
  /** Set where a brace opens: the walk below reads it as either. */
  let block = null as Block | null
  /** The frame of a block that met its bound of lines: no block begins before it closes. */
  let ended: number | null = null
  let handed = 0
  /** The pieces behind the first that were handed: counted apart, so that a long heredoc takes no first piece from those after it. */
  let later = 0
  let line = 1
  /** The line on which a quoted text held more open than is remembered: that text and the texts behind it on the line are ended by the count alone, so that no text reads the line again. */
  let byCount = 0

  const quoted = (from: number): number => {
    const end = counted || line === byCount ? null : quoteEnd(text, from)
    if (end !== null) return end
    byCount = line
    return endByCount(text, from)
  }

  const answer = (read: Block): Setting | null => (read.kind === LOCALS ? null : { name: read.name, sensitive: read.sensitive, texts: read.texts })

  const told = (said: string, at: number): Setting['texts'][number] => ({ line: at, text: said.slice(0, TEXT_MOST) })

  /** A name that is set outside the three blocks. In an environment `name` and `value` of one frame are a pair: one field under the text of `name`, once both are said. */
  const field = (name: string, said: Setting['texts']): Field | null => {
    const frame = stack.at(-1)
    const environment = frame?.environment === true
    if (frame === undefined || !environment || (name !== PAIR_NAME && name !== PAIR_VALUE)) return { field: name.slice(-TEXT_MOST), environment, texts: said }
    if (name === PAIR_NAME) frame.pair.name = said[0].text
    else frame.pair.value = said
    return frame.pair.name === undefined || frame.pair.value === undefined ? null : { field: frame.pair.name, environment, texts: frame.pair.value }
  }

  /** The quoted text, or the lines of a heredoc, that `name` is set to (null: an entry of a list, which in locals stands under the name of its list). */
  const set = (name: string | null, said: Setting['texts']): Setting | Field | null => {
    if (over > 0 || said.length === 0) return null
    if (block === null) return name === null ? null : field(name, said)
    const deep = stack.length - 1 - block.at
    if (deep > BLOCK_DEPTH_MOST) return null
    if (block.kind === LOCALS) {
      const list = stack.at(-1)
      const local = name ?? (list?.list === true ? list.words.at(0) : undefined)
      return local === undefined ? null : { name: local, sensitive: false, texts: said }
    }
    const ofValue = deep === 0 ? name === VALUE_OF.get(block.kind) : stack[block.at + 1].words[0] === VALUE_OF.get(block.kind)
    if (ofValue) block.texts.push(...said.slice(0, TEXTS_MOST - block.texts.length))
    return null
  }

  const open = (list: boolean): void => {
    const words = key !== null ? [key] : list ? [] : pending
    key = null
    pending = []
    if (stack.length >= FRAMES_MOST) {
      over += 1
      return
    }
    stack.push({ words, list, environment: ENVIRONMENTS.has(words[0]) || stack.at(-1)?.environment === true, pair: {} })
    if (block !== null || ended !== null) return
    const [kind, name] = stack.flatMap((frame) => frame.words)
    const named = kind === LOCALS ? LOCALS : VALUE_OF.has(kind) ? name : undefined
    if (named !== undefined) block = { kind, name: named, at: stack.length - 1, from: line, sensitive: false, texts: [] }
  }

  const close = (): Setting | null => {
    key = null
    pending = []
    if (over > 0) {
      over -= 1
      return null
    }
    stack.pop()
    if (ended !== null && stack.length <= ended) ended = null
    if (block === null || stack.length > block.at) return null
    const read = block
    block = null
    return answer(read)
  }

  for (let i = 0; i < text.length; ) {
    const unit = text[i]
    const next = text[i + 1]
    let found: Setting | Field | null = null
    if (unit === '\n') {
      line += 1
      pending = []
      i += 1
      if (block !== null && line - block.from >= BLOCK_LINES_MOST) {
        ended = block.at
        found = answer(block)
        block = null
      }
    } else if (unit === '#' || (unit === '/' && next === '/')) {
      i = endOf(text, i, (within) => within !== '\n')
    } else if (unit === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      const to = end < 0 ? text.length : end + 2
      line += lineEnds(text, i, to)
      i = to
    } else if (unit === '"') {
      const end = quoted(i + 1)
      const said = text.slice(i + 1, end)
      i = text[end] === '"' ? end + 1 : end
      if (key !== null) found = set(key, [told(said, line)])
      else if (stack.at(-1)?.list === true) found = set(null, [told(said, line)])
      else pending = [...pending, said].slice(-HEAD_WORDS)
      key = null
    } else if (unit === '<' && next === '<') {
      const from = text[i + 2] === '-' ? i + 3 : i + 2
      const markEnd = endOf(text, from, inOpenedMark)
      /** Without the blanks around it, as the line that closes the heredoc is read. */
      const mark = text.slice(from, markEnd).trim()
      /** A heredoc opens only where the line ends behind its mark, blanks aside: elsewhere the signs and the word are passed and open nothing. */
      const behind = endOf(text, markEnd, inBlank)
      const opens = mark !== '' && (behind === text.length || text[behind] === '\n')
      const name = key
      key = null
      let end = opens ? text.indexOf('\n', behind) : -1
      i = !opens ? markEnd : end < 0 ? text.length : end
      /** The lines of the piece that is being read, and the beginning of the first piece: what the name is set to. */
      let piece: Setting['texts'] = []
      let first: Setting['texts'] | null = null
      for (let read = 1; end >= 0; read++) {
        const lineEnd = text.indexOf('\n', end + 1)
        const said = text.slice(end + 1, lineEnd < 0 ? text.length : lineEnd).trim()
        line += 1
        end = lineEnd
        i = end < 0 ? text.length : end
        const closed = said === mark
        if (!closed && said !== '') piece.push(told(said, line))
        if (closed || end < 0 || read % BLOCK_LINES_MOST === 0) {
          const isFirst = first === null
          first ??= piece.slice(0, TEXTS_MOST)
          if (piece.length > 0 && (isFirst ? handed : later) < HEREDOCS_MOST) {
            if (isFirst) handed += 1
            else later += 1
            yield { heredoc: piece }
          }
          piece = []
        }
        if (closed) break
      }
      found = set(name, first ?? [])
    } else if (inWord(unit)) {
      const end = endOf(text, i, inWord)
      const word = text.slice(i, end)
      i = end
      if (key === null) pending = [...pending, word].slice(-HEAD_WORDS)
      else if (key === SENSITIVE && word === 'true' && block !== null && over === 0 && stack.length - 1 === block.at) block.sensitive = true
      key = null
    } else if ((unit === '=' && (next === '=' || next === '>')) || ((unit === '!' || unit === '<' || unit === '>') && next === '=')) {
      i += 2
    } else if (unit === '=' || unit === ':') {
      key = pending.at(-1) ?? null
      pending = []
      i += 1
    } else if (unit === '{' || unit === '[') {
      open(unit === '[')
      i += 1
    } else if (unit === '}' || unit === ']') {
      found = close()
      i += 1
    } else {
      if (unit === ',') {
        key = null
        pending = []
      }
      i += 1
    }
    if (found !== null) yield found
  }
  const left: Setting | null = block === null ? null : answer(block)
  if (left !== null) yield left
}

/**
 * The units of the text by both readings of its quoted texts: those of the reading by what stands open inside a quoted text, then
 * those of the reading by the count alone. So a file is answered by all that either reading finds in it, and a unit that both find
 * is handed twice. Nothing of what is handed is kept: what the join holds does not grow with the file.
 */
export function* settingsAndHeredocs(text: string): Generator<Setting | Heredoc | Field> {
  yield* settingsRead(text, false)
  yield* settingsRead(text, true)
}
