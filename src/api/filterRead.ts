import { DASHES, DOERS, ROUTINGS } from '../model/choices'
import { CONCEPT_GROUPS, LINE_COLORS, PALETTE } from '../model/defaults'
import { LABEL_PATTERN_LIMITS, readPattern } from '../model/labelPattern'
import { PATTERN_HOLDS, PatternRefused } from '../model/labelPatternRead'
import { LINE_MEANINGS } from '../model/lineMeaning'
import { sameName, SHAPE_KINDS } from '../model/shapeFilter'
import type { ConnectorFilter, ShapeFilter, ShapeRef } from '../model/shapeFilter'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import { isCopiedShapeId } from '../packs/id'
import { findConcept } from './conceptNamed'
import { didYouMean, Fields, isRecord, show } from './fields'
import type { Fail } from './fields'

/**
 * Reading a filter "which shapes" (src/model/shapeFilter.ts) as somebody wrote it, strictly and in the API's
 * sentences: the first thing that cannot be read is refused through `fail`, with the path of its field
 * (`"shapes.family" "Robots" is not one of …`). The answer is the filter as read: plain data again, held to the
 * catalogue, which the model's tests take and which is read as itself. Its keys are the fields somebody wrote,
 * in the order they are read here, and what the catalogue spells stands in it once.
 */

/** Lays a field in the filter as read where somebody wrote it, and only there. */
function put<F, K extends keyof F>(filter: F, key: K, value: F[K] | undefined): void {
  if (value !== undefined) filter[key] = value
}

/**
 * Each value once, where it was first written. For what the catalogue spells only: the names of layers and of
 * shapes stay as they were written, because a name that is not there is refused by its place in its list.
 */
function once<T>(values: T[]): T[] {
  return [...new Set(values)]
}

/** A list of a filter holds so many texts at the most: a diagram holds as many layers, and no list needs more. */
const MOST_LISTED = 200

/** The longest text of a list that the catalogue or a diagram names: a layer's name may be as long, a concept's is far shorter. */
const LONGEST_NAMED = 200

/** The longest text of a list of shapes, each by its id or its label: a label may be as long. */
const LONGEST_LABEL = 10_000

/** True for what a list of a filter holds: a text that says something. */
function isWord(item: unknown): item is string {
  return typeof item === 'string' && item.trim() !== ''
}

/** What stands where a text or a list of texts belongs, named for a refusal: a list by what is wrong with it. */
function unfit(value: unknown): string {
  if (!Array.isArray(value)) return show(value)
  if (value.length === 0) return 'an empty list'
  const wrong: unknown = value.find((item) => !isWord(item))
  return `a list that holds ${show(wrong)}`
}

/**
 * One text or a list of them ("any of these"), as a list. Its count and the length of each text are bound before
 * anything else is asked of them: whoever writes a filter may send megabytes.
 */
function readList(f: Fields, fail: Fail, key: string, path: string, longest = LONGEST_NAMED): string[] | undefined {
  const value = f.peek(key)
  if (value === undefined) return undefined
  const list: unknown[] = Array.isArray(value) ? value : [value]
  if (list.length > MOST_LISTED) return fail(`"${path}${key}" holds ${list.length} texts; a filter takes ${MOST_LISTED} at most.`)
  list.forEach((item, at) => {
    if (typeof item === 'string' && item.length > longest) fail(`"${path}${key}${Array.isArray(value) ? `[${at}]` : ''}" is too long (${item.length} characters; the limit is ${longest}).`)
  })
  if (list.length === 0 || !list.every(isWord)) return fail(`"${path}${key}" must be a text or a list of texts (any of them matches), not ${unfit(value)}.`)
  return list as string[]
}

/** Each written value as the list of the allowed ones spells it, once. */
function oneOfEach<T extends string>(fail: Fail, written: string[] | undefined, allowed: readonly T[], name: string): T[] | undefined {
  if (!written) return undefined
  const out: T[] = []
  for (const item of written) {
    const found = allowed.find((a) => a === item) ?? allowed.find((a) => sameName(a, item))
    if (!found) return fail(`"${name}" ${show(item)} is not one of ${allowed.map((a) => `"${a}"`).join(', ')}.${didYouMean(item, allowed)}`)
    out.push(found)
  }
  return once(out)
}

const USE_LABEL = 'For simple cases use "label" with * wildcards: "*queue*".'

/** Why a text is not taken as the pattern of a filter, in the filter's own sentence. */
function patternRefusal(field: string, written: string, refused: PatternRefused): string {
  const said = `"${field}" ${show(written)}`
  if (refused.unreadable) return `${said} is not a regular expression (${refused.message}). ${USE_LABEL}`
  return `${said} holds ${refused.message}, which a pattern here does not take. ${PATTERN_HOLDS} ${USE_LABEL}`
}

/**
 * How a rule asks for the things without a field by a value of that field: what to send, in words and as it is
 * written. Noted for a field where it is read, by what the field holds; every other field asks through "not".
 */
interface OwnWay {
  send: string
  written: string
}
type OwnWays = Map<string, OwnWay>

/** A field of yes and no: false asks for the things without it. */
function yesOrNo(f: Fields, key: string, ways: OwnWays): boolean | undefined {
  ways.set(key, { send: 'false', written: 'false' })
  return f.boolean(key)
}

/** A text that may be empty: the empty text asks for the things without it. */
function textOrEmpty(f: Fields, key: string, max: number, ways: OwnWays): string | undefined {
  ways.set(key, { send: 'the empty text', written: '""' })
  return f.text(key, { max })
}

function readPatterns(f: Fields, fail: Fail, path: string, ways: OwnWays): Pick<ShapeFilter, 'label' | 'labelMatches'> {
  const label = textOrEmpty(f, 'label', 400, ways)
  const expression = f.text('labelMatches', { max: LABEL_PATTERN_LIMITS.written, empty: false })
  if (expression !== undefined) {
    try {
      readPattern(expression)
    } catch (error) {
      if (!(error instanceof PatternRefused)) throw error
      fail(patternRefusal(`${path}labelMatches`, expression, error))
    }
  }
  const patterns: Pick<ShapeFilter, 'label' | 'labelMatches'> = {}
  put(patterns, 'label', label)
  put(patterns, 'labelMatches', expression)
  return patterns
}

/**
 * How deep a filter holds filters: a `not`, or the filter of shapes at a connector's end. The docs and every use
 * nest two; whoever writes a filter may nest thousands, and each level is read and asked.
 */
const MOST_NESTED = 3

/** The depth of the filter that `field` holds, one more than its holder's: refused where it passes the bound, before the filter is read. */
function nested(fail: Fail, field: string, depth: number): number {
  if (depth === MOST_NESTED) fail(`"${field}" nests too deep: a filter holds filters ${MOST_NESTED} deep and no deeper.`)
  return depth + 1
}

/** What a door says of the rules that it reads: whether such a rule may hold a "not". */
export interface RuleDoor {
  takesNot: boolean
}

const TAKES_NOT: RuleDoor = { takesNot: true }

/**
 * A field of a rule that was written null is refused: it would ask nothing, and the rule would match what its
 * writer meant to leave out. Asked once the fields are read, so that a field the rule does not have is refused
 * as that first. `things` are what the rule matches; the way to the ones without the field is the field's own
 * (`ways`) or, where the door takes one, a "not". A field inside a "not" is told to leave it out and no more.
 */
function refuseNull(f: Fields, fail: Fail, path: string, things: 'shapes' | 'connectors', ways: OwnWays, door: RuleDoor = TAKES_NOT): void {
  const written = f.source()
  const key = Object.keys(written).find((one) => written[one] === null)
  if (key === undefined) return
  if (key === 'not') fail(`"${path}not" must not be null: give it a rule, or leave it out.`)
  // Inside a "not" every way but leaving the field out would ask for the opposite of what its sentence says.
  if (path.split('.').includes('not')) fail(`"${path}${key}" must not be null: leave it out.`)
  const own = ways.get(key)
  if (own) fail(`"${path}${key}" must not be null: leave it out, or send ${own.send} to match the ${things} without "${key}": { "${key}": ${own.written} }.`)
  if (!door.takesNot) fail(`"${path}${key}" must not be null: leave it out.`)
  fail(`"${path}${key}" must not be null: leave it out, or match the ${things} without "${key}" through "not", which matches what its rule does not: { "not": { "${key}": … } }.`)
}

/** A shape filter as it was written, read: the filter that `shapeTest` of the model takes. `depth` is how deep it stands in another; `door` is what reads it. */
export function readShapeFilter(f: Fields, fail: Fail, path: string, depth = 0, door: RuleDoor = TAKES_NOT): ShapeFilter {
  const ways: OwnWays = new Map()
  const filter: ShapeFilter = { ...readPatterns(f, fail, path, ways) }
  const concepts = readList(f, fail, 'concept', path)
  // The id of a shape of an installed pack is taken as written, laid or not: a rule only compares ids.
  if (concepts) filter.concept = once(concepts.map((written) => (isCopiedShapeId(written) ? written : findConcept(fail, written).id)))
  put(filter, 'kind', oneOfEach(fail, readList(f, fail, 'kind', path), SHAPE_KINDS, `${path}kind`))
  put(filter, 'family', oneOfEach(fail, readList(f, fail, 'family', path), CONCEPT_GROUPS, `${path}family`))
  put(filter, 'does', oneOfEach(fail, readList(f, fail, 'does', path), DOERS, `${path}does`))
  put(filter, 'layer', readList(f, fail, 'layer', path))
  put(filter, 'fill', f.color('fill', { names: PALETTE }))
  put(filter, 'in', f.text('in', { empty: false }))
  put(filter, 'connected', yesOrNo(f, 'connected', ways))
  put(filter, 'hasSubDiagram', yesOrNo(f, 'hasSubDiagram', ways))
  put(filter, 'locked', yesOrNo(f, 'locked', ways))
  const states = readList(f, fail, 'state', path, STATE_MAX_LENGTH)
  if (states) filter.state = once(states)
  put(filter, 'among', readList(f, fail, 'among', path, LONGEST_LABEL))
  const not = f.object('not')
  if (not) filter.not = readShapeFilter(not, fail, `${path}not.`, nested(fail, `${path}not`, depth), door)
  f.finish()
  refuseNull(f, fail, path, 'shapes', ways, door)
  return filter
}

/** The shape at an end of a connector: a filter, or one shape by id or label. */
function readEndRule(f: Fields, fail: Fail, key: string, path: string, depth: number): ShapeRef | ShapeFilter | undefined {
  const value = f.peek(key)
  if (value === undefined) return undefined
  if (typeof value === 'string' && value.trim() !== '') return value
  if (!isRecord(value)) return fail(`"${path}${key}" must be a shape (its id or label) or a shape filter such as { "concept": "queue" }, not ${show(value)}.`)
  return readShapeFilter(new Fields(value, fail, `${path}${key}.`), fail, `${path}${key}.`, nested(fail, `${path}${key}`, depth))
}

/** A connector filter as it was written, read: the filter that `connectorTest` of the model takes. `depth` is how deep it stands in another. */
export function readConnectorFilter(f: Fields, fail: Fail, path: string, depth = 0): ConnectorFilter {
  const ways: OwnWays = new Map()
  const filter: ConnectorFilter = { ...readPatterns(f, fail, path, ways) }
  put(filter, 'from', readEndRule(f, fail, 'from', path, depth))
  put(filter, 'to', readEndRule(f, fail, 'to', path, depth))
  put(filter, 'touches', readEndRule(f, fail, 'touches', path, depth))
  put(filter, 'routing', oneOfEach(fail, readList(f, fail, 'routing', path), ROUTINGS, `${path}routing`))
  put(filter, 'dash', oneOfEach(fail, readList(f, fail, 'dash', path), DASHES, `${path}dash`))
  put(filter, 'color', f.color('color', { names: LINE_COLORS, auto: true }))
  put(filter, 'crossLayer', yesOrNo(f, 'crossLayer', ways))
  put(filter, 'means', oneOfEach(fail, readList(f, fail, 'means', path), LINE_MEANINGS, `${path}means`))
  const not = f.object('not')
  if (not) filter.not = readConnectorFilter(not, fail, `${path}not.`, nested(fail, `${path}not`, depth))
  f.finish()
  refuseNull(f, fail, path, 'connectors', ways)
  return filter
}
