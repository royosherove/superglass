import { show } from '../../api/fields'
import type { MeasureId } from '../../model/types'
import type { FactsBlock, RowsOf, TableBlock, ViewBlock, ViewCard, ViewContent, ViewFact, ViewOrder, ViewPlates, ViewPlays, ViewWhere } from './types'
import { BLOCKS_BUILT, fieldOf, fieldsOf, PLACE, PLACES, ROWS_BUILT, SHAPE_MEASURES, VIEW_BLOCKS, VIEW_ICONS, VIEW_LENSES, VIEW_LIMITS, VIEW_MEASURES } from './vocabulary'
import type { ViewBlockId, ViewIcon, ViewLens } from './vocabulary'

/**
 * The check of a view's content: contract 1 of the kind `view` (the plan of "extend", section 3: "checked at one
 * door"). It trusts nothing: own properties only, one known field at a time, every value copied into a fresh
 * object, every absent choice filled in. Every fault is a sentence that names the field and says what is
 * allowed, and all of them are said at once, so that whoever wrote the description mends it in one go.
 *
 * A text that holds markup is kept as the text it is: nothing here reads it as anything else, and the host shows
 * it as text. Pure: the tab, the server and the command line run the same check.
 */

type Raw = Record<string, unknown>

function isRaw(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A value's own property; undefined for one it only inherits (`constructor`, a prototype's). */
function own(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined
}

/** What a value is, for a sentence: "a number", "a list". */
function sortOf(value: unknown): string {
  if (value === null || value === undefined) return 'nothing'
  if (Array.isArray(value)) return 'a list'
  if (typeof value === 'string') return 'a text'
  if (typeof value === 'number') return 'a number'
  if (typeof value === 'boolean') return 'true or false'
  return 'an object'
}

/** A value as a sentence shows it: a text as `show` names one (in quotes, short, on one line, its marks written out), a number as it is, anything else by its sort. */
function shown(value: unknown): string {
  if (typeof value === 'string') return show(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return sortOf(value)
}

/** "1st", "2nd", "3rd", "4th": the place of a block or of a fact, counted from one. */
function nth(place: number): string {
  const n = place + 1
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`
}

function cap(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Collects the faults, and stops collecting when a hostile description has given enough of them. */
class Faults {
  private readonly problems: string[]
  private said = 0

  constructor(problems: string[]) {
    this.problems = problems
  }

  add(sentence: string): void {
    this.said++
    if (this.said <= VIEW_LIMITS.faults) this.problems.push(sentence)
  }

  get count(): number {
    return this.said
  }
}

/** Every property a thing may have; one it does not have is a fault that names it. */
function onlyKnown(raw: Raw, known: readonly string[], it: string, a: string, faults: Faults): void {
  for (const key of Object.keys(raw)) {
    if (!known.includes(key)) faults.add(`${cap(it)} has a property ${shown(key)} that ${a} does not have.`)
  }
}

/** True for a character that breaks a line or controls a terminal: it becomes a space. */
function isControl(code: number): boolean {
  return code < 32 || code === 127 || code === 0x2028 || code === 0x2029
}

/**
 * A text of the description: a text and nothing else, with a length. Line breaks and other control characters
 * become spaces; markup stays the characters it is. Null, with the fault said, for anything else.
 */
function text(value: unknown, what: string, most: number, faults: Faults): string | null {
  if (typeof value !== 'string') {
    faults.add(`${what} is ${sortOf(value)}; it is a text.`)
    return null
  }
  let clean = ''
  for (let at = 0; at < value.length && at <= VIEW_LIMITS.characters; at++) clean += isControl(value.charCodeAt(at)) ? ' ' : value[at]
  clean = clean.replace(/ {2,}/g, ' ').trim()
  if (clean === '') {
    faults.add(`${what} is empty.`)
    return null
  }
  if (clean.length > most) {
    faults.add(`${what} has ${clean.length} characters; it has ${most} at most.`)
    return null
  }
  return clean
}

function wholeNumber(value: unknown, what: string, from: number, to: number, faults: Faults): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < from || value > to) {
    faults.add(`${what} is a whole number from ${from} to ${to}, not ${shown(value)}.`)
    return null
  }
  return value
}

function order(value: unknown, what: string, faults: Faults): ViewOrder | null {
  if (value === 'most' || value === 'least') return value
  faults.add(`${what} is "most" (the largest first) or "least", not ${shown(value)}.`)
  return null
}

function fieldNames(of: RowsOf): string {
  return fieldsOf(of)
    .map((field) => field.id)
    .join(', ')
}

/** The fields of a source that hold a number, as a refusal lists them. */
function numberNames(of: RowsOf): string {
  return fieldsOf(of)
    .filter((field) => field.number)
    .map((field) => field.id)
    .join(', ')
}

/** What a sentence's places may name. */
interface PlacesOf {
  /** Where `{top.<field>}` takes its row from: the plates' rule, else the first table. Null: the view has neither. */
  top: RowsOf | null
  /** True when the view has a table, whose rows `{count}` counts. */
  table: boolean
  /** Inside a line: the rows the line is said of, whose fields are places too. */
  row?: RowsOf
}

/** The fault of a place that names a measure, or null: one that is no measure, or one that only a shape has. */
function measureFault(id: string, said: string): string | null {
  const field = Object.hasOwn(SHAPE_MEASURES, id) ? SHAPE_MEASURES[id as MeasureId] : undefined
  if (field !== undefined) return `The place ${said} belongs to a shape, not to the whole run: use {top.${field}} for the first row, or the column "${field}" in a table.`
  if ((VIEW_MEASURES as readonly string[]).includes(id)) return null
  return `The place ${said} is not a measure. Measures: ${VIEW_MEASURES.join(', ')}.`
}

/** Holds every place of a sentence to the vocabulary, and every brace to a place. `what` names the sentence: 'The card\'s "say"'. */
function places(sentence: string, what: string, of: PlacesOf, faults: Faults): void {
  // A brace that is left when the places are taken out opens or closes none: it would be shown as written, beside a figure or in place of one.
  if (/[{}]/.test(sentence.replace(PLACE, ''))) faults.add(`${what} has a brace that opens or closes no place: a place is written like {scenario}, and a sentence has no other braces.`)
  const seen = new Set<string>()
  for (const match of sentence.matchAll(PLACE)) {
    const place = match[1].trim()
    if (seen.has(place)) continue
    seen.add(place)
    const said = `{${place.length > 40 ? `${place.slice(0, 40)}…` : place}}`
    if (place === 'scenario') continue
    if (place === 'count') {
      if (!of.table) faults.add("The place {count} counts the rows of the view's first table, and this view has no table.")
      continue
    }
    if (place.startsWith('measure.')) {
      const fault = measureFault(place.slice(8), said)
      if (fault !== null) faults.add(fault)
      continue
    }
    if (place.startsWith('top.')) {
      if (of.top === null) faults.add(`The place ${said} is the first row of the plates' rule, else of the first table, and this view has neither.`)
      else if (!fieldOf(of.top, place.slice(4))) faults.add(`The place ${said} is not a field of ${of.top}. Fields: ${fieldNames(of.top)}.`)
      continue
    }
    if (of.row !== undefined && fieldOf(of.row, place)) continue
    const rowPlaces =
      of.row === undefined
        ? ''
        : `, and in a line a field of its row: ${fieldsOf(of.row)
            .map((field) => `{${field.id}}`)
            .join(', ')}`
    faults.add(`The place ${said} is not a place. Places: ${PLACES.join(', ')}${rowPlaces}.`)
  }
}

/** A list of facts: `it` is whose they are ("the card"), `a` what that is ("a card"). */
function facts(value: unknown, it: string, a: string, of: PlacesOf, faults: Faults): ViewFact[] | null {
  if (!Array.isArray(value)) {
    faults.add(`The "facts" of ${it} are ${sortOf(value)}; they are a list of { "name", "value" }.`)
    return null
  }
  if (value.length > VIEW_LIMITS.facts) {
    faults.add(`${cap(it)} has ${value.length} facts; ${a} has ${VIEW_LIMITS.facts} at most.`)
    return null
  }
  const out: ViewFact[] = []
  let whole = true
  value.forEach((raw, at) => {
    const fact = `the ${nth(at)} fact of ${it}`
    if (!isRaw(raw)) {
      faults.add(`${cap(fact)} is ${sortOf(raw)}; a fact is { "name", "value" }.`)
      whole = false
      return
    }
    onlyKnown(raw, ['name', 'value'], fact, 'a fact', faults)
    const name = text(own(raw, 'name'), `The "name" of ${fact}`, VIEW_LIMITS.factName, faults)
    const said = text(own(raw, 'value'), `The "value" of ${fact}`, VIEW_LIMITS.factValue, faults)
    if (said !== null) places(said, `The "value" of ${fact}`, of, faults)
    if (name === null || said === null) whole = false
    else out.push({ name, value: said })
  })
  return whole ? out : null
}

function card(value: unknown, of: PlacesOf, faults: Faults): ViewCard | null {
  if (value === undefined) {
    faults.add('The card has no "say": a view needs one sentence on its card.')
    return null
  }
  if (!isRaw(value)) {
    faults.add(`The card is ${sortOf(value)}; it is { "say", "facts" }.`)
    return null
  }
  onlyKnown(value, ['say', 'facts'], 'the card', 'a card', faults)
  let say: string | null = null
  if (own(value, 'say') === undefined) faults.add('The card has no "say": a view needs one sentence on its card.')
  else say = text(own(value, 'say'), 'The card\'s "say"', VIEW_LIMITS.say, faults)
  if (say !== null) places(say, 'The card\'s "say"', of, faults)
  const listed = own(value, 'facts') === undefined ? [] : facts(own(value, 'facts'), 'the card', 'a card', of, faults)
  return say === null || listed === null ? null : { say, facts: listed }
}

/** The word of a block that this build draws; null, with the fault said, for any other. */
function blockWord(raw: Raw, here: string, faults: Faults): ViewBlockId | null {
  const word = own(raw, 'block')
  const known = VIEW_BLOCKS.find((one) => one === word)
  if (!known) {
    faults.add(`${cap(here)} has "block": ${shown(word)}, which is not a block. Blocks: ${BLOCKS_BUILT.join(', ')}.`)
    return null
  }
  if (!BLOCKS_BUILT.includes(known)) {
    faults.add(`${cap(here)} is a ${known}, and a ${known} is not built in this app yet. Blocks: ${BLOCKS_BUILT.join(', ')}.`)
    return null
  }
  return known
}

/** The rows a block lists; null, with the fault said, for a word that is no source or whose rows are not built yet. */
function rowsOf(value: unknown, it: string, faults: Faults): RowsOf | null {
  if (value !== 'shapes' && value !== 'work') {
    faults.add(`${cap(it)}'s "of" is "shapes" or "work", not ${shown(value)}.`)
    return null
  }
  if (!ROWS_BUILT.includes(value)) {
    faults.add(`${cap(it)} lists ${value}, and rows of ${value} are not built in this app yet: it lists ${ROWS_BUILT.join(' or ')}.`)
    return null
  }
  return value
}

function where(value: unknown, of: RowsOf, it: string, faults: Faults): ViewWhere | null {
  const its = `${cap(it)}'s "where"`
  if (!isRaw(value)) {
    faults.add(`${its} is ${sortOf(value)}; it is { "field", "is", "value" }.`)
    return null
  }
  onlyKnown(value, ['field', 'is', 'value'], `${it}'s "where"`, 'a "where"', faults)
  const name = own(value, 'field')
  const field = typeof name === 'string' ? fieldOf(of, name) : undefined
  if (!field) faults.add(`${its} names the field ${shown(name)}, which is not a field of ${of}. Fields: ${fieldNames(of)}.`)
  const is = own(value, 'is')
  if (is !== 'over' && is !== 'under' && is !== 'is') {
    faults.add(`${its} has "is": "over", "under" or "is", not ${shown(is)}.`)
    return null
  }
  const than = own(value, 'value')
  if (!field) return null
  if (is !== 'is') {
    if (!field.number) {
      faults.add(`${its} compares "${field.id}" with "${is}", and "${field.id}" is a text: use "is".`)
      return null
    }
    if (typeof than !== 'number' || !Number.isFinite(than)) {
      faults.add(`${its} needs a number as its "value" for "${is}", not ${shown(than)}.`)
      return null
    }
    return { field: field.id, is, value: than }
  }
  if (typeof than === 'number' && Number.isFinite(than)) return { field: field.id, is, value: than }
  const said = text(than, `The "value" of ${it}'s "where"`, VIEW_LIMITS.factValue, faults)
  return said === null ? null : { field: field.id, is, value: said }
}

function table(raw: Raw, it: string, faults: Faults): TableBlock | null {
  const before = faults.count
  onlyKnown(raw, ['block', 'title', 'of', 'columns', 'sort', 'order', 'top', 'where'], it, 'a table', faults)
  const out: TableBlock = { block: 'table', of: 'shapes', columns: [] }
  if (own(raw, 'title') !== undefined) {
    const title = text(own(raw, 'title'), `The "title" of ${it}`, VIEW_LIMITS.title, faults)
    if (title !== null) out.title = title
  }
  const of = rowsOf(own(raw, 'of'), it, faults)
  const columns = own(raw, 'columns')
  if (!Array.isArray(columns)) {
    faults.add(`${cap(it)}'s "columns" are ${sortOf(columns)}; they are a list of one to ${VIEW_LIMITS.columns} fields.`)
  } else if (columns.length === 0 || columns.length > VIEW_LIMITS.columns) {
    faults.add(`${cap(it)} has ${columns.length} columns; a table has one to ${VIEW_LIMITS.columns}.`)
  } else if (of !== null) {
    for (const column of columns) {
      const field = typeof column === 'string' ? fieldOf(of, column) : undefined
      if (!field) faults.add(`${cap(it)}'s column ${shown(column)} is not a field of ${of}. Fields: ${fieldNames(of)}.`)
      else if (out.columns.includes(field.id)) faults.add(`${cap(it)} names the column "${field.id}" twice.`)
      else out.columns.push(field.id)
    }
  }
  if (of !== null) {
    out.of = of
    const sort = own(raw, 'sort')
    if (sort !== undefined) {
      const field = typeof sort === 'string' ? fieldOf(of, sort) : undefined
      if (!field) faults.add(`${cap(it)}'s "sort" names ${shown(sort)}, which is not a field of ${of}. Fields: ${fieldNames(of)}.`)
      else out.sort = field.id
    }
    if (own(raw, 'where') !== undefined) {
      const kept = where(own(raw, 'where'), of, it, faults)
      if (kept !== null) out.where = kept
    }
  }
  if (own(raw, 'order') !== undefined) {
    const way = order(own(raw, 'order'), `${cap(it)}'s "order"`, faults)
    if (way !== null) out.order = way
  }
  if (own(raw, 'top') !== undefined) {
    const top = wholeNumber(own(raw, 'top'), `${cap(it)}'s "top"`, 1, VIEW_LIMITS.rows, faults)
    if (top !== null) out.top = top
  }
  return faults.count === before ? out : null
}

function factsBlock(raw: Raw, it: string, of: PlacesOf, faults: Faults): FactsBlock | null {
  const before = faults.count
  onlyKnown(raw, ['block', 'title', 'facts'], it, 'a block of facts', faults)
  const out: FactsBlock = { block: 'facts', facts: [] }
  if (own(raw, 'title') !== undefined) {
    const title = text(own(raw, 'title'), `The "title" of ${it}`, VIEW_LIMITS.title, faults)
    if (title !== null) out.title = title
  }
  const listed = facts(own(raw, 'facts'), it, 'a block of facts', of, faults)
  if (listed !== null && listed.length === 0) faults.add(`${cap(it)} has no facts: a block of facts has one to ${VIEW_LIMITS.facts}.`)
  else if (listed !== null) out.facts = listed
  return faults.count === before ? out : null
}

/** The blocks of the dock or of the side tab. Null, with every fault said, when one of them cannot be read. */
function blocks(value: unknown, place: 'dock' | 'side tab', most: number, of: PlacesOf, faults: Faults): ViewBlock[] | null {
  if (!Array.isArray(value)) {
    faults.add(`The ${place}'s "blocks" are ${sortOf(value)}; they are a list of one to ${most} blocks.`)
    return null
  }
  if (value.length > most) {
    faults.add(`The ${place} has ${value.length} blocks; a ${place} has ${most} at most.`)
    return null
  }
  if (value.length === 0) {
    faults.add(`The ${place} has no blocks: leave the ${place} out, or give it one.`)
    return null
  }
  const out: ViewBlock[] = []
  let whole = true
  value.forEach((raw, at) => {
    const here = `the ${place}'s ${nth(at)} block`
    if (!isRaw(raw)) {
      faults.add(`${cap(here)} is ${sortOf(raw)}; a block is an object with "block": ${BLOCKS_BUILT.map((word) => `"${word}"`).join(' or ')}.`)
      whole = false
      return
    }
    const word = blockWord(raw, here, faults)
    // The first block of the dock is "the table", as a person would say it; any other is named by its place.
    const first = place === 'dock' && at === 0
    let block: ViewBlock | null = null
    if (word === 'table') block = table(raw, first ? 'the table' : here, faults)
    else if (word === 'facts') block = factsBlock(raw, first ? 'the block of facts' : here, of, faults)
    if (block === null) whole = false
    else out.push(block)
  })
  return whole ? out : null
}

function plates(value: unknown, of: PlacesOf, faults: Faults): ViewPlates | null {
  if (!isRaw(value)) {
    faults.add(`The plates are ${sortOf(value)}; they are { "of", "by", "order", "top", "line" }.`)
    return null
  }
  const before = faults.count
  onlyKnown(value, ['of', 'by', 'order', 'top', 'line'], 'the rule of the plates', 'a rule of plates', faults)
  const on = own(value, 'of')
  if (on !== undefined && on !== 'shapes') faults.add(`Plates stand on shapes: their "of" is "shapes", not ${shown(on)}.`)
  const by = own(value, 'by')
  const field = typeof by === 'string' ? fieldOf('shapes', by) : undefined
  if (!field) faults.add(`The plates' "by" names ${shown(by)}, which is not a field of shapes. Fields: ${fieldNames('shapes')}.`)
  // The first few shapes by a text would be the first or the last of the alphabet: plates mark the most or the least of a number.
  else if (!field.number) faults.add(`The plates' "by" names "${field.id}", which is a text: plates stand on the shapes with the most or the least of a number. Numbers: ${numberNames('shapes')}.`)
  const way = own(value, 'order') === undefined ? 'most' : order(own(value, 'order'), 'The plates\' "order"', faults)
  const top = own(value, 'top') === undefined ? 3 : wholeNumber(own(value, 'top'), 'The plates\' "top"', 1, VIEW_LIMITS.platesTop, faults)
  const line = text(own(value, 'line'), 'The plates\' "line"', VIEW_LIMITS.line, faults)
  if (line !== null) places(line, 'The plates\' "line"', { ...of, row: 'shapes' }, faults)
  if (faults.count !== before || !field || way === null || top === null || line === null) return null
  return { of: 'shapes', by: field.id, order: way, top, line }
}

/** A light look at what was sent, before any sentence is held: where `{top.<field>}` and `{count}` read from. */
function placesOfView(raw: Raw): PlacesOf {
  const firstTable = (): RowsOf | null => {
    for (const place of ['dock', 'panel']) {
      const holder = own(raw, place)
      const list = isRaw(holder) ? own(holder, 'blocks') : undefined
      if (!Array.isArray(list)) continue
      for (const block of list.slice(0, VIEW_LIMITS.panelBlocks)) {
        if (!isRaw(block) || own(block, 'block') !== 'table') continue
        return own(block, 'of') === 'work' ? 'work' : 'shapes'
      }
    }
    return null
  }
  const first = firstTable()
  return { top: isRaw(own(raw, 'plates')) ? 'shapes' : first, table: first !== null }
}

const KNOWN = ['icon', 'plays', 'lens', 'hint', 'card', 'dock', 'panel', 'plates']

/** How deep the lists and objects of a description lie inside one another at the most: a view of contract 1 needs five. */
const DEEPEST = 12

/** Why a content is refused whole before any field of it is read: each in its own sentence. */
const NOT_PLAIN = {
  deep: `The view's content has lists or objects more than ${DEEPEST} deep inside one another: a view's go ${DEEPEST} deep at most.`,
  inherits: 'The view\'s content has a "__proto__" of its own: a view is plain data.',
  notData: "The view's content holds something that is not data: a view is texts, numbers, true or false, lists and objects.",
} as const

/**
 * Why a value is not plain data; null when it and everything in it is: texts, numbers, lists, and objects that
 * inherit from nothing of their own. An object written with a `__proto__` in a program's own text inherits what
 * was written there: such a value is refused whole, whatever its own properties say.
 */
function notPlain(value: unknown, depth: number): keyof typeof NOT_PLAIN | null {
  if (typeof value === 'function' || typeof value === 'symbol') return 'notData'
  if (typeof value !== 'object' || value === null) return null
  if (depth > DEEPEST) return 'deep'
  if (!Array.isArray(value)) {
    const proto: unknown = Object.getPrototypeOf(value)
    if (proto !== Object.prototype && proto !== null) return 'inherits'
  }
  for (const one of Array.isArray(value) ? value : Object.values(value)) {
    const why = notPlain(one, depth + 1)
    if (why !== null) return why
  }
  return null
}

/**
 * Reads what was sent as the content of a view. Answers the content, whole and fresh, or null with every fault
 * added to `problems` as a sentence. Nothing of what was sent is kept as it came.
 */
export function checkViewContent(input: unknown, problems: string[]): ViewContent | null {
  const faults = new Faults(problems)
  if (!isRaw(input)) {
    faults.add(`A view's content is ${sortOf(input)}; it is an object with a "card".`)
    return null
  }
  let size = 0
  try {
    size = JSON.stringify(input).length
  } catch {
    faults.add("The view's content cannot be written as text.")
    return null
  }
  if (size > VIEW_LIMITS.characters) {
    faults.add(`The view has ${size.toLocaleString('en-US')} characters; a view has ${VIEW_LIMITS.characters.toLocaleString('en-US')} at most.`)
    return null
  }
  const why = notPlain(input, 0)
  if (why !== null) {
    faults.add(NOT_PLAIN[why])
    return null
  }
  onlyKnown(input, KNOWN, "the view's content", 'a view', faults)
  const of = placesOfView(input)

  const icon = own(input, 'icon')
  const knownIcon: ViewIcon | undefined = icon === undefined ? 'puzzle' : VIEW_ICONS.find((one) => one === icon)
  if (!knownIcon) faults.add(`The icon ${shown(icon)} is not one of a view's icons. Icons: ${VIEW_ICONS.join(', ')}.`)

  const plays = own(input, 'plays')
  const knownPlays: ViewPlays | undefined = plays === undefined ? 'load' : plays === 'lead' || plays === 'load' || plays === 'keep' ? plays : undefined
  if (!knownPlays) faults.add(`"plays" is "lead" (one piece of work), "load" (everything the scenario sends) or "keep", not ${shown(plays)}.`)

  const lens = own(input, 'lens')
  const knownLens: ViewLens | undefined = lens === undefined ? 'none' : VIEW_LENSES.find((one) => one === lens)
  if (!knownLens) faults.add(`The lens ${shown(lens)} is not a lens. Lenses: ${VIEW_LENSES.join(', ')}.`)

  const hint = own(input, 'hint') === undefined ? undefined : text(own(input, 'hint'), 'The hint', VIEW_LIMITS.hint, faults)
  const theCard = card(own(input, 'card'), of, faults)

  let dock: ViewContent['dock']
  const rawDock = own(input, 'dock')
  if (rawDock !== undefined) {
    if (!isRaw(rawDock)) faults.add(`The dock is ${sortOf(rawDock)}; it is { "title", "open", "blocks" }.`)
    else {
      onlyKnown(rawDock, ['title', 'open', 'blocks'], 'the dock', 'a dock', faults)
      const title = own(rawDock, 'title') === undefined ? undefined : text(own(rawDock, 'title'), 'The dock\'s "title"', VIEW_LIMITS.title, faults)
      const open = own(rawDock, 'open')
      if (open !== undefined && typeof open !== 'boolean') faults.add(`The dock's "open" is true or false, not ${shown(open)}.`)
      const listed = blocks(own(rawDock, 'blocks'), 'dock', VIEW_LIMITS.dockBlocks, of, faults)
      if (listed !== null) dock = { ...(typeof title === 'string' ? { title } : {}), open: open !== false, blocks: listed }
    }
  }

  let panel: ViewContent['panel']
  const rawPanel = own(input, 'panel')
  if (rawPanel !== undefined) {
    if (!isRaw(rawPanel)) faults.add(`The side tab ("panel") is ${sortOf(rawPanel)}; it is { "blocks" }.`)
    else {
      onlyKnown(rawPanel, ['blocks'], 'the side tab ("panel")', 'a side tab', faults)
      const listed = blocks(own(rawPanel, 'blocks'), 'side tab', VIEW_LIMITS.panelBlocks, of, faults)
      if (listed !== null) panel = { blocks: listed }
    }
  }

  const thePlates = own(input, 'plates') === undefined ? undefined : plates(own(input, 'plates'), of, faults)

  if (faults.count > 0 || !knownIcon || !knownPlays || !knownLens || theCard === null) return null
  const content: ViewContent = { icon: knownIcon, plays: knownPlays, lens: knownLens, card: theCard }
  if (typeof hint === 'string') content.hint = hint
  if (dock) content.dock = dock
  if (panel) content.panel = panel
  if (thePlates) content.plates = thePlates
  return content
}
