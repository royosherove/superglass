/**
 * The selectors of a picture's style sheet, read and matched by the reader of pictures itself.
 *
 * A picture is a stranger's file, and one selector can keep a browser's own matching busy for minutes. So no
 * selector of a picture is handed to the browser. A small set of forms is read here, in one pass over the
 * letters, and matched by a walk in which every element draws on the picture's budget before it is held
 * against a part of the selector.
 *
 * The set: selectors in a list by commas; in each, compounds joined by blank space (an ancestor), `>` (the
 * parent), `+` (the element before) or `~` (an element before); a compound is a tag or `*`, then any of
 * `.class`, `#id`, `[attr]`, `[attr=value]`, `:first-child`, `:last-child`, `:only-child`, `:nth-child()`,
 * `:nth-last-child()`, `:root`, and `:not()` around one compound that holds no `:not()`. A selector with
 * anything else in it is outside the set and is left out.
 */

import type { SvgElement, SvgNode } from './svgTree'

/** Letters gone through for one step of a picture's budget. */
export const LETTERS_A_STEP = 8

/** What is read of the selectors of one rule: a rule that names more is left out unread. */
export const MOST = { letters: 1000, compounds: 32, selectors: 100 } as const

/** No element has so many others beside it: a larger number in `:nth-child()` says the same. */
const MOST_COUNTED = 1_000_000_000

/**
 * What a still picture never is. A selector that asks for one of these selects nothing, so it is passed over
 * without a word. (`:link` is not among them: a link in a picture is one.)
 */
const STATES = new Set(['hover', 'active', 'focus', 'focus-visible', 'focus-within', 'visited', 'target', 'checked', 'disabled'])

/** `:nth-child(an+b)`: the places b, b+a, b+2a… among the elements under the parent, counted from its first or its last. */
interface Counted {
  fromEnd: boolean
  a: number
  b: number
}

const FIRST: Counted = { fromEnd: false, a: 0, b: 1 }
const LAST: Counted = { fromEnd: true, a: 0, b: 1 }

interface Attribute {
  name: string
  /** Null where the attribute only has to be there. */
  value: string | null
}

/** What one element is held against. */
interface Compound {
  /** Empty for any tag. */
  tag: string
  ids: string[]
  classes: string[]
  attributes: Attribute[]
  counted: Counted[]
  root: boolean
  /** The compounds that the element must not be. */
  not: Compound[]
  specificity: number
  /** What holding it against one element draws on the budget: the longer it is, the more there is to compare. */
  cost: number
}

/** Where what stands on the left of a compound is looked for: up the ancestors, at the parent, at the element before, back through the elements before. */
type Joined = 'ancestor' | 'parent' | 'next' | 'before'

interface Link {
  compound: Compound
  /** How it is joined to the compound on its left; null for the first. */
  joined: Joined | null
}

/** One selector of the set, as it was read. */
export interface Selector {
  /** Its compounds, from left to right. */
  links: readonly Link[]
  specificity: number
}

export interface SelectorsRead {
  /** The selectors of the list that can select something. */
  selectors: Selector[]
  /** Something of the list is outside the set, or the list is over a bound, and was left out. */
  outside: boolean
}

/* ------------------------------------------------------------------ letters */

const code = (letter: string): number => letter.charCodeAt(0)

const END = -1
const NO_QUOTE = -2
const [TAB, LINE, FORM, RETURN, SPACE] = [9, 10, 12, 13, 32]
const [QUOTE, APOSTROPHE, BACKSLASH] = [code('"'), code("'"), code('\\')]
const [OPEN, CLOSE, SQUARE_OPEN, SQUARE_CLOSE] = [code('('), code(')'), code('['), code(']')]
const [STAR, COMMA, DOT, HASH, COLON, EQUALS, PLUS, MINUS, UNDERSCORE] = [code('*'), code(','), code('.'), code('#'), code(':'), code('='), code('+'), code('-'), code('_')]
const [ZERO, NINE, SMALL_A, SMALL_Z, CAPITAL_A, CAPITAL_Z, SMALL_N, CAPITAL_N] = [code('0'), code('9'), code('a'), code('z'), code('A'), code('Z'), code('n'), code('N')]
/** From here on a letter is not one of ASCII: any of them may stand in a name. */
const PAST_ASCII = 128

const JOINS = new Map<number, Joined>([
  [code('>'), 'parent'],
  [PLUS, 'next'],
  [code('~'), 'before'],
])

const isBlank = (letter: number): boolean => letter === SPACE || letter === TAB || letter === LINE || letter === RETURN || letter === FORM
const isDigit = (letter: number): boolean => letter >= ZERO && letter <= NINE
const startsName = (letter: number): boolean =>
  (letter >= SMALL_A && letter <= SMALL_Z) || (letter >= CAPITAL_A && letter <= CAPITAL_Z) || letter === UNDERSCORE || letter >= PAST_ASCII
const inName = (letter: number): boolean => startsName(letter) || isDigit(letter) || letter === MINUS

/**
 * Where the reading stands in the text. It only goes forward, one letter at a time, and every letter is asked
 * of the text once: `code` holds the letter it stands at.
 */
interface Cursor {
  text: string
  at: number
  /** The letter at `at`; `END` past the last. */
  code: number
  /** Brackets that are open where it stands, and the quotation mark that is. */
  depth: number
  quote: number
  /** The selector being read asks for a state: it can select nothing. */
  never: boolean
}

function letterAt(text: string, at: number): number {
  return at < text.length ? text.charCodeAt(at) : END
}

/** Goes on by one letter that means nothing where it stands. */
function skip(c: Cursor): void {
  if (c.code === END) return
  c.at += 1
  c.code = letterAt(c.text, c.at)
}

/** Goes on by one letter, and keeps count of the brackets and the quotation mark that it opens or closes. */
function step(c: Cursor): void {
  const left = c.code
  if (c.quote !== NO_QUOTE) {
    if (left === c.quote) c.quote = NO_QUOTE
  } else if (left === QUOTE || left === APOSTROPHE) c.quote = left
  else if (left === OPEN || left === SQUARE_OPEN) c.depth += 1
  else if (left === CLOSE || left === SQUARE_CLOSE) c.depth = Math.max(0, c.depth - 1)
  skip(c)
}

/** Goes past blank space; true where there was some. */
function blanks(c: Cursor): boolean {
  const from = c.at
  while (isBlank(c.code)) step(c)
  return c.at > from
}

/* ------------------------------------------------------------------ reading */

/** The name that begins where the cursor stands, as a style sheet writes one; null where none does. */
function name(c: Cursor): string | null {
  const from = c.at
  if (c.code === MINUS) step(c)
  if (!startsName(c.code) && !(c.code === MINUS && c.at > from)) return null
  while (inName(c.code)) step(c)
  return c.text.slice(from, c.at)
}

/** The text between the quotation mark where the cursor stands and the next one like it; null where a backslash, the end of a line or the end of the text comes first. */
function quoted(c: Cursor): string | null {
  const mark = c.code
  step(c)
  const from = c.at
  while (c.code !== mark) {
    if (c.code === END || c.code === BACKSLASH || c.code === LINE || c.code === RETURN || c.code === FORM) return null
    step(c)
  }
  const text = c.text.slice(from, c.at)
  step(c)
  return text
}

/** `[attr]` or `[attr=value]`, the value bare or in quotation marks. */
function attribute(c: Cursor): Attribute | null {
  step(c)
  blanks(c)
  const named = name(c)
  if (named === null) return null
  blanks(c)
  let value: string | null = null
  if (c.code === EQUALS) {
    step(c)
    blanks(c)
    value = c.code === QUOTE || c.code === APOSTROPHE ? quoted(c) : name(c)
    if (value === null) return null
    blanks(c)
  }
  if (c.code !== SQUARE_CLOSE) return null
  step(c)
  return { name: named, value }
}

/** A whole number without a sign; null where no digit stands. */
function whole(c: Cursor): number | null {
  if (!isDigit(c.code)) return null
  let value = 0
  for (; isDigit(c.code); step(c)) value = Math.min(value * 10 + (c.code - ZERO), MOST_COUNTED)
  return value
}

/** 1 or -1 by the sign where the cursor stands, which is then behind it; 1 where none stands. */
function sign(c: Cursor): number {
  if (c.code !== PLUS && c.code !== MINUS) return 1
  const minus = c.code === MINUS
  step(c)
  return minus ? -1 : 1
}

/** What stands in the brackets of `:nth-child()`: `odd`, `even`, a number, or `an+b`. */
function formula(c: Cursor): Pick<Counted, 'a' | 'b'> | null {
  if (startsName(c.code) && c.code !== SMALL_N && c.code !== CAPITAL_N) {
    const word = name(c)?.toLowerCase()
    return word === 'odd' ? { a: 2, b: 1 } : word === 'even' ? { a: 2, b: 0 } : null
  }
  const first = sign(c)
  const digits = whole(c)
  if (c.code !== SMALL_N && c.code !== CAPITAL_N) return digits === null ? null : { a: 0, b: first * digits }
  step(c)
  const a = first * (digits ?? 1)
  blanks(c)
  if (c.code !== PLUS && c.code !== MINUS) return { a, b: 0 }
  const second = sign(c)
  blanks(c)
  const b = whole(c)
  return b === null ? null : { a, b: second * b }
}

/** What stands in brackets after the name of a pseudo-class, read by `inside`; null where the brackets are not there or hold something else. */
function bracketed<T>(c: Cursor, inside: (c: Cursor) => T | null): T | null {
  if (c.code !== OPEN) return null
  step(c)
  blanks(c)
  const read = inside(c)
  if (read === null) return null
  blanks(c)
  if (c.code !== CLOSE) return null
  step(c)
  return read
}

/** Reads the pseudo-class where the cursor stands into the compound; false where it is outside the set. */
function pseudoClass(c: Cursor, into: Compound, inNot: boolean): boolean {
  step(c)
  const kind = name(c)?.toLowerCase()
  if (kind === 'not') {
    const inner = inNot ? null : bracketed(c, (at) => compound(at, true))
    if (inner === null) return false
    into.not.push(inner)
    into.specificity += inner.specificity
    return true
  }
  if (kind !== undefined && STATES.has(kind)) {
    // An element that is not in a state is every element: `:not(:hover)` is no selector that selects nothing.
    c.never = true
    return !inNot
  }
  if (kind === 'root') into.root = true
  else if (kind === 'first-child') into.counted.push(FIRST)
  else if (kind === 'last-child') into.counted.push(LAST)
  else if (kind === 'only-child') into.counted.push(FIRST, LAST)
  else if (kind === 'nth-child' || kind === 'nth-last-child') {
    const places = bracketed(c, formula)
    if (places === null) return false
    into.counted.push({ fromEnd: kind === 'nth-last-child', ...places })
  } else return false
  into.specificity += 100
  return true
}

/** The compound that begins where the cursor stands; null where none does or where it is outside the set. */
function compound(c: Cursor, inNot: boolean): Compound | null {
  const from = c.at
  const read: Compound = { tag: '', ids: [], classes: [], attributes: [], counted: [], root: false, not: [], specificity: 0, cost: 0 }
  if (c.code === STAR) step(c)
  else if (startsName(c.code) || c.code === MINUS) {
    const tag = name(c)
    if (tag === null) return null
    read.tag = tag
    read.specificity += 1
  }
  for (;;) {
    if (c.code === DOT || c.code === HASH) {
      const list = c.code === DOT ? read.classes : read.ids
      read.specificity += c.code === DOT ? 100 : 10_000
      step(c)
      const named = name(c)
      if (named === null) return null
      list.push(named)
    } else if (c.code === SQUARE_OPEN) {
      const asked = attribute(c)
      if (asked === null) return null
      read.attributes.push(asked)
      read.specificity += 100
    } else if (c.code === COLON) {
      if (!pseudoClass(c, read, inNot)) return null
    } else break
  }
  if (c.at === from) return null
  read.cost = 1 + Math.floor((c.at - from) / LETTERS_A_STEP)
  return read
}

/**
 * The selector that begins where the cursor stands, up to the comma or the end of the text after it: no link
 * where nothing stands there, null where it is outside the set or has more compounds than are read.
 */
function selector(c: Cursor): Link[] | null {
  const links: Link[] = []
  blanks(c)
  let joined: Joined | null = null
  while (c.code !== COMMA && c.code !== END) {
    if (links.length === MOST.compounds) return null
    const read = compound(c, false)
    if (read === null) return null
    links.push({ compound: read, joined })
    const gap = blanks(c)
    if (c.code === COMMA || c.code === END) break
    const join = JOINS.get(c.code)
    if (join === undefined && !gap) return null
    joined = join ?? 'ancestor'
    if (join === undefined) continue
    step(c)
    blanks(c)
    // A sign that joins has a compound after it.
    if (c.code === COMMA || c.code === END) return null
  }
  return links
}

/** Goes on to the comma that ends the selector the cursor stands in: what brackets and quotation marks hold, and the letter after a backslash, are passed over. */
function passOver(c: Cursor): void {
  while (c.code !== END && !(c.code === COMMA && c.depth === 0 && c.quote === NO_QUOTE)) {
    if (c.code === BACKSLASH) {
      skip(c)
      skip(c)
    } else step(c)
  }
}

/**
 * Reads the selectors of one rule, in one pass forward over the letters. A selector that is outside the set is
 * left out, and so is the whole list where it is over a bound; a selector that asks for a state is left out
 * without that being said, since it never selected anything.
 */
export function readSelectors(text: string): SelectorsRead {
  const nothing: SelectorsRead = { selectors: [], outside: true }
  if (text.length > MOST.letters) return nothing
  const c: Cursor = { text, at: 0, code: letterAt(text, 0), depth: 0, quote: NO_QUOTE, never: false }
  const read: SelectorsRead = { selectors: [], outside: false }
  for (let met = 1; c.code !== END; met++) {
    if (met > MOST.selectors) return nothing
    c.never = false
    const links = selector(c)
    if (links === null) {
      read.outside = true
      passOver(c)
    } else if (links.length > 0 && !c.never) {
      read.selectors.push({ links, specificity: links.reduce((sum, link) => sum + link.compound.specificity, 0) })
    }
    step(c)
  }
  return read
}

/* ----------------------------------------------------------------- matching */

/** Where an element stands under its parent. */
export interface Standing {
  /** The element it stands in; null at the top of the document. */
  parent: SvgElement | null
  /** The element before it under the same parent. */
  before: SvgElement | null
  /** Its place among the elements under its parent, from 1. */
  place: number
  /** It is the top element of its document. */
  root: boolean
  /** The elements under its parent, itself among them: one row for them all. */
  row: Row
}

/** The elements under one parent, and how far the selectors of the picture have looked back along them. */
export interface Row {
  /** In their order. */
  elements: SvgElement[]
  /** What each compound that stands on the left of a `~` has been asked of the row. Null until a question has paid for a walk along it. */
  walked: Map<Link, Walked> | null
}

/** What the walks back along one row have found, for the compounds of a selector up to one that stands on the left of a `~`. */
interface Walked {
  /** They select no element of the row at a place before this one. */
  clearBefore: number
  /** The earliest place where they are known to select the element; `NOWHERE` while none is known. */
  earliest: number
}

/** The place of no element: no place stands after it. */
const NOWHERE = Number.POSITIVE_INFINITY

/** What a selector is asked in: the picture's budget, and what the picture keeps of each element. */
export interface Asked {
  /** Draws the steps on the budget; false where they are not there, and nothing more is then held. */
  afford(steps: number): boolean
  /** Undefined for an element that is not of the picture's document. */
  standing(el: SvgElement): Standing | undefined
  classes(el: SvgElement): ReadonlySet<string>
  /** What the element says under the name of an attribute; null where it has none of that name. */
  attribute(el: SvgElement, name: string): string | null
}

const ELEMENT_NODE = 1
const DOCUMENT_NODE = 9

/**
 * Where every element stands, found in one pass from the top of the document the picture is in: a selector's
 * walk can leave the picture by its ancestors and by what stands before it. What the picture passes over stands
 * nowhere: it has no place among the children of its parent, and nothing in it is gone to.
 */
export function standings(root: SvgElement, passed: ReadonlySet<SvgElement>): Map<SvgElement, Standing> {
  let top: SvgNode = root
  while (top.parentNode) top = top.parentNode
  const found = new Map<SvgElement, Standing>()
  const parents: SvgNode[] = [top]
  // The list grows as it is gone through: every element is a parent in its turn.
  for (let at = 0; at < parents.length; at++) {
    const above = parents[at]
    const row: Row = { elements: [], walked: null }
    let before: SvgElement | null = null
    for (let node = above.firstChild; node; node = node.nextSibling) {
      if (node.nodeType !== ELEMENT_NODE) continue
      const el = node as SvgElement
      if (passed.has(el)) continue
      row.elements.push(el)
      found.set(el, { parent: above.nodeType === ELEMENT_NODE ? (above as SvgElement) : null, before, place: row.elements.length, root: above.nodeType === DOCUMENT_NODE, row })
      parents.push(el)
      before = el
    }
  }
  return found
}

/** The names in a class attribute, which blank space keeps apart. */
export function classNames(said: string): ReadonlySet<string> {
  const names = new Set<string>()
  let from = 0
  for (let at = 0; at <= said.length; at++) {
    if (at < said.length && !isBlank(said.charCodeAt(at))) continue
    if (at > from) names.add(said.slice(from, at))
    from = at + 1
  }
  return names
}

function counts({ a, b }: Counted, place: number): boolean {
  const over = place - b
  return a === 0 ? over === 0 : over % a === 0 && over / a >= 0
}

/** True where the element is what the compound says. A value is compared only where it is as long as the attribute's. */
function holds(compound: Compound, el: SvgElement, asked: Asked): boolean {
  if (compound.tag !== '' && el.localName !== compound.tag) return false
  for (const id of compound.ids) if (asked.attribute(el, 'id') !== id) return false
  if (compound.classes.length > 0) {
    const said = asked.classes(el)
    for (const named of compound.classes) if (!said.has(named)) return false
  }
  for (const { name: named, value } of compound.attributes) {
    const said = asked.attribute(el, named)
    if (said === null || (value !== null && (said.length !== value.length || said !== value))) return false
  }
  if (compound.root || compound.counted.length > 0) {
    const standing = asked.standing(el)
    if (!standing || (compound.root && !standing.root)) return false
    for (const places of compound.counted) if (!counts(places, places.fromEnd ? standing.row.elements.length - standing.place + 1 : standing.place)) return false
  }
  return !compound.not.some((inner) => holds(inner, el, asked))
}

/**
 * True where the selector selects the element. Its last compound is held against the element; what stands on
 * its left is then looked for where the joining says, and where that fails further left, the walk goes on to
 * the next ancestor or the next element before, as a browser's does. Every element draws on the budget before
 * it is held against a compound, so a selector whose walks multiply is stopped by the budget, whatever its form.
 *
 * A walk back along the elements before (`~`) is not made again for every element of a row: what it found is
 * kept with the row, and the next walk ends where an earlier one has been. So no question walks further than
 * it would without that, and all the questions that one selector is asked hold each element of a row once at
 * the most for each of its `~`.
 */
export function selects(selector: Selector, el: SvgElement, asked: Asked): boolean {
  const { links } = selector
  let spent = false
  const parentOf = (of: SvgElement): SvgElement | null => asked.standing(of)?.parent ?? null
  const beforeOf = (of: SvgElement): SvgElement | null => asked.standing(of)?.before ?? null
  /** True where the compounds up to the one at `at` select the element. */
  const upTo = (at: number, held: SvgElement): boolean => {
    const { compound: last, joined } = links[at]
    if (!asked.afford(last.cost)) {
      spent = true
      return false
    }
    if (!holds(last, held, asked)) return false
    if (joined === null) return true
    if (joined === 'before') return oneBefore(at - 1, held)
    let next = joined === 'next' ? beforeOf(held) : parentOf(held)
    if (joined !== 'ancestor') return next !== null && upTo(at - 1, next)
    for (; next !== null && !spent; next = parentOf(next)) if (upTo(at - 1, next)) return true
    return false
  }
  /**
   * True where the compounds up to the one at `at` select an element that stands before this one in its row.
   * The walk goes back from the element to where the earlier walks have found nothing, and writes down what it
   * finds; a walk that the budget ends writes nothing.
   */
  const oneBefore = (at: number, held: SvgElement): boolean => {
    const standing = asked.standing(held)
    if (!standing) return false
    const { row, place } = standing
    const walked = row.walked?.get(links[at]) ?? { clearBefore: 1, earliest: NOWHERE }
    if (walked.earliest < place) return true
    // Nothing is left to walk: the element is the first of its row, or a walk has come this far and found nothing.
    if (place <= walked.clearBefore) return false
    let found = false
    for (let before = place - 1; before >= walked.clearBefore && !found; before--) {
      found = upTo(at, row.elements[before - 1])
      if (found) walked.earliest = before
      else if (spent) return false
    }
    if (!found) walked.clearBefore = place
    row.walked ??= new Map()
    row.walked.set(links[at], walked)
    return found
  }
  return upTo(links.length - 1, el)
}
