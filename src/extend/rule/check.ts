import { isRecord, show, showBare } from '../../api/fields'
import { SAY_PLACES } from '../../factory/advice/described'
import type { ShapeFilter } from '../../model/shapeFilter'
import { breaksALine } from '../format'
import { checkShapes, shapeFieldNames } from '../shapes/check'
import type { RuleContent } from './types'
import { headingOf, placesSaid, RULE_FIELDS, RULE_LEVELS, RULE_LIMITS } from './vocabulary'

/**
 * The check of a rule's content: contract 1 of the kind "rule". It trusts nothing: own properties only, one
 * known field at a time, into fresh objects. Every fault is a sentence that says what is allowed, and all of
 * them are said at once, so that whoever wrote the rule mends it in one go. Every sentence that refuses a rule
 * is made here, from the lists of ./vocabulary.ts; a filter's faults are said by ../shapes/check.ts.
 * Pure: the tab, the server and the command line run the same check.
 */

type Raw = Record<string, unknown>

/** A value's own property; undefined for one it only inherits. */
function own(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined
}

const levelsSaid = (): string => RULE_LEVELS.join(', ')

function readLevel(written: unknown, problems: string[]): RuleContent['level'] | null {
  const level = RULE_LEVELS.find((one) => one === written)
  if (level) return level
  if (written === undefined) problems.push(`The rule has no "level": say ${RULE_LEVELS.map((one) => `"${one}" (listed under ${headingOf(one)})`).join(' or ')}.`)
  else if (written === 'error') problems.push(`The level "error" is not a rule's: only the engine knows that a drawing will not run. Levels: ${levelsSaid()}.`)
  else problems.push(`The level ${show(written)} is not one. Levels: ${levelsSaid()}.`)
  return null
}

/** What a filter that names no field would come to, for each of the rule's three. */
const NAMES_NO_FIELD: Readonly<Record<'shapes' | 'reaches' | 'without', string>> = {
  shapes: 'such a rule would flag every shape',
  reaches: 'every shape would be one that a way reaches',
  without: 'every way would pass such a shape',
}

/** One of the rule's three filters as read. Null where it was not written, and where it has a fault. */
function readFilter(content: Raw, field: keyof typeof NAMES_NO_FIELD, problems: string[]): ShapeFilter | null {
  const written = own(content, field)
  if (written === undefined) return null
  if (isRecord(written) && Object.keys(written).length === 0) {
    problems.push(`"${field}" names no field: ${NAMES_NO_FIELD[field]}. Fields: ${shapeFieldNames()}.`)
    return null
  }
  return checkShapes(written, problems, `content.${field}`)
}

/**
 * The faults of a sentence that is short enough to be read. One line of plain words is the mechanism's rule for
 * a name and an about (`breaksALine`): a rule's sentence is printed on a command line too, where an escape
 * sequence would reach a terminal, and in a row, where a mark that turns the text would make it read as the
 * file does not.
 */
function sentenceFaults(say: string, hasReaches: boolean): string[] {
  const faults: string[] = []
  if (breaksALine(say)) faults.push('The sentence has a line break or a control character: a rule says one line of plain words.')
  if (/[<>]/.test(say)) faults.push('The sentence has "<" or ">" in it: a rule\'s sentence is plain words.')
  if (say.trim() !== say) faults.push('The sentence begins or ends with a space: it starts at its first word and stops at its last mark.')
  if (!/[.!?]$/.test(say.trim())) faults.push('The sentence does not end as a sentence ends: with ".", "!" or "?", and nothing after it.')
  const places = new Set([...say.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]))
  const known: ReadonlySet<string> = new Set(SAY_PLACES)
  for (const place of places) if (!known.has(place)) faults.push(`The place {${showBare(place)}} is not one. Places: ${placesSaid()}.`)
  if (!places.has('name')) faults.push('The sentence has no {name}: every row would read the same.')
  if (places.has('to') && !hasReaches) faults.push('The sentence has {to} and the rule has no "reaches".')
  return faults
}

function readSay(written: unknown, hasReaches: boolean, problems: string[]): string | null {
  if (typeof written !== 'string') {
    problems.push(`The rule has no "say": one sentence, with {name} where the shape's name goes.`)
    return null
  }
  // A sentence past its bound is not read further: what is hostile is not walked for its places.
  const faults = written.length > RULE_LIMITS.say ? [`The sentence is ${written.length} characters long; ${RULE_LIMITS.say} is the most.`] : sentenceFaults(written, hasReaches)
  problems.push(...faults)
  return faults.length === 0 ? written : null
}

export function checkRuleContent(content: unknown, problems: string[]): RuleContent | null {
  if (!isRecord(content)) {
    problems.push(`The rule's content must be an object with ${RULE_FIELDS.map((field) => `"${field}"`).join(', ')}, not ${show(content)}.`)
    return null
  }
  const before = problems.length
  const fields: ReadonlySet<string> = new Set(RULE_FIELDS)
  for (const key of Object.keys(content)) if (!fields.has(key)) problems.push(`The rule's content has a property ${show(key)} that a rule does not have.`)
  const level = readLevel(own(content, 'level'), problems)
  if (own(content, 'shapes') === undefined) problems.push('The rule has no "shapes": say which shapes it looks at, like { "does": "agent" }.')
  const shapes = readFilter(content, 'shapes', problems)
  const reaches = readFilter(content, 'reaches', problems)
  const hasReaches = own(content, 'reaches') !== undefined
  if (own(content, 'without') !== undefined && !hasReaches) problems.push('"without" says what a way must not pass: it needs "reaches".')
  const without = readFilter(content, 'without', problems)
  const say = readSay(own(content, 'say'), hasReaches, problems)
  if (problems.length > before || !level || !shapes || !say) return null
  return { level, shapes, ...(reaches ? { reaches } : {}), ...(without ? { without } : {}), say }
}
