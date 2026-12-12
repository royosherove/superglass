import type { YamlMap, YamlText, YamlValue } from '../../yaml'

/**
 * What a schema refuses in the keys of a file, found by a checker of our own. It judges the keywords that say a
 * thing outright: which keys a mapping may have (`properties`, `patternProperties`, `additionalProperties`),
 * which it must have (`required`) and a value that is fixed (`const`, `enum`). It goes down through
 * `properties`, `additionalProperties`, `items`, `$ref` and `allOf`, and reads no other keyword: nothing under a
 * choice (`anyOf`, `oneOf`, `not`, `if`) is judged, so every finding is a thing that the schema refuses.
 *
 * A file may be a stranger's: a key of it is looked up as a key and never as a property of an object, and no
 * pattern of a schema is run against it.
 */

/** A schema as its file holds it: what each keyword says. */
export type Schema = { readonly [keyword: string]: unknown }

/** The schemas by the names of their files: a `$ref` names one of them, or the file that it stands in. */
export type Schemas = ReadonlyMap<string, Schema>

/** A schema with the file that it stands in. */
export interface Asked {
  file: string
  schema: Schema
}

/** The keys from the top of a file down to a place; an item of a list is its number, counted from one. */
export type Keys = ReadonlyArray<string | number>

/**
 * One thing that a schema refuses. `keys` end with the key itself: one that the schema does not know, one that
 * it asks for and that is missing, or the one whose value is another than the schema fixes. `line`: where the
 * key stands; for a missing key where its mapping begins, and null where that is the file itself. `written`:
 * the value as the file has it; `asked`: the values that the schema takes.
 */
export type Finding =
  | { kind: 'unknownKey'; keys: Keys; line: number }
  | { kind: 'missingKey'; keys: Keys; line: number | null }
  | { kind: 'otherValue'; keys: Keys; line: number; written: string; asked: readonly unknown[] }

const isSchema = (value: unknown): value is Schema => typeof value === 'object' && value !== null && !Array.isArray(value)

/** What a schema says under a keyword; undefined where it does not have the keyword. */
const said = (schema: Schema, keyword: string): unknown => (Object.hasOwn(schema, keyword) ? schema[keyword] : undefined)

/** The schema under a keyword, where the keyword holds one. */
const schemaAt = (schema: Schema, keyword: string): Schema | undefined => {
  const value = said(schema, keyword)
  return isSchema(value) ? value : undefined
}

/** Where a `$ref` leads: "#/$defs/name" in the file that it stands in, "other.json#/$defs/name" in another. */
function referred(ref: string, from: string, schemas: Schemas): Asked | undefined {
  const [named, pointer = ''] = ref.split('#')
  const file = named === '' ? from : named
  let schema: unknown = schemas.get(file)
  for (const part of pointer.split('/').slice(1)) schema = isSchema(schema) ? said(schema, part) : undefined
  return isSchema(schema) ? { file, schema } : undefined
}

/** A schema with every schema that holds beside it: the one that its `$ref` names and those that `allOf` joins, and theirs. A schema that names itself is met once. */
function allOf(asked: readonly Asked[], schemas: Schemas): Asked[] {
  const met = new Set<Schema>()
  const all: Asked[] = []
  const queue = [...asked].reverse()
  for (let one = queue.pop(); one !== undefined; one = queue.pop()) {
    if (met.has(one.schema)) continue
    met.add(one.schema)
    all.push(one)
    const { file, schema } = one
    const ref = said(schema, '$ref')
    const joined = said(schema, 'allOf')
    const beside = [...(typeof ref === 'string' ? [referred(ref, file, schemas)] : []), ...(Array.isArray(joined) ? joined.map((part) => (isSchema(part) ? { file, schema: part } : undefined)) : [])]
    queue.push(...beside.filter((part) => part !== undefined).reverse())
  }
  return all
}

/** The one pattern of a schema that is asked of a key: a key that begins with x- is a person's own. */
const OWN_KEY = '^x-'

const patternsOf = (schema: Schema): string[] => Object.keys(schemaAt(schema, 'patternProperties') ?? {})

/** Whether a schema takes a key as a person's own. */
const isOwnKey = (schema: Schema, key: string): boolean => patternsOf(schema).includes(OWN_KEY) && key.startsWith('x-')

/** Whether a schema names a key among its `properties`. */
const names = (schema: Schema, key: string): boolean => Object.hasOwn(schemaAt(schema, 'properties') ?? {}, key)

/** Whether a schema refuses a key: it shuts out every key that it does not name, and this is none of them. A schema with a pattern that is not asked here refuses no key. */
const refusesKey = (schema: Schema, key: string): boolean =>
  said(schema, 'additionalProperties') === false && !names(schema, key) && !isOwnKey(schema, key) && patternsOf(schema).every((pattern) => pattern === OWN_KEY)

/** The schema that a schema has for the value of a key: the one of its `properties`, else the one for every other key. */
function forKey({ file, schema }: Asked, key: string): Asked | undefined {
  const forIt = names(schema, key) ? schemaAt(schemaAt(schema, 'properties') ?? {}, key) : isOwnKey(schema, key) ? undefined : schemaAt(schema, 'additionalProperties')
  return forIt === undefined ? undefined : { file, schema: forIt }
}

/** The keys that a schema asks for. */
function required(schema: Schema): string[] {
  const keys = said(schema, 'required')
  return Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : []
}

/** The values that a schema fixes: the one of `const`, or those of `enum`; undefined where it fixes none. */
function fixed(schema: Schema): readonly unknown[] | undefined {
  if (Object.hasOwn(schema, 'const')) return [schema.const]
  const list = said(schema, 'enum')
  return Array.isArray(list) ? list : undefined
}

/** A fixed value as a file writes it. */
const asWritten = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** What a plain text may stand for nothing as. */
const NOTHING: ReadonlySet<string> = new Set(['', '~', 'null', 'Null', 'NULL'])

/**
 * Whether a text is another value than those that are fixed. It is compared as it was written, plain or in
 * quotation marks; a plain text that may stand for nothing is no other value.
 */
const isOther = (value: YamlText, asked: readonly unknown[]): boolean => !(value.plain && NOTHING.has(value.text)) && !asked.some((one) => asWritten(one) === value.text)

/** A mapping against its schemas: each key that one of them refuses, then what stands under each key, then the keys that are asked for and missing. */
function judgeMap(map: YamlMap, all: readonly Asked[], keys: Keys, schemas: Schemas, found: (finding: Finding) => void): void {
  const written = new Set<string>()
  for (const { key, line, value } of map.entries) {
    written.add(key)
    if (all.some(({ schema }) => refusesKey(schema, key))) found({ kind: 'unknownKey', keys: [...keys, key], line })
    const under = all.map((asked) => forKey(asked, key)).filter((asked) => asked !== undefined)
    if (under.length > 0) judge(value, under, [...keys, key], schemas, found)
  }
  const missing = new Set(all.flatMap(({ schema }) => required(schema)).filter((key) => !written.has(key)))
  for (const key of missing) found({ kind: 'missingKey', keys: [...keys, key], line: keys.length === 0 ? null : map.line })
}

/**
 * Hands `found` each thing that the schemas refuse in a value, in the order of the file's lines, a missing key
 * after the others of its mapping. `asked`: the schemas that the value answers to; `keys`: where the value
 * stands in its file. It goes no deeper than the value does.
 */
export function judge(value: YamlValue, asked: readonly Asked[], keys: Keys, schemas: Schemas, found: (finding: Finding) => void): void {
  const all = allOf(asked, schemas)
  if (value.kind === 'map') judgeMap(value, all, keys, schemas, found)
  else if (value.kind === 'list') {
    const items = all.map(({ file, schema }) => ({ file, schema: schemaAt(schema, 'items') })).filter((one): one is Asked => one.schema !== undefined)
    if (items.length > 0) value.items.forEach((item, index) => judge(item, items, [...keys, index + 1], schemas, found))
  } else {
    for (const { schema } of all) {
      const takes = fixed(schema)
      if (takes !== undefined && isOther(value, takes)) found({ kind: 'otherValue', keys, line: value.line, written: value.text, asked: takes })
    }
  }
}
