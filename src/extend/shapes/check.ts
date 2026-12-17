import { copiedShapeForm } from '../../api/conceptNamed'
import { Fields, isRecord, show, showBare } from '../../api/fields'
import type { Fail } from '../../api/fields'
import { readShapeFilter } from '../../api/filterRead'
import { conceptById } from '../../model/defaults'
import type { ShapeFilter } from '../../model/shapeFilter'
import { packOfCopiedShape } from '../../packs/id'
import { EXTENSION_SHAPE_FIELDS, EXTENSION_SHAPE_LIMITS, WITHHELD_SHAPE_FIELDS } from './fields'

/**
 * Reads a filter "which shapes" that an extension wrote. The app's one reader reads it (src/api/filterRead.ts),
 * so a fault is said in the API's own sentence with the path in front; before that, what is not for an extension
 * is refused here, every such fault at once: a field the filter does not have or that an extension may not use,
 * a label past its bound, a list that is too long, a "not" that nests too deep, the id of a copied pack's shape.
 */

/** The reader's refusal, caught here to become one sentence among the others. */
class Refused extends Error {}

const refuse: Fail = (sentence) => {
  throw new Refused(sentence)
}

/** The names of the fields an extension may use, for a sentence. */
export function shapeFieldNames(): string {
  return Object.keys(EXTENSION_SHAPE_FIELDS).join(', ')
}

function labelFaults(label: unknown, at: string, problems: string[]): void {
  if (typeof label !== 'string') return
  const wildcards = label.replace(/[^*?]/g, '').length
  if (wildcards > EXTENSION_SHAPE_LIMITS.wildcards) problems.push(`"${at}" has ${wildcards} wildcards (* and ?); an extension's label holds ${EXTENSION_SHAPE_LIMITS.wildcards} at the most.`)
  if (label.length > EXTENSION_SHAPE_LIMITS.label) problems.push(`"${at}" is ${label.length} characters long; ${EXTENSION_SHAPE_LIMITS.label} is the most in an extension.`)
}

/**
 * What an extension is told where its "concept" names the id of a copied pack's shape that is not laid; null
 * where it names none. The reader refuses such an id in the words of an operation, so it is said here, in an
 * extension's, with what the field takes.
 */
function copiedShapeFault(concept: unknown, at: string): string | null {
  for (const id of Array.isArray(concept) ? concept : [concept]) {
    if (typeof id !== 'string') continue
    const folder = packOfCopiedShape(id)
    if (folder !== null && !conceptById(id)) return `"${at}" names ${show(id)}, which ${copiedShapeForm(folder)}, and an extension takes no such id. "concept" is ${EXTENSION_SHAPE_FIELDS.concept}. Find a pack's shapes by "label" or "kind".`
  }
  return null
}

/**
 * What of a written filter is an extension's to say, as a fresh object for the reader: the fields an extension
 * may use, own properties only. Every other field is a fault, and so is what passes a bound. A sentence names
 * a key as `show` names a text: sixty of it at the most, on one line, its marks written out.
 */
function allowedOf(written: Record<string, unknown>, path: string, nots: number, problems: string[]): Record<string, unknown> {
  const allowed: Record<string, unknown> = {}
  for (const key of Object.keys(written)) {
    const at = `${path}.${showBare(key)}`
    const value = written[key]
    if (Object.hasOwn(WITHHELD_SHAPE_FIELDS, key)) {
      problems.push(`"${at}" is not for an extension: ${WITHHELD_SHAPE_FIELDS[key as keyof typeof WITHHELD_SHAPE_FIELDS]}`)
    } else if (!Object.hasOwn(EXTENSION_SHAPE_FIELDS, key)) {
      problems.push(`"${at}" is not a field of a filter of shapes. Fields: ${shapeFieldNames()}.`)
    } else if (key === 'not' && isRecord(value)) {
      if (nots === EXTENSION_SHAPE_LIMITS.nots) problems.push(`"${at}" nests too deep: in an extension "not" stands inside "not" and no deeper.`)
      else allowed.not = allowedOf(value, at, nots + 1, problems)
    } else {
      if (key === 'label') labelFaults(value, at, problems)
      const copied = key === 'concept' ? copiedShapeFault(value, at) : null
      if (copied !== null) problems.push(copied)
      if (Array.isArray(value) && value.length > EXTENSION_SHAPE_LIMITS.values) problems.push(`"${at}" lists ${value.length} values; ${EXTENSION_SHAPE_LIMITS.values} is the most in an extension.`)
      else if (copied === null) allowed[key] = value
    }
  }
  return allowed
}

/**
 * The reader's sentence with where it stands in front. The reader names the field it refuses by its path
 * ("content.shapes.family" ...); the one sentence that does not (a concept that is not in the catalogue is
 * said for an operation, which has one filter) is told which filter it is about.
 */
function withPath(sentence: string, path: string): string {
  return sentence.startsWith(`"${path}.`) ? sentence : `"${path}": ${sentence}`
}

/**
 * The filter as read (plain data, held to the catalogue: what the shelf keeps), or null with every fault pushed
 * onto `problems`. `path` is where the filter stands in the extension: "content.shapes".
 */
export function checkShapes(input: unknown, problems: string[], path: string): ShapeFilter | null {
  if (!isRecord(input)) {
    problems.push(`"${path}" must say which shapes, like { "does": "agent" }, not ${show(input)}.`)
    return null
  }
  const faults: string[] = []
  const allowed = allowedOf(input, path, 0, faults)
  let read: ShapeFilter | null = null
  try {
    read = readShapeFilter(new Fields(allowed, refuse, `${path}.`), refuse, `${path}.`)
  } catch (error) {
    if (!(error instanceof Refused)) throw error
    faults.push(withPath(error.message, path))
  }
  problems.push(...faults)
  return faults.length === 0 ? read : null
}
