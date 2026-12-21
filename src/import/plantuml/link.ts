import type { ArrowHead, DashStyle } from '../../model/types'

/** How an end of a link or the name of a declared shape is written. */
export type Form = 'bare' | 'quoted' | 'component' | 'usecase' | 'actor' | 'interface'

/** A name as it is written at one place of a line, and where the line goes on after it. */
export type Term = { name: string; form: Form; next: number }

/** The star in brackets, `[*]`: the start or the end of a state diagram. It is no name. */
export type Star = { marker: 'star'; next: number }

/** An end that only a diagram of a kind that is not opened has: `(*)` of an activity diagram. */
type Mark = { marker: 'activity'; next: number }

const isBlank = (sign: string | undefined): boolean => sign === ' ' || sign === '\t'

/** The first place from `at` on that holds no blank. */
export function afterBlanks(line: string, at: number): number {
  let next = at
  while (isBlank(line[next])) next++
  return next
}

/** Where a colour that begins at `at` ends: at a blank, at `{` or at the end of the line. */
export function afterColour(line: string, at: number): number {
  let end = at
  while (end < line.length && line[end] !== ' ' && line[end] !== '\t' && line[end] !== '{') end++
  return end
}

const DOT = 46

/** Whether a sign may stand in a name that is written bare: a letter, a digit, `_`, `$`, or any sign past ASCII. */
function inAName(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36 || code > 127
}

/** Where a bare name that begins at `at` ends. One dot between two signs of a name is part of it. */
function bareEnd(line: string, at: number): number {
  let end = at
  while (end < line.length) {
    const code = line.charCodeAt(end)
    if (inAName(code) || (code === DOT && end > at && inAName(line.charCodeAt(end + 1)))) end++
    else break
  }
  return end
}

/** The words between the sign at `at` and the next `close`. */
function enclosed(line: string, at: number, close: string, form: Form): Term | null {
  const end = line.indexOf(close, at + 1)
  const name = end < 0 ? '' : line.slice(at + 1, end).trim()
  return name === '' ? null : { name, form, next: end + 1 }
}

/** A name in quotes or a bare one. */
function named(line: string, at: number, form: Form): Term | null {
  if (line[at] === '"') return enclosed(line, at, '"', form)
  const end = bareEnd(line, at)
  return end > at ? { name: line.slice(at, end), form, next: end } : null
}

/** The name that is written at `at`: `"words"`, `[A]`, `(B)`, `:C:`, `() D` or a bare word. */
export function termAt(line: string, at: number): Term | Star | Mark | null {
  const sign = line[at]
  if (sign === '[') return line.startsWith('[*]', at) ? { marker: 'star', next: at + 3 } : enclosed(line, at, ']', 'component')
  if (sign === ':') return enclosed(line, at, ':', 'actor')
  if (sign !== '(') return named(line, at, sign === '"' ? 'quoted' : 'bare')
  if (line[at + 1] === ')') return named(line, afterBlanks(line, at + 2), 'interface')
  if (line[at + 1] !== '*') return enclosed(line, at, ')', 'usecase')
  const close = line.indexOf(')', at)
  return close < 0 ? null : { marker: 'activity', next: close + 1 }
}

/** Whether the word stands at `at`, with a blank or the end of the line after it. */
export function wordAt(line: string, at: number, word: string): boolean {
  return line.startsWith(word, at) && (at + word.length === line.length || isBlank(line[at + word.length]))
}

/** The arrow of a link as a connector wears it. */
export interface Arrow {
  arrowStart: ArrowHead
  arrowEnd: ArrowHead
  dash: DashStyle
  /** `[hidden]`: the link draws nothing. */
  hidden: boolean
  /** Something of its looks is not carried: a colour, a thickness, an end that became plain. */
  styled: boolean
  /** Written as a sequence diagram writes a message: one or two dashes with one head, single or doubled, and a cross where the message is lost. */
  plain: boolean
  next: number
}

const LINE_SIGNS = '-.=~'
/** Signs that are always part of an end. */
const END_SIGNS = '<>|*#+^{}'
/** Signs that are part of an end only where a line sign, a blank or an end sign stands beside them: they are letters and brackets of names too. */
const MAYBE_END_SIGNS = 'ox0()'
const BECOMES_PLAIN = '#+x{}|()'
const DIRECTIONS: ReadonlySet<string> = new Set(['u', 'up', 'd', 'do', 'down', 'l', 'le', 'left', 'r', 'ri', 'right'])
const PLAIN = /^(?:--?>>?x?|x?<<?--?)$/
const LONGEST_DIRECTION = 5

const holdsAny = (signs: string, any: string): boolean => [...signs].some((sign) => any.includes(sign))

/** What the signs of one end become: with `<`, `>` or `^` an arrow, with a sign of another notation plain, else a dot. */
function headOf(signs: string): { head: ArrowHead; becamePlain: boolean } {
  if (signs === '') return { head: 'none', becamePlain: false }
  if (holdsAny(signs, '<>^')) return { head: 'arrow', becamePlain: false }
  return holdsAny(signs, BECOMES_PLAIN) ? { head: 'none', becamePlain: true } : { head: 'dot', becamePlain: false }
}

/** Where a direction word (`up`, `ri`) that begins at `at` ends, where a line sign follows it; else `at`. */
function afterDirection(line: string, at: number): number {
  let end = at
  while (end - at <= LONGEST_DIRECTION && line.charCodeAt(end) >= 97 && line.charCodeAt(end) <= 122) end++
  return DIRECTIONS.has(line.slice(at, end)) && end < line.length && LINE_SIGNS.includes(line[end]) ? end : at
}

/** Where the signs of the end at the right of a line end: two at the most. */
function afterRightEnd(line: string, at: number): number {
  let end = at
  while (end < line.length && end - at < 2) {
    const after = line[end + 1]
    if (END_SIGNS.includes(line[end]) || (MAYBE_END_SIGNS.includes(line[end]) && (after === undefined || isBlank(after) || END_SIGNS.includes(after)))) end++
    else break
  }
  return end
}

/**
 * The arrow that begins at `at`, read sign by sign from the left: the signs of its left end (two at the most),
 * its line (`-` `=` solid, `.` dashed, `~` dotted) with a direction word or `[words]` inside it, the signs of
 * its right end. Null where no line sign stands there.
 */
export function arrowAt(line: string, at: number): Arrow | null {
  let next = at
  while (next < line.length && next - at < 2 && (END_SIGNS.includes(line[next]) || MAYBE_END_SIGNS.includes(line[next]))) next++
  const left = headOf(line.slice(at, next))
  let dash: DashStyle = 'solid'
  let signs = 0
  let hidden = false
  let styled = false
  while (next < line.length) {
    const sign = line[next]
    if (LINE_SIGNS.includes(sign)) {
      if (sign === '.') dash = 'dashed'
      else if (sign === '~') dash = 'dotted'
      signs++
      next++
    } else if (sign === '[' && signs > 0) {
      const close = line.indexOf(']', next)
      if (close < 0) return null
      for (const word of line.slice(next + 1, close).split(',')) {
        const said = word.trim().toLowerCase()
        if (said === 'hidden') hidden = true
        else if (said === 'dashed' || said === 'dotted') dash = said
        else if (said !== '') styled = true
      }
      next = close + 1
    } else {
      const on = signs > 0 ? afterDirection(line, next) : next
      if (on === next) break
      next = on
    }
  }
  if (signs === 0) return null
  const rightFrom = next
  next = afterRightEnd(line, next)
  const right = headOf(line.slice(rightFrom, next))
  return {
    arrowStart: left.head,
    arrowEnd: right.head,
    dash,
    hidden,
    styled: styled || left.becamePlain || right.becamePlain,
    plain: PLAIN.test(line.slice(at, next)),
    next,
  }
}
