import { isObject } from './names'

/**
 * The SHAPE of a file: the names of its fields and the kinds of their values, never a value (docs/traces.md).
 * What a person can paste to whoever builds a reader from a real export without a word of it leaving the
 * machine: it says which fields a system writes and how (a time as text of digits or as a number), and nothing
 * of what was in them.
 *
 * Never shown: a value; a key that came from a list of attributes (in OTLP an attribute's name is the VALUE of
 * its `key`; where attributes are a plain object its keys are passed over); a key that does not look like the
 * name of a field; the keys of an object that has more of them than a record has fields.
 */

/** Lines at the most. */
const LINES = 200
/** Values looked at, entries of one list looked at, and how deep. */
const VALUES = 200_000
const OF_A_LIST = 200
const DEPTH = 40
/** An object with more keys than this is keyed by data, not by the names of fields. */
const KEYS = 60
/** The longest text that is tried as JSON of its own (X-Ray's `Document`, a log event's `message`). */
const INNER = 1024 * 1024

/** The name of a field: letters, digits and `_`, as OTLP, X-Ray and CloudWatch write theirs. Anything else may be data. */
const FIELD = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/

/** Objects under these names hold attributes by their names: the names are not shown. */
const ATTRIBUTES = new Set(['attributes', 'annotations', 'metadata', 'tags', 'labels', 'baggage'])

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return value.length === 0 ? 'empty list' : 'list'
  if (typeof value === 'object') return 'object'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'true or false'
  if (typeof value === 'string') return value === '' ? 'empty text' : /^[0-9]+$/.test(value) ? 'text of digits' : 'text'
  return 'nothing'
}

function parsed(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

/** The shape of a text: one line a field, 200 lines at most. Never throws, and never holds a value of the file. */
export function shapeOf(text: string): string {
  try {
    const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
    const whole = parsed(body)
    let roots: unknown[]
    let head: string
    if (whole.ok) {
      roots = [whole.value]
      head = 'One JSON value.'
    } else {
      roots = []
      let lines = 0
      let bad = 0
      for (const line of body.split('\n')) {
        if (line.trim() === '') continue
        lines++
        const one = parsed(line)
        if (one.ok) roots.push(one.value)
        else bad++
        if (lines >= 100_000) break
      }
      if (roots.length === 0) return 'This file is not JSON: it has no shape to copy.'
      head = `One JSON value a line: ${lines} ${lines === 1 ? 'line' : 'lines'}${bad > 0 ? `, ${bad} of them not JSON` : ''}.`
    }

    const kinds = new Map<string, Set<string>>()
    const note = (path: string, kind: string): void => {
      const seen = kinds.get(path)
      if (seen) seen.add(kind)
      else if (kinds.size < LINES * 4) kinds.set(path, new Set([kind]))
    }
    const stack: Array<{ value: unknown; path: string; depth: number }> = roots
      .slice(0, OF_A_LIST)
      .reverse()
      .map((value) => ({ value, path: '', depth: 0 }))
    let looked = 0
    while (stack.length > 0 && looked < VALUES) {
      const { value, path, depth } = stack.pop() as { value: unknown; path: string; depth: number }
      looked++
      let kind = kindOf(value)
      if (typeof value === 'string' && value.length <= INNER && /^\s*[[{]/.test(value)) {
        // Text that is JSON of its own: its fields are part of the shape, and still no value is.
        const inner = parsed(value)
        if (inner.ok && typeof inner.value === 'object' && inner.value !== null) {
          kind = 'text that is JSON'
          if (depth < DEPTH) stack.push({ value: inner.value, path: `${path}{as JSON}`, depth: depth + 1 })
        }
      }
      note(path === '' ? '(the whole)' : path, kind)
      if (depth >= DEPTH) continue
      if (Array.isArray(value)) {
        for (let i = Math.min(value.length, OF_A_LIST) - 1; i >= 0; i--) stack.push({ value: value[i], path: `${path}[]`, depth: depth + 1 })
      } else if (isObject(value)) {
        const keys = Object.keys(value)
        const last = path.slice(path.lastIndexOf('.') + 1).replace(/(\[\]|\{as JSON\})+$/, '')
        if (ATTRIBUTES.has(last) && !path.endsWith('[]')) note(path, 'its keys are attributes: not shown')
        else if (keys.length > KEYS) note(path, `${keys.length} keys: not shown`)
        else {
          let other = 0
          for (let i = keys.length - 1; i >= 0; i--) {
            if (FIELD.test(keys[i])) stack.push({ value: value[keys[i]], path: path === '' ? keys[i] : `${path}.${keys[i]}`, depth: depth + 1 })
            else other++
          }
          if (other > 0) note(path === '' ? '(the whole)' : path, `${other} ${other === 1 ? 'key that is' : 'keys that are'} no field name: not shown`)
        }
      }
    }

    const lines = [head]
    for (const [path, seen] of kinds) {
      if (lines.length >= LINES - 1) {
        lines.push(`and ${kinds.size - (lines.length - 1)} more fields`)
        break
      }
      lines.push(`${path}: ${[...seen].join(', or ')}`)
    }
    return lines.join('\n')
  } catch {
    return "This file's shape could not be read."
  }
}
